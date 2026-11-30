<?php

namespace Tests\Feature;

use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\WebhookTrigger;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RoleAccessTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    private Workflow $workflow;

    private User $admin;

    private User $member;

    protected function setUp(): void
    {
        parent::setUp();

        $this->workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $this->workspace->id]);

        $this->admin = User::factory()->create();
        TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $this->admin->id,
            'role' => 'admin',
        ]);

        $this->member = User::factory()->create();
        TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $this->member->id,
            'role' => 'member',
        ]);

        $this->workflow = Workflow::factory()->create([
            'workspace_id' => $this->workspace->id,
            'status' => 'active',
        ]);
    }

    public function test_a_member_cannot_delete_a_workflow(): void
    {
        Sanctum::actingAs($this->member);

        $this->deleteJson("/api/workflows/{$this->workflow->id}")
            ->assertStatus(403)
            ->assertJson(['message' => 'This action requires an admin.']);

        $this->assertDatabaseHas('workflows', ['id' => $this->workflow->id]);
    }

    public function test_a_member_cannot_change_credentials_or_queue_state(): void
    {
        Sanctum::actingAs($this->member);

        $this->postJson('/api/integrations/slack/connect', ['config' => ['token' => 'x']])
            ->assertStatus(403);

        $this->postJson('/api/queue/failed/1/retry')->assertStatus(403);
        $this->deleteJson('/api/queue/failed/1')->assertStatus(403);
    }

    public function test_a_member_cannot_rotate_or_disable_a_webhook(): void
    {
        Sanctum::actingAs($this->member);

        $trigger = WebhookTrigger::create([
            'workflow_id' => $this->workflow->id,
            'token' => 'token-role-test',
            'is_active' => true,
        ]);

        $this->postJson("/api/webhooks/{$trigger->id}/regenerate")->assertStatus(403);
        $this->postJson("/api/webhooks/{$trigger->id}/toggle")->assertStatus(403);
        $this->deleteJson("/api/webhooks/{$trigger->id}")->assertStatus(403);
    }

    public function test_a_member_can_still_read_and_run_workflows(): void
    {
        Sanctum::actingAs($this->member);

        $this->getJson('/api/workflows')->assertOk();
        $this->getJson("/api/workflows/{$this->workflow->id}")->assertOk();

        Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => ['delay_seconds' => 1],
        ]);

        $this->postJson("/api/workflows/{$this->workflow->id}/execute")->assertCreated();
    }

    public function test_me_reports_the_role_in_the_active_workspace(): void
    {
        Sanctum::actingAs($this->member);
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.role', 'member');

        Sanctum::actingAs($this->admin);
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.role', 'admin');
    }

    public function test_an_admin_can_archive_a_workflow(): void
    {
        Sanctum::actingAs($this->admin);

        // DELETE is an archive, not a hard delete: the runs and their history
        // stay readable after a workflow is retired.
        $this->deleteJson("/api/workflows/{$this->workflow->id}")->assertOk();

        $this->assertSame('archived', $this->workflow->fresh()->status);
    }

    public function test_an_admin_can_connect_an_integration(): void
    {
        Sanctum::actingAs($this->admin);

        $this->postJson('/api/integrations/slack/connect', ['config' => ['webhook_url' => 'https://example.com']])
            ->assertCreated();
    }
}
