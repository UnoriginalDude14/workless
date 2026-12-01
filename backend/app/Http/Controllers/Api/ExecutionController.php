<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\Workflow;
use App\Services\ExecutionReplay;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExecutionController extends Controller
{
    /**
     * Every execution of the workspace, newest first.
     */
    public function all(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        $query = Execution::query()
            ->whereHas('workflow', fn ($q) => $q->where('workspace_id', $workspace->id))
            ->with('workflow:id,name')
            ->latest();

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }

        if ($request->filled('workflow_id')) {
            $query->where('workflow_id', $request->integer('workflow_id'));
        }

        return response()->json($query->paginate($request->integer('per_page', 20)));
    }

    public function index(Request $request, Workflow $workflow): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        if ($workflow->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        $executions = $workflow->executions()
            ->with('workflowVersion')
            ->latest()
            ->paginate($request->per_page ?? 15);

        return response()->json($executions);
    }

    public function show(Request $request, Execution $execution): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        // Ensure the execution's workflow belongs to the user's workspace
        if ($execution->workflow->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        return response()->json(['data' => $this->snapshot($execution)]);
    }

    /**
     * Live view of one execution, as server-sent events.
     *
     * The detail page used to render the one snapshot it fetched on load, so a
     * run in progress never moved. The stream pushes a frame each time the
     * status, a step result or a log line changes, then closes as soon as the
     * execution reaches a terminal status. No extra infrastructure: it reads
     * the same tables the API already serves.
     */
    public function stream(Request $request, Execution $execution): StreamedResponse
    {
        $workspace = $request->attributes->get('workspace');

        if ($execution->workflow->workspace_id !== $workspace->id) {
            abort(404, 'Not found.');
        }

        $maxSeconds = 120;

        return response()->stream(function () use ($execution, $maxSeconds) {
            $openedAt = microtime(true);
            $lastFrame = null;
            $lastBeat = microtime(true);

            // Back-off hint for any EventSource-style client.
            echo "retry: 2000\n\n";

            while (true) {
                $payload = $this->snapshot($execution->refresh());

                $fingerprint = hash('sha256', (string) json_encode([
                    $payload['status'],
                    array_map(
                        fn (array $result) => [$result['step_id'], $result['status'], $result['pass'] ?? 1],
                        $payload['step_results']
                    ),
                    count($payload['logs']),
                ]));

                if ($fingerprint !== $lastFrame) {
                    echo "event: snapshot\n";
                    echo 'data: '.json_encode(['data' => $payload])."\n\n";
                    $lastFrame = $fingerprint;
                    $lastBeat = microtime(true);
                } elseif (microtime(true) - $lastBeat > 10) {
                    // Keeps a proxy from closing an idle stream.
                    echo ": ping\n\n";
                    $lastBeat = microtime(true);
                }

                $this->flushStream();

                if (in_array($payload['status'], ['completed', 'failed', 'cancelled', 'completed_with_errors'], true)) {
                    break;
                }

                if (microtime(true) - $openedAt > $maxSeconds || connection_aborted()) {
                    break;
                }

                usleep(500_000);
            }

            echo "event: end\ndata: {}\n\n";
            $this->flushStream();
        }, 200, [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'no-cache, no-transform',
            'X-Accel-Buffering' => 'no',
        ]);
    }

    /**
     * Run this execution again with the definition it used, not the current one.
     *
     * `retry` resumes the live graph from the failed step; `replay` proves the
     * old run again, byte for byte, even if the workflow was edited since.
     */
    public function replay(Request $request, Execution $execution): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        if ($execution->workflow->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        if (! in_array($execution->status, ['completed', 'completed_with_errors', 'failed', 'cancelled'], true)) {
            return response()->json([
                'message' => 'Only finished executions can be replayed.',
            ], 422);
        }

        try {
            $replayed = app(ExecutionReplay::class)->replay($execution);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'message' => 'Replay started.',
            'data' => $replayed,
            'replayed_from' => $execution->id,
        ], 201);
    }

    /**
     * Everything needed to prove what happened, in one file.
     *
     * The execution already cites the version it ran; this assembles that
     * definition, the inputs, every step result with its attempt count, and the
     * logs — the artefact you hand to someone who asks "show me what ran".
     * Nothing secret is included: integrations are never resolved here.
     */
    public function audit(Request $request, Execution $execution): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        if ($execution->workflow->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        $snapshot = $this->snapshot($execution);

        $payload = [
            'schema' => 'workless.execution.audit/v1',
            'generated_at' => now()->toIso8601String(),
            'workspace' => [
                'id' => $workspace->id,
                'name' => $workspace->name,
            ],
            'workflow' => [
                'id' => $execution->workflow->id,
                'name' => $execution->workflow->name,
                'status' => $execution->workflow->status,
            ],
            'version' => $execution->workflowVersion ? [
                'id' => $execution->workflowVersion->id,
                'version_number' => $execution->workflowVersion->version_number,
                'definition' => $execution->workflowVersion->definition,
            ] : null,
            'execution' => array_diff_key($snapshot, array_flip([
                'workflow', 'workflow_version', 'step_results', 'logs',
            ])),
            'step_results' => $snapshot['step_results'],
            'logs' => $snapshot['logs'],
        ];

        return response()->json($payload, 200, [
            'Content-Disposition' => 'attachment; filename="workless-execution-'.$execution->id.'.audit.json"',
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function snapshot(Execution $execution): array
    {
        $execution->load([
            'workflow',
            'workflowVersion',
            'executionStepResults' => fn ($q) => $q->with('step')->orderBy('started_at'),
            'executionLogs' => fn ($q) => $q->with('step')->orderBy('created_at'),
        ]);

        // Stable, friendly keys for the UI (relations serialise as snake_case
        // of the method name, which leaked Eloquent internals into the client).
        $data = $execution->toArray();
        $data['step_results'] = $execution->executionStepResults->toArray();
        $data['logs'] = $execution->executionLogs->toArray();
        unset($data['execution_step_results'], $data['execution_logs']);

        return $data;
    }

    private function flushStream(): void
    {
        if (ob_get_level() > 0) {
            ob_flush();
        }

        flush();
    }

    /**
     * Retry a finished execution. When a step failed, the new run resumes at
     * that step with the input it had, instead of replaying the whole workflow.
     */
    public function retry(Request $request, Execution $execution): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        if ($execution->workflow->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        if (! in_array($execution->status, ['completed', 'failed', 'completed_with_errors', 'cancelled'], true)) {
            return response()->json([
                'message' => 'Only finished executions can be retried.',
            ], 422);
        }

        $failed = $execution->executionStepResults()
            ->where('status', 'failed')
            ->orderByDesc('started_at')
            ->first();

        $input = $execution->input_data ?? [];

        if ($failed) {
            $input = array_merge($failed->input_data ?? [], [
                '_resume_from_step_id' => $failed->step_id,
            ]);
        }

        $input['_retry_of'] = $execution->id;

        $retry = Execution::create([
            'workflow_id' => $execution->workflow_id,
            'workflow_version_id' => $execution->workflow_version_id,
            'triggered_by' => 'manual',
            'status' => 'pending',
            'input_data' => $input,
        ]);

        DispatcherJob::dispatch($retry);

        return response()->json([
            'message' => $failed
                ? 'Retry queued from the failed step.'
                : 'Retry queued from the start.',
            'data' => $retry,
            'resumed_from_step_id' => $failed?->step_id,
        ], 201);
    }

    public function cancel(Request $request, Execution $execution): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        if ($execution->workflow->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        if (! in_array($execution->status, ['pending', 'running', 'paused'])) {
            return response()->json(['message' => 'Execution cannot be cancelled in its current state.'], 422);
        }

        $execution->update([
            'status' => 'cancelled',
            'completed_at' => now(),
        ]);

        return response()->json([
            'message' => 'Execution cancelled.',
            'data' => $execution->fresh(),
        ]);
    }
}
