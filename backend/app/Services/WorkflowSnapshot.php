<?php

namespace App\Services;

use App\Models\Workflow;
use App\Models\WorkflowVersion;
use Illuminate\Support\Arr;

/**
 * Pins the definition an execution is about to run.
 *
 * `Execution::workflow_version_id` used to name whatever version had been
 * deployed last, while DispatcherJob always executes the *live* steps. Edit a
 * deployed workflow and the execution cited a definition that had nothing to do
 * with what ran — the audit trail said one thing, the engine did another.
 *
 * Pinning a snapshot that matches the live graph at dispatch time makes that
 * pointer honest, and still keeps a single version per real graph change.
 */
final class WorkflowSnapshot
{
    public function pin(Workflow $workflow): ?WorkflowVersion
    {
        $definition = $this->currentDefinition($workflow);
        $latest = $workflow->versions()->latest('version_number')->first();

        // Nothing to version: an empty graph runs nothing, and the callers
        // reject those workflows before they get here.
        if ($definition['steps'] === []) {
            return $latest;
        }

        if ($latest && $this->fingerprint($latest->definition ?? []) === $this->fingerprint($definition)) {
            return $latest;
        }

        return WorkflowVersion::create([
            'workflow_id' => $workflow->id,
            'version_number' => ($latest?->version_number ?? 0) + 1,
            'definition' => $definition,
        ]);
    }

    /**
     * @return array{steps: array<int, array<string, mixed>>, connections: array<int, array<string, mixed>>}
     */
    public function currentDefinition(Workflow $workflow): array
    {
        return [
            'steps' => $workflow->steps()->orderBy('id')->get()->toArray(),
            'connections' => $workflow->stepConnections()->orderBy('id')->get()->toArray(),
        ];
    }

    /**
     * Layout and labels are ignored on purpose: moving a node or renaming a step
     * does not change what the engine executes, so it must not mint a version.
     * Two definitions that differ only by those fields are the same snapshot.
     */
    public function fingerprint(array $definition): string
    {
        $steps = collect($definition['steps'] ?? [])
            ->map(fn (array $step) => Arr::only($step, ['id', 'step_type', 'config']))
            ->sortBy('id')
            ->values()
            ->all();

        $connections = collect($definition['connections'] ?? [])
            ->map(fn (array $connection) => Arr::only($connection, [
                'source_step_id',
                'target_step_id',
                'source_port',
                'target_port',
                'condition_expression',
                'type',
            ]))
            ->sortBy(fn (array $connection) => implode('|', [
                $connection['source_step_id'] ?? 0,
                $connection['target_step_id'] ?? 0,
                $connection['source_port'] ?? '',
                $connection['target_port'] ?? '',
                $connection['type'] ?? '',
            ]))
            ->values()
            ->all();

        // Postgres normalises a jsonb object by reordering its keys, so a
        // definition read back from the column encodes differently from the one
        // just built in memory. Sorting keys recursively makes the comparison
        // independent of that round-trip.
        return hash('sha256', (string) json_encode($this->canonicalise([
            'steps' => $steps,
            'connections' => $connections,
        ])));
    }

    private function canonicalise(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        $isList = array_is_list($value);
        $value = array_map(fn (mixed $item) => $this->canonicalise($item), $value);

        if (! $isList) {
            ksort($value);
        }

        return $value;
    }
}
