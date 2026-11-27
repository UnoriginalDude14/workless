<?php

namespace Tests\Feature;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\ExecutionStepResult;
use App\Models\Step;
use App\Models\Workflow;
use App\Models\WorkflowVersion;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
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

        (new DispatcherJob($execution))->handle(new StepRunnerService());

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

        (new DispatcherJob($execution))->handle(new StepRunnerService());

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

        (new DispatcherJob($execution))->handle(new StepRunnerService());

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

        (new DispatcherJob($execution))->handle(new StepRunnerService());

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
}
