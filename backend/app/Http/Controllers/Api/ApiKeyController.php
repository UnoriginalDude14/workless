<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApiKey;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Per-workspace keys for external callers.
 *
 * The plaintext is returned exactly once, at creation; the database only ever
 * sees its SHA-256. Listing a key never returns it, and revoking is a hard
 * delete — a key that no longer exists cannot be talked back into service.
 */
class ApiKeyController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        $keys = ApiKey::query()
            ->where('workspace_id', $workspace->id)
            ->orderByDesc('created_at')
            ->get(['id', 'name', 'last_used_at', 'expires_at', 'created_at']);

        return response()->json(['data' => $keys]);
    }

    public function store(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'expires_at' => ['nullable', 'date', 'after:now'],
        ]);

        $plaintext = ApiKey::generateToken();

        $key = ApiKey::create([
            'workspace_id' => $workspace->id,
            'name' => $validated['name'],
            'key_hash' => ApiKey::hashToken($plaintext),
            'expires_at' => $validated['expires_at'] ?? null,
        ]);

        return response()->json([
            'message' => 'API key created.',
            'data' => [
                'id' => $key->id,
                'name' => $key->name,
                // Only chance to read it: nothing stored can produce it again.
                'key' => $plaintext,
                'expires_at' => $key->expires_at,
                'created_at' => $key->created_at,
            ],
        ], 201);
    }

    public function destroy(Request $request, ApiKey $key): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        // Another workspace's key is not "forbidden": it does not exist here.
        if ($key->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        $key->delete();

        return response()->json(['message' => 'API key revoked.']);
    }
}
