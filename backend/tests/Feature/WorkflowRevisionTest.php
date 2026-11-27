<?php

namespace Tests\Feature;

use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WorkflowRevisionTest extends TestCase
{
    use RefreshDatabase;

    private Workflow $workflow;

    private Step $step;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);

        Sanctum::actingAs($user);

        $this->workflow = Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'name' => 'Original',
        ]);

        $this->step = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => ['delay_seconds' => 1],
        ]);
    }

    private function rev(): string
    {
        return $this->getJson("/api/workflows/{$this->workflow->id}")
            ->assertOk()
            ->json('data.rev');
    }

    public function test_the_detail_endpoint_exposes_a_stable_revision(): void
    {
        $first = $this->rev();
        $second = $this->rev();

        $this->assertIsString($first);
        $this->assertSame($first, $second);
        $this->assertSame(64, strlen($first));
    }

    public function test_a_stale_revision_is_rejected_with_409(): void
    {
        $rev = $this->rev();

        // Another tab renames the workflow.
        $this->putJson("/api/workflows/{$this->workflow->id}", ['name' => 'Renamed elsewhere'])
            ->assertOk();

        $conflict = $this->putJson("/api/workflows/{$this->workflow->id}", [
            'name' => 'My stale save',
            'rev' => $rev,
        ]);

        $conflict->assertStatus(409);
        $this->assertSame('Renamed elsewhere', $this->workflow->fresh()->name);
        $this->assertNotSame($rev, $conflict->json('rev'));
    }

    public function test_a_current_revision_is_accepted_and_a_new_one_is_returned(): void
    {
        $rev = $this->rev();

        $response = $this->putJson("/api/workflows/{$this->workflow->id}", [
            'name' => 'Renamed by me',
            'rev' => $rev,
        ]);

        $response->assertOk();
        $this->assertNotSame($rev, $response->json('rev'));
        $this->assertSame('Renamed by me', $this->workflow->fresh()->name);
    }

    public function test_writes_without_a_revision_stay_backward_compatible(): void
    {
        $this->putJson("/api/workflows/{$this->workflow->id}", ['name' => 'No rev'])->assertOk();
        $this->assertSame('No rev', $this->workflow->fresh()->name);
    }

    public function test_step_updates_are_guarded_and_return_the_next_revision(): void
    {
        $rev = $this->rev();

        $ok = $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$this->step->id}", [
            'label' => 'Wait longer',
            'rev' => $rev,
        ]);

        $ok->assertOk();
        $next = $ok->json('rev');
        $this->assertNotSame($rev, $next);

        // The previous rev is now stale.
        $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$this->step->id}", [
            'label' => 'Stale write',
            'rev' => $rev,
        ])->assertStatus(409);

        // The fresh rev chains to the next write.
        $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$this->step->id}", [
            'label' => 'Chained write',
            'rev' => $next,
        ])->assertOk();

        $this->assertSame('Chained write', $this->step->fresh()->label);
    }

    public function test_creating_and_deleting_a_step_changes_the_revision(): void
    {
        $rev = $this->rev();

        $created = $this->postJson("/api/workflows/{$this->workflow->id}/steps", [
            'step_type' => 'delay',
            'label' => 'New step',
            'rev' => $rev,
        ])->assertCreated();

        $afterCreate = $created->json('rev');
        $this->assertNotSame($rev, $afterCreate);

        $newId = $created->json('data.id');

        $deleted = $this->deleteJson("/api/workflows/{$this->workflow->id}/steps/{$newId}", [
            'rev' => $afterCreate,
        ])->assertOk();

        $this->assertNotSame($afterCreate, $deleted->json('rev'));
    }
}
