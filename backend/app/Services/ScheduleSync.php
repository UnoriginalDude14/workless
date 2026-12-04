<?php

namespace App\Services;

use App\Models\Schedule;
use App\Models\Step;
use App\Models\Workflow;

/**
 * Keeps the `schedule` nodes of a workflow and the `schedules` rows in step.
 *
 * The node used to be decoration: its cron went into the step config and
 * `workless:check-schedules` read a `schedules` table nothing ever wrote, so a
 * workflow that said "every morning at 7" never ran. Every step write now
 * reconciles the two. A row carries its `step_id`, so a schedule created by
 * hand on the Schedules page is never touched here.
 */
final class ScheduleSync
{
    public static function forWorkflow(Workflow $workflow): void
    {
        $declared = $workflow->steps()
            ->where('step_type', 'schedule')
            ->get()
            ->mapWithKeys(fn (Step $step) => [
                $step->id => trim((string) (($step->config ?? [])['cron'] ?? '')),
            ])
            ->filter(fn (string $cron): bool => $cron !== '');

        // A node that stopped declaring a cron stops firing, but its row stays
        // listed on the Schedules page with its history: pause, never delete.
        Schedule::query()
            ->where('workflow_id', $workflow->id)
            ->whereNotNull('step_id')
            ->whereNotIn('step_id', $declared->keys()->all())
            ->update(['is_active' => false]);

        foreach ($declared as $stepId => $cron) {
            Schedule::updateOrCreate(
                ['step_id' => $stepId],
                [
                    'workflow_id' => $workflow->id,
                    'cron_expression' => $cron,
                    'is_active' => true,
                ],
            );
        }
    }
}
