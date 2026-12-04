<?php

namespace Tests\Feature;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\ExecutionStepResult;
use App\Models\Step;
use App\Models\StepConnection;
use App\Models\Workflow;
use App\Models\WorkflowVersion;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * The worker was started without `--timeout`, so Laravel's 60 s default killed
 * any step that legitimately runs longer: a `delay` of two minutes, an `agent`
 * run with its documented 120 s budget. The job then came back and replayed
 * the steps it had already done, because nothing recorded them.
 */
class QueueTimeoutTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Two steps, the first with a side effect the test can count: a replayed
     * step is a second HTTP request, not a second database row (the result row
     * is keyed by step and would hide the replay).
     *
     * @return array{0: Execution, 1: Step, 2: Step}
     */
    private function graph(): array
    {
        config(['workless.http.allow_private' => true]);

        $workflow = Workflow::factory()->create(['status' => 'active']);
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);

        $first = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'http_request',
            'label' => 'Charge the card',
            'config' => ['method' => 'POST', 'url' => 'http://billing.test/charge'],
        ]);

        $second = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'transform',
            'label' => 'After',
            'config' => ['operation' => 'upper', 'source_field' => 'name'],
        ]);

        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $first->id,
            'target_step_id' => $second->id,
            'type' => 'success',
        ]);

        $execution = Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => 'pending',
            'input_data' => ['name' => 'Ada'],
        ]);

        return [$execution, $first, $second];
    }

    public function test_the_job_outlives_the_longest_step_and_the_queue_waits_longer_than_the_job(): void
    {
        [$execution] = $this->graph();
        $job = new DispatcherJob($execution);

        // An agent step may spend its configured budget before the worker is
        // allowed to cut the job.
        $this->assertGreaterThanOrEqual(config('workless.agent.timeout'), $job->timeout);

        // A `delay` step holds the worker in-process; if the queue handed the
        // job out again before the timeout, the same run would execute twice.
        $this->assertGreaterThan($job->timeout, config('queue.connections.redis.retry_after'));
    }

    public function test_a_retried_job_does_not_run_a_completed_step_twice(): void
    {
        [$execution, $first, $second] = $this->graph();

        // What a job killed mid-run leaves behind: the first step done. Its
        // effect is not idempotent, so a replay would charge the card twice.
        ExecutionStepResult::create([
            'execution_id' => $execution->id,
            'step_id' => $first->id,
            'status' => 'completed',
            'output_data' => ['result' => 'charged'],
        ]);

        Http::fake();

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        Http::assertNothingSent();

        $this->assertSame(
            1,
            ExecutionStepResult::where('execution_id', $execution->id)->where('step_id', $second->id)->count(),
            'The run must still continue past the step it had already completed.'
        );
        $this->assertSame('completed', $execution->fresh()->status);
    }
}
