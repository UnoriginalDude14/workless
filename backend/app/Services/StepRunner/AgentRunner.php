<?php

namespace App\Services\StepRunner;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

/**
 * Runs an AI agent, not a completion.
 *
 * The `ai` step asks a model for text. This one hands a task to an agent that
 * has tools: it reads files, runs commands, browses. That difference is also the
 * reason it is off by default — a workflow that can start an agent can reach
 * anything the backend process can reach.
 *
 * Two transports, because the two real cases differ:
 *
 * - `cli`  : `hermes -z "<prompt>"` on the machine running the worker. The
 *            agent has its own tools and its own configuration; nothing is
 *            passed but the prompt. Needs the binary installed where the worker
 *            runs — not inside the default Docker image.
 * - `http` : an OpenAI-compatible endpoint (`hermes proxy`, or any other agent
 *            that speaks that dialect). Works from a container, and is the seam
 *            where a second and third agent will plug in.
 *
 * Security posture, deliberately narrow:
 * - the prompt is an argv entry, never a shell string;
 * - no flags are accepted from the step config beyond model and toolsets — a
 *   workflow cannot pass `--yolo` or `--accept-hooks`;
 * - the child process gets a minimal environment (PATH, HOME, Windows' essentials),
 *   so the workspace's API keys are not inherited by whatever the agent runs;
 * - a timeout kills the process.
 */
class AgentRunner implements DescribesConfig, StepRunnerInterface
{
    public function describe(): array
    {
        return [
            [
                'key' => 'provider',
                'label' => 'Provider',
                'type' => 'select',
                'options' => [
                    ['value' => 'hermes', 'label' => 'Hermes (CLI)'],
                    ['value' => 'openai-compatible', 'label' => 'OpenAI-compatible endpoint'],
                ],
            ],
            [
                'key' => 'prompt',
                'label' => 'Task',
                'type' => 'textarea',
                'required' => true,
                'placeholder' => 'Summarise today\'s failed runs and post them to Slack.',
            ],
            ['key' => 'transport', 'label' => 'Transport', 'type' => 'text', 'placeholder' => 'cli or http'],
            ['key' => 'base_url', 'label' => 'Base URL (http)', 'type' => 'text', 'placeholder' => 'http://127.0.0.1:8765/v1'],
            ['key' => 'model', 'label' => 'Model', 'type' => 'text', 'placeholder' => '(provider default)'],
            ['key' => 'toolsets', 'label' => 'Toolsets (cli)', 'type' => 'text', 'placeholder' => 'web,terminal'],
            ['key' => 'cwd', 'label' => 'Working directory', 'type' => 'text', 'placeholder' => '/srv/notes'],
            ['key' => 'timeout', 'label' => 'Timeout (seconds)', 'type' => 'number', 'placeholder' => '120'],
        ];
    }

    public function run(array $input, array $config): array
    {
        if (! config('workless.agent.enabled', false)) {
            return [
                'success' => false,
                'error' => 'The agent step is disabled on this instance. Set WORKLESS_AGENT_ENABLED=true to allow it: '
                    .'an agent runs commands and reads files on the worker machine.',
            ];
        }

        $prompt = trim((string) ($config['prompt'] ?? ''));

        if ($prompt === '') {
            return ['success' => false, 'error' => 'The agent step needs a prompt.'];
        }

        if (($config['provider'] ?? 'hermes') === 'openai-compatible') {
            return $this->overHttp($prompt, $config);
        }

        return $this->overCli($prompt, $config);
    }

    private function overCli(string $prompt, array $config): array
    {
        $timeout = max(1, (int) ($config['timeout'] ?? config('workless.agent.timeout', 120)));

        $argv = $this->binary();

        if ($argv === []) {
            return ['success' => false, 'error' => 'No agent binary is configured (workless.agent.binary).'];
        }

        $argv[] = '-z';
        $argv[] = $prompt;

        if (! empty($config['model'])) {
            array_push($argv, '-m', (string) $config['model']);
        }

        if (! empty($config['toolsets'])) {
            array_push($argv, '-t', (string) $config['toolsets']);
        }

        if (! empty($config['cwd'])) {
            array_push($argv, '--in', (string) $config['cwd']);
        }

        $process = new Process($argv, $config['cwd'] ?? base_path(), $this->environment());
        $process->setTimeout($timeout);

        try {
            $process->run();
        } catch (ProcessTimedOutException) {
            return [
                'success' => false,
                'error' => "The agent did not answer within {$timeout}s and was stopped.",
            ];
        }

        $stdout = trim($process->getOutput());
        $stderr = trim($process->getErrorOutput());

        if (! $process->isSuccessful()) {
            return [
                'success' => false,
                'error' => 'The agent exited with code '.$process->getExitCode().($stderr !== '' ? ': '.mb_substr($stderr, 0, 500) : '.'),
            ];
        }

        return [
            'success' => true,
            'text' => $stdout,
            'exit_code' => $process->getExitCode(),
            'stderr' => mb_substr($stderr, 0, 500),
            'transport' => 'cli',
        ];
    }

    private function overHttp(string $prompt, array $config): array
    {
        $base = rtrim((string) ($config['base_url'] ?? ''), '/');

        if ($base === '') {
            return ['success' => false, 'error' => 'The http transport needs a base_url.'];
        }

        // Step config first, then the instance setting: a workspace can point
        // at its own endpoint without redefining the step every time.
        $key = $config['api_key'] ?? config('workless.agent.api_key');

        $payload = [
            'model' => $config['model'] ?? config('workless.agent.model', 'hermes'),
            'messages' => [['role' => 'user', 'content' => $prompt]],
        ];

        try {
            $response = Http::withToken((string) $key)
                ->timeout((int) ($config['timeout'] ?? config('workless.agent.timeout', 120)))
                ->acceptJson()
                ->post($base.'/chat/completions', $payload);
        } catch (ConnectionException $e) {
            return ['success' => false, 'error' => 'Could not reach the agent endpoint: '.$e->getMessage()];
        }

        if (! $response->successful()) {
            return [
                'success' => false,
                'error' => "The agent endpoint answered HTTP {$response->status()}: ".mb_substr($response->body(), 0, 400),
            ];
        }

        $text = $response->json('choices.0.message.content');

        if (! is_string($text)) {
            return ['success' => false, 'error' => 'The agent endpoint returned no message content.'];
        }

        return [
            'success' => true,
            'text' => $text,
            'transport' => 'http',
        ];
    }

    /**
     * @return list<string>
     */
    private function binary(): array
    {
        $binary = config('workless.agent.binary', 'hermes');

        if (is_array($binary)) {
            return array_values(array_map('strval', $binary));
        }

        // Space-separated so a test (or a wrapper such as `php fake.php`) can be
        // used without a shell: every token becomes one argv entry.
        return array_values(array_filter(explode(' ', (string) $binary), fn ($part) => $part !== ''));
    }

    /**
     * Only what a process needs to start. Inheriting the backend environment
     * would hand the workspace's API keys to everything the agent spawns.
     *
     * @return array<string, string>
     */
    private function environment(): array
    {
        $keep = ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'SYSTEMROOT', 'TMP', 'TEMP', 'LANG', 'LC_ALL'];
        $env = [];

        foreach ($keep as $name) {
            $value = getenv($name);

            if ($value !== false && $value !== '') {
                $env[$name] = $value;
            }
        }

        return $env;
    }
}
