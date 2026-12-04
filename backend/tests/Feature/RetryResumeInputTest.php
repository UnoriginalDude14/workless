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
 * A delayed retry comes back to the step that failed. It used to come back with
 * the execution's trigger payload instead of the input the step had received:
 * an upstream `{{id}}` resolved to an empty string on the second attempt, and
 * the request went out on the wrong URL — or "succeeded" with the wrong data.
 */
class RetryResumeInputTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{0: Execution, 1: Step, 2: Step}
     */
    private function executionResumingAtTheSecondStep(array $recordedInput): array
    {
        config(['workless.http.allow_private' => true]);

        $workflow = Workflow::factory()->create(['status' => 'active']);
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);

        $first = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'http_request',
            'label' => 'Fetch the id',
            'config' => ['method' => 'GET', 'url' => 'http://source.test/id'],
        ]);

        $second = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'http_request',
            'label' => 'Post to the id',
            'config' => [
                'method' => 'POST',
                'url' => 'http://api.test/{{id}}',
                'body' => '{"id": "{{id}}"}',
                'retry_on_fail' => true,
                'wait_between_tries' => 0,
            ],
        ]);

        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $first->id,
            'target_step_id' => $second->id,
            'type' => 'success',
        ]);

        // The trigger payload says 999: if the retry rebuilds from it, the
        // request goes to the wrong place and the test says so.
        $execution = Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => 'running',
            // A resumed run already started: the factory's random `started_at`
            // lands in 1970 and makes `duration_ms` overflow an integer.
            'started_at' => now()->subSeconds(5),
            'input_data' => ['id' => '999'],
            'resume_step_id' => $second->id,
        ]);

        ExecutionStepResult::create([
            'execution_id' => $execution->id,
            'step_id' => $first->id,
            'status' => 'completed',
            'input_data' => ['id' => '999'],
            'output_data' => ['success' => true, 'data' => ['id' => '42']],
            'completed_at' => now(),
        ]);

        // What the failed attempt recorded: this is what the retry must reuse.
        ExecutionStepResult::create([
            'execution_id' => $execution->id,
            'step_id' => $second->id,
            'status' => 'failed',
            'input_data' => $recordedInput,
            'output_data' => ['success' => false, 'error' => 'HTTP 500'],
            'attempt_number' => 1,
            'completed_at' => now(),
        ]);

        return [$execution, $first, $second];
    }

    public function test_a_delayed_retry_keeps_the_input_the_step_had(): void
    {
        [$execution] = $this->executionResumingAtTheSecondStep(['id' => '42']);

        Http::fake(['api.test/*' => Http::response('ok', 200)]);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        // The retried step posted to the id it was given, not to the trigger's.
        Http::assertSent(function ($request) {
            return str_contains($request->url(), 'api.test/42');
        });

        Http::assertNotSent(fn ($request) => str_contains($request->url(), '999'));
        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'api.test/?'));

        // The upstream step is not replayed either.
        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'source.test'));

        $this->assertSame('completed', $execution->fresh()->status);

        // Guard against the trap that broke this test on Postgres: a run whose
        // `started_at` came from the factory's random date has a duration of
        // decades, which SQLite accepts and an integer column does not.
        $this->assertLessThan(60_000, (int) $execution->fresh()->duration_ms);
    }

    public function test_without_a_recorded_input_the_retry_rebuilds_from_the_upstream_outputs(): void
    {
        [$execution] = $this->executionResumingAtTheSecondStep([]);

        // No input row means the rebuild path: the upstream step's `data` (its
        // `id`) is what fills the placeholder.
        ExecutionStepResult::where('execution_id', $execution->id)
            ->where('status', 'failed')
            ->update(['input_data' => null]);

        Http::fake(['api.test/*' => Http::response('ok', 200)]);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        Http::assertSent(fn ($request) => str_contains($request->url(), 'api.test/42'));
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '999'));
    }
}
