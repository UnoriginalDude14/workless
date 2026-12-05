<?php

namespace Tests\Feature;

use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * A message is not an INSERT: it holds a PHP worker for the length of an agent
 * run (25 s measured over the bridge, up to the agent timeout over the CLI), and
 * it used to share the `api-write` bucket sized for writes — sixty a minute,
 * which is sixty agents (#124).
 *
 * The instance is left disabled in these tests on purpose: the limiter answers
 * before the controller, which is the property being proved, and it means the
 * test never needs an agent.
 */
class AssistantRateLimitTest extends TestCase
{
    use RefreshDatabase;

    private function member(Workspace $workspace): User
    {
        $user = User::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $user->id,
            'role' => 'admin',
        ]);

        return $user;
    }

    public function test_a_message_has_its_own_budget_and_a_read_does_not_spend_it(): void
    {
        config([
            'workless.assistant.rate_limit' => 2,
            'workless.assistant.enabled' => false,
            'workless.agent.enabled' => false,
        ]);

        $workspace = Workspace::factory()->create();
        Sanctum::actingAs($this->member($workspace));

        // 503 is the controller's refusal; the point is that it is reached at
        // all for the first two, and that the third is stopped before it.
        $this->postJson('/api/assistant/messages', ['content' => 'un'])->assertStatus(503);
        $this->postJson('/api/assistant/messages', ['content' => 'deux'])->assertStatus(503);
        $this->postJson('/api/assistant/messages', ['content' => 'trois'])->assertStatus(429);

        $this->getJson('/api/assistant/messages')->assertOk();
    }

    public function test_the_budget_belongs_to_the_user_not_to_the_workspace(): void
    {
        config([
            'workless.assistant.rate_limit' => 1,
            'workless.assistant.enabled' => false,
            'workless.agent.enabled' => false,
        ]);

        $workspace = Workspace::factory()->create();
        $first = $this->member($workspace);
        $second = $this->member($workspace);

        Sanctum::actingAs($first);
        $this->postJson('/api/assistant/messages', ['content' => 'un'])->assertStatus(503);
        $this->postJson('/api/assistant/messages', ['content' => 'deux'])->assertStatus(429);

        // A colleague in the same workspace keeps their own minute.
        Sanctum::actingAs($second);
        $this->postJson('/api/assistant/messages', ['content' => 'bonjour'])->assertStatus(503);
    }
}
