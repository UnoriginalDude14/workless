<?php

namespace App\Console\Commands;

use App\Models\Execution;
use App\Models\Workflow;
use App\Models\Workspace;
use App\Services\ExecutionStarter;
use Illuminate\Console\Command;
use InvalidArgumentException;

/**
 * Runs a workflow from the terminal, the way you would from the dashboard.
 *
 * Exit code is the contract, not the text: 0 when the run completed, 1 when it
 * failed, 2 when the command could not start it (unknown workflow, bad input).
 * That is what makes it usable in CI.
 */
class RunCommand extends Command
{
    protected $signature = 'workless:run
        {workflow : Workflow id, or its exact name}
        {--workspace= : Workspace id or name, required when the name is ambiguous}
        {--input= : JSON payload, or @path/to/file.json}
        {--priority=high : Queue priority (high, default, low)}
        {--wait : Follow the run until it finishes}
        {--timeout=120 : Seconds to wait with --wait}
        {--json : Machine-readable output}';

    protected $description = 'Start a workflow execution and optionally wait for it.';

    public function handle(ExecutionStarter $starter): int
    {
        $workflow = $this->resolveWorkflow();

        if ($workflow === null) {
            return self::INVALID;
        }

        $input = $this->resolveInput();

        if ($input === null) {
            return self::INVALID;
        }

        try {
            $execution = $starter->start($workflow, $input, 'cli', $this->option('priority'));
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::INVALID;
        }

        // --json means the output is a JSON document and nothing else: a human
        // line before it makes `| jq .` fail, which is the whole point of the
        // flag in a pipeline.
        $json = (bool) $this->option('json');

        if (! $json) {
            $this->info("Execution #{$execution->id} started for workflow {$workflow->id} ({$workflow->name}).");
        }

        if (! $this->option('wait')) {
            if ($json) {
                $this->line(json_encode([
                    'execution_id' => $execution->id,
                    'status' => $execution->status,
                ]));
            }

            return self::SUCCESS;
        }

        $finished = $this->waitFor($execution->id);

        if ($finished === null) {
            $message = 'Timed out after '.$this->option('timeout').'s. The run continues in the queue.';

            if ($json) {
                $this->line(json_encode([
                    'execution_id' => $execution->id,
                    'status' => 'timeout',
                    'error' => $message,
                ]));
            } else {
                $this->error($message);
            }

            return self::INVALID;
        }

        $ok = $finished->status === 'completed';

        if ($json) {
            $this->line(json_encode([
                'execution_id' => $finished->id,
                'status' => $finished->status,
                'duration_ms' => $finished->duration_ms,
                'error' => $finished->error_message,
            ]));
        } else {
            $this->renderSteps($finished);

            if (! $ok) {
                $this->error("Run #{$finished->id} ended as {$finished->status}.");
                if ($finished->error_message) {
                    $this->line($finished->error_message);
                }
            }
        }

        return $ok ? self::SUCCESS : self::FAILURE;
    }

    private function resolveWorkflow(): ?Workflow
    {
        $key = (string) $this->argument('workflow');
        $workspaceKey = $this->option('workspace');

        $query = Workflow::query();

        if ($workspaceKey !== null) {
            $workspace = Workspace::query()
                ->where('id', is_numeric($workspaceKey) ? (int) $workspaceKey : 0)
                ->orWhere('name', $workspaceKey)
                ->first();

            if ($workspace === null) {
                $this->error("No workspace matches \"{$workspaceKey}\".");

                return null;
            }

            $query->where('workspace_id', $workspace->id);
        }

        if (is_numeric($key)) {
            $workflow = $query->where('id', (int) $key)->first();

            if ($workflow === null) {
                $this->error("No workflow with id {$key} in this workspace.");
            }

            return $workflow;
        }

        $matches = $query->where('name', $key)->get();

        if ($matches->isEmpty()) {
            $this->error("No workflow named \"{$key}\".");

            return null;
        }

        if ($matches->count() > 1) {
            $this->error("{$matches->count()} workflows are named \"{$key}\"; pass --workspace=.");

            return null;
        }

        return $matches->first();
    }

    private function resolveInput(): ?array
    {
        $raw = $this->option('input');

        if ($raw === null) {
            return [];
        }

        if (str_starts_with($raw, '@')) {
            $path = substr($raw, 1);

            if (! is_file($path)) {
                $this->error("Input file not found: {$path}");

                return null;
            }

            $raw = (string) file_get_contents($path);
        }

        $decoded = json_decode($raw, true);

        if (! is_array($decoded)) {
            $this->error('--input must be a JSON object.');

            return null;
        }

        return $decoded;
    }

    private function waitFor(int $executionId): ?Execution
    {
        $deadline = microtime(true) + (int) $this->option('timeout');
        $terminal = ['completed', 'completed_with_errors', 'failed', 'cancelled'];

        while (microtime(true) < $deadline) {
            $execution = Execution::find($executionId);

            if ($execution && in_array($execution->status, $terminal, true)) {
                return $execution;
            }

            usleep(250_000);
        }

        return null;
    }

    private function renderSteps(Execution $execution): void
    {
        $results = $execution->executionStepResults()->with('step')->get();

        $this->table(
            ['Step', 'Type', 'Status', 'Tries', 'ms', 'Error'],
            $results->map(fn ($result) => [
                $result->step?->label ?? "#{$result->step_id}",
                $result->step?->step_type ?? '-',
                $result->status,
                $result->attempt_number,
                $result->started_at && $result->completed_at
                    ? (string) $result->started_at->diffInMilliseconds($result->completed_at)
                    : '-',
                $result->error_message ? mb_substr($result->error_message, 0, 60) : '',
            ])->all()
        );
    }
}
