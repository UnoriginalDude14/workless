<?php

namespace App\Console\Commands;

use App\Models\AssistantMessage;
use App\Models\Execution;
use Illuminate\Console\Command;

class PurgeExecutions extends Command
{
    protected $signature = 'workless:purge-executions
                            {--days= : Override the configured retention (0 disables)}
                            {--dry-run : Report what would be deleted}';

    protected $description = 'Delete finished executions and old Assistant messages beyond the retention window.';

    private const TERMINAL_STATUSES = ['completed', 'failed', 'cancelled', 'completed_with_errors'];

    public function handle(): int
    {
        $days = $this->option('days') !== null
            ? (int) $this->option('days')
            : (int) config('workless.retention_days', 30);

        if ($days < 0) {
            $this->error('Retention must be 0 or more days.');

            return self::FAILURE;
        }

        if ($days === 0) {
            $this->info('Retention disabled (0 days): nothing purged.');

            return self::SUCCESS;
        }

        $cutoff = now()->subDays($days);

        $query = Execution::query()
            ->where('created_at', '<', $cutoff)
            ->whereIn('status', self::TERMINAL_STATUSES);

        // The Assistant conversation is stored too, and grows with every run of
        // questions: the same window applies, otherwise retention says 30 days
        // for runs and "forever" for what was said about them.
        $messages = AssistantMessage::query()->where('created_at', '<', $cutoff);

        $count = (clone $query)->count();
        $messageCount = (clone $messages)->count();

        if ($this->option('dry-run')) {
            $this->info("Would delete {$count} execution(s) and {$messageCount} assistant message(s) older than {$cutoff->toIso8601String()}.");

            return self::SUCCESS;
        }

        $query->delete();
        $messages->delete();

        $this->info("Deleted {$count} execution(s) and {$messageCount} assistant message(s) older than {$cutoff->toIso8601String()}.");

        return self::SUCCESS;
    }
}
