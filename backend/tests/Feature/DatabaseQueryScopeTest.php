<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\Step;
use App\Models\Workflow;
use App\Models\Workspace;
use App\Services\StepRunner\DatabaseQueryRunner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * #58: the step could read every tenant's rows.
 *
 * The runner used to execute whatever SQL the config carried, wrapped so it could
 * not write — which settled writes and said nothing about *whose* rows. These
 * tests hold the promise the README makes: a step reads its own workspace, through
 * any config the runner accepts.
 */
class DatabaseQueryScopeTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_executions_dataset_only_returns_the_callers_workspace(): void
    {
        $mine = $this->workspaceWithRuns('Mine', 1);
        $theirs = $this->workspaceWithRuns('Theirs', 3);

        $result = (new DatabaseQueryRunner)->forWorkspace($mine->workspace->id)
            ->run([], ['dataset' => 'executions', 'limit' => 50]);

        $this->assertTrue($result['success'], $result['error'] ?? '');
        $this->assertSame('executions', $result['data']['dataset']);
        $this->assertCount(1, $result['data']['rows'], "Only the caller's run should be visible.");
        $this->assertSame($mine->workflow->id, (int) $result['data']['rows'][0]['workflow_id']);

        $other = (new DatabaseQueryRunner)->forWorkspace($theirs->workspace->id)
            ->run([], ['dataset' => 'executions', 'limit' => 50]);

        $this->assertCount(3, $other['data']['rows']);
    }

    public function test_the_workflows_and_steps_datasets_are_scoped_too(): void
    {
        $mine = $this->workspaceWithRuns('Mine', 1);
        $theirs = $this->workspaceWithRuns('Theirs', 1);

        $workflows = (new DatabaseQueryRunner)->forWorkspace($mine->workspace->id)->run([], ['dataset' => 'workflows']);
        $this->assertTrue($workflows['success'], $workflows['error'] ?? '');
        $this->assertSame(
            [$mine->workflow->id],
            array_map(fn (array $row) => (int) $row['id'], $workflows['data']['rows'])
        );

        $steps = (new DatabaseQueryRunner)->forWorkspace($theirs->workspace->id)->run([], ['dataset' => 'steps']);
        $this->assertTrue($steps['success'], $steps['error'] ?? '');
        $this->assertNotEmpty($steps['data']['rows']);
        foreach ($steps['data']['rows'] as $row) {
            $this->assertSame($theirs->workflow->id, (int) $row['workflow_id']);
        }
    }

    public function test_free_sql_is_refused_by_default_and_the_message_says_how_to_leave(): void
    {
        $mine = $this->workspaceWithRuns('Mine', 1);

        $result = (new DatabaseQueryRunner)->forWorkspace($mine->workspace->id)->run([], [
            'query' => 'select * from executions',
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('Free SQL is disabled', $result['error']);
        // A refusal has to be actionable: the datasets, and the opt-out.
        $this->assertStringContainsString('executions', $result['error']);
        $this->assertStringContainsString('WORKLESS_DATABASE_RAW_QUERY', $result['error']);
    }

    public function test_free_sql_runs_when_the_operator_opted_in(): void
    {
        $this->workspaceWithRuns('Mine', 2);

        config(['workless.database.allow_raw_query' => true]);

        $result = (new DatabaseQueryRunner)->run([], ['query' => 'select count(*) as total from executions']);

        $this->assertTrue($result['success'], $result['error'] ?? '');
        $this->assertSame(2, (int) $result['data']['rows'][0]['total']);
    }

    public function test_a_dataset_without_a_workspace_is_refused(): void
    {
        $this->workspaceWithRuns('Mine', 1);

        $result = (new DatabaseQueryRunner)->forWorkspace(null)->run([], ['dataset' => 'executions']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('needs a workspace', $result['error']);
    }

    public function test_an_unknown_dataset_lists_the_known_ones(): void
    {
        $mine = $this->workspaceWithRuns('Mine', 1);

        $result = (new DatabaseQueryRunner)->forWorkspace($mine->workspace->id)->run([], ['dataset' => 'users']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString("Unknown dataset 'users'", $result['error']);
        $this->assertStringContainsString('workflows', $result['error']);
    }

    public function test_dataset_and_query_cannot_be_combined(): void
    {
        $mine = $this->workspaceWithRuns('Mine', 1);

        $result = (new DatabaseQueryRunner)->forWorkspace($mine->workspace->id)->run([], [
            'dataset' => 'executions',
            'query' => 'select * from executions',
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('not both', $result['error']);
    }

    /**
     * @return object{workspace: Workspace, workflow: Workflow, execution: Execution}
     */
    private function workspaceWithRuns(string $name, int $runs): object
    {
        $workspace = Workspace::factory()->create(['name' => $name]);
        $workflow = Workflow::factory()->create(['workspace_id' => $workspace->id, 'name' => $name.' workflow']);
        Step::factory()->create(['workflow_id' => $workflow->id, 'step_type' => 'delay', 'label' => 'Wait']);

        $execution = Execution::factory()->create([
            'workflow_id' => $workflow->id,
            'status' => 'completed',
            'triggered_by' => 'manual',
        ]);

        for ($i = 1; $i < $runs; $i++) {
            Execution::factory()->create([
                'workflow_id' => $workflow->id,
                'status' => 'completed',
                'triggered_by' => 'manual',
            ]);
        }

        return (object) ['workspace' => $workspace, 'workflow' => $workflow, 'execution' => $execution];
    }
}
