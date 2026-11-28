<?php

namespace App\Jobs;

use App\Models\Execution;
use App\Models\ExecutionLog;
use App\Models\ExecutionStepResult;
use App\Models\Step;
use App\Models\StepConnection;
use App\Models\ApprovalRequest;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class DispatcherJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    /** Step types that only describe how a run started; they are never executed. */
    public const TRIGGER_TYPES = ['webhook', 'schedule'];

    public int $executionId;
    public string $priority = 'default';
    private ?Execution $execution = null;

    public function __construct(Execution $execution)
    {
        $this->executionId = $execution->id;
    }

    public function handle(StepRunnerService $stepRunnerService): void
    {
        $this->execution = Execution::find($this->executionId);

        if (! $this->execution) {
            Log::error("DispatcherJob: Execution {$this->executionId} not found.");
            return;
        }

        $limit = $this->execution->workflow?->max_concurrent;

        if ($limit !== null && $limit > 0) {
            $running = Execution::where('workflow_id', $this->execution->workflow_id)
                ->where('status', 'running')
                ->whereKeyNot($this->execution->id)
                ->count();

            if ($running >= $limit) {
                $this->log(
                    'info',
                    "Concurrency limit reached ({$running}/{$limit}) for this workflow; requeueing execution #{$this->execution->id}."
                );

                if ($this->job !== null) {
                    $this->release(15);

                    return;
                }

                $this->log('warn', 'No queue context available to requeue; running anyway.');
            }
        }

        $this->execution->update([
            'status' => 'running',
            'started_at' => now(),
        ]);

        try {
            Log::debug('DispatcherJob: handle() entering try block', ['execution' => $this->executionId]);
            $workflow = $this->execution->workflow;
            if (! $workflow) {
                throw new \RuntimeException('Workflow not found for execution.');
            }

            $steps = $workflow->steps()->get()->keyBy('id');
            $connections = $workflow->stepConnections()->get();

            if ($steps->isEmpty()) {
                $this->log('warn', 'Workflow has no steps to execute.');
                $this->completeExecution('completed');
                return;
            }

            // Index connections by type for fast lookup
            $successConnections = $connections->where('type', 'success')->groupBy('source_step_id');
            $errorConnections = $connections->where('type', 'error')->groupBy('source_step_id');

            // Build DAG (only forward edges for in-degree)
            $inDegree = [];
            foreach ($steps as $stepId => $step) {
                $inDegree[$stepId] = 0;
            }
            foreach ($successConnections as $sourceId => $conns) {
                foreach ($conns as $conn) {
                    if ($steps->has($conn->target_step_id)) {
                        $inDegree[$conn->target_step_id] = ($inDegree[$conn->target_step_id] ?? 0) + 1;
                    }
                }
            }

            // Starting steps: no incoming success connections
            $startingStepIds = [];
            foreach ($inDegree as $stepId => $degree) {
                if ($degree === 0) {
                    $startingStepIds[] = $stepId;
                }
            }

            if (empty($startingStepIds)) {
                $startingStepIds = [$steps->keys()->first()];
                $this->log('warn', 'No starting steps found, using first step.');
            }

            // Trigger-type steps (webhook, schedule) never execute: they only
            // represent how the run started. error_handler steps only run on failure.
            $skippedTypes = [...self::TRIGGER_TYPES, 'error_handler'];

            $startingStepIds = array_values(array_filter($startingStepIds, function ($id) use ($steps, $skippedTypes) {
                $step = $steps->get($id);
                return $step && ! in_array($step->step_type, $skippedTypes, true);
            }));
            if (empty($startingStepIds)) {
                // All start steps were triggers — follow their success connections
                $triggerIds = $steps->filter(fn ($step) => in_array($step->step_type, self::TRIGGER_TYPES, true))->keys();
                $startingStepIds = $connections->where('type', 'success')
                    ->whereIn('source_step_id', $triggerIds)
                    ->pluck('target_step_id')
                    ->toArray();
            }

            // Retry support: start at the failed step and treat everything else
            // as already executed so dependency checks don't block it.
            $resumeStepId = $this->execution->input_data['_resume_from_step_id'] ?? null;

            if ($resumeStepId !== null && $steps->has((int) $resumeStepId)) {
                $startingStepIds = [(int) $resumeStepId];
                $this->log('info', "Resuming execution at step #{$resumeStepId}.");
            }

            // Main execution loop
            $executed = [];
            $stepResults = [];
            if ($resumeStepId !== null && $steps->has((int) $resumeStepId)) {
                foreach ($steps->keys() as $stepId) {
                    if ((int) $stepId !== (int) $resumeStepId) {
                        $executed[$stepId] = true;
                    }
                }
            }
            $queue = $startingStepIds;
            $inputData = $this->execution->input_data ?? [];
            $hasErrors = false;

            while (! empty($queue)) {
                $currentStepId = array_shift($queue);
                $currentStep = $steps->get($currentStepId);

                if (! $currentStep || isset($executed[$currentStepId])) {
                    continue;
                }

                // Check dependencies (only success connections, skip trigger/ignored steps)
                $deps = $connections->where('target_step_id', $currentStepId)->where('type', 'success')
                    ->reject(function ($conn) use ($steps) {
                        $source = $steps->get($conn->source_step_id);
                        return $source && in_array($source->step_type, [...self::TRIGGER_TYPES, 'error_handler'], true);
                    });
                $allDepsExecuted = true;
                foreach ($deps as $dep) {
                    if (! isset($executed[$dep->source_step_id])) {
                        $allDepsExecuted = false;
                        break;
                    }
                }
                if (! $allDepsExecuted) {
                    $queue[] = $currentStepId;
                    continue;
                }

                // Execute the step
                $result = $this->executeStep($currentStep, $stepRunnerService, $inputData);
                $executed[$currentStepId] = true;
                $stepResults[$currentStepId] = $result;

                // Handle pending approval — pause execution
                if (! empty($result['approval_required'])) {
                    $this->log('info', "Step '{$currentStep->label}' requires approval — pausing execution.");

                    ApprovalRequest::create([
                        'execution_id' => $this->execution->id,
                        'step_id' => $currentStep->id,
                        'status' => 'pending',
                        'message' => $result['approval_message'] ?? 'Approval required',
                        'input_snapshot' => $inputData,
                    ]);

                    $this->completeExecution('paused');
                    return;
                }

                // Handle step failure
                if (! $result['success'] && $currentStep->step_type !== 'condition') {
                    // Check for error handlers
                    $handlers = $errorConnections[$currentStepId] ?? collect();
                    if ($handlers->isNotEmpty()) {
                        $hasErrors = true;
                        $errorPayload = [
                            '_error' => [
                                'message' => $result['error'] ?? 'Step failed',
                                'step_label' => $currentStep->label,
                                'step_type' => $currentStep->step_type,
                                'step_id' => $currentStep->id,
                                'attempts' => $result['attempts'] ?? null,
                            ],
                        ];

                        // Run each error handler
                        foreach ($handlers as $errorConn) {
                            $handlerStep = $steps->get($errorConn->target_step_id);
                            if ($handlerStep && ! isset($executed[$handlerStep->id])) {
                                $this->log('info', "Routing error from '{$currentStep->label}' to error handler '{$handlerStep->label}'");
                                $handlerResult = $this->executeStep($handlerStep, $stepRunnerService, array_merge($inputData, $errorPayload));
                                $executed[$handlerStep->id] = true;
                                $stepResults[$handlerStep->id] = $handlerResult;
                                // Pass handler output as input
                                if (isset($handlerResult['data'])) {
                                    $inputData = array_merge($inputData, $handlerResult['data']);
                                } else {
                                    $inputData[$handlerStep->id] = $handlerResult;
                                }
                            }
                        }

                        // After error handled, continue downstream of error handler if connected
                        foreach ($handlers as $errorConn) {
                            $handlerNext = $successConnections[$errorConn->target_step_id] ?? collect();
                            foreach ($handlerNext as $nextConn) {
                                $nextId = $nextConn->target_step_id;
                                if (! isset($executed[$nextId]) && $steps->has($nextId)) {
                                    $queue[] = $nextId;
                                }
                            }
                        }

                        continue; // Don't process normal next steps for failed step
                    }

                    // No error handler: either stop the execution (default) or keep going.
                    $onError = $this->onErrorMode($currentStep);

                    if ($onError === 'stop') {
                        throw new \RuntimeException(
                            "Step '{$currentStep->label}' (type: {$currentStep->step_type}) failed: " . ($result['error'] ?? 'Unknown error')
                        );
                    }

                    $hasErrors = true;
                    $inputData = array_merge($inputData, [
                        '_error' => [
                            'message' => $result['error'] ?? 'Step failed',
                            'step_label' => $currentStep->label,
                            'step_type' => $currentStep->step_type,
                            'step_id' => $currentStep->id,
                            'attempts' => $result['attempts'] ?? null,
                        ],
                    ]);

                    $this->log(
                        'warn',
                        "Step '{$currentStep->label}' failed; on_error={$onError}, continuing the execution.",
                        ['step_id' => $currentStep->id]
                    );
                    // Falls through to the normal output merge and success edges.
                }

                // Keep the whole step result addressable by step id (backward
                // compatible) and merge its `data` at the root for short paths.
                $inputData[$currentStep->id] = $result;

                if (isset($result['data'])) {
                    $stepData = is_array($result['data']) ? $result['data'] : ['value' => $result['data']];
                    $inputData = array_merge($inputData, $stepData);
                }

                // Queue next steps via success connections
                $nextConns = $successConnections[$currentStepId] ?? collect();
                foreach ($nextConns as $conn) {
                    $targetId = $conn->target_step_id;
                    if (! isset($executed[$targetId]) && $steps->has($targetId)) {
                        if (! empty($conn->condition_expression)) {
                            $conditionMet = $this->evaluateCondition(
                                $conn->condition_expression,
                                $stepResults[$currentStepId] ?? []
                            );
                            if (! $conditionMet) {
                                $this->log('info', "Skipping step {$targetId} due to condition.");
                                continue;
                            }
                        }
                        $queue[] = $targetId;
                    }
                }
            }

            $this->completeExecution($hasErrors ? 'completed_with_errors' : 'completed');
        } catch (\Exception $e) {
            $this->log('error', 'Execution failed: ' . $e->getMessage());
            $this->completeExecution('failed', $e->getMessage());
        }
    }

    private function executeStep(Step $step, StepRunnerService $runnerService, array $inputData): array
    {
        $this->log('info', "Starting step: {$step->label} ({$step->step_type})", ['step_id' => $step->id]);

        $stepResult = ExecutionStepResult::updateOrCreate(
            [
                'execution_id' => $this->execution->id,
                'step_id' => $step->id,
            ],
            [
                'status' => 'running',
                'input_data' => $inputData,
                'started_at' => now(),
            ]
        );

        [$retryEnabled, $maxTries, $waitMs, $exponential] = $this->retryPolicy($step);
        $attempt = 0;
        $output = ['success' => false, 'error' => 'Step did not run.'];

        while (true) {
            $attempt++;

            try {
                $output = $runnerService->run($step->step_type, $inputData, $step->config ?? []);
            } catch (\Throwable $e) {
                $output = ['success' => false, 'error' => $e->getMessage()];
            }

            $success = (bool) ($output['success'] ?? false);

            if ($success || ! $retryEnabled || $attempt >= $maxTries) {
                break;
            }

            $delay = $exponential
                ? min(30000, $waitMs * (2 ** ($attempt - 1)))
                : $waitMs;

            $this->log(
                'warn',
                "Step {$step->label} failed (attempt {$attempt}/{$maxTries}); retrying in {$delay} ms.",
                ['step_id' => $step->id, 'output' => $output]
            );

            if ($delay > 0) {
                usleep($delay * 1000);
            }
        }

        $status = ($output['success'] ?? false) ? 'completed' : 'failed';
        $output['attempts'] = $attempt;

        $stepResult->update([
            'status' => $status,
            'output_data' => $output,
            'completed_at' => now(),
            'attempt_number' => $attempt,
            'error_message' => $status === 'failed' ? ($output['error'] ?? null) : null,
        ]);

        $this->log(
            $status === 'completed' ? 'info' : 'warn',
            "Step {$step->label} {$status} after {$attempt} attempt(s).",
            ['step_id' => $step->id, 'output' => $output]
        );

        return $output;
    }

    /**
     * Per-step retry policy, clamped to sane bounds (n8n's shape: 2-5 tries,
     * 0-5000 ms between attempts, fixed or exponential).
     *
     * @return array{0: bool, 1: int, 2: int, 3: bool}
     */
    private function retryPolicy(Step $step): array
    {
        $config = $step->config ?? [];

        $enabled = filter_var(
            $config['retry_on_fail'] ?? $config['retryOnFail'] ?? false,
            FILTER_VALIDATE_BOOLEAN,
            FILTER_NULL_ON_FAILURE
        ) ?? false;

        $maxTries = isset($config['max_tries']) || isset($config['maxTries'])
            ? (int) ($config['max_tries'] ?? $config['maxTries'])
            : 3;
        $maxTries = max(1, min(5, $maxTries));

        $waitMs = isset($config['wait_between_tries']) || isset($config['waitBetweenTries'])
            ? (int) ($config['wait_between_tries'] ?? $config['waitBetweenTries'])
            : 1000;
        $waitMs = max(0, min(5000, $waitMs));

        $exponential = ($config['backoff'] ?? 'fixed') === 'exponential';

        return [$enabled, $maxTries, $waitMs, $exponential];
    }

    private function evaluateCondition(array $condition, array $stepOutput): bool
    {
        if (empty($condition)) {
            return true;
        }

        $field = $condition['field'] ?? null;
        $operator = $condition['operator'] ?? 'equals';
        $value = $condition['value'] ?? null;

        if ($field === null) {
            return true;
        }

        $actualValue = data_get($stepOutput, $field);

        return match ($operator) {
            'equals', '==' => $actualValue == $value,
            'not_equals', '!=' => $actualValue != $value,
            'true' => $actualValue === true || $actualValue === 'true' || $actualValue === 1,
            'false' => $actualValue === false || $actualValue === 'false' || $actualValue === 0,
            default => $actualValue == $value,
        };
    }

    /**
     * stop (default) | continue | continue_error_output (no handler installed:
     * behaves like continue, as there is nowhere else to route the error).
     */
    private function onErrorMode(Step $step): string
    {
        $config = $step->config ?? [];
        $mode = (string) ($config['on_error'] ?? '');

        if ($mode === '') {
            $continue = filter_var(
                $config['continue_on_fail'] ?? false,
                FILTER_VALIDATE_BOOLEAN,
                FILTER_NULL_ON_FAILURE
            ) ?? false;

            return $continue ? 'continue' : 'stop';
        }

        return in_array($mode, ['stop', 'continue', 'continue_error_output'], true) ? $mode : 'stop';
    }

    private function log(string $level, string $message, array $data = []): void
    {
        try {
            // A savepoint keeps a logging failure from aborting the caller's
            // transaction (PostgreSQL poisons the whole transaction otherwise).
            DB::transaction(function () use ($level, $message, $data) {
                ExecutionLog::create([
                    'execution_id' => $this->execution->id,
                    'step_id' => $data['step_id'] ?? null,
                    'level' => $level,
                    'message' => $message,
                    'data' => $data,
                ]);
            });
        } catch (\Throwable $e) {
            Log::warning('Failed to write execution log: ' . $e->getMessage());
        }
    }

    private function completeExecution(string $status, ?string $errorMessage = null): void
    {
        $this->execution->update([
            'status' => $status,
            'completed_at' => now(),
            'duration_ms' => $this->execution->started_at
                ? (int) now()->diffInMilliseconds($this->execution->started_at, true)
                : null,
            'error_message' => $errorMessage,
        ]);

        $this->log('info', "Execution {$status}.");
    }
}
