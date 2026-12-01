<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The audit pack is the artefact you hand to someone who asks "show me what
 * ran"; the replay proves the same definition again after the workflow changed.
 */
class ExecutionAuditReplayTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    private Workflow $workflow;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $this->workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $this->workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);

        Sanctum::actingAs($user);

        $this->workflow = Workflow::factory()->create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Audited',
            'status' => 'active',
        ]);

        Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => ['delay_seconds' => 0],
        ]);
    }

    private function executeWorkflow(): Execution
    {
        $id = $this->postJson("/api/workflows/{$this->workflow->id}/execute")
            ->assertStatus(201)
            ->json('data.id');

        return Execution::findOrFail($id);
    }

    public function test_the_audit_pack_carries_the_definition_that_ran(): void
    {
        $execution = $this->executeWorkflow();

        $response = $this->getJson("/api/executions/{$execution->id}/audit")->assertOk();

        $pack = $response->json();

        $this->assertSame('workless.execution.audit/v1', $pack['schema']);
        $this->assertSame($this->workflow->id, $pack['workflow']['id']);
        $this->assertNotNull($pack['version']);
        $this->assertCount(1, $pack['version']['definition']['steps']);
        $this->assertCount(1, $pack['step_results']);
        $this->assertNotEmpty($pack['logs']);
        $this->assertSame($execution->id, $pack['execution']['id']);

        // Nothing secret: the integration payload never appears.
        $this->assertArrayNotHasKey('config_encrypted', $pack['workflow']);
        $this->assertStringNotContainsString('config_encrypted', $response->getContent());

        // It is offered as a file, not a page.
        $this->assertStringContainsString('attachment;', (string) $response->headers->get('Content-Disposition'));
    }

    public function test_the_audit_pack_is_workspace_scoped(): void
    {
        $other = Workflow::factory()->create([
            'workspace_id' => Workspace::factory()->create()->id,
            'status' => 'active',
        ]);

        Step::factory()->create([
            'workflow_id' => $other->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => ['delay_seconds' => 0],
        ]);

        $execution = Execution::factory()->create([
            'workflow_id' => $other->id,
            'triggered_by' => 'manual',
            'status' => 'completed',
        ]);

        $this->getJson("/api/executions/{$execution->id}/audit")->assertNotFound();
    }

    public function test_a_replay_runs_the_definition_of_the_source_not_the_current_graph(): void
    {
        $source = $this->executeWorkflow();

        // The workflow changes after the run: a second step is added.
        Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'delay',
            'label' => 'Added later',
            'config' => ['delay_seconds' => 0],
        ]);

        $response = $this->postJson("/api/executions/{$source->id}/replay")->assertStatus(201);
        $replayedId = $response->json('data.id');
        $this->assertSame($source->id, $response->json('replayed_from'));

        $replayed = Execution::findOrFail($replayedId);

        // It runs, and it runs on a copy of the old graph — one step, not two.
        $this->assertSame('completed', $replayed->fresh()->status);
        $this->assertNotSame($this->workflow->id, $replayed->workflow_id);
        $this->assertSame(1, $replayed->workflow->steps()->count());
        $this->assertSame(1, $replayed->executionStepResults()->count());
        $this->assertSame($source->id, $replayed->input_data['_replayed_from']);

        // The source graph is untouched by the replay.
        $this->assertSame(2, $this->workflow->steps()->count());
    }

    public function test_a_running_execution_cannot_be_replayed(): void
    {
        $execution = Execution::factory()->create([
            'workflow_id' => $this->workflow->id,
            'triggered_by' => 'manual',
            'status' => 'running',
        ]);

        $this->postJson("/api/executions/{$execution->id}/replay")
            ->assertStatus(422)
            ->assertJson(['message' => 'Only finished executions can be replayed.']);
    }

    public function test_an_execution_without_a_pinned_definition_is_refused(): void
    {
        $execution = Execution::factory()->create([
            'workflow_id' => $this->workflow->id,
            'workflow_version_id' => null,
            'triggered_by' => 'manual',
            'status' => 'failed',
        ]);

        $this->postJson("/api/executions/{$execution->id}/replay")
            ->assertStatus(422)
            ->assertJson(['message' => 'This execution has no pinned definition to replay.']);
    }
}
