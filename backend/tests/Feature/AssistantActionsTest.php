<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use App\Services\Assistant\AssistantActions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The Assistant acts. What is tested is not that an agent asked nicely, but that
 * the request was parsed, scoped, executed and recorded — and that nothing
 * outside the workspace can be reached through it.
 */
class AssistantActionsTest extends TestCase
{
    use RefreshDatabase;

    private function useFakeAgent(): void
    {
        config([
            'workless.agent.enabled' => true,
            'workless.agent.binary' => PHP_BINARY.' '.base_path('tests/Fixtures/fake-agent.php'),
            'workless.assistant.enabled' => true,
            'workless.assistant.actions' => true,
        ]);
    }

    private function member(Workspace $workspace): User
    {
        $user = User::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);

        return $user;
    }

    private function workflow(Workspace $workspace, string $name = 'Rapport de nuit'): Workflow
    {
        $workflow = Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'name' => $name,
            'status' => 'active',
        ]);

        Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => [],
        ]);

        return $workflow;
    }

    public function test_an_action_block_is_executed_and_shown(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        $user = $this->member($workspace);
        Sanctum::actingAs($user);

        $workflow = $this->workflow($workspace);

        $response = $this->postJson('/api/assistant/messages', ['content' => 'Lance le rapport [emit:run]'])
            ->assertCreated();

        $messages = $response->json('data');
        $this->assertCount(3, $messages, 'question, answer, action');
        $this->assertSame('action', $messages[2]['role']);
        $this->assertTrue($messages[2]['data']['ok']);
        $this->assertSame('run_workflow', $messages[2]['data']['action']);
        $this->assertSame($workflow->id, $messages[2]['data']['workflow_id']);
        $this->assertNotNull($messages[2]['data']['execution_id']);

        // The real outcome, not the agent's claim.
        $execution = Execution::find($messages[2]['data']['execution_id']);
        $this->assertNotNull($execution);
        $this->assertSame('assistant', $execution->triggered_by);
        $this->assertSame($workflow->id, $execution->workflow_id);
    }

    public function test_the_action_block_is_not_shown_as_prose(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        Sanctum::actingAs($this->member($workspace));
        $this->workflow($workspace);

        $answer = $this->postJson('/api/assistant/messages', ['content' => 'go [emit:run]'])
            ->assertCreated()
            ->json('data.1.content');

        $this->assertStringContainsString('Je lance le workflow', $answer);
        $this->assertStringNotContainsString('workflow_id', $answer);
        $this->assertStringNotContainsString('```workless', $answer);
    }

    public function test_an_action_pointing_outside_the_workspace_is_refused(): void
    {
        $this->useFakeAgent();

        $mine = Workspace::factory()->create();
        $other = Workspace::factory()->create();
        $foreign = $this->workflow($other, 'Pas à moi');

        Sanctum::actingAs($this->member($mine));

        $action = json_encode(['action' => 'run_workflow', 'workflow_id' => $foreign->id]);

        $messages = $this->postJson('/api/assistant/messages', [
            'content' => 'lance celui-là [emit:action='.$action.']',
        ])->assertCreated()->json('data');

        $this->assertCount(3, $messages);
        $this->assertFalse($messages[2]['data']['ok']);
        $this->assertSame('not_found', $messages[2]['data']['error']);
        $this->assertSame(0, Execution::where('workflow_id', $foreign->id)->count());
    }

    public function test_an_unknown_action_is_refused_by_name(): void
    {
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        Sanctum::actingAs($this->member($workspace));

        $action = json_encode(['action' => 'drop_database']);

        $messages = $this->postJson('/api/assistant/messages', [
            'content' => 'fais ça [emit:action='.$action.']',
        ])->assertCreated()->json('data');

        $this->assertFalse($messages[2]['data']['ok']);
        $this->assertSame('unknown_action', $messages[2]['data']['error']);
        $this->assertStringContainsString('drop_database', $messages[2]['content']);
    }

    public function test_actions_can_be_turned_off(): void
    {
        $this->useFakeAgent();
        config(['workless.assistant.actions' => false]);

        $workspace = Workspace::factory()->create();
        Sanctum::actingAs($this->member($workspace));
        $workflow = $this->workflow($workspace);

        $messages = $this->postJson('/api/assistant/messages', ['content' => 'go [emit:run]'])
            ->assertCreated()
            ->json('data');

        $this->assertFalse($messages[2]['data']['ok']);
        $this->assertSame('actions_disabled', $messages[2]['data']['error']);
        $this->assertSame(0, Execution::where('workflow_id', $workflow->id)->count());
    }

    public function test_it_cancels_and_redeploys_through_the_same_contract(): void
    {
        $workspace = Workspace::factory()->create();
        $user = $this->member($workspace);
        $workflow = $this->workflow($workspace);

        $execution = Execution::create([
            'workflow_id' => $workflow->id,
            'triggered_by' => 'manual',
            'status' => 'running',
        ]);

        $actions = app(AssistantActions::class);

        $cancelled = $actions->execute(['action' => 'cancel_execution', 'execution_id' => $execution->id], $workspace, $user);
        $this->assertTrue($cancelled['ok']);
        $this->assertSame('cancelled', $execution->fresh()->status);

        $archived = $actions->execute(['action' => 'set_workflow_status', 'workflow_id' => $workflow->id, 'status' => 'archived'], $workspace, $user);
        $this->assertTrue($archived['ok']);
        $this->assertSame('archived', $workflow->fresh()->status);

        $bad = $actions->execute(['action' => 'set_workflow_status', 'workflow_id' => $workflow->id, 'status' => 'deleted'], $workspace, $user);
        $this->assertFalse($bad['ok']);
    }

    public function test_an_echoed_example_cannot_run_anything(): void
    {
        // The prompt itself contains an example block with workflow_id 0. A model
        // that parrots its instructions must not launch a run by accident.
        $this->useFakeAgent();

        $workspace = Workspace::factory()->create();
        Sanctum::actingAs($this->member($workspace));
        $workflow = $this->workflow($workspace);

        $messages = $this->postJson('/api/assistant/messages', ['content' => 'bonjour'])->assertCreated()->json('data');

        $this->assertSame(0, Execution::where('workflow_id', $workflow->id)->count());

        foreach ($messages as $message) {
            if ($message['role'] === 'action') {
                $this->assertFalse($message['data']['ok']);
                $this->assertSame(0, $message['data']['workflow_id']);
            }
        }
    }

    public function test_it_reads_both_the_fenced_block_and_the_action_line(): void
    {
        $actions = app(AssistantActions::class);

        $fenced = $actions->parse("Voilà.\n\n```workless\n{\"action\":\"run_workflow\",\"workflow_id\":7}\n```");
        $this->assertSame('run_workflow', $fenced['action']['action']);
        $this->assertSame(7, $fenced['action']['workflow_id']);
        $this->assertSame('Voilà.', $fenced['text']);

        $line = $actions->parse("Voilà.\nACTION: {\"action\":\"cancel_execution\",\"execution_id\":3}");
        $this->assertSame('cancel_execution', $line['action']['action']);
        $this->assertStringNotContainsString('ACTION:', $line['text']);
    }
}
