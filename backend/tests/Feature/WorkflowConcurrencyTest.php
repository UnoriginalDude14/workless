<?php

namespace Tests\Feature;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\WorkflowVersion;
use App\Models\Workspace;
use App\Services\StepRunner\StepRunnerService;
use Illuminate\Contracts\Queue\Job as QueueJob;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Laravel\Sanctum\Sanctum;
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

    public function test_a_full_workflow_redispatches_the_execution_without_spending_its_budget(): void
    {
        Bus::fake();

        $workflow = $this->workflow(1);
        $this->execution($workflow, 'running');

        $execution = $this->execution($workflow);

        $job = new DispatcherJob($execution);
        // A queue context exists: the job was handed out by a worker.
        $job->job = Mockery::mock(QueueJob::class);

        $job->handle(new StepRunnerService);

        $execution->refresh();
        $this->assertSame('pending', $execution->status, 'a waiting run must stay pending, not die');

        // The wait is a *new* job carrying its own counter, not a `release()`
        // that spends this job's tries (#125).
        Bus::assertDispatched(DispatcherJob::class, function (DispatcherJob $next) use ($execution) {
            return $next->executionId === $execution->id && $next->concurrencyWaits === 1;
        });

        $this->assertDatabaseHas('execution_logs', [
            'execution_id' => $execution->id,
            'level' => 'info',
        ]);
    }

    public function test_waiting_for_a_slot_is_not_a_retry_and_does_not_shrink_the_budget(): void
    {
        // No step at all: nothing to retry, so the job gets exactly one attempt.
        // The old `+10 concurrency requeues` in the same counter is what killed
        // runs that waited more than ~150 s (#125).
        $workflow = $this->workflow(1, withStep: false);
        $execution = $this->execution($workflow);

        $this->assertSame(1, (new DispatcherJob($execution))->tries);
    }

    public function test_after_the_wait_cap_the_run_fails_with_a_reason(): void
    {
        $workflow = $this->workflow(1);
        $this->execution($workflow, 'running');

        $execution = $this->execution($workflow);

        // A deterministic start: the factory's `started_at` is a random past
        // date, and `completeExecution` derives `duration_ms` from it — a random
        // 1980s start made the column overflow on Postgres (see the migration
        // widening it to bigint).
        $execution->update(['started_at' => now()->subSeconds(30)]);

        $job = new DispatcherJob($execution, DispatcherJob::MAX_CONCURRENCY_WAITS);
        $job->job = Mockery::mock(QueueJob::class);

        $job->handle(new StepRunnerService);

        $execution->refresh();

        $this->assertSame('failed', $execution->status);
        $this->assertStringContainsString('concurrency limit', (string) $execution->error_message);
    }

    public function test_capacity_available_runs_the_execution(): void
    {
        $workflow = $this->workflow(1);
        $execution = $this->execution($workflow);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame('completed', $execution->fresh()->status);
    }

    public function test_a_higher_limit_allows_a_second_run(): void
    {
        $workflow = $this->workflow(2);
        $this->execution($workflow, 'running');
        $execution = $this->execution($workflow);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame('completed', $execution->fresh()->status);
    }

    public function test_a_null_limit_is_unlimited(): void
    {
        $workflow = $this->workflow(null);
        $this->execution($workflow, 'running');
        $execution = $this->execution($workflow);

        (new DispatcherJob($execution))->handle(new StepRunnerService);

        $this->assertSame('completed', $execution->fresh()->status);
    }

    public function test_the_api_validates_the_limit(): void
    {
        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $user->id,
            'role' => 'admin',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/workflows', ['name' => 'Capped', 'max_concurrent' => 3])->assertCreated();
        $this->postJson('/api/workflows', ['name' => 'Bad', 'max_concurrent' => 0])->assertStatus(422);
    }
}
