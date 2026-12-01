<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The execution detail page used to render the single snapshot it fetched on
 * load, so a run in progress never moved. The stream is the fix; these tests
 * pin its contract: an SSE response, one snapshot, a clean close, and the same
 * workspace scoping as the JSON endpoint.
 */
class ExecutionStreamTest extends TestCase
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
            'status' => 'active',
        ]);
    }

    private function finishedExecution(string $status = 'completed'): Execution
    {
        return Execution::factory()->create([
            'workflow_id' => $this->workflow->id,
            'triggered_by' => 'manual',
            'status' => $status,
            'started_at' => now()->subSecond(),
            'completed_at' => now(),
        ]);
    }

    public function test_the_stream_sends_a_snapshot_and_closes_on_a_finished_execution(): void
    {
        $execution = $this->finishedExecution();

        $response = $this->get("/api/executions/{$execution->id}/stream", [
            'Accept' => 'text/event-stream',
        ]);

        $response->assertOk();
        $this->assertStringContainsString('text/event-stream', $response->headers->get('Content-Type'));
        $this->assertSame('no', $response->headers->get('X-Accel-Buffering'));

        $body = $response->streamedContent();

        $this->assertStringContainsString('retry: 2000', $body);
        $this->assertStringContainsString('event: snapshot', $body);
        $this->assertStringContainsString('"status":"completed"', $body);
        // The frame carries the same payload shape as GET /executions/{id}.
        $this->assertStringContainsString('"step_results"', $body);
        $this->assertStringContainsString('"logs"', $body);
        // And it ends instead of holding the worker forever.
        $this->assertStringContainsString('event: end', $body);
    }

    public function test_the_stream_of_another_workspace_is_not_found(): void
    {
        $other = Workflow::factory()->create([
            'workspace_id' => Workspace::factory()->create()->id,
            'status' => 'active',
        ]);

        $execution = Execution::factory()->create([
            'workflow_id' => $other->id,
            'triggered_by' => 'manual',
            'status' => 'completed',
        ]);

        $this->get("/api/executions/{$execution->id}/stream")->assertNotFound();
    }

    public function test_the_stream_requires_a_token(): void
    {
        $execution = $this->finishedExecution();

        // Drop the acting user for this one request.
        $this->app['auth']->forgetGuards();

        $this->get("/api/executions/{$execution->id}/stream")->assertUnauthorized();
    }
}
