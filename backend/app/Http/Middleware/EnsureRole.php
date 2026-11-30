<?php

namespace App\Http\Middleware;

use App\Models\TeamMember;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Role gate for workspace actions.
 *
 * Every request already resolves its workspace in SetCurrentWorkspace; this
 * middleware answers the next question: is the caller allowed to do this in
 * that workspace? `team_members.role` is either `admin` or `member`.
 */
class EnsureRole
{
    public function handle(Request $request, Closure $next, string $role = 'member'): Response
    {
        $workspace = $request->attributes->get('workspace');
        $user = $request->user();

        if (! $workspace || ! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $membership = TeamMember::query()
            ->where('user_id', $user->id)
            ->whereHas('team', fn ($query) => $query->where('workspace_id', $workspace->id))
            ->first();

        // A user with no membership has no business knowing the workspace exists.
        if (! $membership) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        if ($role === 'admin' && $membership->role !== 'admin') {
            return response()->json([
                'message' => 'This action requires an admin.',
            ], 403);
        }

        return $next($request);
    }
}
