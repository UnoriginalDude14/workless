<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\WorkflowVersion;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * `Execution::workflow_version_id` must name the graph the dispatcher actually
 * ran. It used to name the last deployed version, so editing a deployed
 * workflow produced executions that cited a definition they never executed.
 */
class WorkflowSnapshotTest extends TestCase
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
            'name' => 'Snapshot',
            'status' => 'draft',
        ]);
    }

    private function addStep(string $label = 'Wait'): Step
    {
        return Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'delay',
            'label' => $label,
            'config' => ['delay_seconds' => 1],
        ]);
    }

    private function execute(): Execution
    {
        $id = $this->postJson("/api/workflows/{$this->workflow->id}/execute")
            ->assertStatus(201)
            ->json('data.id');

        return Execution::findOrFail($id);
    }

    public function test_an_execution_cites_a_version_whose_definition_is_the_graph_it_ran(): void
    {
        $this->addStep();

        $execution = $this->execute();

        $this->assertNotNull($execution->workflow_version_id);

        $version = WorkflowVersion::findOrFail($execution->workflow_version_id);
        $this->assertCount(1, $version->definition['steps']);
        $this->assertSame($this->workflow->steps()->first()->id, $version->definition['steps'][0]['id']);
    }

    public function test_a_graph_change_after_a_deploy_mints_a_new_snapshot(): void
    {
        $this->addStep('First');

        $this->postJson("/api/workflows/{$this->workflow->id}/deploy")->assertStatus(201);
        $this->assertSame(1, $this->workflow->versions()->count());

        // The workflow is deployed and then edited: the next run must cite a
        // definition that contains the new step.
        $this->addStep('Second');
        $execution = $this->execute();

        $this->assertSame(2, $this->workflow->versions()->count());

        $version = WorkflowVersion::findOrFail($execution->workflow_version_id);
        $this->assertSame(2, $version->version_number);
        $this->assertCount(2, $version->definition['steps']);
    }

    public function test_rerunning_an_unchanged_graph_does_not_mint_a_version(): void
    {
        $this->addStep();

        $this->execute();
        $this->execute();

        $this->assertSame(1, $this->workflow->versions()->count());
    }

    public function test_moving_a_node_does_not_mint_a_version(): void
    {
        $step = $this->addStep();
        $this->execute();

        $step->update(['position_x' => 900, 'position_y' => 640]);
        $this->execute();

        $this->assertSame(1, $this->workflow->versions()->count());
    }

    public function test_deploying_a_workflow_without_steps_is_rejected(): void
    {
        $this->postJson("/api/workflows/{$this->workflow->id}/deploy")
            ->assertStatus(422)
            ->assertJson(['message' => 'A workflow needs at least one step before it can be deployed.']);

        $this->assertSame(0, $this->workflow->versions()->count());
        $this->assertSame('draft', $this->workflow->fresh()->status);
    }

    public function test_executing_a_workflow_without_steps_is_rejected(): void
    {
        $this->postJson("/api/workflows/{$this->workflow->id}/execute")
            ->assertStatus(422)
            ->assertJson(['message' => 'This workflow has no steps to run.']);

        $this->assertSame(0, Execution::count());
    }

    public function test_deploying_twice_without_changes_keeps_one_version(): void
    {
        $this->addStep();

        $this->postJson("/api/workflows/{$this->workflow->id}/deploy")->assertStatus(201);
        $this->postJson("/api/workflows/{$this->workflow->id}/deploy")->assertStatus(201);

        $this->assertSame(1, $this->workflow->versions()->count());
    }
}
