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

class StepErrorRoutingTest extends TestCase
{
    use RefreshDatabase;

    private function makeExecution(array $aiConfig): array
    {
        Http::fake([
            'api.openai.com/*' => Http::response(['error' => ['message' => 'provider down']], 500),
        ]);

        $workflow = Workflow::factory()->create(['status' => 'active']);
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);

        $failing = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'ai',
            'label' => 'Call provider',
            'config' => array_merge([
                'provider' => 'openai',
                'prompt' => 'Hello',
                'api_key' => 'sk-test',
            ], $aiConfig),
        ]);

        $downstream = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'transform',
            'label' => 'After failure',
            'config' => ['operation' => 'upper', 'source_field' => 'name'],
        ]);

        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $failing->id,
            'target_step_id' => $downstream->id,
            'type' => 'success',
        ]);

        $execution = Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => 'pending',
            'input_data' => ['name' => 'ada'],
        ]);

        return [$execution, $failing, $downstream, $workflow];
    }

    public function test_the_default_stops_the_execution_on_failure(): void
    {
        [$execution] = $this->makeExecution([]);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        $this->assertSame('failed', $execution->fresh()->status);
    }

    public function test_continue_on_fail_keeps_going_and_marks_the_run(): void
    {
        [$execution, $failing, $downstream] = $this->makeExecution(['continue_on_fail' => true]);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        $this->assertSame('completed_with_errors', $execution->fresh()->status);

        $failedResult = ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $failing->id)->firstOrFail();
        $this->assertSame('failed', $failedResult->status);

        $nextResult = ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $downstream->id)->firstOrFail();
        $this->assertSame('completed', $nextResult->status);
        $this->assertStringContainsString('provider down', $nextResult->input_data['_error']['message'] ?? '');
        $this->assertSame($failing->id, $nextResult->input_data['_error']['step_id'] ?? null);
    }

    public function test_on_error_continue_is_an_alias_of_continue_on_fail(): void
    {
        [$execution] = $this->makeExecution(['on_error' => 'continue']);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        $this->assertSame('completed_with_errors', $execution->fresh()->status);
    }

    public function test_an_explicit_error_handler_routes_and_also_marks_the_run(): void
    {
        [$execution, $failing, , $workflow] = $this->makeExecution([]);

        $handler = Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'error_handler',
            'label' => 'Handle it',
            'config' => ['error_type' => 'any', 'fallback_action' => 'continue'],
        ]);

        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $failing->id,
            'target_step_id' => $handler->id,
            'type' => 'error',
        ]);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        $this->assertSame('completed_with_errors', $execution->fresh()->status);

        $handlerResult = ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $handler->id)->firstOrFail();
        $this->assertSame('completed', $handlerResult->status);
    }
}
