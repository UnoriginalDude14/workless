<?php

namespace Tests\Feature;

use App\Models\Schedule;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ScheduleValidationTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $this->workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $this->workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);
    }

    private function workflow(): Workflow
    {
        return Workflow::factory()->create(['workspace_id' => $this->workspace->id]);
    }

    public function test_creating_a_schedule_with_an_invalid_cron_is_rejected(): void
    {
        $this->postJson('/api/schedules', [
            'workflow_id' => $this->workflow()->id,
            'cron_expression' => 'every day at 7',
        ])->assertStatus(422)->assertJsonValidationErrors('cron_expression');

        $this->assertSame(0, Schedule::count());
    }

    public function test_creating_a_schedule_with_an_invalid_timezone_is_rejected(): void
    {
        $this->postJson('/api/schedules', [
            'workflow_id' => $this->workflow()->id,
            'cron_expression' => '* * * * *',
            'timezone' => 'Mars/Olympus',
        ])->assertStatus(422)->assertJsonValidationErrors('timezone');

        $this->assertSame(0, Schedule::count());
    }

    public function test_updating_a_schedule_to_an_invalid_cron_is_rejected(): void
    {
        $schedule = Schedule::create([
            'workflow_id' => $this->workflow()->id,
            'cron_expression' => '* * * * *',
        ]);

        $this->putJson("/api/schedules/{$schedule->id}", [
            'cron_expression' => 'not a cron',
        ])->assertStatus(422)->assertJsonValidationErrors('cron_expression');

        $this->assertSame('* * * * *', $schedule->fresh()->cron_expression);
    }

    public function test_schedule_check_records_a_broken_row_and_fails(): void
    {
        // Inserted the way a pre-validation schedule would look: a cron that
        // the command cannot parse.
        $schedule = Schedule::create([
            'workflow_id' => $this->workflow()->id,
            'cron_expression' => 'every day at 7',
            'is_active' => true,
        ]);

        $this->artisan('schedule:check')->assertExitCode(1);

        $this->assertNotNull($schedule->fresh()->last_error);
        $this->assertStringContainsString('not a valid', $schedule->fresh()->last_error);
    }
}
