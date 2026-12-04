<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\StepRunner\DatabaseQueryRunner;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Http\JsonResponse;

/**
 * The step types this instance can execute.
 *
 * The builder used to know the types by heart, in four hand-written maps. Until
 * the frontend is driven by a schema, this endpoint is the honest source: it
 * says what exists, which of those ship with Workless rather than being
 * registered in `config/workless.php`, and — when a runner implements
 * DescribesConfig — which fields its config holds.
 */
class StepTypeController extends Controller
{
    /** Widgets the panel knows how to render. */
    private const FIELD_TYPES = ['text', 'number', 'textarea', 'password', 'select'];

    public function index(StepRunnerService $runners): JsonResponse
    {
        $builtIn = $runners->builtInTypes();

        $types = array_map(fn (string $type) => [
            'type' => $type,
            'built_in' => in_array($type, $builtIn, true),
            'fields' => $this->normaliseFields($runners->describe($type)),
        ], $runners->types());

        return response()->json([
            'data' => array_values($types),
            'meta' => [
                'count' => count($types),
                'custom' => count(array_filter($types, fn (array $type) => ! $type['built_in'])),
                // The datasets `database_query` accepts, so the builder offers
                // them instead of keeping its own copy of the list.
                'datasets' => DatabaseQueryRunner::datasetNames(),
            ],
        ]);
    }

    /**
     * Keep the contract small: a malformed field is dropped rather than shipped
     * to a panel that would render an empty row.
     *
     * @param  list<mixed>  $fields
     * @return list<array<string, mixed>>
     */
    private function normaliseFields(array $fields): array
    {
        $normalised = [];

        foreach ($fields as $field) {
            if (! is_array($field) || ! isset($field['key']) || ! is_string($field['key']) || $field['key'] === '') {
                continue;
            }

            $type = is_string($field['type'] ?? null) ? $field['type'] : 'text';

            $entry = [
                'key' => $field['key'],
                'label' => is_string($field['label'] ?? null) && $field['label'] !== ''
                    ? $field['label']
                    : $field['key'],
                'type' => in_array($type, self::FIELD_TYPES, true) ? $type : 'text',
                'required' => (bool) ($field['required'] ?? false),
            ];

            foreach (['placeholder', 'help'] as $optional) {
                if (is_string($field[$optional] ?? null) && $field[$optional] !== '') {
                    $entry[$optional] = $field[$optional];
                }
            }

            if (isset($field['default']) && (is_scalar($field['default']) || is_null($field['default']))) {
                $entry['default'] = $field['default'];
            }

            if ($entry['type'] === 'select') {
                $options = is_array($field['options'] ?? null) ? array_values(array_filter(array_map(
                    fn ($option) => is_array($option) && isset($option['value'], $option['label'])
                        ? ['value' => (string) $option['value'], 'label' => (string) $option['label']]
                        : null,
                    $field['options']
                ))) : [];

                // A dropdown with nothing in it would look usable and accept
                // nothing: degrade to a text input instead.
                if ($options === []) {
                    $entry['type'] = 'text';
                } else {
                    $entry['options'] = $options;
                }
            }

            $normalised[] = $entry;
        }

        return $normalised;
    }
}
