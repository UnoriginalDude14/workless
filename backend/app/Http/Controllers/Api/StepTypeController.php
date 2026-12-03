<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Http\JsonResponse;

/**
 * The step types this instance can execute.
 *
 * The builder used to know the types by heart, in four hand-written maps. Until
 * the frontend is driven by a schema, this endpoint is the honest source: it
 * says what exists, and which of those ship with Workless rather than being
 * registered in `config/workless.php`.
 */
class StepTypeController extends Controller
{
    public function index(StepRunnerService $runners): JsonResponse
    {
        $builtIn = $runners->builtInTypes();

        $types = array_map(fn (string $type) => [
            'type' => $type,
            'built_in' => in_array($type, $builtIn, true),
        ], $runners->types());

        return response()->json([
            'data' => array_values($types),
            'meta' => [
                'count' => count($types),
                'custom' => count(array_filter($types, fn (array $type) => ! $type['built_in'])),
            ],
        ]);
    }
}
