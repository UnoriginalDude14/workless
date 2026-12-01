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
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StepConnectionTest extends TestCase
{
    use RefreshDatabase;

    private Workflow $workflow;

    /** @var array<string, Step> */
    private array $steps = [];

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);

        $this->workflow = Workflow::factory()->create(['workspace_id' => $workspace->id]);

        foreach (['a', 'b', 'c'] as $name) {
            $this->steps[$name] = Step::factory()->create(['workflow_id' => $this->workflow->id, 'label' => $name]);
        }
    }

    public function test_a_chain_of_connections_is_accepted(): void
    {
        $this->connect('a', 'b')->assertCreated();
        $this->connect('b', 'c')->assertCreated();

        $this->assertSame(2, StepConnection::where('workflow_id', $this->workflow->id)->count());
    }

    public function test_a_connection_that_closes_a_cycle_is_refused(): void
    {
        $this->connect('a', 'b')->assertCreated();
        $this->connect('b', 'c')->assertCreated();

        $response = $this->connect('c', 'a')->assertStatus(422);
        $response->assertJson(['message' => 'This connection would create a cycle.']);

        $this->assertSame(2, StepConnection::where('workflow_id', $this->workflow->id)->count());
    }

    public function test_a_two_step_loop_is_refused(): void
    {
        $this->connect('a', 'b')->assertCreated();

        $this->connect('b', 'a')->assertStatus(422);
    }

    public function test_a_duplicate_connection_is_refused(): void
    {
        $this->connect('a', 'b')->assertCreated();

        $this->connect('a', 'b')->assertStatus(409);
        $this->assertSame(1, StepConnection::where('workflow_id', $this->workflow->id)->count());
    }

    public function test_the_error_branch_is_persisted(): void
    {
        $response = $this->postJson("/api/workflows/{$this->workflow->id}/step-connections", [
            'source_step_id' => $this->steps['a']->id,
            'target_step_id' => $this->steps['b']->id,
            'type' => 'error',
        ])->assertCreated();

        $this->assertSame('error', $response->json('data.type'));

        // Same pair on the other branch is a different edge, not a duplicate.
        $this->connect('a', 'b')->assertCreated();
        $this->assertSame(2, StepConnection::where('workflow_id', $this->workflow->id)->count());
    }

    private function connect(string $from, string $to): TestResponse
    {
        return $this->postJson("/api/workflows/{$this->workflow->id}/step-connections", [
            'source_step_id' => $this->steps[$from]->id,
            'target_step_id' => $this->steps[$to]->id,
        ]);
    }
}
