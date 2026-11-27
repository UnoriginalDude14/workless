<?php

namespace App\Services\StepRunner;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Run a read-only SQL query and expose the rows to the next steps.
 *
 * Only a single SELECT / WITH statement is accepted: any write, DDL or stacked
 * statement is refused before touching the database. The result set is capped
 * by wrapping the query in a sub-select with a LIMIT.
 */
class DatabaseQueryRunner implements StepRunnerInterface
{
    use InterpolatesInput;

    private const DEFAULT_LIMIT = 100;

    private const MAX_LIMIT = 1000;

    public function run(array $input, array $config): array
    {
        $sql = trim((string) ($config['query'] ?? $config['sql'] ?? ''));

        if ($sql === '') {
            return ['success' => false, 'error' => 'A SQL query is required.'];
        }

        $violation = $this->readOnlyViolation($sql);

        if ($violation !== null) {
            return ['success' => false, 'error' => $violation];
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

        $wrapped = 'SELECT * FROM (' . rtrim(rtrim($sql), ';') . ') AS workless_query LIMIT ' . $limit;

        try {
            $started = microtime(true);
            $rows = DB::connection($connectionName !== '' ? $connectionName : null)
                ->select($wrapped, $bindings);
            $duration = (int) round((microtime(true) - $started) * 1000);
        } catch (\Throwable $e) {
            Log::warning('DatabaseQueryRunner: query failed', ['error' => $e->getMessage()]);

            return [
                'success' => false,
                'error' => 'Query failed: ' . $e->getMessage(),
            ];
        }

        $rows = array_map(fn ($row) => (array) $row, $rows);

        return [
            'success' => true,
            'data' => [
                'rows' => $rows,
                'row_count' => count($rows),
                'truncated' => count($rows) >= $limit,
                'limit' => $limit,
                'duration_ms' => $duration,
            ],
            'message' => count($rows) . " row(s) returned.",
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
