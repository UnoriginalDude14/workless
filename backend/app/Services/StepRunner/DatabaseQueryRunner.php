<?php

namespace App\Services\StepRunner;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Read rows for the next steps — without letting a step author choose a table.
 *
 * The step used to run whatever SQL the config contained, wrapped so it could not
 * write. The wrapper never answered the other half of the question: *whose* rows.
 * A member of one workspace could write `select * from executions` and read every
 * tenant's runs, `input_data` included (#58).
 *
 * So the step reads **declared datasets** instead of SQL: the runner builds the
 * query and injects the execution's workspace, so no config can name another
 * tenant's rows. The datasets are the ones the product owns, and every column
 * they expose is already returned by the API for that workspace.
 *
 * Free SQL still exists for a single-tenant instance that needs it, behind
 * `WORKLESS_DATABASE_RAW_QUERY=true`, and the refusal says so — an operator should
 * find their way back without reading this file.
 */
class DatabaseQueryRunner implements StepRunnerInterface, WorkspaceAware
{
    use InterpolatesInput;

    private const DEFAULT_LIMIT = 100;

    private const MAX_LIMIT = 1000;

    /**
     * Dataset name => the query answering it, with exactly one placeholder: the
     * caller's workspace id.
     */
    private const DATASETS = [
        'executions' => 'select e.id, e.workflow_id, e.status, e.triggered_by, e.duration_ms,
                e.started_at, e.completed_at, e.error_message, e.created_at
            from executions e
            where e.workflow_id in (select id from workflows where workspace_id = ?)',
        'workflows' => 'select id, name, status, created_at, updated_at
            from workflows where workspace_id = ?',
        'steps' => 'select s.id, s.workflow_id, s.step_type, s.label, s.created_at
            from steps s
            where s.workflow_id in (select id from workflows where workspace_id = ?)',
    ];

    /**
     * The caller's workspace. A dataset query is meaningless without it, so a run
     * with no tenant context is refused rather than answered with everything.
     */
    private ?int $workspaceId = null;

    public function forWorkspace(?int $workspaceId): static
    {
        $this->workspaceId = $workspaceId;

        return $this;
    }

    /** @return list<string> */
    public static function datasetNames(): array
    {
        return array_keys(self::DATASETS);
    }

    public function run(array $input, array $config): array
    {
        $dataset = trim((string) ($config['dataset'] ?? ''));
        $sql = trim((string) ($config['query'] ?? $config['sql'] ?? ''));

        if ($dataset !== '' && $sql !== '') {
            return ['success' => false, 'error' => 'A database_query step takes either `dataset` or `query`, not both.'];
        }

        if ($dataset === '' && $sql === '') {
            return [
                'success' => false,
                'error' => 'Choose a dataset ('.implode(', ', self::datasetNames()).'). Free SQL is disabled on this instance.',
            ];
        }

        $connectionName = trim((string) ($config['connection'] ?? ''));
        $connections = config('database.connections', []);

        if ($connectionName !== '' && ! array_key_exists($connectionName, $connections)) {
            return ['success' => false, 'error' => "Unknown database connection '{$connectionName}'."];
        }

        $limit = isset($config['limit']) && is_numeric($config['limit'])
            ? (int) $config['limit']
            : self::DEFAULT_LIMIT;
        $limit = max(1, min($limit, self::MAX_LIMIT));

        if ($dataset !== '') {
            if (! array_key_exists($dataset, self::DATASETS)) {
                return [
                    'success' => false,
                    'error' => "Unknown dataset '{$dataset}'. Known datasets: ".implode(', ', self::datasetNames()).'.',
                ];
            }

            if ($this->workspaceId === null) {
                return [
                    'success' => false,
                    'error' => 'A database_query step needs a workspace: it reads the workspace that owns the run.',
                ];
            }

            // A dataset is the engine's own database: the connection is not the
            // author's to choose, or the scope below would not apply to it.
            if ($connectionName !== '' && $connectionName !== config('database.default')) {
                return [
                    'success' => false,
                    'error' => 'A dataset reads the engine database; drop the `connection` key or use free SQL.',
                ];
            }

            $sql = self::DATASETS[$dataset];
            $bindings = [$this->workspaceId];
        } else {
            if (! (bool) config('workless.database.allow_raw_query', false)) {
                return [
                    'success' => false,
                    'error' => 'Free SQL is disabled: a query must not be able to read another workspace. '
                        .'Use `dataset` ('.implode(', ', self::datasetNames()).'). On a single-tenant instance, '
                        .'set WORKLESS_DATABASE_RAW_QUERY=true to allow `query` again.',
                ];
            }

            $violation = $this->readOnlyViolation($sql);

            if ($violation !== null) {
                return ['success' => false, 'error' => $violation];
            }

            $bindings = $config['bindings'] ?? [];

            // The builder sends a comma-separated string; API clients send an array.
            if (is_string($bindings)) {
                $bindings = $bindings === '' ? [] : array_map('trim', explode(',', $bindings));
            }

            if (! is_array($bindings)) {
                return ['success' => false, 'error' => 'bindings must be a list of values.'];
            }

            // Interpolate placeholders inside string bindings only; never rebuild the SQL.
            $bindings = array_map(
                fn ($value) => is_string($value) ? $this->interpolate($value, $input) : $value,
                array_values($bindings)
            );
        }

        $wrapped = 'SELECT * FROM ('.rtrim(rtrim($sql), ';').') AS workless_query LIMIT '.$limit;

        try {
            $started = microtime(true);
            $rows = DB::connection($connectionName !== '' ? $connectionName : null)
                ->select($wrapped, $bindings);
            $duration = (int) round((microtime(true) - $started) * 1000);
        } catch (\Throwable $e) {
            Log::warning('DatabaseQueryRunner: query failed', ['error' => $e->getMessage()]);

            return [
                'success' => false,
                'error' => 'Query failed: '.$e->getMessage(),
            ];
        }

        $rows = array_map(fn ($row) => (array) $row, $rows);

        return [
            'success' => true,
            'data' => [
                'dataset' => $dataset !== '' ? $dataset : null,
                'rows' => $rows,
                'row_count' => count($rows),
                'truncated' => count($rows) >= $limit,
                'limit' => $limit,
                'duration_ms' => $duration,
            ],
            'message' => count($rows).' row(s) returned.',
        ];
    }

    /**
     * @return string|null an error message, or null when the statement is safe
     */
    private function readOnlyViolation(string $sql): ?string
    {
        // Strip a trailing semicolon, then refuse any other one (stacked statements).
        $body = rtrim(trim($sql), ';');

        if (str_contains($body, ';')) {
            return 'Only a single statement is allowed.';
        }

        if (! preg_match('/^(select|with)\b/i', $body)) {
            return 'Only SELECT (or WITH … SELECT) queries are allowed.';
        }

        // Ignore keywords that only appear inside string literals.
        $scan = preg_replace("/'(?:''|[^'])*'/", "''", $body) ?? $body;

        if (preg_match('/\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|call|do|merge|vacuum)\b/i', $scan)) {
            return 'Write and DDL keywords are not allowed in a database_query step.';
        }

        if (preg_match('/\binto\b/i', $scan)) {
            return 'SELECT … INTO is not allowed in a database_query step.';
        }

        return null;
    }
}
