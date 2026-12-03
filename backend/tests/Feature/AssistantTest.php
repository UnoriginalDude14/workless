<?php

namespace Tests\Feature;

use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The Assistant is a chat box only if it knows nothing. What is tested here is
 * that the workspace travels with the question, that the answer is kept, and
 * that one member's conversation is not another's.
 *
 * The agent is a fixture script that echoes its prompt, so a passing test also
 * proves the context (workflow names, run statuses) reached the agent.
 */
class AssistantTest extends TestCase
{
    use RefreshDatabase;

    private function useFakeAgent(): void
    {
        config([
            'workless.agent.enabled' => true,
            'workless.agent.binary' => PHP_BINARY.' '.base_path('tests/Fixtures/fake-agent.php'),
            'workless.assistant.enabled' => true,
        ]);
    }

    private function member(Workspace $workspace, array $attributes = []): User
    {
        $user = User::factory()->create($attributes);
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);

        return $user;
    }

    public function test_it_refuses_when_the_instance_has_it_disabled(): void
    {
        // Explicit, so a WORKLESS_AGENT_ENABLED in the environment of whoever
        // runs the suite cannot turn this test into a green lie.
        config(['workless.agent.enabled' => false, 'workless.assistant.enabled' => false]);

        $workspace = Workspace::factory()->create();
        $user = $this->member($workspace);
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/assistant/messages', ['content' => 'hello'])->assertStatus(503);

        $this->assertStringContainsString('WORKLESS_AGENT_ENABLED', $response->json('message'));
    }

    public function test_it_sends_the_workspace_context_and_keeps_the_answer(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create(['name' => 'Ops']);
        $user = $this->member($workspace);
        Sanctum::actingAs($user);

        Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'name' => 'Nightly report',
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/assistant/messages', [
            'content' => 'Pourquoi le rapport de nuit a échoué ?',
        ])->assertCreated();

        $question = $response->json('data.0');
        $answer = $response->json('data.1');

        $this->assertSame('user', $question['role']);
        $this->assertSame('assistant', $answer['role']);

        // The fixture echoes its prompt: the context really travelled.
        $this->assertStringContainsString('ANSWER:', $answer['content']);
        $this->assertStringContainsString('Nightly report', $answer['content']);
        $this->assertStringContainsString('Ops', $answer['content']);
        $this->assertSame('cli', $answer['transport']);
        $this->assertNull($answer['error']);
        $this->assertGreaterThanOrEqual(0, $answer['duration_ms']);
    }

    public function test_the_history_travels_with_the_next_question(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        $user = $this->member($workspace);
        Sanctum::actingAs($user);

        $this->postJson('/api/assistant/messages', ['content' => 'first question'])->assertCreated();

        $second = $this->postJson('/api/assistant/messages', ['content' => 'second question'])->assertCreated();

        $this->assertStringContainsString('first question', $second->json('data.1.content'));
        $this->assertStringContainsString('User: second question', $second->json('data.1.content'));
    }

    public function test_the_conversation_is_readable_and_clearable(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        $user = $this->member($workspace);
        Sanctum::actingAs($user);

        $this->postJson('/api/assistant/messages', ['content' => 'hello'])->assertCreated();

        // The fixture echoes the prompt, example block included — and the example
        // uses id 0, which is refused. So the thread is at least the question and
        // the answer; if the echo produced an action turn, it is a refused one.
        $this->getJson('/api/assistant/messages')
            ->assertOk()
            ->assertJsonPath('meta.enabled', true)
            ->assertJsonPath('data.0.content', 'hello');

        $this->deleteJson('/api/assistant/messages')->assertOk();

        $this->getJson('/api/assistant/messages')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_one_member_does_not_read_another_members_conversation(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        $first = $this->member($workspace);
        $second = $this->member($workspace);

        Sanctum::actingAs($first);
        $this->postJson('/api/assistant/messages', ['content' => 'private question'])->assertCreated();

        Sanctum::actingAs($second);
        $this->getJson('/api/assistant/messages')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_the_instance_can_point_the_assistant_at_an_http_agent(): void
    {
        // The container case: no binary, an endpoint instead. Nothing about the
        // Assistant changes — only where the agent is reached.
        config([
            'workless.agent.enabled' => true,
            'workless.agent.provider' => 'openai-compatible',
            'workless.agent.base_url' => 'http://agent.test/v1',
            'workless.assistant.enabled' => true,
        ]);

        Http::fake([
            'agent.test/*' => Http::response(['choices' => [['message' => ['content' => 'answer over http']]]]),
        ]);

        $workspace = Workspace::factory()->create(['name' => 'Ops']);
        $user = $this->member($workspace);
        Sanctum::actingAs($user);

        Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'name' => 'Nightly report',
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/assistant/messages', ['content' => 'where is it?'])->assertCreated();

        $this->assertSame('answer over http', $response->json('data.1.content'));
        $this->assertSame('http', $response->json('data.1.transport'));

        Http::assertSent(function ($request) {
            return $request->url() === 'http://agent.test/v1/chat/completions'
                && str_contains($request['messages'][0]['content'], 'Nightly report')
                && str_contains($request['messages'][0]['content'], 'Ops');
        });
    }

    public function test_an_empty_message_is_rejected(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        Sanctum::actingAs($this->member($workspace));

        $this->postJson('/api/assistant/messages', ['content' => ''])
            ->assertStatus(422)
            ->assertJsonValidationErrors('content');
    }
}
