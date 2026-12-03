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

/**
 * The HTML pack is the audit JSON for a human: one self-contained document you
 * can open, print and send. These tests hold the two things that make it worth
 * anything — it carries the real run, and it leaks nothing from another
 * workspace.
 */
class AuditHtmlTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_document_carries_the_run_and_needs_no_script(): void
    {
        [$workflow, $executionId] = $this->seedRun();

        $response = $this->get("/api/executions/{$executionId}/audit.html");

        $response->assertOk();
        $this->assertStringContainsString('text/html', (string) $response->headers->get('Content-Type'));

        $html = $response->getContent();

        $this->assertStringContainsString('Audited', $html, 'The workflow name should be in the document.');
        $this->assertStringContainsString('#'.$executionId, $html, 'The execution id should be in the document.');
        $this->assertStringContainsString('Wait', $html, 'The step label should be in the document.');
        $this->assertStringContainsString('workless.execution.audit/v1', $html, 'The schema version should be printed.');

        // Self-contained: a document that fetches something can be wrong later.
        $this->assertStringNotContainsString('<script', $html);
        $this->assertStringNotContainsString('<link', $html, 'No external stylesheet.');

        // Printable.
        $this->assertStringContainsString('@media print', $html);
    }

    public function test_the_document_hides_another_workspace_run(): void
    {
        [$workflow, $executionId] = $this->seedRun();

        $stranger = User::factory()->create();
        $otherWorkspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $otherWorkspace->id]);
        TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $stranger->id,
            'role' => 'admin',
        ]);

        Sanctum::actingAs($stranger);

        $this->get("/api/executions/{$executionId}/audit.html")->assertNotFound();
    }

    /**
     * @return array{0: Workflow, 1: int}
     */
    private function seedRun(): array
    {
        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $user->id,
            'role' => 'admin',
        ]);

        Sanctum::actingAs($user);

        $workflow = Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'name' => 'Audited',
            'status' => 'active',
        ]);

        Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => ['delay_seconds' => 0],
        ]);

        $executionId = (int) $this->postJson("/api/workflows/{$workflow->id}/execute")
            ->assertStatus(201)
            ->json('data.id');

        return [$workflow, $executionId];
    }
}
