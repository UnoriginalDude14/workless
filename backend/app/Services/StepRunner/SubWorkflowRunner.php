<?php

namespace App\Services\StepRunner;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\Workflow;
use App\Services\WorkflowSnapshot;
use Illuminate\Support\Facades\Log;

/**
 * Start another workflow from a step.
 *
 * The nested run gets its own Execution row and is dispatched on the queue, so
 * the parent step returns immediately. `_workflow_depth` carries the call depth
 * through the input to stop runaway recursion.
 */
class SubWorkflowRunner implements StepRunnerInterface
{
    use InterpolatesInput;

    private const DEFAULT_MAX_DEPTH = 3;

    public function run(array $input, array $config): array
    {
        $workflowId = $config['workflow_id'] ?? null;
        $workflowName = trim((string) ($config['workflow'] ?? ''));

        $workflow = null;

        if ($workflowId !== null && $workflowId !== '') {
            $workflow = Workflow::find((int) $workflowId);
        } elseif ($workflowName !== '') {
            $workflow = Workflow::where('name', $workflowName)->first();
        }

        if (! $workflow) {
            return [
                'success' => false,
                'error' => 'Sub-workflow not found. Provide workflow_id or an exact workflow name.',
            ];
        }

        if ($workflow->steps()->count() === 0) {
            return [
                'success' => false,
                'error' => "Sub-workflow '{$workflow->name}' has no steps.",
            ];
        }

        $depth = (int) ($input['_workflow_depth'] ?? 0);
        $maxDepth = isset($config['max_depth']) && is_numeric($config['max_depth'])
            ? max(1, (int) $config['max_depth'])
            : self::DEFAULT_MAX_DEPTH;

        if ($depth >= $maxDepth) {
            return [
                'success' => false,
                'error' => "Sub-workflow recursion limit reached ({$maxDepth}).",
            ];
        }

        $includeInput = filter_var(
            $config['include_input'] ?? true,
            FILTER_VALIDATE_BOOLEAN,
            FILTER_NULL_ON_FAILURE
        ) ?? true;

        $payload = $includeInput ? $input : [];

        if (! empty($config['input']) && is_array($config['input'])) {
            $payload = array_merge($payload, $this->mapInput($config['input'], $input));
        }

        $payload['_workflow_depth'] = $depth + 1;

        $version = app(WorkflowSnapshot::class)->pin($workflow);

        $execution = Execution::create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version?->id,
            'triggered_by' => 'sub_workflow',
            'status' => 'pending',
            'input_data' => $payload,
        ]);

        try {
            DispatcherJob::dispatch($execution);
        } catch (\Throwable $e) {
            Log::error('SubWorkflowRunner: dispatch failed', [
                'workflow_id' => $workflow->id,
                'error' => $e->getMessage(),
            ]);

            return [
                'success' => false,
                'error' => 'Could not dispatch the sub-workflow: ' . $e->getMessage(),
            ];
        }

        return [
            'success' => true,
            'data' => [
                'workflow_id' => $workflow->id,
                'workflow_name' => $workflow->name,
                'execution_id' => $execution->id,
                'depth' => $payload['_workflow_depth'],
            ],
            'message' => "Sub-workflow '{$workflow->name}' dispatched (execution #{$execution->id}).",
        ];
    }

    /**
     * Resolve {{placeholders}} inside a key => value map.
     *
     * @param  array<string, mixed>  $map
     * @return array<string, mixed>
     */
    private function mapInput(array $map, array $input): array
    {
        $resolved = [];

        foreach ($map as $key => $value) {
            $resolved[$key] = is_string($value) ? $this->interpolate($value, $input) : $value;
        }

        return $resolved;
    }
}
