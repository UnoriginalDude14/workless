<?php

namespace Tests\Feature;

use App\Models\Schedule;
use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * A `schedule` node has to schedule. Its cron is what `workless:check-schedules`
 * evaluates, and that only works if the node owns a row in `schedules` — the
 * node was decoration before, so a workflow that said "every morning at 7" never
 * ran once.
 */
class ScheduleStepTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    private Workflow $workflow;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $this->workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $this->workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);

        $this->workflow = Workflow::factory()->create(['workspace_id' => $this->workspace->id]);
    }

    public function test_creating_a_schedule_step_creates_the_schedule_it_promises(): void
    {
        $step = $this->createStep(['cron' => '0 7 * * *']);

        $schedule = Schedule::where('step_id', $step->id)->firstOrFail();

        $this->assertSame('0 7 * * *', $schedule->cron_expression);
        $this->assertTrue($schedule->is_active);
        $this->assertSame($this->workflow->id, $schedule->workflow_id);
    }

    public function test_editing_the_cron_moves_the_schedule_instead_of_adding_one(): void
    {
        $step = $this->createStep(['cron' => '0 7 * * *']);

        $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$step->id}", [
            'config' => ['cron' => '30 9 * * 1'],
        ])->assertOk();

        $this->assertSame(1, Schedule::where('step_id', $step->id)->count());
        $this->assertSame('30 9 * * 1', Schedule::where('step_id', $step->id)->value('cron_expression'));
    }

    public function test_deleting_the_node_removes_its_schedule(): void
    {
        $step = $this->createStep(['cron' => '0 7 * * *']);

        $this->deleteJson("/api/workflows/{$this->workflow->id}/steps/{$step->id}")->assertOk();

        $this->assertSame(0, Schedule::where('step_id', $step->id)->count());
    }

    public function test_an_emptied_cron_pauses_the_row_instead_of_firing(): void
    {
        $step = $this->createStep(['cron' => '0 7 * * *']);

        $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$step->id}", [
            'config' => ['cron' => ''],
        ])->assertOk();

        $this->assertFalse(Schedule::where('step_id', $step->id)->firstOrFail()->is_active);
    }

    public function test_a_schedule_created_by_hand_is_left_alone(): void
    {
        $manual = Schedule::create([
            'workflow_id' => $this->workflow->id,
            'cron_expression' => '15 4 * * *',
            'is_active' => true,
        ]);

        $step = $this->createStep(['cron' => '0 7 * * *']);
        $this->deleteJson("/api/workflows/{$this->workflow->id}/steps/{$step->id}")->assertOk();

        $manual->refresh();

        $this->assertTrue($manual->is_active);
        $this->assertNull($manual->step_id);
    }

    public function test_a_bad_cron_disarms_the_row_and_says_why(): void
    {
        $step = $this->createStep(['cron' => '0 7 * * *']);

        // A four-field typo: plausible in a form, unparseable by the scheduler.
        $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$step->id}", [
            'config' => ['cron' => '0 7 * *'],
        ])->assertOk();

        $schedule = Schedule::where('step_id', $step->id)->firstOrFail();

        $this->assertFalse($schedule->is_active, 'a cron the scheduler cannot parse must not stay armed');
        $this->assertStringContainsString('not a valid five-field expression', (string) $schedule->last_error);
    }

    public function test_saving_the_workflow_does_not_undo_a_pause(): void
    {
        $step = $this->createStep(['cron' => '0 7 * * *']);

        // What the Schedules page does when a human pauses it.
        Schedule::where('step_id', $step->id)->update(['is_active' => false]);

        $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$step->id}", [
            'config' => ['cron' => '0 7 * * *', 'timezone' => 'UTC'],
        ])->assertOk();

        $this->assertFalse(
            Schedule::where('step_id', $step->id)->firstOrFail()->is_active,
            'a workflow save must not re-arm a schedule a human paused'
        );
    }

    public function test_a_valid_cron_clears_the_previous_complaint_but_not_the_pause(): void
    {
        $step = $this->createStep(['cron' => '0 7 * * *']);

        Schedule::where('step_id', $step->id)->update([
            'is_active' => false,
            'last_error' => 'the cron "0 7 * *" is not valid',
        ]);

        $this->putJson("/api/workflows/{$this->workflow->id}/steps/{$step->id}", [
            'config' => ['cron' => '0 8 * * *'],
        ])->assertOk();

        $schedule = Schedule::where('step_id', $step->id)->firstOrFail();

        $this->assertNull($schedule->last_error, 'the complaint is about the old expression');
        $this->assertFalse($schedule->is_active, 'fixing the cron does not undo a human pause');
    }

    private function createStep(array $config): Step
    {
        $response = $this->postJson("/api/workflows/{$this->workflow->id}/steps", [
            'step_type' => 'schedule',
            'config' => $config,
            'label' => 'Chaque matin',
        ])->assertCreated();

        return Step::findOrFail($response->json('data.id'));
    }
}
