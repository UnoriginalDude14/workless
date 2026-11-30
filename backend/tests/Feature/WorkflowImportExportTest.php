<?php

namespace Tests\Feature;

use App\Models\Step;
use App\Models\StepConnection;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WorkflowImportExportTest extends TestCase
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
            'name' => 'Round trip',
        ]);
    }

    public function test_an_exported_workflow_imports_back_with_its_edges(): void
    {
        $trigger = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'schedule',
            'label' => 'Nuit',
            'position_x' => 0,
            'position_y' => 0,
        ]);
        $work = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'transform',
            'label' => 'Calcul',
            'position_x' => 200,
            'position_y' => 0,
        ]);
        $handler = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'error_handler',
            'label' => 'Secours',
            'position_x' => 200,
            'position_y' => 120,
        ]);

        StepConnection::create([
            'workflow_id' => $this->workflow->id,
            'source_step_id' => $trigger->id,
            'target_step_id' => $work->id,
            'type' => 'success',
        ]);
        StepConnection::create([
            'workflow_id' => $this->workflow->id,
            'source_step_id' => $work->id,
            'target_step_id' => $handler->id,
            'type' => 'error',
        ]);

        $export = $this->getJson("/api/workflows/{$this->workflow->id}/export")->assertOk()->json('data');

        $this->assertCount(3, $export['steps']);
        $this->assertCount(2, $export['connections']);
        // The error branch must survive the trip, otherwise a re-imported
        // workflow silently loses its failure path.
        $this->assertSame(
            ['success', 'error'],
            array_column($export['connections'], 'type')
        );

        $imported = $this->postJson('/api/workflows/import', [
            'name' => 'Round trip (copie)',
            'description' => $export['description'],
            'steps' => $export['steps'],
            'connections' => $export['connections'],
        ])->assertCreated()->json('data');

        $this->assertCount(3, Step::where('workflow_id', $imported['id'])->get());
        $connections = StepConnection::where('workflow_id', $imported['id'])->get();
        $this->assertCount(2, $connections);
        $this->assertEqualsCanonicalizing(['success', 'error'], $connections->pluck('type')->all());
    }

    public function test_import_rejects_a_connection_pointing_outside_the_step_list(): void
    {
        $this->postJson('/api/workflows/import', [
            'name' => 'Broken',
            'steps' => [['step_type' => 'transform', 'label' => 'Seul']],
            'connections' => [['source_step_index' => 0, 'target_step_index' => 7]],
        ])->assertStatus(422);
    }
}
