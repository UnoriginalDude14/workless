<?php

namespace Tests\Feature;

use App\Models\AssistantMessage;
use App\Models\Execution;
use App\Models\Step;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

/**
 * The CLI is the contract for CI: what matters is not the text but the exit
 * code, and whether the run it started really ran.
 */
class CliCommandsTest extends TestCase
{
    use RefreshDatabase;

    private function workflowWithStep(): Workflow
    {
        $workspace = Workspace::factory()->create();
        $workflow = Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'name' => 'CLI probe',
            'status' => 'active',
        ]);

        Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => [],
        ]);

        return $workflow;
    }

    public function test_it_lists_the_types_it_can_execute(): void
    {
        $this->artisan('workless:types')
            ->expectsOutputToContain('http_request')
            ->assertExitCode(0);

        $this->artisan('workless:types', ['--json' => true])
            ->assertExitCode(0);
    }

    public function test_it_runs_a_workflow_and_waits_for_the_result(): void
    {
        $workflow = $this->workflowWithStep();

        $this->artisan('workless:run', [
            'workflow' => (string) $workflow->id,
            '--wait' => true,
        ])->expectsOutputToContain('Execution #')->assertExitCode(0);

        $execution = Execution::where('workflow_id', $workflow->id)->latest('id')->first();

        $this->assertNotNull($execution);
        $this->assertSame('completed', $execution->status);
        $this->assertSame('cli', $execution->triggered_by);
        $this->assertNotNull($execution->workflow_version_id, 'the graph is pinned');
    }

    public function test_json_output_is_only_json(): void
    {
        $workflow = $this->workflowWithStep();

        Artisan::call('workless:run', [
            'workflow' => (string) $workflow->id,
            '--wait' => true,
            '--json' => true,
        ]);

        $output = trim(Artisan::output());
        $decoded = json_decode($output, true);

        // A human line before the document makes `| jq .` fail, which is the
        // whole reason --json exists.
        $this->assertIsArray($decoded, "expected one JSON document, got: {$output}");
        $this->assertArrayHasKey('execution_id', $decoded);
        $this->assertArrayHasKey('status', $decoded);
    }

    public function test_purge_also_clears_old_assistant_messages(): void
    {
        $workspace = Workspace::factory()->create();
        $user = User::factory()->create();

        $old = AssistantMessage::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'role' => 'user',
            'content' => 'old question',
        ]);
        $old->forceFill(['created_at' => now()->subDays(60)])->save();

        $fresh = AssistantMessage::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'role' => 'user',
            'content' => 'fresh question',
        ]);

        Artisan::call('workless:purge-executions', ['--days' => 30]);

        $this->assertNull(AssistantMessage::find($old->id), 'beyond the window: purged');
        $this->assertNotNull(AssistantMessage::find($fresh->id), 'inside the window: kept');
    }

    public function test_it_refuses_an_unknown_workflow(): void
    {
        $this->artisan('workless:run', ['workflow' => '999999'])
            ->expectsOutputToContain('No workflow with id 999999')
            ->assertExitCode(2);
    }

    public function test_it_refuses_a_workflow_without_steps(): void
    {
        $workspace = Workspace::factory()->create();
        $empty = Workflow::factory()->create(['workspace_id' => $workspace->id, 'name' => 'Empty']);

        $this->artisan('workless:run', ['workflow' => (string) $empty->id])
            ->expectsOutputToContain('no steps')
            ->assertExitCode(2);
    }

    public function test_it_refuses_invalid_json_input(): void
    {
        $workflow = $this->workflowWithStep();

        $this->artisan('workless:run', [
            'workflow' => (string) $workflow->id,
            '--input' => 'not json',
        ])->expectsOutputToContain('must be a JSON object')->assertExitCode(2);
    }

    public function test_it_shows_the_steps_of_a_run(): void
    {
        $workflow = $this->workflowWithStep();

        $this->artisan('workless:run', ['workflow' => (string) $workflow->id, '--wait' => true]);
        $execution = Execution::where('workflow_id', $workflow->id)->latest('id')->firstOrFail();

        $this->artisan('workless:logs', ['execution' => (string) $execution->id])
            ->expectsOutputToContain('Wait')
            ->assertExitCode(0);
    }

    public function test_json_on_a_failed_execution_exits_one_and_stays_json(): void
    {
        $failed = Execution::factory()->create(['status' => 'failed']);

        // Artisan::call, not $this->artisan(): the pending-command helper
        // hides the exit code once the output is captured.
        $code = Artisan::call('workless:logs', [
            'execution' => (string) $failed->id,
            '--json' => true,
        ]);
        $this->assertSame(1, $code, 'the run failed, so must the command');

        $output = trim(Artisan::output());
        $decoded = json_decode($output, true);

        // The exit code must not cost us the document: `--json | jq` needs
        // both a valid document and a non-zero status to act on.
        $this->assertIsArray($decoded, "expected one JSON document, got: {$output}");
        $this->assertArrayHasKey('status', $decoded);
        $this->assertSame('failed', $decoded['status']);
    }

    public function test_json_on_a_completed_execution_exits_zero(): void
    {
        $completed = Execution::factory()->create(['status' => 'completed']);

        $code = Artisan::call('workless:logs', [
            'execution' => (string) $completed->id,
            '--json' => true,
        ]);
        $this->assertSame(0, $code);
    }

    public function test_text_mode_on_a_failed_execution_exits_one(): void
    {
        $failed = Execution::factory()->create(['status' => 'failed']);

        $code = Artisan::call('workless:logs', ['execution' => (string) $failed->id]);
        $this->assertSame(1, $code);
    }

    public function test_it_validates_a_definition_file(): void
    {
        $path = sys_get_temp_dir().DIRECTORY_SEPARATOR.'workless-valid-'.getmypid().'.json';

        file_put_contents($path, json_encode([
            'data' => [
                'name' => 'Checked',
                'steps' => [
                    ['step_type' => 'delay', 'config' => []],
                    ['step_type' => 'http_request', 'config' => ['url' => 'https://example.test']],
                ],
                'connections' => [
                    ['source_step_index' => 0, 'target_step_index' => 1],
                ],
            ],
        ]));

        $this->artisan('workless:validate', ['file' => $path])->assertExitCode(0);
        unlink($path);
    }

    public function test_it_reports_every_problem_at_once(): void
    {
        $path = sys_get_temp_dir().DIRECTORY_SEPARATOR.'workless-bad-'.getmypid().'.json';

        file_put_contents($path, json_encode([
            'steps' => [
                ['step_type' => 'delay', 'config' => []],
                ['step_type' => 'nope_not_a_type', 'config' => []],
                ['label' => 'no type'],
            ],
            'connections' => [
                ['source_step_index' => 0, 'target_step_index' => 2],
                ['source_step_index' => 1, 'target_step_index' => 99],
                ['source_step_index' => 2, 'target_step_index' => 0],
            ],
        ]));

        // Artisan::call, not $this->artisan(): the pending-command helper
        // asserts the exit code of its last invocation, which made this test
        // report the wrong failure.
        $code = Artisan::call('workless:validate', ['file' => $path]);
        $this->assertSame(1, $code);
        $this->assertStringContainsString('4 problem(s)', Artisan::output());

        // cycle 0 -> 2 -> 0, unknown type, missing step_type, out-of-range index
        $this->artisan('workless:validate', ['file' => $path, '--json' => true])
            ->expectsOutputToContain('nope_not_a_type')
            ->expectsOutputToContain('cycle')
            ->assertExitCode(1);

        unlink($path);
    }
}
