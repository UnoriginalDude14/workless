<?php

namespace Tests\Feature;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\ExecutionStepResult;
use App\Models\Step;
use App\Models\StepConnection;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LoopExecutionTest extends TestCase
{
    use RefreshDatabase;

    private Workflow $workflow;

    private Step $loop;

    private Step $body;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);

        $this->workflow = Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'status' => 'active',
        ]);
    }

    public function test_the_body_runs_once_per_pass(): void
    {
        $this->buildGraph(['max_iterations' => 3]);

        $execution = $this->runExecution();

        $this->assertSame('completed', $execution->status, (string) ($execution->error_message ?? 'no error'));

        $body = $this->resultFor($execution, $this->body);
        $this->assertSame(3, $body->pass, 'the body should have run once per pass');

        $loop = $this->resultFor($execution, $this->loop);
        $this->assertSame(4, $loop->pass, 'the loop decides once more than it iterates');
        $this->assertTrue($loop->output_data['loop_complete'] ?? null);
        $this->assertSame('max_iterations', $loop->output_data['data']['_loop_exit_reason'] ?? null);
    }

    public function test_max_iterations_one_runs_the_body_once(): void
    {
        $this->buildGraph(['max_iterations' => 1]);

        $execution = $this->runExecution();

        $this->assertSame('completed', $execution->status);
        $this->assertSame(1, $this->resultFor($execution, $this->body)->pass);
    }

    public function test_an_exit_condition_stops_the_loop_early(): void
    {
        $this->buildGraph([
            'max_iterations' => 10,
            'condition_field' => 'done',
            'condition_operator' => '==',
            'condition_value' => 'yes',
        ]);

        // The condition is met on the first evaluation, so the body runs once
        // and the second decision ends the loop.
        $execution = $this->runExecution(['done' => 'yes']);

        $this->assertSame('completed', $execution->status);
        $this->assertSame(1, $this->resultFor($execution, $this->body)->pass);
        $this->assertSame(2, $this->resultFor($execution, $this->loop)->pass);
        $this->assertTrue($this->resultFor($execution, $this->loop)->output_data['loop_complete']);
    }

    public function test_a_loop_without_body_completes(): void
    {
        $this->loop = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'loop',
            'label' => 'Boucle seule',
            'config' => ['max_iterations' => 3],
        ]);

        $execution = $this->runExecution();

        $this->assertSame('completed', $execution->status);
        $this->assertSame(1, $this->resultFor($execution, $this->loop)->pass);
    }

    /**
     * @param  array<string, mixed>  $loopConfig
     */
    private function buildGraph(array $loopConfig): void
    {
        $trigger = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'schedule',
            'label' => 'Chaque nuit',
        ]);

        $this->loop = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'loop',
            'label' => 'Boucler',
            'config' => $loopConfig,
        ]);

        $this->body = Step::factory()->create([
            'workflow_id' => $this->workflow->id,
            'step_type' => 'transform',
            'label' => 'Corps',
            'config' => ['operation' => 'format', 'template' => 'pass'],
        ]);

        foreach ([[$trigger, $this->loop], [$this->loop, $this->body]] as [$from, $to]) {
            StepConnection::create([
                'workflow_id' => $this->workflow->id,
                'source_step_id' => $from->id,
                'target_step_id' => $to->id,
                'type' => 'success',
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $input
     */
    private function runExecution(array $input = []): Execution
    {
        $execution = Execution::factory()->create([
            'workflow_id' => $this->workflow->id,
            'status' => 'pending',
            'triggered_by' => 'schedule',
            'input_data' => $input,
        ]);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        return $execution->fresh();
    }

    private function resultFor(Execution $execution, Step $step): ExecutionStepResult
    {
        return ExecutionStepResult::where('execution_id', $execution->id)
            ->where('step_id', $step->id)
            ->firstOrFail();
    }
}
