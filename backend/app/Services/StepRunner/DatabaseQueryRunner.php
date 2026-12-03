<?php

namespace App\Services\StepRunner;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Read rows from one of the engine's own tables, scoped to the caller's workspace.
 *
 * The step does not take SQL any more. The config is written by a member, and a
 * query builder fed by a member is a query that reads every tenant: `select *
 * from executions` returned the whole instance. So the step declares a table
 * from a fixed list, the columns it wants and optional filters, and the engine
 * builds the statement — with the workspace predicate injected and never taken
 * from the config.
 */
class DatabaseQueryRunner implements StepRunnerInterface, WorkspaceAware
{
    use InterpolatesInput;

    private const DEFAULT_LIMIT = 100;

    private const MAX_LIMIT = 1000;

    /**
     * The only tables a step may read, and how a row belongs to a workspace.
     *
     * A table is scoped by its own column or through the workflow it hangs from.
     * Anything else (users, api_keys, integrations…) is refused: the step is for
     * a workflow's own data, not for the instance.
     */
    private const TABLES = [
        'executions' => 'executions.workflow_id in (select id from workflows where workspace_id = ?)',
        'schedules' => 'schedules.workflow_id in (select id from workflows where workspace_id = ?)',
        'steps' => 'steps.workflow_id in (select id from workflows where workspace_id = ?)',
        'workflows' => 'workflows.workspace_id = ?',
    ];

    private const OPERATORS = ['=', '!=', '<', '<=', '>', '>=', 'like'];

    /**
     * The caller's workspace, set by the service before every run. Null means
     * there is no tenant context, and nothing is visible.
     */
    private ?int $workspaceId = null;

    public function forWorkspace(?int $workspaceId): static
    {
        $this->workspaceId = $workspaceId;

        return $this;
    }

    public function run(array $input, array $config): array
    {
        if (array_key_exists('query', $config) || array_key_exists('sql', $config)) {
            return [
                'success' => false,
                'error' => 'Raw SQL is no longer accepted by a database_query step; declare the table, the columns and the filters instead (see docs/steps.md).',
            ];
        }

        if (array_key_exists('bindings', $config)) {
            return [
                'success' => false,
                'error' => 'bindings is no longer used by a database_query step; each filter carries its own value.',
            ];
        }

        if (array_key_exists('connection', $config) && trim((string) $config['connection']) !== '') {
            return [
                'success' => false,
                'error' => 'A database_query step reads the application tables; the connection cannot be chosen.',
            ];
        }

        if ($this->workspaceId === null) {
            return [
                'success' => false,
                'error' => 'A database_query step needs a workspace, and this run has none.',
            ];
        }

        $table = strtolower(trim((string) ($config['table'] ?? '')));

        if ($table === '' || ! array_key_exists($table, self::TABLES)) {
            return [
                'success' => false,
                'error' => 'A database_query step reads one of: '.implode(', ', array_keys(self::TABLES)).". '{$table}' is not one of them.",
            ];
        }

        $columns = $this->columns($config['columns'] ?? '*');

        if ($columns === null) {
            return ['success' => false, 'error' => 'columns must be * or a comma-separated list of column names.'];
        }

        $filters = $this->filters($config, $input);

        if (is_string($filters)) {
            return ['success' => false, 'error' => $filters];
        }

        $orderBy = trim((string) ($config['order_by'] ?? ''));

        if ($orderBy !== '' && ! $this->isIdentifier($orderBy)) {
            return ['success' => false, 'error' => "order_by must be a column name, and '{$orderBy}' is not one."];
        }

        $direction = strtolower(trim((string) ($config['direction'] ?? ''))) === 'desc' ? 'desc' : 'asc';

        $limit = isset($config['limit']) && is_numeric($config['limit'])
            ? (int) $config['limit']
            : self::DEFAULT_LIMIT;
        $limit = max(1, min($limit, self::MAX_LIMIT));

        $bindings = [$this->workspaceId];
        $sql = 'select '.$columns.' from '.$table.' where ('.self::TABLES[$table].')';

        foreach ($filters as $filter) {
            $sql .= ' and '.$filter['column'].' '.$filter['operator'].' ?';
            $bindings[] = $filter['value'];
        }

        if ($orderBy !== '') {
            $sql .= ' order by '.$orderBy.' '.$direction;
        }

        $sql .= ' limit '.$limit;

        try {
            $started = microtime(true);
            $rows = DB::connection()->select($sql, $bindings);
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
     * `*`, or a comma-separated list of plain column names. An expression would
     * be SQL again: `(select …)` in the column list reads another table.
     */
    private function columns(mixed $raw): ?string
    {
        if (is_string($raw)) {
            $raw = trim($raw);

            if ($raw === '' || $raw === '*') {
                return '*';
            }

            $raw = array_map('trim', explode(',', $raw));
        }

        if (! is_array($raw) || $raw === []) {
            return null;
        }

        $columns = [];

        foreach ($raw as $column) {
            if (! is_string($column) || ! $this->isIdentifier($column)) {
                return null;
            }

            $columns[] = $column;
        }

        return implode(', ', $columns);
    }

    /**
     * @return list<array{column: string, operator: string, value: mixed}>|string an error message
     */
    private function filters(array $config, array $input): array|string
    {
        $filters = [];

        // The builder panel sends one equality filter as two fields.
        $column = trim((string) ($config['filter_column'] ?? ''));

        if ($column !== '') {
            $filters[] = [
                'column' => $column,
                'operator' => '=',
                'value' => $config['filter_value'] ?? null,
            ];
        }

        $declared = $config['filters'] ?? [];

        if (! is_array($declared)) {
            return 'filters must be a list of {column, operator, value} objects.';
        }

        foreach ($declared as $filter) {
            if (! is_array($filter)) {
                return 'Each filter must be an object with column, operator and value.';
            }

            $filters[] = [
                'column' => trim((string) ($filter['column'] ?? '')),
                'operator' => strtolower(trim((string) ($filter['operator'] ?? '='))),
                'value' => $filter['value'] ?? null,
            ];
        }

        foreach ($filters as $index => $filter) {
            $name = $filter['column'];

            if ($name === 'workspace_id') {
                return 'workspace_id is injected by the engine and cannot be filtered on.';
            }

            if (! $this->isIdentifier($name)) {
                return "Filter column '{$name}' is not a plain column name.";
            }

            if (! in_array($filter['operator'], self::OPERATORS, true)) {
                return "Filter operator '{$filter['operator']}' is not allowed; use one of ".implode(' ', self::OPERATORS).'.';
            }

            if ($filter['value'] === null || ! is_scalar($filter['value'])) {
                return "The filter on '{$name}' needs a scalar value.";
            }

            $filters[$index]['value'] = is_string($filter['value'])
                ? $this->interpolate($filter['value'], $input)
                : $filter['value'];
        }

        return $filters;
    }

    private function isIdentifier(string $value): bool
    {
        return (bool) preg_match('/^[a-z_][a-z0-9_]*$/i', $value);
    }
}
