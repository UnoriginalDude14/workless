<?php

namespace App\Console\Commands;

use App\Services\StepRunner\StepRunnerService;
use Illuminate\Console\Command;

/**
 * What this instance can execute — the terminal counterpart of
 * `GET /api/steps/types`. Useful before writing a workflow by hand.
 */
class TypesCommand extends Command
{
    protected $signature = 'workless:types {--json : Machine-readable output}';

    protected $description = 'List the step types this instance can execute.';

    public function handle(StepRunnerService $runners): int
    {
        $builtIn = $runners->builtInTypes();

        $rows = array_map(fn (string $type) => [
            'type' => $type,
            'built_in' => in_array($type, $builtIn, true),
            'fields' => count($runners->describe($type)),
        ], $runners->types());

        if ($this->option('json')) {
            $this->line(json_encode($rows, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

            return self::SUCCESS;
        }

        $this->table(
            ['Type', 'Built in', 'Config fields'],
            array_map(fn (array $row) => [
                $row['type'],
                $row['built_in'] ? 'yes' : 'no',
                $row['fields'] === 0 ? '-' : (string) $row['fields'],
            ], $rows)
        );

        $custom = count(array_filter($rows, fn (array $row) => ! $row['built_in']));
        $this->line(sprintf('%d types, %d registered by configuration.', count($rows), $custom));

        return self::SUCCESS;
    }
}
