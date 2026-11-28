<?php

namespace App\Console\Commands;

use App\Models\Execution;
use Illuminate\Console\Command;

class PurgeExecutions extends Command
{
    protected $signature = 'workless:purge-executions
                            {--days= : Override the configured retention (0 disables)}
                            {--dry-run : Report what would be deleted}';

    protected $description = 'Delete finished executions (and their logs/step results) older than the retention window.';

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

        $count = (clone $query)->count();

        if ($this->option('dry-run')) {
            $this->info("Would delete {$count} execution(s) older than {$cutoff->toIso8601String()}.");

            return self::SUCCESS;
        }

        $query->delete();

        $this->info("Deleted {$count} execution(s) older than {$cutoff->toIso8601String()}.");

        return self::SUCCESS;
    }
}
