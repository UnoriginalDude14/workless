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
 * Cancelling an execution used to change one column and nothing else: the job
 * already in flight never re-read the row, ran every remaining step, and wrote
 * its own verdict over `cancelled` at the end.
 */
class CancelledExecutionTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{0: Execution, 1: Step}
     */
    private function makeExecution(): array
    {
        // The guard is what refuses an unresolvable host; here the subject is
        // the queue, so the opt-in keeps the URL check out of the way.
        config(['workless.http.allow_private' => true]);

        $workflow = Workflow::factory()->create(['status' => 'active']);
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);

        $first = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'http_request',
            'label' => 'Ping the first service',
            'config' => ['method' => 'GET', 'url' => 'http://first.test/start'],
        ]);

        $second = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'http_request',
            'label' => 'Ping the second service',
            'config' => ['method' => 'GET', 'url' => 'http://second.test/after'],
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
            'input_data' => [],
        ]);

        return [$execution, $second];
    }

    public function test_a_cancel_stops_the_run_before_the_next_step(): void
    {
        [$execution, $second] = $this->makeExecution();

        // The cancel endpoint writes exactly these two columns, so doing it from
        // inside the first request is the honest simulation of a human pressing
        // the button while that step is in flight.
        Http::fake(function ($request) use ($execution) {
            if (str_contains($request->url(), 'first.test')) {
                $execution->update(['status' => 'cancelled', 'completed_at' => now()]);
            }

            return Http::response('ok', 200);
        });

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        Http::assertSent(fn ($request) => str_contains($request->url(), 'first.test'));
        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'second.test'));
        Http::assertSentCount(1);

        $this->assertSame('cancelled', $execution->fresh()->status);

        $this->assertFalse(
            ExecutionStepResult::where('execution_id', $execution->id)
                ->where('step_id', $second->id)
                ->exists(),
            'The step after the cancel must not have run at all.'
        );
    }

    public function test_a_run_cancelled_before_the_worker_takes_it_never_starts(): void
    {
        [$execution] = $this->makeExecution();

        $execution->update(['status' => 'cancelled', 'completed_at' => now()]);
        Http::fake();

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        Http::assertNothingSent();
        $this->assertSame('cancelled', $execution->fresh()->status);
    }
}
