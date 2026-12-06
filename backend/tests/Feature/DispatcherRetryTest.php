<?php

namespace Tests\Feature;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\ExecutionStepResult;
use App\Models\Step;
use App\Models\StepConnection;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\WorkflowVersion;
use App\Models\Workspace;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Queue\Worker;
use Illuminate\Queue\WorkerOptions;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DispatcherRetryTest extends TestCase
{
    use RefreshDatabase;

    private function executionWithAiStep(array $config): array
    {
        $workflow = Workflow::factory()->create(['status' => 'active']);
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);
        $step = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'ai',
            'label' => 'Call the model',
            'config' => array_merge([
                'provider' => 'openai',
                'prompt' => 'Hello',
                'api_key' => 'sk-test',
            ], $config),
        ]);

        $execution = Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => 'pending',
            'input_data' => [],
        ]);

        return [$execution, $step];
    }

    public function test_a_failing_step_is_retried_until_it_succeeds(): void
    {
        Http::fakeSequence('api.openai.com/*')
            ->push(['error' => ['message' => 'upstream 500']], 500)
            ->push(['error' => ['message' => 'upstream 500']], 500)
            ->push(['choices' => [['message' => ['content' => 'ok']]]], 200);

        [$execution, $step] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 3,
            'wait_between_tries' => 0,
        ]);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame('completed', $execution->fresh()->status);

        $result = ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $step->id)
            ->firstOrFail();

        $this->assertSame('completed', $result->status);
        $this->assertSame(3, $result->attempt_number);
        $this->assertSame('ok', $result->output_data['data']['response']);
        Http::assertSentCount(3);
    }

    public function test_retries_stop_at_max_tries_and_the_last_error_is_kept(): void
    {
        Http::fakeSequence('api.openai.com/*')
            ->push(['error' => ['message' => 'still down']], 503)
            ->push(['error' => ['message' => 'still down']], 503);

        [$execution, $step] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 2,
            'wait_between_tries' => 0,
        ]);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame('failed', $execution->fresh()->status);

        $result = ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $step->id)
            ->firstOrFail();

        $this->assertSame('failed', $result->status);
        $this->assertSame(2, $result->attempt_number);
        $this->assertSame(2, $result->output_data['attempts']);
        $this->assertStringContainsString('still down', (string) $result->error_message);
        Http::assertSentCount(2);
    }

    public function test_without_retry_on_fail_the_step_runs_once(): void
    {
        Http::fakeSequence('api.openai.com/*')
            ->push(['error' => ['message' => 'nope']], 500)
            ->push(['choices' => [['message' => ['content' => 'never used']]]], 200);

        [$execution, $step] = $this->executionWithAiStep(['max_tries' => 3]);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame('failed', $execution->fresh()->status);
        $this->assertSame(1, ExecutionStepResult::where('step_id', $step->id)->firstOrFail()->attempt_number);
        Http::assertSentCount(1);
    }

    public function test_retry_bounds_are_clamped(): void
    {
        Http::fakeSequence('api.openai.com/*')
            ->push(['error' => ['message' => 'down']], 500)
            ->push(['error' => ['message' => 'down']], 500)
            ->push(['error' => ['message' => 'down']], 500)
            ->push(['error' => ['message' => 'down']], 500)
            ->push(['error' => ['message' => 'down']], 500)
            ->push(['choices' => [['message' => ['content' => 'never']]]], 200);

        [$execution, $step] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 99,
            'wait_between_tries' => 0,
        ]);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame(5, ExecutionStepResult::where('step_id', $step->id)->firstOrFail()->attempt_number);
        Http::assertSentCount(5);
    }

    public function test_retry_policy_clamps_the_wait_and_reads_camel_case_keys(): void
    {
        [$execution, $step] = $this->executionWithAiStep([
            'retryOnFail' => 'true',
            'maxTries' => 9,
            'waitBetweenTries' => 99999,
            'backoff' => 'exponential',
        ]);

        $method = new \ReflectionMethod(DispatcherJob::class, 'retryPolicy');
        $method->setAccessible(true);

        [$enabled, $tries, $wait, $exponential] = $method->invoke(new DispatcherJob($execution), $step);

        $this->assertTrue($enabled);
        $this->assertSame(5, $tries);
        $this->assertSame(5000, $wait);
        $this->assertTrue($exponential);
    }

    public function test_a_delayed_retry_releases_the_job_instead_of_sleeping(): void
    {
        Http::fake(['api.openai.com/*' => Http::response(['error' => ['message' => 'down']], 500)]);

        [$execution, $step] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 2,
            'wait_between_tries' => 2000,
        ]);

        $job = new DispatcherJob($execution);
        $job->withFakeQueueInteractions();

        $started = microtime(true);
        $job->handle(new StepRunnerService);
        $elapsed = microtime(true) - $started;

        // Released (not slept): handle() returns immediately instead of pinning
        // the worker for the backoff window.
        $job->assertReleased(2);
        $this->assertLessThan(2.0, $elapsed, 'A delayed retry must not sleep in the worker.');

        $this->assertSame('running', $execution->fresh()->status);

        $result = ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $step->id)->firstOrFail();
        $this->assertSame(1, $result->attempt_number);

        Http::assertSentCount(1);
    }

    public function test_requeued_retries_resume_the_counter_and_fail_at_max_tries(): void
    {
        Http::fake(['api.openai.com/*' => Http::response(['error' => ['message' => 'down']], 500)]);

        [$execution, $step] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 3,
            'wait_between_tries' => 2000,
        ]);

        // Simulate the queue re-dispatching the job after each release.
        for ($expected = 1; $expected <= 3; $expected++) {
            $job = new DispatcherJob($execution);
            $job->withFakeQueueInteractions();
            $job->handle(new StepRunnerService);

            $result = ExecutionStepResult::where('execution_id', $execution->id)
                ->where('step_id', $step->id)->firstOrFail();

            if ($expected < 3) {
                $job->assertReleased(2);
                $this->assertSame('running', $execution->fresh()->status);
                $this->assertSame($expected, $result->attempt_number);
            } else {
                $job->assertNotReleased();
                $this->assertSame('failed', $execution->fresh()->status);
                $this->assertSame(3, $result->attempt_number);
                $this->assertSame(3, $result->output_data['attempts']);
            }
        }

        Http::assertSentCount(3);
    }

    public function test_a_requeued_retry_resumes_and_continues_downstream(): void
    {
        $providerUp = false;
        Http::fake(function () use (&$providerUp) {
            return $providerUp
                ? Http::response(['choices' => [['message' => ['content' => 'ok']]]], 200)
                : Http::response(['error' => ['message' => 'down']], 500);
        });

        $workflow = Workflow::factory()->create(['status' => 'active']);
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);

        $first = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'First',
            'config' => ['delay_seconds' => 0],
        ]);
        $second = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'ai',
            'label' => 'Flaky',
            'config' => [
                'provider' => 'openai',
                'prompt' => 'Hello',
                'api_key' => 'sk-test',
                'retry_on_fail' => true,
                'max_tries' => 2,
                'wait_between_tries' => 2000,
            ],
        ]);
        $third = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'Third',
            'config' => ['delay_seconds' => 0],
        ]);

        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $first->id,
            'target_step_id' => $second->id,
            'type' => 'success',
        ]);
        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $second->id,
            'target_step_id' => $third->id,
            'type' => 'success',
        ]);

        $execution = Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => 'pending',
            'input_data' => [],
        ]);

        // First run: `first` succeeds, `second` fails and yields for backoff.
        (new DispatcherJob($execution))->handle(new StepRunnerService);
        $this->assertSame('running', $execution->fresh()->status);

        // Second run: `second` succeeds on its retry; `third` must run after.
        $providerUp = true;
        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame('completed', $execution->fresh()->status);
        $this->assertSame(1, ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $third->id)->where('status', 'completed')->count());
    }

    public function test_a_delayed_retry_outlives_the_worker_tries_default(): void
    {
        config(['queue.default' => 'database']);

        $attempts = 0;
        Http::fake(function () use (&$attempts) {
            $attempts++;

            return $attempts >= 5
                ? Http::response(['choices' => [['message' => ['content' => 'ok']]]], 200)
                : Http::response(['error' => ['message' => 'down']], 500);
        });

        [$execution] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 5,
            'wait_between_tries' => 1000,
        ]);

        dispatch(new DispatcherJob($execution));

        $worker = new Worker(
            $this->app['queue'],
            $this->app['events'],
            $this->app[ExceptionHandler::class],
            fn () => false,
        );

        // Production runs `queue:work --tries=3`; a max_tries:5 step releases
        // four times before its fifth attempt succeeds, so the job's own budget
        // must outlive the worker default or Laravel kills it mid-retry.
        for ($i = 0; $i < 10 && $execution->fresh()->status !== 'completed'; $i++) {
            $this->travel(2)->seconds();
            $worker->runNextJob('database', 'default', new WorkerOptions(sleep: 0, maxTries: 3));
        }

        $this->assertSame('completed', $execution->fresh()->status);
        $this->assertSame(5, $attempts);
    }

    public function test_a_sync_delayed_retry_completes_instead_of_hanging(): void
    {
        // The repo's .env default is QUEUE_CONNECTION=sync: SyncJob::release()
        // is a no-op, so a delayed retry used to leave the run `running` for
        // ever with no worker to pick it up.
        Http::fakeSequence('api.openai.com/*')
            ->push(['error' => ['message' => 'down']], 500)
            ->push(['choices' => [['message' => ['content' => 'ok']]]], 200);

        [$execution, $step] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 2,
            'wait_between_tries' => 100,
        ]);

        dispatch_sync(new DispatcherJob($execution));

        $this->assertSame('completed', $execution->fresh()->status);
        $this->assertSame(2, ExecutionStepResult::where('step_id', $step->id)->firstOrFail()->attempt_number);
        Http::assertSentCount(2);
    }

    public function test_a_retry_of_a_finished_run_starts_from_the_first_step(): void
    {
        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);

        $workflow = Workflow::factory()->create(['workspace_id' => $workspace->id, 'status' => 'active']);
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);

        $first = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'First',
            'config' => ['delay_seconds' => 0],
        ]);
        $second = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'Second',
            'config' => ['delay_seconds' => 0],
        ]);
        $third = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'Third',
            'config' => ['delay_seconds' => 0],
        ]);

        foreach ([[$first, $second], [$second, $third]] as [$from, $to]) {
            StepConnection::create([
                'workflow_id' => $workflow->id,
                'source_step_id' => $from->id,
                'target_step_id' => $to->id,
                'type' => 'success',
            ]);
        }

        $source = Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => 'completed',
            'input_data' => ['hello' => 'world'],
        ]);

        $retryId = $this->postJson("/api/executions/{$source->id}/retry")
            ->assertStatus(201)
            ->json('data.id');

        $retry = Execution::findOrFail($retryId);

        // No failed step: the run starts from the beginning, and the resume
        // cursor is not smuggled into the payload it carries.
        $this->assertNull($retry->resume_step_id);
        $this->assertSame('world', $retry->input_data['hello']);
        $this->assertSame($source->id, $retry->input_data['_retry_of']);
        $this->assertArrayNotHasKey('_resume_from_step_id', $retry->input_data);

        (new DispatcherJob($retry))->handle(new StepRunnerService);

        $this->assertSame('completed', $retry->fresh()->status);
        $this->assertCount(3, ExecutionStepResult::where('execution_id', $retry->id)->get());
        $this->assertSame(1, ExecutionStepResult::where('execution_id', $retry->id)
            ->where('step_id', $first->id)->where('status', 'completed')->count());
    }

    public function test_the_job_budget_covers_every_steps_retries(): void
    {
        $workflow = Workflow::factory()->create(['status' => 'active']);

        for ($i = 0; $i < 8; $i++) {
            Step::factory()->create([
                'workflow_id' => $workflow->id,
                'step_type' => 'delay',
                'label' => "Step {$i}",
                'config' => ['delay_seconds' => 0, 'retry_on_fail' => true, 'max_tries' => 4],
            ]);
        }

        $execution = Execution::factory()->create(['workflow_id' => $workflow->id]);

        // 1 initial attempt + 8 steps x 3 releases. Waiting for a concurrency
        // slot is deliberately absent: it re-dispatches a fresh job instead of
        // spending this one's budget (#125).
        $this->assertSame(1 + (8 * 3), (new DispatcherJob($execution))->tries);
    }

    public function test_a_requeued_retry_does_not_inflate_the_pass_counter(): void
    {
        Http::fake(['api.openai.com/*' => Http::response(['error' => ['message' => 'down']], 500)]);

        [$execution, $step] = $this->executionWithAiStep([
            'retry_on_fail' => true,
            'max_tries' => 2,
            'wait_between_tries' => 2000,
        ]);

        // First run: attempt 1 fails and yields for the backoff window.
        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $result = ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $step->id)->firstOrFail();
        $this->assertSame(1, $result->pass);
        $this->assertSame(1, $result->attempt_number);

        // Second run: same pass, next attempt — a retry is not a new DAG pass.
        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $result->refresh();
        $this->assertSame(1, $result->pass);
        $this->assertSame(2, $result->attempt_number);
    }

    public function test_failed_marks_a_running_execution_failed(): void
    {
        [$execution] = $this->executionWithAiStep([]);

        $execution->update(['status' => 'running']);

        (new DispatcherJob($execution))->failed(new \RuntimeException('worker killed'));

        $failed = $execution->fresh();

        $this->assertSame('failed', $failed->status);
        $this->assertStringContainsString('worker killed', (string) $failed->error_message);
        $this->assertNotNull($failed->completed_at);
    }
}
