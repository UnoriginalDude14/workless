<?php

namespace Tests\Unit;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\Step;
use App\Models\Workflow;
use App\Models\Workspace;
use App\Services\StepRunner\DatabaseQueryRunner;
use App\Services\StepRunner\FileUploadRunner;
use App\Services\StepRunner\SubWorkflowRunner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class UtilityRunnersTest extends TestCase
{
    use RefreshDatabase;

    // ---------------------------------------------------------------- database

    public function test_database_query_returns_only_the_workspace_rows(): void
    {
        $mine = Workspace::factory()->create();
        $theirs = Workspace::factory()->create();

        $myWorkflow = Workflow::factory()->create(['workspace_id' => $mine->id]);
        $theirWorkflow = Workflow::factory()->create(['workspace_id' => $theirs->id]);

        Execution::factory()->count(2)->create(['workflow_id' => $myWorkflow->id, 'status' => 'completed']);
        Execution::factory()->create(['workflow_id' => $theirWorkflow->id, 'status' => 'failed']);

        $result = (new DatabaseQueryRunner)->forWorkspace($mine->id)->run([], [
            'table' => 'executions',
            'columns' => 'id, status',
            'limit' => 10,
        ]);

        $this->assertTrue($result['success']);
        $this->assertSame(2, $result['data']['row_count']);
        $this->assertSame(['completed', 'completed'], array_column($result['data']['rows'], 'status'));
    }

    public function test_database_query_scopes_a_table_that_belongs_to_a_workflow(): void
    {
        $mine = Workspace::factory()->create();
        $theirs = Workspace::factory()->create();

        $myWorkflow = Workflow::factory()->create(['workspace_id' => $mine->id]);
        $theirWorkflow = Workflow::factory()->create(['workspace_id' => $theirs->id]);

        Step::factory()->create(['workflow_id' => $myWorkflow->id, 'step_type' => 'delay']);
        Step::factory()->create(['workflow_id' => $theirWorkflow->id, 'step_type' => 'delay']);

        $rows = (new DatabaseQueryRunner)->forWorkspace($mine->id)->run([], [
            'table' => 'steps',
            'columns' => 'id, workflow_id',
        ])['data']['rows'];

        $this->assertCount(1, $rows);
        $this->assertSame($myWorkflow->id, (int) $rows[0]['workflow_id']);
    }

    public function test_database_query_filters_and_orders_inside_the_workspace(): void
    {
        $workspace = Workspace::factory()->create();
        $workflow = Workflow::factory()->create(['workspace_id' => $workspace->id]);

        Execution::factory()->create(['workflow_id' => $workflow->id, 'status' => 'completed']);
        Execution::factory()->create(['workflow_id' => $workflow->id, 'status' => 'failed']);
        Execution::factory()->create(['workflow_id' => $workflow->id, 'status' => 'failed']);

        $result = (new DatabaseQueryRunner)->forWorkspace($workspace->id)->run([], [
            'table' => 'executions',
            'columns' => 'id, status',
            'filter_column' => 'status',
            'filter_value' => 'failed',
            'order_by' => 'id',
            'direction' => 'desc',
            'limit' => 10,
        ]);

        $this->assertTrue($result['success']);
        $this->assertSame(2, $result['data']['row_count']);

        $ids = array_column($result['data']['rows'], 'id');
        $this->assertGreaterThan((int) $ids[1], (int) $ids[0]);
    }

    public function test_database_query_refuses_raw_sql(): void
    {
        $result = (new DatabaseQueryRunner)->forWorkspace(Workspace::factory()->create()->id)->run([], [
            'query' => 'select * from executions',
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('Raw SQL is no longer accepted', $result['error']);
    }

    public function test_database_query_refuses_a_table_outside_the_allowlist(): void
    {
        $workspace = Workspace::factory()->create();

        foreach (['users', 'api_keys', 'integrations', 'executions; drop table users'] as $table) {
            $result = (new DatabaseQueryRunner)->forWorkspace($workspace->id)->run([], ['table' => $table]);

            $this->assertFalse($result['success'], $table.' should be refused');
        }

        $named = (new DatabaseQueryRunner)->forWorkspace($workspace->id)->run([], ['table' => 'users']);
        $this->assertStringContainsString('executions, schedules, steps, workflows', $named['error']);
    }

    public function test_database_query_refuses_to_filter_on_the_workspace(): void
    {
        $result = (new DatabaseQueryRunner)->forWorkspace(Workspace::factory()->create()->id)->run([], [
            'table' => 'executions',
            'filters' => [['column' => 'workspace_id', 'operator' => '!=', 'value' => 0]],
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('workspace_id is injected', $result['error']);
    }

    public function test_database_query_refuses_an_unsafe_column_or_operator(): void
    {
        $workspace = Workspace::factory()->create();

        $column = (new DatabaseQueryRunner)->forWorkspace($workspace->id)->run([], [
            'table' => 'executions',
            'columns' => '(select config_encrypted from integrations limit 1)',
        ]);
        $this->assertFalse($column['success']);

        $operator = (new DatabaseQueryRunner)->forWorkspace($workspace->id)->run([], [
            'table' => 'executions',
            'filters' => [['column' => 'status', 'operator' => 'or 1=1 --', 'value' => 'x']],
        ]);
        $this->assertFalse($operator['success']);
    }

    public function test_database_query_clamps_the_limit(): void
    {
        $result = (new DatabaseQueryRunner)->forWorkspace(Workspace::factory()->create()->id)->run([], [
            'table' => 'executions',
            'limit' => 5000,
        ]);

        $this->assertTrue($result['success']);
        $this->assertSame(1000, $result['data']['limit']);
    }

    public function test_database_query_refuses_a_non_list_of_filters(): void
    {
        $result = (new DatabaseQueryRunner)->forWorkspace(Workspace::factory()->create()->id)->run([], [
            'table' => 'executions',
            'filters' => 'status=failed',
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('filters must be a list', $result['error']);
    }

    public function test_database_query_refuses_leftover_bindings(): void
    {
        $result = (new DatabaseQueryRunner)->forWorkspace(Workspace::factory()->create()->id)->run([], [
            'table' => 'executions',
            'bindings' => ['Ada'],
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('bindings is no longer used', $result['error']);
    }

    public function test_database_query_refuses_without_a_workspace(): void
    {
        $result = (new DatabaseQueryRunner)->run([], ['table' => 'executions']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('needs a workspace', $result['error']);
    }

    public function test_database_query_refuses_a_chosen_connection(): void
    {
        $result = (new DatabaseQueryRunner)->forWorkspace(Workspace::factory()->create()->id)->run([], [
            'table' => 'executions',
            'connection' => 'pgsql',
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('connection cannot be chosen', $result['error']);
    }

    public function test_database_query_reports_a_sql_error(): void
    {
        $result = (new DatabaseQueryRunner)->forWorkspace(Workspace::factory()->create()->id)->run([], [
            'table' => 'executions',
            'columns' => 'no_such_column',
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('Query failed', $result['error']);
    }

    // ------------------------------------------------------------ sub-workflow

    private function workflowWithOneStep(string $name = 'Child workflow'): Workflow
    {
        $workflow = Workflow::factory()->create(['name' => $name]);
        Step::factory()->create(['workflow_id' => $workflow->id, 'step_type' => 'delay']);

        return $workflow;
    }

    public function test_sub_workflow_dispatches_a_nested_execution(): void
    {
        Queue::fake();

        $child = $this->workflowWithOneStep('Child');

        $result = (new SubWorkflowRunner)->forWorkspace($child->workspace_id)->run(
            ['order_id' => 42],
            ['workflow_id' => $child->id, 'input' => ['id' => '{{order_id}}']]
        );

        $this->assertTrue($result['success']);
        $this->assertSame($child->id, $result['data']['workflow_id']);
        $this->assertSame(1, $result['data']['depth']);

        $execution = Execution::findOrFail($result['data']['execution_id']);
        $this->assertSame('sub_workflow', $execution->triggered_by);
        $this->assertSame(1, $execution->input_data['_workflow_depth']);
        $this->assertSame('42', $execution->input_data['id']);

        Queue::assertPushed(DispatcherJob::class, fn (DispatcherJob $job) => $job->executionId === $execution->id);
    }

    public function test_sub_workflow_can_be_selected_by_name(): void
    {
        Queue::fake();

        $child = $this->workflowWithOneStep('Unique child name');

        $result = (new SubWorkflowRunner)->forWorkspace($child->workspace_id)->run([], ['workflow' => 'Unique child name']);

        $this->assertTrue($result['success']);
        $this->assertSame($child->id, $result['data']['workflow_id']);
    }

    public function test_sub_workflow_stops_at_the_recursion_limit(): void
    {
        Queue::fake();

        $child = $this->workflowWithOneStep();

        $result = (new SubWorkflowRunner)->forWorkspace($child->workspace_id)->run(
            ['_workflow_depth' => 3],
            ['workflow_id' => $child->id, 'max_depth' => 3]
        );

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('recursion limit', $result['error']);
        Queue::assertNothingPushed();
    }

    public function test_sub_workflow_requires_an_existing_target_with_steps(): void
    {
        Queue::fake();

        $workspace = Workspace::factory()->create();

        $missing = (new SubWorkflowRunner)->forWorkspace($workspace->id)->run([], ['workflow_id' => 999999]);
        $this->assertFalse($missing['success']);
        $this->assertStringContainsString('not found', $missing['error']);

        $empty = Workflow::factory()->create(['workspace_id' => $workspace->id, 'name' => 'Empty']);
        $noSteps = (new SubWorkflowRunner)->forWorkspace($workspace->id)->run([], ['workflow_id' => $empty->id]);
        $this->assertFalse($noSteps['success']);
        $this->assertStringContainsString('no steps', $noSteps['error']);
    }

    public function test_sub_workflow_refuses_a_workflow_from_another_workspace(): void
    {
        Queue::fake();

        $mine = Workspace::factory()->create();
        $theirs = Workspace::factory()->create();
        $foreign = Workflow::factory()->create(['workspace_id' => $theirs->id, 'name' => 'Foreign report']);
        Step::factory()->create(['workflow_id' => $foreign->id, 'step_type' => 'delay']);

        $runner = (new SubWorkflowRunner)->forWorkspace($mine->id);

        $byId = $runner->run([], ['workflow_id' => $foreign->id]);
        $this->assertFalse($byId['success']);
        $this->assertStringContainsString('not found', $byId['error']);

        $byName = $runner->run([], ['workflow' => 'Foreign report']);
        $this->assertFalse($byName['success']);
        $this->assertStringContainsString('not found', $byName['error']);

        Queue::assertNothingPushed();
    }

    public function test_sub_workflow_name_is_resolved_inside_the_workspace_only(): void
    {
        Queue::fake();

        $mine = Workspace::factory()->create();
        $theirs = Workspace::factory()->create();

        $theirsWf = Workflow::factory()->create(['workspace_id' => $theirs->id, 'name' => 'Nightly']);
        Step::factory()->create(['workflow_id' => $theirsWf->id, 'step_type' => 'delay']);

        $mineWf = Workflow::factory()->create(['workspace_id' => $mine->id, 'name' => 'Nightly']);
        Step::factory()->create(['workflow_id' => $mineWf->id, 'step_type' => 'delay']);

        $result = (new SubWorkflowRunner)->forWorkspace($mine->id)->run([], ['workflow' => 'Nightly']);

        $this->assertTrue($result['success']);
        $this->assertSame($mineWf->id, $result['data']['workflow_id']);
    }

    public function test_sub_workflow_refuses_an_ambiguous_name(): void
    {
        Queue::fake();

        $workspace = Workspace::factory()->create();

        foreach ([1, 2] as $i) {
            $wf = Workflow::factory()->create(['workspace_id' => $workspace->id, 'name' => 'Twice']);
            Step::factory()->create(['workflow_id' => $wf->id, 'step_type' => 'delay']);
        }

        $result = (new SubWorkflowRunner)->forWorkspace($workspace->id)->run([], ['workflow' => 'Twice']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('ambiguous', $result['error']);
    }

    public function test_sub_workflow_refuses_without_a_workspace(): void
    {
        Queue::fake();

        $child = $this->workflowWithOneStep('No tenant');

        $result = (new SubWorkflowRunner)->run([], ['workflow_id' => $child->id]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('not found', $result['error']);
    }

    // ------------------------------------------------------------------- files

    public function test_file_upload_writes_interpolated_content(): void
    {
        Storage::fake('local');

        $result = (new FileUploadRunner)->run(
            ['name' => 'Ada'],
            ['disk' => 'local', 'path' => 'reports/hello.txt', 'content' => 'Hello {{name}}']
        );

        $this->assertTrue($result['success']);
        $this->assertSame('reports/hello.txt', $result['data']['path']);
        $this->assertSame(9, $result['data']['bytes']);
        Storage::disk('local')->assertExists('reports/hello.txt');
        $this->assertSame('Hello Ada', Storage::disk('local')->get('reports/hello.txt'));
    }

    public function test_file_upload_generates_a_name_for_a_directory_target(): void
    {
        Storage::fake('local');

        $result = (new FileUploadRunner)->run([], [
            'disk' => 'local',
            'path' => 'exports/',
            'filename' => 'report.txt',
            'content' => 'data',
        ]);

        $this->assertTrue($result['success']);
        $this->assertSame('exports/report.txt', $result['data']['path']);
        Storage::disk('local')->assertExists('exports/report.txt');
    }

    public function test_file_upload_decodes_base64_and_refuses_traversal(): void
    {
        Storage::fake('local');
        $runner = new FileUploadRunner;

        $ok = $runner->run([], [
            'disk' => 'local',
            'path' => 'blob.bin',
            'content' => base64_encode('binary'),
            'base64' => true,
        ]);
        $this->assertTrue($ok['success']);
        $this->assertSame('binary', Storage::disk('local')->get('blob.bin'));

        $traversal = $runner->run([], [
            'disk' => 'local',
            'path' => '../escape.txt',
            'content' => 'x',
        ]);
        $this->assertFalse($traversal['success']);
        $this->assertStringContainsString('traversal', $traversal['error']);
    }

    public function test_file_upload_reports_unknown_disk_and_bad_base64(): void
    {
        Storage::fake('local');
        $runner = new FileUploadRunner;

        $unknown = $runner->run([], ['disk' => 'nope', 'path' => 'x.txt', 'content' => 'x']);
        $this->assertFalse($unknown['success']);
        $this->assertStringContainsString('Unknown filesystem disk', $unknown['error']);

        $bad = $runner->run([], [
            'disk' => 'local',
            'path' => 'x.txt',
            'content' => 'not-base64!!',
            'base64' => true,
        ]);
        $this->assertFalse($bad['success']);
        $this->assertStringContainsString('base64', $bad['error']);
    }
}
