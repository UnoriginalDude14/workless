<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\WebhookDelivery;
use App\Models\WebhookTrigger;
use App\Services\WorkflowSnapshot;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class WebhookController extends Controller
{
    /**
     * Receive an incoming webhook trigger.
     *
     * POST /api/webhook/{token}
     * Public route – no auth required.
     *
     * Replays are rejected when the caller sends an `Idempotency-Key`
     * (or `X-Idempotency-Key`) header: the same key returns the execution
     * created the first time instead of starting a new one.
     */
    public function receive(Request $request, string $token): JsonResponse
    {
        $webhookTrigger = WebhookTrigger::where('token', $token)
            ->where('is_active', true)
            ->with('workflow')
            ->first();

        if (! $webhookTrigger || ! $webhookTrigger->workflow) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        if (! empty($webhookTrigger->secret) && ! $this->hasValidSignature($request, $webhookTrigger->secret)) {
            return response()->json(['message' => 'Invalid signature.'], 401);
        }

        $idempotencyKey = mb_substr(trim((string) (
            $request->header('Idempotency-Key') ?? $request->header('X-Idempotency-Key') ?? ''
        )), 0, 191);

        if ($idempotencyKey !== '') {
            $existing = WebhookDelivery::where('webhook_trigger_id', $webhookTrigger->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();

            if ($existing) {
                return $this->replayResponse($existing->execution_id);
            }
        }

        $workflow = $webhookTrigger->workflow;
        $version = app(WorkflowSnapshot::class)->pin($workflow);
        $inputData = $request->all();

        try {
            $execution = DB::transaction(function () use ($webhookTrigger, $workflow, $version, $inputData, $idempotencyKey) {
                $execution = Execution::create([
                    'workflow_id' => $workflow->id,
                    'workflow_version_id' => $version?->id,
                    'triggered_by' => 'webhook',
                    'status' => 'pending',
                    'input_data' => $inputData,
                ]);

                if ($idempotencyKey !== '') {
                    WebhookDelivery::create([
                        'webhook_trigger_id' => $webhookTrigger->id,
                        'idempotency_key' => $idempotencyKey,
                        'execution_id' => $execution->id,
                    ]);
                }

                return $execution;
            });
        } catch (QueryException $e) {
            // Concurrent delivery with the same key won the unique index.
            $existing = $idempotencyKey === '' ? null : WebhookDelivery::where('webhook_trigger_id', $webhookTrigger->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();

            if ($existing) {
                return $this->replayResponse($existing->execution_id);
            }

            throw $e;
        }

        $webhookTrigger->update(['last_called_at' => now()]);

        DispatcherJob::dispatch($execution);

        return response()->json([
            'status' => 'accepted',
            'execution_id' => $execution->id,
            'idempotent' => false,
        ], 200);
    }

    /**
     * X-Workless-Signature: sha256=<hash_hmac('sha256', raw body, secret)>
     */
    private function hasValidSignature(Request $request, string $secret): bool
    {
        $provided = trim((string) $request->header('X-Workless-Signature', ''));

        if ($provided === '') {
            return false;
        }

        $expected = 'sha256=' . hash_hmac('sha256', $request->getContent(), $secret);

        return hash_equals($expected, $provided);
    }

    private function replayResponse(?int $executionId): JsonResponse
    {
        return response()->json([
            'status' => 'duplicate',
            'execution_id' => $executionId,
            'idempotent' => true,
        ], 200);
    }
}
