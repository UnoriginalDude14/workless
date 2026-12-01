<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Integration;
use App\Services\Integrations\IntegrationResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class IntegrationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');

        $integrations = Integration::where('workspace_id', $workspace->id)->get();

        // Mask sensitive data — return integrations without the encrypted config
        $integrations->makeHidden(['config_encrypted']);

        // Hint which step types consume this credential, so an orphan type
        // (saved under a name no runner reads) is visible to the admin.
        $resolver = app(IntegrationResolver::class);
        $integrations->each(function (Integration $integration) use ($resolver): void {
            $integration->setAttribute('used_by_step_types', $resolver->stepTypesFor($integration->type));
        });

        return response()->json(['data' => $integrations]);
    }

    public function connect(Request $request, string $type): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');
        $resolver = app(IntegrationResolver::class);

        // A typo in the type must not read as "connected": only the schema'd
        // types and the documented free-form named credentials are accepted.
        if (! in_array($type, $resolver->knownTypes(), true)) {
            return response()->json([
                'message' => 'Validation failed.',
                'errors' => [
                    'type' => ['Unknown integration type "'.$type.'". Accepted: '.implode(', ', $resolver->knownTypes()).'.'],
                ],
            ], 422);
        }

        $config = $request->input('config', []);
        $errors = $this->validateConfig($config, $type, $resolver->schemaFor($type));

        if ($errors !== []) {
            return response()->json(['message' => 'Validation failed.', 'errors' => $errors], 422);
        }

        $integration = Integration::updateOrCreate(
            [
                'workspace_id' => $workspace->id,
                'type' => $type,
            ],
            [
                'config_encrypted' => encrypt(json_encode($config)),
            ]
        );

        $integration->makeHidden(['config_encrypted']);

        return response()->json([
            'message' => 'Integration connected.',
            'data' => $integration,
        ], 201);
    }

    /**
     * @param  array{required: list<string>, allowed: list<string>}|null  $schema
     * @return array<string, list<string>>
     */
    private function validateConfig(mixed $config, string $type, ?array $schema): array
    {
        if (! is_array($config)) {
            return ['config' => ['The config field must be an array.']];
        }

        if ($config === []) {
            return ['config' => ['The config field is required.']];
        }

        // Free-form named credential (e.g. `github` for an HTTP bearer token).
        if ($schema === null) {
            return [];
        }

        $errors = [];

        foreach ($schema['required'] as $key) {
            if (trim((string) ($config[$key] ?? '')) === '') {
                $errors['config.'.$key] = ['The '.$key.' field is required.'];
            }
        }

        foreach (array_keys($config) as $key) {
            if (! in_array($key, $schema['allowed'], true)) {
                $errors['config.'.$key] = ['The '.$key.' field is not a valid field for '.$type.'.'];
            }
        }

        return $errors;
    }
}
