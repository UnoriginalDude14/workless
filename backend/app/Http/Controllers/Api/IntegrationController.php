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

        // A known type is validated against its schema; any other name is a
        // free-form named credential, the shape `http_request` resolves by
        // name. Rejecting unknown names would contradict that contract, so an
        // orphan is surfaced by `used_by_step_types: []` instead.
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
            $value = $config[$key] ?? null;

            // A non-scalar (array, object) used to reach trim() and turn the
            // 422 this method builds into a 500 "Array to string conversion".
            if (! is_scalar($value) || trim((string) $value) === '') {
                $errors['config.'.$key] = ['The '.$key.' field is required.'];
            }
        }

        foreach ($config as $key => $value) {
            if (! in_array($key, $schema['allowed'], true)) {
                $errors['config.'.$key] = ['The '.$key.' field is not a valid field for '.$type.'.'];

                continue;
            }

            if ($value !== null && ! is_scalar($value)) {
                $errors['config.'.$key] = ['The '.$key.' field must be a scalar value.'];
            }
        }

        return $errors;
    }
}
