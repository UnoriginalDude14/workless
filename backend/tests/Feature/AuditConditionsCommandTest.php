<?php

namespace Tests\Feature;

use App\Models\Step;
use App\Models\StepConnection;
use App\Models\Workflow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

/**
 * Issue #86 shipped a dispatcher fix, but the graphs saved before it carry two
 * `success` connections on every condition — and `source_port` is null, so the
 * intent cannot be recovered. This command is how an operator finds them.
 */
class AuditConditionsCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_flags_a_condition_with_two_success_edges_and_no_error(): void
    {
        $workflow = Workflow::factory()->create(['name' => 'Legacy triage']);
        $condition = Step::factory()->for($workflow)->create([
            'step_type' => 'condition',
            'label' => 'Urgent ?',
        ]);
        $yes = Step::factory()->for($workflow)->create(['label' => 'Escalate']);
        $no = Step::factory()->for($workflow)->create(['label' => 'File it']);

        foreach ([$yes, $no] as $target) {
            StepConnection::create([
                'workflow_id' => $workflow->id,
                'source_step_id' => $condition->id,
                'target_step_id' => $target->id,
                'type' => 'success',
            ]);
        }

        $exit = Artisan::call('workless:audit-conditions');
        $output = Artisan::output();

        $this->assertSame(1, $exit);
        $this->assertStringContainsString('Legacy triage', $output);
        $this->assertStringContainsString('Urgent ?', $output);
        $this->assertStringContainsString('2 success, 0 error', $output);
    }

    public function test_a_condition_with_an_error_branch_is_clean(): void
    {
        $workflow = Workflow::factory()->create();
        $condition = Step::factory()->for($workflow)->create(['step_type' => 'condition']);
        $yes = Step::factory()->for($workflow)->create();
        $no = Step::factory()->for($workflow)->create();

        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $condition->id,
            'target_step_id' => $yes->id,
            'type' => 'success',
        ]);
        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $condition->id,
            'target_step_id' => $no->id,
            'type' => 'error',
        ]);

        $exit = Artisan::call('workless:audit-conditions');

        $this->assertSame(0, $exit);
        $this->assertStringContainsString('Nothing to re-save', Artisan::output());
    }

    public function test_a_condition_with_only_a_yes_branch_is_not_flagged(): void
    {
        // One success edge is a legitimate shape: the "non" branch simply does
        // nothing. Flagging it would send people to re-save healthy workflows.
        $workflow = Workflow::factory()->create();
        $condition = Step::factory()->for($workflow)->create(['step_type' => 'condition']);
        $yes = Step::factory()->for($workflow)->create();

        StepConnection::create([
            'workflow_id' => $workflow->id,
            'source_step_id' => $condition->id,
            'target_step_id' => $yes->id,
            'type' => 'success',
        ]);

        $this->assertSame(0, Artisan::call('workless:audit-conditions'));
    }

    public function test_the_json_output_names_the_workflow_and_the_step(): void
    {
        $workflow = Workflow::factory()->create(['name' => 'JSON triage']);
        $condition = Step::factory()->for($workflow)->create(['step_type' => 'condition']);
        $first = Step::factory()->for($workflow)->create();
        $second = Step::factory()->for($workflow)->create();

        foreach ([$first, $second] as $target) {
            StepConnection::create([
                'workflow_id' => $workflow->id,
                'source_step_id' => $condition->id,
                'target_step_id' => $target->id,
                'type' => 'success',
            ]);
        }

        $exit = Artisan::call('workless:audit-conditions', ['--json' => true]);
        $document = json_decode(Artisan::output(), true);

        $this->assertSame(1, $exit);
        $this->assertSame(1, $document['count']);
        $this->assertSame('JSON triage', $document['data'][0]['workflow_name']);
        $this->assertSame(2, $document['data'][0]['success']);
        $this->assertSame(0, $document['data'][0]['error']);
    }
}
