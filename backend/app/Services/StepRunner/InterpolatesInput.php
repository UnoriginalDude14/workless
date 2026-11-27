<?php

namespace App\Services\StepRunner;

/**
 * Shared prompt/message templating for step runners.
 *
 * Replaces {{path.to.value}} with the matching value from the step input and
 * {{input}} with the whole input encoded as JSON.
 */
trait InterpolatesInput
{
    protected function interpolate(string $template, array $input): string
    {
        $encoded = json_encode($input, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $template = str_replace('{{input}}', $encoded ?: '{}', $template);

        return preg_replace_callback('/\{\{\s*([A-Za-z0-9_.\-]+)\s*\}\}/', function (array $matches) use ($input) {
            $value = data_get($input, $matches[1]);

            if (is_array($value) || is_object($value)) {
                $json = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

                return $json === false ? '' : $json;
            }

            if (is_bool($value)) {
                return $value ? 'true' : 'false';
            }

            return $value === null ? '' : (string) $value;
        }, $template);
    }
}
