<?php

namespace App\Console\Commands;

use App\Models\Execution;
use Illuminate\Console\Command;

/**
 * What happened in a run, step by step. Reads the same rows the audit pack
 * exposes, without needing the web UI or a JSON parser.
 */
class LogsCommand extends Command
{
    protected $signature = 'workless:logs
        {execution : Execution id}
        {--json : Machine-readable output}';

    protected $description = 'Show the step results of an execution.';

    public function handle(): int
    {
        $execution = Execution::find($this->argument('execution'));

        if ($execution === null) {
            $this->error('No execution with id '.$this->argument('execution').'.');

            return self::INVALID;
        }

        $results = $execution->executionStepResults()->with('step')->get();

        // Both modes share it: `logs --json | jq` has no other way to notice
        // that the run failed.
        $exit = $execution->status === 'completed' ? self::SUCCESS : self::FAILURE;

        if ($this->option('json')) {
            $this->line(json_encode([
                'execution_id' => $execution->id,
                'workflow_id' => $execution->workflow_id,
                'status' => $execution->status,
                'error' => $execution->error_message,
                'steps' => $results->map(fn ($result) => [
                    'step_id' => $result->step_id,
                    'label' => $result->step?->label,
                    'type' => $result->step?->step_type,
                    'status' => $result->status,
                    'attempts' => $result->attempt_number,
                    'error' => $result->error_message,
                    'output' => $result->output_data,
                ])->all(),
            ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

            return $exit;
        }

        $this->line("Execution #{$execution->id} — {$execution->status}");

        if ($execution->error_message) {
            $this->line($execution->error_message);
        }

        $this->table(
            ['Step', 'Type', 'Status', 'Tries', 'Error'],
            $results->map(fn ($result) => [
                $result->step?->label ?? "#{$result->step_id}",
                $result->step?->step_type ?? '-',
                $result->status,
                $result->attempt_number,
                $result->error_message ? mb_substr($result->error_message, 0, 80) : '',
            ])->all()
        );

        return $exit;
    }
}
