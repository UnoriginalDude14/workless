<?php

namespace App\Services;

use App\Models\Schedule;
use App\Models\Step;
use App\Models\Workflow;
use Cron\CronExpression;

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
            $row = Schedule::firstOrNew(['step_id' => $stepId]);

            // A cron no scheduler can parse must never arm a row that will not
            // fire. The step is still saved (the builder owns its form); the
            // schedule is paused here and *says why* — `last_error` is what the
            // Schedules page shows, and `workless:check-schedules` would only
            // have complained to the container logs (#122).
            if (! CronExpression::isValidExpression($cron)) {
                $row->fill([
                    'workflow_id' => $workflow->id,
                    'cron_expression' => $cron,
                    'is_active' => false,
                    'last_error' => 'The cron "'.$cron.'" in this step is not a valid five-field expression '
                        .'(minute, hour, day of month, month, day of week), so this schedule is paused.',
                ])->save();

                continue;
            }

            $row->workflow_id = $workflow->id;
            $row->cron_expression = $cron;
            $row->last_error = null; // a parseable cron clears the previous complaint

            // A new row starts armed. An existing one keeps whatever a human set
            // on the Schedules page: saving the workflow must not undo a pause
            // (#123) — that was `updateOrCreate(..., ['is_active' => true])`.
            if (! $row->exists) {
                $row->is_active = true;
            }

            $row->save();
        }
    }
}
