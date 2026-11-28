<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Execution;
use App\Models\Workflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class AnalyticsController extends Controller
{
    /**
     * Execution statistics for the workspace over a rolling window.
     */
    public function summary(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');
        $days = max(1, min(90, $request->integer('days', 14)));
        $from = Carbon::now()->subDays($days - 1)->startOfDay();

        $base = fn () => Execution::query()
            ->whereHas('workflow', fn ($q) => $q->where('workspace_id', $workspace->id))
            ->where('executions.created_at', '>=', $from);

        $byStatus = $base()
            ->select('status', DB::raw('count(*) as total'))
            ->groupBy('status')
            ->pluck('total', 'status')
            ->map(fn ($count) => (int) $count)
            ->all();

        $total = array_sum($byStatus);
        $succeeded = ($byStatus['completed'] ?? 0);
        $failed = ($byStatus['failed'] ?? 0);
        $running = ($byStatus['running'] ?? 0) + ($byStatus['pending'] ?? 0);

        $finished = $succeeded + $failed + ($byStatus['completed_with_errors'] ?? 0) + ($byStatus['cancelled'] ?? 0);

        $durations = $base()->whereNotNull('duration_ms')->orderBy('duration_ms')->pluck('duration_ms')->all();

        $daily = $this->dailySeries($base, $from, $days);

        $workflows = Execution::query()
            ->join('workflows', 'workflows.id', '=', 'executions.workflow_id')
            ->where('workflows.workspace_id', $workspace->id)
            ->where('executions.created_at', '>=', $from)
            ->groupBy('workflows.id', 'workflows.name')
            ->selectRaw('workflows.id as id, workflows.name as name, count(*) as executions')
            ->selectRaw("sum(case when executions.status = 'completed' then 1 else 0 end) as succeeded")
            ->selectRaw('avg(executions.duration_ms) as avg_duration')
            ->orderByDesc('executions')
            ->limit(6)
            ->get()
            ->map(fn ($row) => [
                'id' => (int) $row->id,
                'name' => $row->name,
                'executions' => (int) $row->executions,
                'succeeded' => (int) $row->succeeded,
                'success_rate' => $row->executions > 0
                    ? round(((int) $row->succeeded / (int) $row->executions) * 100, 1)
                    : null,
                'avg_duration_ms' => $row->avg_duration !== null ? (int) round($row->avg_duration) : null,
            ])
            ->all();

        return response()->json([
            'data' => [
                'window_days' => $days,
                'totals' => [
                    'workflows' => Workflow::where('workspace_id', $workspace->id)->count(),
                    'active_workflows' => Workflow::where('workspace_id', $workspace->id)->where('status', 'active')->count(),
                    'executions' => $total,
                    'succeeded' => $succeeded,
                    'failed' => $failed,
                    'running' => $running,
                    'success_rate' => $finished > 0 ? round(($succeeded / $finished) * 100, 1) : null,
                    'avg_duration_ms' => $durations === [] ? null : (int) round(array_sum($durations) / count($durations)),
                    'median_duration_ms' => $durations === [] ? null : (int) round($this->median($durations)),
                ],
                'by_status' => $byStatus,
                'daily' => $daily,
                'workflows' => $workflows,
            ],
        ]);
    }

    /**
     * One row per day, zero-filled, so the chart never has holes.
     *
     * @return list<array{date: string, succeeded: int, failed: int, total: int}>
     */
    private function dailySeries(callable $base, Carbon $from, int $days): array
    {
        $dateExpression = DB::connection()->getDriverName() === 'sqlite'
            ? "strftime('%Y-%m-%d', executions.created_at)"
            : "to_char(executions.created_at, 'YYYY-MM-DD')";

        $rows = $base()
            ->selectRaw("$dateExpression as day, status, count(*) as total")
            ->groupBy('day', 'status')
            ->get();

        $counts = [];
        foreach ($rows as $row) {
            $counts[$row->day][$row->status] = (int) $row->total;
        }

        $series = [];
        for ($i = 0; $i < $days; $i++) {
            $day = $from->copy()->addDays($i)->toDateString();
            $succeeded = $counts[$day]['completed'] ?? 0;
            $failed = $counts[$day]['failed'] ?? 0;
            $series[] = [
                'date' => $day,
                'succeeded' => $succeeded,
                'failed' => $failed,
                'total' => array_sum($counts[$day] ?? []),
            ];
        }

        return $series;
    }

    /**
     * @param  list<int>  $sorted
     */
    private function median(array $sorted): float
    {
        $count = count($sorted);
        $middle = intdiv($count, 2);

        return $count % 2 === 0
            ? ($sorted[$middle - 1] + $sorted[$middle]) / 2
            : $sorted[$middle];
    }
}
