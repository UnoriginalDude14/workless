<?php

namespace App\Console\Commands;

use App\Models\ApprovalRequest;
use App\Models\Execution;
use App\Models\ExecutionLog;
use App\Models\ExecutionStepResult;
use App\Models\Integration;
use App\Models\Schedule;
use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\WebhookTrigger;
use App\Models\Workflow;
use App\Models\WorkflowVersion;
use App\Models\Workspace;
use App\Services\WorkflowSnapshot;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Fills a fresh install with something to look at.
 *
 * `docker compose up` used to land on an empty dashboard: no workflows, no
 * runs, an analytics page full of zeroes. A visitor cannot judge a workflow
 * engine from an empty state.
 */
class SeedDemo extends Command
{
    protected $signature = 'workless:demo
                            {--fresh : Delete the demo workspace and rebuild it}
                            {--email=demo@workless.test : Login of the demo account}
                            {--password=demo-workless : Password of the demo account}';

    protected $description = 'Create a demo workspace with workflows and a week of run history.';

    private const SLUG = 'demo';

    public function handle(): int
    {
        $email = (string) $this->option('email');

        $existing = Workspace::where('slug', self::SLUG)->first();

        if ($existing && ! $this->option('fresh')) {
            $this->info('The demo workspace already exists (use --fresh to rebuild it).');

            return self::SUCCESS;
        }

        if ($existing) {
            // Only the demo workspace is touched; experiments are ordered so the
            // foreign keys go before their parents.
            Execution::whereHas('workflow', fn ($q) => $q->where('workspace_id', $existing->id))->delete();
            Workflow::where('workspace_id', $existing->id)->delete();
            User::where('email', $email)->delete();
            Team::where('workspace_id', $existing->id)->delete();
            $existing->delete();
        }

        DB::transaction(function () use ($email) {
            $user = User::create([
                'name' => 'Demo',
                'email' => $email,
                'password' => Hash::make((string) $this->option('password')),
                'email_verified_at' => now(),
            ]);

            $workspace = Workspace::create([
                'name' => 'Demo',
                'slug' => self::SLUG,
            ]);

            $team = Team::create([
                'workspace_id' => $workspace->id,
                'name' => 'Demo',
            ]);

            TeamMember::create([
                'team_id' => $team->id,
                'user_id' => $user->id,
                'role' => 'admin',
            ]);

            $this->seedWorkflows($workspace);
        });

        $this->newLine();
        $this->info('Demo workspace ready.');
        $this->line('  login    '.$email);
        $this->line('  password '.$this->option('password'));

        return self::SUCCESS;
    }

    private function seedWorkflows(Workspace $workspace): void
    {
        $triage = $this->workflow($workspace, 'Triage des demandes', 'active', [
            ['hook', 'webhook', 'Demande entrante', ['webhook_url' => 'https://example.com/inbox']],
            ['classify', 'ai', 'Classer la demande', [
                'provider' => 'openai',
                'prompt' => 'Classe cette demande: {{input.text}}',
            ]],
            ['warn', 'http_request', 'Prévenir l\'équipe', [
                'method' => 'POST',
                'url' => 'https://hooks.slack.com/services/DEMO/DEMO/DEMO',
            ]],
        ], [
            ['hook', 'classify', 'success'],
            ['classify', 'warn', 'success'],
        ]);

        $report = $this->workflow($workspace, 'Rapport du matin', 'active', [
            ['cron', 'schedule', 'Chaque matin', ['cron' => '0 7 * * *']],
            ['stats', 'database_query', 'Lire les exécutions', [
                'table' => 'executions',
                'columns' => 'id, status, created_at',
                'order_by' => 'created_at',
                'direction' => 'desc',
                'limit' => 10,
            ]],
            ['mail', 'email', 'Envoyer le rapport', [
                'to' => 'team@example.com',
                'subject' => 'Rapport du matin',
                'body' => 'Dernière exécution: {{stats.rows.0.status}} ({{stats.rows.0.created_at}})',
            ]],
        ], [
            ['cron', 'stats', 'success'],
            ['stats', 'mail', 'success'],
        ]);

        $approval = $this->workflow($workspace, 'Publication avec validation', 'active', [
            ['draft', 'ai', 'Rédiger le brouillon', ['provider' => 'openai', 'prompt' => 'Rédige: {{input.topic}}']],
            ['review', 'approval', 'Validation humaine', ['message' => 'Relire avant publication']],
            ['post', 'http_request', 'Publier', ['method' => 'POST', 'url' => 'https://example.com/publish']],
        ], [
            ['draft', 'review', 'success'],
            ['review', 'post', 'success'],
        ]);

        // The pages a visitor clicks first: schedules, integrations, and the
        // builder's webhook panel. Without these rows the demo shows an empty
        // page next to a graph that visibly has a trigger node in it.
        Schedule::create([
            'workflow_id' => $report->id,
            'name' => 'Rapport du matin',
            'description' => 'Chaque matin à 7 h.',
            'cron_expression' => '0 7 * * *',
            'timezone' => 'UTC',
            'is_active' => true,
        ]);

        WebhookTrigger::create([
            'workflow_id' => $triage->id,
            'step_id' => $triage->steps->firstWhere('step_type', 'webhook')?->id,
            'token' => 'demo-triage',
            // Generated at seed time, never committed: it signs demo deliveries.
            'secret' => Str::random(40),
            'is_active' => true,
        ]);

        Integration::create([
            'workspace_id' => $workspace->id,
            'type' => 'slack',
            'config_encrypted' => encrypt(json_encode([
                'webhook_url' => 'https://hooks.slack.com/services/DEMO/DEMO/DEMO',
            ])),
        ]);

        $this->seedHistory($triage, 14);
        $this->seedHistory($report, 5);
        $this->seedHistory($approval, 3);

        // One run waiting on a human, so the Approvals page has a decision in it.
        $paused = $this->execution($approval, 'webhook', 'paused', now()->subHours(3));
        $this->stepResult($paused, $approval->steps->firstWhere('label', 'Rédiger le brouillon'), 'completed', 1200);
        ApprovalRequest::create([
            'execution_id' => $paused->id,
            'step_id' => $approval->steps->firstWhere('label', 'Validation humaine')->id,
            'status' => 'pending',
            'message' => 'Relire avant publication',
            'input_snapshot' => ['draft' => 'Annonce de la version 0.2'],
        ]);
    }

    /**
     * @param  array<int, array{0: string, 1: string, 2: string, 3: array<string, mixed>}>  $steps
     * @param  array<int, array{0: string, 1: string, 2: string}>  $connections
     */
    private function workflow(Workspace $workspace, string $name, string $status, array $steps, array $connections): Workflow
    {
        $workflow = Workflow::create([
            'workspace_id' => $workspace->id,
            'name' => $name,
            'description' => 'Workflow de démonstration.',
            'status' => $status,
        ]);

        $created = [];

        foreach ($steps as $index => [$key, $type, $label, $config]) {
            $created[$key] = Step::create([
                'workflow_id' => $workflow->id,
                'step_type' => $type,
                'label' => $label,
                'config' => $config,
                'position_x' => 120 + $index * 260,
                'position_y' => 160,
            ]);
        }

        foreach ($connections as [$from, $to, $port]) {
            $workflow->stepConnections()->create([
                'source_step_id' => $created[$from]->id,
                'target_step_id' => $created[$to]->id,
                'source_port' => $port,
                'target_port' => 'input',
                'type' => $port === 'error' ? 'error' : 'success',
            ]);
        }

        return $workflow->fresh();
    }

    private function seedHistory(Workflow $workflow, int $runs): void
    {
        $steps = $workflow->steps()->orderBy('position_x')->get();
        $failAt = $steps->last();

        for ($i = 0; $i < $runs; $i++) {
            // Spread the runs across the whole week (analytics shows a 7-day
            // window): cramming them into one afternoon makes the chart lie.
            $step = $runs > 1 ? intdiv(6 * 24 * 60, $runs - 1) : 0;
            $startedAt = now()->subDays(6)->addMinutes($i * $step);
            // A believable mix: mostly green, a few red, one partial.
            $outcome = match ($i % 7) {
                3 => 'failed',
                6 => 'completed_with_errors',
                default => 'completed',
            };

            $execution = $this->execution($workflow, $i % 2 === 0 ? 'schedule' : 'manual', $outcome, $startedAt);

            foreach ($steps as $step) {
                $isFailure = $outcome !== 'completed' && $step->id === $failAt->id;

                $this->stepResult(
                    $execution,
                    $step,
                    $isFailure ? 'failed' : 'completed',
                    random_int(180, 900)
                );
            }

            $execution->update([
                'error_message' => $outcome === 'failed'
                    ? 'Step "'.$failAt->label.'" failed: HTTP 502'
                    : null,
            ]);
        }
    }

    /** @var array<int, int> workflow id => pinned version id */
    private array $versions = [];

    private function versionFor(Workflow $workflow): WorkflowVersion
    {
        return $this->versions[$workflow->id] ??= app(WorkflowSnapshot::class)->pin($workflow);
    }

    private function execution(Workflow $workflow, string $trigger, string $status, \DateTimeInterface $startedAt): Execution
    {
        $finished = ! in_array($status, ['pending', 'running', 'paused'], true);

        $execution = Execution::create([
            'workflow_id' => $workflow->id,
            // Without a pinned version the demo cannot be replayed, and the
            // "Rejeu à l'identique" button answers 422 on a run the visitor can
            // see. Each workflow is pinned once, not once per execution.
            'workflow_version_id' => $this->versionFor($workflow)->id,
            'triggered_by' => $trigger,
            'status' => $status,
            'input_data' => ['text' => 'Demande '.Str::upper(Str::random(4))],
            'started_at' => $startedAt,
            'completed_at' => $finished ? (clone $startedAt)->modify('+2 seconds') : null,
            'duration_ms' => $finished ? 2000 : null,
        ]);

        // `created_at` is not mass-assignable, and the analytics window is built
        // on it: without this every demo run lands on the same day.
        $execution->created_at = $startedAt;
        $execution->updated_at = $startedAt;
        $execution->save();

        return $execution;
    }

    private function stepResult(Execution $execution, ?Step $step, string $status, int $durationMs): void
    {
        if (! $step) {
            return;
        }

        ExecutionStepResult::create([
            'execution_id' => $execution->id,
            'step_id' => $step->id,
            'status' => $status,
            'input_data' => ['text' => 'sample'],
            'output_data' => $status === 'completed' ? ['success' => true] : null,
            'started_at' => $execution->started_at,
            'completed_at' => (clone $execution->started_at)->modify("+{$durationMs} milliseconds"),
            'attempt_number' => $status === 'failed' ? 3 : 1,
            'pass' => 1,
            'error_message' => $status === 'failed' ? 'HTTP 502 Bad Gateway' : null,
        ]);

        ExecutionLog::create([
            'execution_id' => $execution->id,
            'step_id' => $step->id,
            'level' => $status === 'failed' ? 'error' : 'info',
            'message' => ($status === 'failed' ? 'Step failed: ' : 'Completed step: ').$step->label,
        ]);
    }
}
