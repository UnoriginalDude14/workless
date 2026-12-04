<?php

namespace App\Http\Middleware;

use App\Models\ApiKey;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Accepts an API key or a Sanctum token on the same routes.
 *
 * A key belongs to a workspace, not to a person: it resolves the workspace
 * directly, so `$request->user()` stays null and the `role:admin` gate refuses
 * it. Minting or revoking a key is therefore a session action, never a key
 * action — a leaked key cannot mint its own replacement.
 */
class AuthenticateApiKey
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();

        if ($token !== null && str_starts_with($token, ApiKey::TOKEN_PREFIX)) {
            $key = ApiKey::query()
                ->with('workspace')
                ->where('key_hash', ApiKey::hashToken($token))
                ->first();

            if (! $key || ! $key->isUsable()) {
                return response()->json(['message' => 'Unauthenticated.'], 401);
            }

            // Touch without firing model events: this runs on every request.
            $key->forceFill(['last_used_at' => now()])->saveQuietly();

            $request->attributes->set('workspace', $key->workspace);
            $request->attributes->set('api_key', $key);
            $request->setUserResolver(fn () => null);

            return $next($request);
        }

        // A Sanctum token keeps working exactly as it did under `auth:sanctum`.
        $user = Auth::guard('sanctum')->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $request->setUserResolver(fn () => $user);

        return $next($request);
    }
}
