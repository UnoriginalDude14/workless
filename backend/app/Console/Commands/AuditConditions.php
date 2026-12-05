<?php

namespace App\Console\Commands;

use App\Models\Step;
use App\Models\StepConnection;
use Illuminate\Console\Command;

/**
 * Conditions saved before the false branch was stored as an error edge.
 *
 * Until 0.4.0 the builder wrote both handles of a `condition` step as `success`
 * connections, with `source_port` left null — so the row says "two successes"
 * and nothing says which one was "non". The engine now routes on the connection
 * type (yes = success, no = error), which means those graphs still start both
 * branches whatever the test says.
 *
 * The information to migrate them does not exist: `source_port` is null on every
 * legacy row and the stored version definitions carry the same shape. Guessing
 * which edge is "non" would silently rewire someone's workflow, so this command
 * does the honest thing — it names every affected condition and asks for one
 * re-save, which is enough for the builder to write the correct types.
 *
 * Exit code is 1 when something needs attention, so it can sit in a script.
 */
class AuditConditions extends Command
{
    protected $signature = 'workless:audit-conditions
        {--json : Machine-readable output}';

    protected $description = 'List conditions whose false branch is still stored as a success edge.';

    public function handle(): int
    {
        $conditionIds = Step::query()
            ->where('step_type', 'condition')
            ->pluck('id');

        $counts = StepConnection::query()
            ->whereIn('source_step_id', $conditionIds)
            ->get(['source_step_id', 'type'])
            ->groupBy('source_step_id')
            ->map(fn ($connections) => [
                'success' => $connections->where('type', 'success')->count(),
                'error' => $connections->where('type', 'error')->count(),
            ]);

        // Two successes and no error: the shape the old builder wrote. One
        // success alone is a condition with only a "yes" branch, which is valid.
        $flagged = $counts
            ->filter(fn (array $tally) => $tally['success'] >= 2 && $tally['error'] === 0)
            ->keys();

        $steps = Step::query()
            ->with('workflow:id,name')
            ->whereIn('id', $flagged)
            ->orderBy('workflow_id')
            ->get();

        $rows = $steps->map(fn (Step $step) => [
            'workflow_id' => $step->workflow_id,
            'workflow_name' => $step->workflow?->name,
            'step_id' => $step->id,
            'step_label' => $step->label,
            'success' => $counts[$step->id]['success'],
            'error' => $counts[$step->id]['error'],
        ])->values();

        if ($this->option('json')) {
            $this->line(json_encode([
                'data' => $rows,
                'count' => $rows->count(),
            ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

            return $rows->isEmpty() ? self::SUCCESS : self::FAILURE;
        }

        if ($rows->isEmpty()) {
            $this->info('No condition predates the error branch. Nothing to re-save.');

            return self::SUCCESS;
        }

        $this->warn($rows->count().' condition(s) still store their false branch as a success edge:');

        foreach ($rows as $row) {
            $this->line(sprintf(
                '  workflow #%d « %s » — step #%d « %s » : %d success, %d error',
                $row['workflow_id'],
                $row['workflow_name'] ?? '?',
                $row['step_id'],
                $row['step_label'] ?? '?',
                $row['success'],
                $row['error']
            ));
        }

        $this->newLine();
        $this->line('Open each workflow, check both branches, and save: the builder writes the');
        $this->line('false branch as an error connection, which is what the engine routes on.');

        return self::FAILURE;
    }
}
