<?php

namespace Tests\Feature;

use App\Models\ApprovalRequest;
use App\Models\Execution;
use App\Models\Integration;
use App\Models\Schedule;
use App\Models\Step;
use App\Models\User;
use App\Models\WebhookTrigger;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * `docker compose up` used to land on an empty dashboard. The demo command has
 * to produce something a visitor can actually judge: runs spread over a week,
 * a failure, a partial run, and a pending approval.
 */
class DemoSeedTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_builds_a_browsable_workspace(): void
    {
        $this->artisan('workless:demo')->assertSuccessful();

        $this->assertSame(1, Workspace::where('slug', 'demo')->count());
        $this->assertSame(3, Workflow::where('status', 'active')->count());
        $this->assertSame(23, Execution::count());

        // The analytics window needs data on several days, not one afternoon.
        $days = Execution::query()
            ->selectRaw('date(created_at) as day')
            ->groupBy('day')
            ->get()
            ->count();
        $this->assertSame(7, $days);

        // Something to judge on the executions page.
        $this->assertGreaterThan(0, Execution::where('status', 'failed')->count());
        $this->assertGreaterThan(0, Execution::where('status', 'completed_with_errors')->count());

        // And a decision waiting on the approvals page.
        $this->assertSame(1, ApprovalRequest::where('status', 'pending')->count());

        // The three pages that stayed empty although the seeded graphs had the
        // matching trigger nodes: schedules, integrations, the webhook panel.
        $this->assertSame(1, Schedule::count());
        $this->assertSame(1, WebhookTrigger::count());
        $this->assertSame(1, Integration::count());

        $schedule = Schedule::firstOrFail();
        $this->assertTrue($schedule->is_active);
        $this->assertSame('0 7 * * *', $schedule->cron_expression);
        $this->assertSame('Rapport du matin', $schedule->workflow->name);

        $this->assertSame('demo-triage', WebhookTrigger::firstOrFail()->token);
        $this->assertTrue(Integration::firstOrFail()->hasConfig());

        // Every run cites the definition it used, otherwise the "Rejeu à
        // l'identique" button answers 422 on a demo the visitor is looking at.
        $this->assertSame(0, Execution::whereNull('workflow_version_id')->count());
    }

    public function test_the_seeded_steps_use_the_current_config_shape(): void
    {
        $this->artisan('workless:demo')->assertSuccessful();

        // A step seeded with a retired key only breaks when someone runs it,
        // on the demo the README points at — not when the demo is built.
        $steps = Step::where('step_type', 'database_query')->get();

        $this->assertNotEmpty($steps);

        foreach ($steps as $step) {
            $this->assertArrayHasKey('table', $step->config, $step->label.' has no table');
            $this->assertArrayNotHasKey('query', $step->config, $step->label.' still passes raw SQL');
        }
    }

    public function test_the_demo_account_can_log_in(): void
    {
        $this->artisan('workless:demo')->assertSuccessful();

        $this->postJson('/api/auth/login', [
            'email' => 'demo@workless.test',
            'password' => 'demo-workless',
        ])
            ->assertOk()
            ->assertJsonStructure(['data' => ['token']]);
    }

    public function test_running_it_again_does_not_duplicate_anything(): void
    {
        $this->artisan('workless:demo')->assertSuccessful();
        $executions = Execution::count();

        $this->artisan('workless:demo')->assertSuccessful();

        $this->assertSame($executions, Execution::count());
        $this->assertSame(1, Workspace::where('slug', 'demo')->count());
        $this->assertSame(1, User::where('email', 'demo@workless.test')->count());
    }

    public function test_fresh_rebuilds_from_scratch(): void
    {
        $this->artisan('workless:demo')->assertSuccessful();
        $this->artisan('workless:demo', ['--fresh' => true])->assertSuccessful();

        $this->assertSame(1, Workspace::count());
        $this->assertSame(3, Workflow::count());
        $this->assertSame(23, Execution::count());

        // The rebuild must not leave the trigger rows behind or duplicate them.
        $this->assertSame(1, Schedule::count());
        $this->assertSame(1, WebhookTrigger::count());
        $this->assertSame(1, Integration::count());
    }
}
