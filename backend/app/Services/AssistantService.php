<?php

namespace App\Services;

use App\Models\AssistantMessage;
use App\Models\Execution;
use App\Models\User;
use App\Models\Workspace;
use App\Services\Agent\AgentClient;
use Illuminate\Support\Collection;

/**
 * The Assistant section: a human talking to the agent, with this workspace's
 * data in front of it.
 *
 * Two things make it different from a chat box wired to an API:
 * - the agent receives the workspace as context (workflows, recent runs, their
 *   errors), so "why did the nightly run fail" is answerable without pasting
 *   anything;
 * - the conversation is stored, so the next question knows the previous ones.
 *
 * What it cannot do yet is act: it reads. Saying so in the prompt is not
 * politeness — an agent that claims it cancelled a run when it only talked about
 * it is worse than one that answers "I cannot".
 */
class AssistantService
{
    /** How many previous messages travel with a new question. */
    private const HISTORY = 12;

    public function __construct(private AgentClient $client) {}

    public function enabled(): bool
    {
        return (bool) config('workless.assistant.enabled', false)
            && (bool) config('workless.agent.enabled', false);
    }

    /**
     * @return array{0: AssistantMessage, 1: AssistantMessage}
     */
    public function ask(Workspace $workspace, User $user, string $content): array
    {
        $question = AssistantMessage::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'role' => 'user',
            'content' => $content,
        ]);

        $history = AssistantMessage::query()
            ->where('workspace_id', $workspace->id)
            ->where('user_id', $user->id)
            ->where('id', '<', $question->id)
            ->latest('id')
            ->limit(self::HISTORY)
            ->get()
            ->reverse();

        $started = microtime(true);

        // The instance decides how the agent is reached: the binary where the
        // worker runs, or an HTTP endpoint (a container has no hermes binary).
        $result = $this->client->run($this->prompt($workspace, $history, $content), [
            'provider' => config('workless.agent.provider', 'hermes'),
            'base_url' => config('workless.agent.base_url'),
            'model' => config('workless.agent.model'),
            'timeout' => (int) config('workless.assistant.timeout', 180),
        ]);

        $answer = AssistantMessage::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'role' => 'assistant',
            'content' => $result['success']
                ? (string) $result['text']
                : 'The agent could not answer: '.($result['error'] ?? 'unknown error'),
            'transport' => $result['transport'] ?? null,
            'duration_ms' => (int) round((microtime(true) - $started) * 1000),
            'error' => $result['success'] ? null : ($result['error'] ?? null),
        ]);

        return [$question, $answer];
    }

    public function reset(Workspace $workspace, User $user): int
    {
        return AssistantMessage::query()
            ->where('workspace_id', $workspace->id)
            ->where('user_id', $user->id)
            ->delete();
    }

    /**
     * The prompt is built here rather than in the page: whatever the interface
     * becomes, the agent must receive the same facts.
     *
     * @param  Collection<int, AssistantMessage>  $history
     */
    public function prompt(Workspace $workspace, $history, string $content): string
    {
        $lines = [
            'You are Hermes, connected to a self-hosted Workless instance.',
            'Workless is a workflow engine: workflows are graphs of steps, executions are runs of a',
            'pinned version of that graph, and every step keeps its own result.',
            '',
            'How to answer:',
            '- Be direct and concrete. Use the ids below when you mention a workflow or an execution.',
            '- The data below is the truth; if it does not contain the answer, say so instead of guessing.',
            '- You are read-only here: you cannot run, edit or delete anything from this conversation.',
            '  When the user asks for a change, say what would have to be done and where.',
            '- Answer in the language the user writes in.',
            '',
            'Workspace: '.$workspace->name,
            $this->workflowsContext($workspace),
            $this->executionsContext($workspace),
        ];

        if ($history->isNotEmpty()) {
            $lines[] = '';
            $lines[] = 'Conversation so far:';

            foreach ($history as $message) {
                $lines[] = ($message->role === 'user' ? 'User: ' : 'You: ').$this->oneLine($message->content);
            }
        }

        $lines[] = '';
        $lines[] = 'User: '.$content;

        return implode("\n", $lines);
    }

    private function workflowsContext(Workspace $workspace): string
    {
        $workflows = $workspace->workflows()
            ->withCount('steps')
            ->orderBy('name')
            ->limit(25)
            ->get();

        if ($workflows->isEmpty()) {
            return "Workflows: none yet.\n";
        }

        $lines = ['Workflows (id, name, status, steps):'];

        foreach ($workflows as $workflow) {
            $lines[] = "- #{$workflow->id} {$workflow->name} — {$workflow->status}, {$workflow->steps_count} step(s)";
        }

        return implode("\n", $lines)."\n";
    }

    private function executionsContext(Workspace $workspace): string
    {
        // Workspace owns workflows, workflows own executions: the scope is the
        // subquery, not a relation that does not exist.
        $executions = Execution::query()
            ->whereIn('workflow_id', $workspace->workflows()->select('id'))
            ->with('workflow:id,name')
            ->latest('id')
            ->limit(5)
            ->get();

        if ($executions->isEmpty()) {
            return "Recent executions: none.\n";
        }

        $lines = ['Recent executions (id, workflow, status, error):'];

        foreach ($executions as $execution) {
            $error = $execution->error_message ? ' — '.$this->oneLine($execution->error_message, 120) : '';
            $lines[] = "- #{$execution->id} {$execution->workflow?->name} — {$execution->status}{$error}";
        }

        return implode("\n", $lines)."\n";
    }

    private function oneLine(string $value, int $limit = 200): string
    {
        $flat = preg_replace('/\s+/', ' ', trim($value)) ?? '';

        return mb_strlen($flat) > $limit ? mb_substr($flat, 0, $limit).'…' : $flat;
    }
}
