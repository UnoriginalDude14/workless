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

class TemplateTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $this->workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $this->workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);
    }

    public function test_templates_are_listed_without_their_steps(): void
    {
        $response = $this->getJson('/api/templates')->assertOk();

        $this->assertCount(3, $response->json('data'));
        $first = $response->json('data.0');
        $this->assertArrayHasKey('key', $first);
        $this->assertArrayHasKey('name', $first);
        $this->assertArrayHasKey('steps', $first);
        $this->assertArrayNotHasKey('config', $first);
    }

    public function test_a_template_can_be_instantiated_into_the_workspace(): void
    {
        $response = $this->postJson('/api/templates/slack-notify')->assertCreated();

        $workflowId = $response->json('data.id');
        $workflow = Workflow::findOrFail($workflowId);

        $this->assertSame($this->workspace->id, $workflow->workspace_id);
        $this->assertSame('draft', $workflow->status);
        $this->assertSame(2, Step::where('workflow_id', $workflowId)->count());
        $this->assertSame(1, StepConnection::where('workflow_id', $workflowId)->count());
        $this->assertSame(64, strlen($response->json('rev')));

        $detail = $this->getJson("/api/workflows/{$workflowId}")->assertOk();
        $this->assertSame($response->json('rev'), $detail->json('data.rev'));
    }

    public function test_the_ai_triage_template_wires_three_steps_in_order(): void
    {
        $response = $this->postJson('/api/templates/ai-triage')->assertCreated();

        $workflowId = $response->json('data.id');

        $this->assertSame(3, Step::where('workflow_id', $workflowId)->count());
        $this->assertSame(2, StepConnection::where('workflow_id', $workflowId)->count());

        $steps = Step::where('workflow_id', $workflowId)->orderBy('position_x')->get();
        $this->assertSame(['webhook', 'ai', 'discord_message'], $steps->pluck('step_type')->all());
    }

    public function test_an_unknown_template_returns_404(): void
    {
        $this->postJson('/api/templates/nope')->assertNotFound();
    }
}
