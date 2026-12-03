<?php

namespace Tests\Fixtures;

use App\Services\StepRunner\DescribesConfig;
use App\Services\StepRunner\StepRunnerInterface;

/**
 * A step type that ships with no UI, registered in the end-to-end suite through
 * `WORKLESS_STEPS`.
 *
 * It exists to prove the path a third-party runner takes: registered in config,
 * executable, accepted by the API, and visible in the builder as a generic node
 * with a JSON config editor.
 */
class EchoRunner implements DescribesConfig, StepRunnerInterface
{
    public function describe(): array
    {
        return [
            [
                'key' => 'prefix',
                'label' => 'Prefix',
                'type' => 'text',
                'placeholder' => 'hello ',
                'help' => 'Prepended to the input name.',
            ],
        ];
    }

    public function run(array $input, array $config): array
    {
        return [
            'success' => true,
            'output' => ($config['prefix'] ?? '').($input['name'] ?? ''),
        ];
    }
}
