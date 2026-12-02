<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Step;
use App\Models\StepConnection;
use App\Models\Workflow;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class TemplateController extends Controller
{
    public function index(): JsonResponse
    {
        $templates = collect(config('templates', []))
            ->map(fn (array $template, string $key) => [
                'key' => $key,
                'name' => $template['name'],
                'description' => $template['description'] ?? '',
                'category' => $template['category'] ?? 'Général',
                'icon' => $template['icon'] ?? 'Workflow',
                'steps' => count($template['steps'] ?? []),
            ])
            ->values();

        return response()->json(['data' => $templates]);
    }

    public function instantiate(Request $request, string $key): JsonResponse
    {
        $template = config("templates.{$key}");

        if (! is_array($template)) {
            return response()->json(['message' => 'Unknown template.'], 404);
        }

        $workspace = $request->attributes->get('workspace');

        $validTypes = app(StepRunnerService::class)->validStepTypes();

        $workflow = DB::transaction(function () use ($template, $workspace, $key, $validTypes) {
            $workflow = Workflow::create([
                'workspace_id' => $workspace->id,
                'name' => $template['name'],
                'description' => $template['description'] ?? null,
                'status' => 'draft',
                'tags' => ['template', $template['name']],
                'max_concurrent' => null,
            ]);

            $stepIds = [];

            foreach ($template['steps'] ?? [] as $definition) {
                if (! in_array($definition['type'], $validTypes, true)) {
                    throw ValidationException::withMessages([
                        'template' => "Template '{$key}' step '".($definition['key'] ?? '?')."' uses unknown step type '{$definition['type']}'. Accepted: ".implode(', ', $validTypes),
                    ]);
                }

                $step = Step::create([
                    'workflow_id' => $workflow->id,
                    'step_type' => $definition['type'],
                    'label' => $definition['label'] ?? $definition['type'],
                    'config' => $definition['config'] ?? [],
                    'position_x' => $definition['x'] ?? 0,
                    'position_y' => $definition['y'] ?? 0,
                ]);

                $stepIds[$definition['key']] = $step->id;
            }

            foreach ($template['connections'] ?? [] as $connection) {
                if (! isset($stepIds[$connection['from']], $stepIds[$connection['to']])) {
                    continue;
                }

                StepConnection::create([
                    'workflow_id' => $workflow->id,
                    'source_step_id' => $stepIds[$connection['from']],
                    'target_step_id' => $stepIds[$connection['to']],
                    'type' => $connection['type'] ?? 'success',
                ]);
            }

            return $workflow;
        });

        return response()->json([
            'message' => 'Workflow created from template.',
            'data' => $workflow->fresh(),
            'rev' => $workflow->revision(),
        ], 201);
    }
}
