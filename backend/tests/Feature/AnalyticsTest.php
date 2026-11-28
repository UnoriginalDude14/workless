<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AnalyticsTest extends TestCase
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

    public function test_summary_counts_only_the_workspace_and_the_window(): void
    {
        $workspace = $this->workspace;
        $workflow = Workflow::factory()->create(['workspace_id' => $workspace->id, 'name' => 'Daily digest']);

        Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'status' => 'completed',
            'duration_ms' => 1000,
            'created_at' => Carbon::now()->subDays(1),
        ]);
        Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'status' => 'completed',
            'duration_ms' => 3000,
            'created_at' => Carbon::now()->subDays(2),
        ]);
        Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'status' => 'failed',
            'duration_ms' => 500,
            'created_at' => Carbon::now(),
        ]);
        // Outside the window.
        Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'status' => 'completed',
            'duration_ms' => 9999,
            'created_at' => Carbon::now()->subDays(40),
        ]);
        // Another workspace.
        $other = Workflow::factory()->create(['workspace_id' => Workspace::factory()->create()->id]);
        Execution::factory()->create([
            'workflow_id' => $other->id,
            'status' => 'completed',
            'duration_ms' => 1,
            'created_at' => Carbon::now(),
        ]);

        $response = $this->getJson('/api/analytics/summary?days=7')->assertOk();
        $data = $response->json('data');

        $this->assertSame(3, $data['totals']['executions']);
        $this->assertSame(2, $data['totals']['succeeded']);
        $this->assertSame(1, $data['totals']['failed']);
        $this->assertEquals(66.7, $data['totals']['success_rate']);
        $this->assertSame(1500, $data['totals']['avg_duration_ms']);
        $this->assertSame(1000, $data['totals']['median_duration_ms']);

        $this->assertCount(7, $data['daily']);
        $this->assertSame(Carbon::now()->subDays(6)->toDateString(), $data['daily'][0]['date']);
        $this->assertSame(1, $data['daily'][6]['failed']);
        $this->assertSame(2, array_sum(array_column($data['daily'], 'succeeded')));

        $this->assertSame('Daily digest', $data['workflows'][0]['name']);
        $this->assertSame(3, $data['workflows'][0]['executions']);
        $this->assertEquals(66.7, $data['workflows'][0]['success_rate']);
    }

    public function test_summary_is_empty_but_valid_without_data(): void
    {
        // No workflows, no executions: the dashboard must still render.
        $data = $this->getJson('/api/analytics/summary')->assertOk()->json('data');

        $this->assertSame(0, $data['totals']['executions']);
        $this->assertNull($data['totals']['success_rate']);
        $this->assertNull($data['totals']['avg_duration_ms']);
        $this->assertSame([], $data['workflows']);
        $this->assertCount(14, $data['daily']);
    }
}
