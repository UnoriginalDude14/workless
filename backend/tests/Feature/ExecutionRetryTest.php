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
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ExecutionRetryTest extends TestCase
{
    use RefreshDatabase;

    private Workflow $workflow;

    private Step $first;

    private Step $second;

    private Execution $execution;

    /** Flips the fake provider between down (500) and up (200). */
    private bool $providerUp = false;

    protected function setUp(): void
    {
        parent::setUp();

        Bus::fake();

        // Laravel's Http::fake() accumulates stubs, so register one callback
        // whose answer changes instead of faking twice.
        Http::fake(function () {
            return $this->providerUp
                ? Http::response(['choices' => [['message' => ['content' => 'ok']]]], 200)
                : Http::response(['error' => ['message' => 'down']], 500);
        });

        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);

        $this->workflow = Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'status' => 'active',
        ]);

        $this->first = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'transform',
            'label' => 'Normalise',
            'config' => ['operation' => 'upper', 'source_field' => 'name'],
        ]);

        $this->second = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'ai',
            'label' => 'Call provider',
            'config' => ['provider' => 'openai', 'prompt' => 'Hello {{name}}', 'api_key' => 'sk-test'],
        ]);

        StepConnection::create([
            'workflow_id' => $this->workflow->id,
            'source_step_id' => $this->first->id,
            'target_step_id' => $this->second->id,
            'type' => 'success',
        ]);

        $version = WorkflowVersion::factory()->create(['workflow_id' => $this->workflow->id]);

        $this->execution = Execution::factory()->create([
            'workflow_id' => $this->workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => 'pending',
            'input_data' => ['name' => 'ada'],
        ]);
    }

    private function failThenRun(): void
    {
        $this->providerUp = false;

        (new DispatcherJob($this->execution))->handle(new StepRunnerService());
        $this->execution->refresh();
    }

    public function test_retry_resumes_at_the_failed_step(): void
    {
        $this->failThenRun();
        $this->assertSame('failed', $this->execution->status);

        $response = $this->postJson("/api/executions/{$this->execution->id}/retry")->assertCreated();

        $this->assertSame($this->second->id, $response->json('resumed_from_step_id'));
        $retryId = $response->json('data.id');
        $this->assertNotSame($this->execution->id, $retryId);

        $this->providerUp = true;

        $retry = Execution::findOrFail($retryId);
        (new DispatcherJob($retry))->handle(new StepRunnerService());

        $this->assertSame('completed', $retry->fresh()->status, (string) ($retry->fresh()->error_message ?? 'no error'));

        // The first step is not replayed: only the failed step has a result.
        $this->assertSame(0, ExecutionStepResult::where('execution_id', $retry->id)->where('step_id', $this->first->id)->count());
        $this->assertSame(1, ExecutionStepResult::where('execution_id', $retry->id)->where('step_id', $this->second->id)->where('status', 'completed')->count());

        Bus::assertDispatched(DispatcherJob::class, fn (DispatcherJob $job) => $job->executionId === $retry->id);
    }

    public function test_retry_of_a_completed_run_replays_from_the_start(): void
    {
        $this->failThenRun();

        // Second attempt succeeds.
        $this->providerUp = true;
        $retry = Execution::create([
            'workflow_id' => $this->workflow->id,
            'workflow_version_id' => $this->execution->workflow_version_id,
            'triggered_by' => 'manual',
            'status' => 'pending',
            'input_data' => ['name' => 'ada'],
        ]);
        (new DispatcherJob($retry))->handle(new StepRunnerService());
        $this->assertSame('completed', $retry->fresh()->status, (string) ($retry->fresh()->error_message ?? 'no error'));

        $response = $this->postJson("/api/executions/{$retry->id}/retry")->assertCreated();

        $this->assertNull($response->json('resumed_from_step_id'));
        $this->assertSame($retry->id, Execution::findOrFail($response->json('data.id'))->input_data['_retry_of']);
    }

    public function test_the_detail_endpoint_exposes_step_results_and_logs(): void
    {
        $this->failThenRun();

        $response = $this->getJson("/api/executions/{$this->execution->id}")->assertOk();

        $response->assertJsonStructure([
            'data' => [
                'id',
                'status',
                'step_results' => [['step_id', 'status', 'attempt_number']],
                'logs',
                'workflow' => ['id', 'name'],
            ],
        ]);

        $this->assertArrayNotHasKey('execution_step_results', $response->json('data'));
        $stepIds = collect($response->json('data.step_results'))->pluck('step_id');
        $this->assertTrue($stepIds->contains($this->second->id));
    }

    public function test_the_global_execution_list_is_workspace_scoped_and_filterable(): void
    {
        $this->failThenRun();

        $otherWorkspace = Workspace::factory()->create();
        $otherWorkflow = Workflow::factory()->create(['workspace_id' => $otherWorkspace->id]);
        Execution::factory()->create(['workflow_id' => $otherWorkflow->id, 'status' => 'completed']);

        $list = $this->getJson('/api/executions')->assertOk();
        $this->assertSame(1, $list->json('total'));
        $this->assertSame($this->execution->id, $list->json('data.0.id'));

        $this->getJson('/api/executions?status=failed')->assertOk()->assertJson(['total' => 1]);
        $this->getJson('/api/executions?status=completed')->assertOk()->assertJson(['total' => 0]);
    }

    public function test_a_running_execution_cannot_be_retried(): void
    {
        $this->execution->update(['status' => 'running']);

        $this->postJson("/api/executions/{$this->execution->id}/retry")->assertStatus(422);
    }

    public function test_another_workspace_cannot_retry(): void
    {
        $this->failThenRun();

        $intruder = User::factory()->create();
        $otherWorkspace = Workspace::factory()->create();
        $otherTeam = Team::factory()->create(['workspace_id' => $otherWorkspace->id]);
        TeamMember::factory()->create([
            'team_id' => $otherTeam->id,
            'user_id' => $intruder->id,
            'role' => 'admin',
        ]);
        Sanctum::actingAs($intruder);

        $this->postJson("/api/executions/{$this->execution->id}/retry")->assertNotFound();
    }
}
