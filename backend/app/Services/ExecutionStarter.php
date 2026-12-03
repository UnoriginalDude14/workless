<?php

namespace App\Services;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\Workflow;
use InvalidArgumentException;

/**
 * Starts an execution and hands it to the queue.
 *
 * This was inline in the controller, and the CLI needs exactly the same three
 * steps (pin the graph, create the row, dispatch). Two copies of that sequence
 * would drift: one of them would eventually forget to pin the version.
 */
class ExecutionStarter
{
    public function __construct(private WorkflowSnapshot $snapshot) {}

    /**
     * @throws InvalidArgumentException when there is nothing to run
     */
    public function start(
        Workflow $workflow,
        array $input = [],
        string $triggeredBy = 'manual',
        string $priority = 'high',
    ): Execution {
        if ($workflow->steps()->count() === 0) {
            throw new InvalidArgumentException('This workflow has no steps to run.');
        }

        // Pin the graph that is about to run, not whatever was deployed last.
        $version = $this->snapshot->pin($workflow);

        $execution = Execution::create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version?->id,
            'triggered_by' => $triggeredBy,
            'status' => 'pending',
            'input_data' => $input,
        ]);

        DispatcherJob::dispatch($execution)->onQueue($priority);

        return $execution;
    }
}
