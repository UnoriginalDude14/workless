<?php

namespace Tests\Feature;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\Step;
use App\Models\Workflow;
use App\Models\WorkflowVersion;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Contracts\Queue\Job as QueueJob;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Tests\TestCase;

class WorkflowConcurrencyTest extends TestCase
{
    use RefreshDatabase;

    private function workflow(?int $limit, bool $withStep = true): Workflow
    {
        $workflow = Workflow::factory()->create(['max_concurrent' => $limit]);

        if ($withStep) {
            Step::factory()->create([
                'workflow_id' => $workflow->id,
                'step_type' => 'transform',
                'config' => ['operation' => 'upper', 'source_field' => 'name'],
            ]);
        }

        return $workflow;
    }

    private function execution(Workflow $workflow, string $status = 'pending'): Execution
    {
        $version = WorkflowVersion::factory()->create(['workflow_id' => $workflow->id]);

        return Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'workflow_version_id' => $version->id,
            'triggered_by' => 'manual',
            'status' => $status,
            'input_data' => ['name' => 'ada'],
        ]);
    }

    public function test_a_full_workflow_requeues_the_execution_instead_of_running_it(): void
    {
        $workflow = $this->workflow(1);
        $this->execution($workflow, 'running');

        $execution = $this->execution($workflow);

        $job = new DispatcherJob($execution);
        $queueJob = Mockery::mock(QueueJob::class);
        $queueJob->shouldReceive('release')->once()->with(15);
        $job->job = $queueJob;

        $job->handle(new StepRunnerService());

        $execution->refresh();
        $this->assertSame('pending', $execution->status);
        $this->assertDatabaseHas('execution_logs', [
            'execution_id' => $execution->id,
            'level' => 'info',
        ]);
    }

    public function test_capacity_available_runs_the_execution(): void
    {
        $workflow = $this->workflow(1);
        $execution = $this->execution($workflow);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        $this->assertSame('completed', $execution->fresh()->status);
    }

    public function test_a_higher_limit_allows_a_second_run(): void
    {
        $workflow = $this->workflow(2);
        $this->execution($workflow, 'running');
        $execution = $this->execution($workflow);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        $this->assertSame('completed', $execution->fresh()->status);
    }

    public function test_a_null_limit_is_unlimited(): void
    {
        $workflow = $this->workflow(null);
        $this->execution($workflow, 'running');
        $execution = $this->execution($workflow);

        (new DispatcherJob($execution))->handle(new StepRunnerService());

        $this->assertSame('completed', $execution->fresh()->status);
    }

    public function test_the_api_validates_the_limit(): void
    {
        $user = \App\Models\User::factory()->create();
        $workspace = \App\Models\Workspace::factory()->create();
        $team = \App\Models\Team::factory()->create(['workspace_id' => $workspace->id]);
        \App\Models\TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $user->id,
            'role' => 'admin',
        ]);
        \Laravel\Sanctum\Sanctum::actingAs($user);

        $this->postJson('/api/workflows', ['name' => 'Capped', 'max_concurrent' => 3])->assertCreated();
        $this->postJson('/api/workflows', ['name' => 'Bad', 'max_concurrent' => 0])->assertStatus(422);
    }
}
