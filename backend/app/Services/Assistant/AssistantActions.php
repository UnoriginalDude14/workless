<?php

namespace App\Services\Assistant;

use App\Models\Execution;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use App\Services\ExecutionStarter;
use InvalidArgumentException;
use Throwable;

/**
 * Making the Assistant act, without pretending the agent speaks a tool protocol.
 *
 * `hermes -z` returns text, not function calls, so the contract is written in
 * the text: the agent emits one structured block and Workless executes it. Three
 * properties make that safe enough to ship:
 *
 * - the block is parsed and validated here, not trusted: a fixed list of
 *   actions, a fixed shape, and every id resolved **inside the current
 *   workspace** (an id from another workspace is a refusal, not a guess);
 * - the action is executed server-side and its real outcome is stored — the
 *   conversation shows what happened, not what the agent claimed;
 * - the block is removed from the message the user reads, so the page never
 *   shows raw JSON as an answer.
 */
class AssistantActions
{
    /** Actions the agent may ask for. Anything else is refused by name. */
    public const ALLOWED = ['run_workflow', 'cancel_execution', 'set_workflow_status'];

    public function __construct(private ExecutionStarter $starter) {}

    /**
     * Split an answer into what the user reads and what should be executed.
     *
     * @return array{action: array<string, mixed>|null, text: string}
     */
    public function parse(string $answer): array
    {
        $pattern = '/```(?:workless|json)?\s*(\{[^`]*?"action"\s*:[^`]*?\})\s*```/s';

        if (preg_match($pattern, $answer, $match)) {
            $action = json_decode($match[1], true);

            if (is_array($action) && isset($action['action']) && is_string($action['action'])) {
                return [
                    'action' => $action,
                    'text' => trim(str_replace($match[0], '', $answer)),
                ];
            }
        }

        // Fallback for models that drop the fence: a single ACTION: line.
        if (preg_match('/^\s*ACTION:\s*(\{.+\})\s*$/mi', $answer, $match)) {
            $action = json_decode($match[1], true);

            if (is_array($action) && isset($action['action']) && is_string($action['action'])) {
                return [
                    'action' => $action,
                    'text' => trim(preg_replace('/^\s*ACTION:.*$/mi', '', $answer) ?? ''),
                ];
            }
        }

        return ['action' => null, 'text' => trim($answer)];
    }

    /**
     * @param  array<string, mixed>  $action
     * @return array{ok: bool, summary: string, data: array<string, mixed>}
     */
    public function execute(array $action, Workspace $workspace, User $user): array
    {
        $name = (string) $action['action'];

        if (! in_array($name, self::ALLOWED, true)) {
            return [
                'ok' => false,
                'summary' => "Action inconnue : {$name}.",
                'data' => ['action' => $name, 'ok' => false, 'error' => 'unknown_action'],
            ];
        }

        try {
            return match ($name) {
                'run_workflow' => $this->runWorkflow($action, $workspace),
                'cancel_execution' => $this->cancelExecution($action, $workspace),
                'set_workflow_status' => $this->setWorkflowStatus($action, $workspace),
            };
        } catch (Throwable $e) {
            return [
                'ok' => false,
                'summary' => 'L\'action a échoué : '.$e->getMessage(),
                'data' => ['action' => $name, 'ok' => false, 'error' => $e->getMessage()],
            ];
        }
    }

    /**
     * @param  array<string, mixed>  $action
     */
    private function runWorkflow(array $action, Workspace $workspace): array
    {
        $workflow = $this->workflow($action, $workspace);

        if ($workflow === null) {
            return $this->notFound('workflow', $action);
        }

        try {
            $execution = $this->starter->start($workflow, (array) ($action['input'] ?? []), 'assistant', 'high');
        } catch (InvalidArgumentException $e) {
            return [
                'ok' => false,
                'summary' => "Impossible de lancer « {$workflow->name} » : ".$e->getMessage(),
                'data' => ['action' => 'run_workflow', 'ok' => false, 'workflow_id' => $workflow->id, 'error' => $e->getMessage()],
            ];
        }

        return [
            'ok' => true,
            'summary' => "Exécution #{$execution->id} lancée pour « {$workflow->name} ».",
            'data' => [
                'action' => 'run_workflow',
                'ok' => true,
                'workflow_id' => $workflow->id,
                'workflow_name' => $workflow->name,
                'execution_id' => $execution->id,
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $action
     */
    private function cancelExecution(array $action, Workspace $workspace): array
    {
        $execution = $this->execution($action, $workspace);

        if ($execution === null) {
            return $this->notFound('execution', $action);
        }

        if (! in_array($execution->status, ['pending', 'running', 'paused'], true)) {
            return [
                'ok' => false,
                'summary' => "L'exécution #{$execution->id} est déjà {$execution->status}.",
                'data' => ['action' => 'cancel_execution', 'ok' => false, 'execution_id' => $execution->id],
            ];
        }

        $execution->update(['status' => 'cancelled', 'completed_at' => now()]);

        return [
            'ok' => true,
            'summary' => "Exécution #{$execution->id} annulée.",
            'data' => ['action' => 'cancel_execution', 'ok' => true, 'execution_id' => $execution->id],
        ];
    }

    /**
     * @param  array<string, mixed>  $action
     */
    private function setWorkflowStatus(array $action, Workspace $workspace): array
    {
        $workflow = $this->workflow($action, $workspace);
        $status = (string) ($action['status'] ?? '');

        if ($workflow === null) {
            return $this->notFound('workflow', $action);
        }

        if (! in_array($status, ['active', 'draft', 'archived'], true)) {
            return [
                'ok' => false,
                'summary' => "Statut invalide : « {$status} » (active, draft ou archived).",
                'data' => ['action' => 'set_workflow_status', 'ok' => false, 'workflow_id' => $workflow->id],
            ];
        }

        $workflow->update(['status' => $status]);

        return [
            'ok' => true,
            'summary' => "« {$workflow->name} » est maintenant {$status}.",
            'data' => [
                'action' => 'set_workflow_status',
                'ok' => true,
                'workflow_id' => $workflow->id,
                'workflow_name' => $workflow->name,
                'status' => $status,
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $action
     */
    private function workflow(array $action, Workspace $workspace): ?Workflow
    {
        $id = (int) ($action['workflow_id'] ?? 0);

        if ($id <= 0) {
            return null;
        }

        // Scoped: an id from another workspace is not found, never "close enough".
        return Workflow::query()->where('workspace_id', $workspace->id)->find($id);
    }

    /**
     * @param  array<string, mixed>  $action
     */
    private function execution(array $action, Workspace $workspace): ?Execution
    {
        $id = (int) ($action['execution_id'] ?? 0);

        if ($id <= 0) {
            return null;
        }

        return Execution::query()
            ->whereHas('workflow', fn ($query) => $query->where('workspace_id', $workspace->id))
            ->find($id);
    }

    /**
     * @param  array<string, mixed>  $action
     */
    private function notFound(string $what, array $action): array
    {
        $id = (int) ($action[$what.'_id'] ?? 0);

        return [
            'ok' => false,
            'summary' => "Aucun {$what} #{$id} dans ce workspace.",
            'data' => ['action' => (string) $action['action'], 'ok' => false, 'error' => 'not_found', $what.'_id' => $id],
        ];
    }
}
