<?php

namespace App\Services\StepRunner;

use App\Jobs\DispatcherJob;
use App\Services\Integrations\IntegrationResolver;
use InvalidArgumentException;

class StepRunnerService
{
    private array $runners = [];

    private IntegrationResolver $integrations;

    public function __construct()
    {
        $this->integrations = new IntegrationResolver;

        $this->runners = [
            'http_request' => new HttpRequestRunner,
            'condition' => new ConditionRunner,
            'delay' => new DelayRunner,
            'email' => new EmailRunner,
            'email_send' => new EmailRunner,
            'discord_message' => new DiscordRunner,
            'slack_message' => new SlackRunner,
            'telegram_message' => new TelegramRunner,
            'transform' => new TransformRunner,
            'error_handler' => new ErrorHandlerRunner,
            'code' => new CodeRunner,
            'approval' => new ApprovalRunner,
            'ai' => new AiRunner,
            'database_query' => new DatabaseQueryRunner,
            'sub_workflow' => new SubWorkflowRunner,
            'file_upload' => new FileUploadRunner,
            'loop' => new LoopRunner,
        ];
    }

    /**
     * Every step type that can actually be executed.
     *
     * @return list<string>
     */
    public function types(): array
    {
        return array_keys($this->runners);
    }

    /**
     * Every step type that is valid on a workflow: the runnable types above
     * plus the trigger types DispatcherJob resolves as entry points.
     *
     * @return list<string>
     */
    public function validStepTypes(): array
    {
        return array_values(array_unique(array_merge($this->types(), DispatcherJob::TRIGGER_TYPES)));
    }

    /**
     * Register a custom runner for a step type.
     */
    public function register(string $type, StepRunnerInterface $runner): void
    {
        $this->runners[$type] = $runner;
    }

    /**
     * Run a step by its type.
     *
     * @param  string  $type  The step type (e.g., 'http_request', 'condition', etc.)
     * @param  array  $input  The input data from previous steps
     * @param  array  $config  The step configuration
     * @return array The result of the step execution
     */
    public function run(string $type, array $input, array $config, ?int $workspaceId = null): array
    {
        $runner = $this->runners[$type] ?? null;

        if (! $runner) {
            throw new InvalidArgumentException("No runner registered for step type: {$type}");
        }

        // Credentials live once per workspace on the integrations page; a step
        // only carries what it overrides.
        $config = $this->integrations->apply($type, $config, $workspaceId);

        return $runner->run($input, $config);
    }
}
