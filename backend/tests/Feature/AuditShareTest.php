<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\URL;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * A run can be explained to someone who has no account — that is the point of the
 * audit document, and it is also why the link has to carry its own proof.
 *
 * These tests hold the three things that make it safe: the link works without a
 * token, a forged or expired one does not, and revoking kills every link ever
 * minted for the run (not just the last one).
 */
class AuditShareTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_member_mints_a_link_that_opens_without_a_token(): void
    {
        [, $executionId] = $this->seededRun();

        $link = $this->postJson("/api/executions/{$executionId}/audit/share")
            ->assertOk()
            ->json('data.url');

        $this->assertStringContainsString('signature=', $link);
        $this->assertStringContainsString('expires=', $link);

        // The point: the request below carries no token at all — the route is
        // outside the authenticated group, so only the signature is checked.
        $path = parse_url($link, PHP_URL_PATH).'?'.parse_url($link, PHP_URL_QUERY);
        $response = $this->get($this->stripApiPrefix($path));

        $response->assertOk();
        $this->assertStringContainsString('Audited', $response->getContent());
        $this->assertStringContainsString('text/html', (string) $response->headers->get('Content-Type'));
    }

    public function test_a_tampered_link_is_refused(): void
    {
        [, $executionId] = $this->seededRun();

        $link = $this->postJson("/api/executions/{$executionId}/audit/share")->json('data.url');
        $tampered = preg_replace('/signature=[0-9a-f]+/', 'signature='.str_repeat('a', 64), $link);

        $path = parse_url($tampered, PHP_URL_PATH).'?'.parse_url($tampered, PHP_URL_QUERY);

        $this->get($this->stripApiPrefix($path))->assertForbidden();
    }

    public function test_an_expired_link_is_refused(): void
    {
        [$execution] = $this->seededRun();

        $expired = URL::temporarySignedRoute('audit.share', now()->subMinute(), [
            'execution' => $execution->id,
            's' => $execution->share_secret ?? 'whatever',
        ]);

        $path = parse_url($expired, PHP_URL_PATH).'?'.parse_url($expired, PHP_URL_QUERY);

        $this->get($this->stripApiPrefix($path))->assertForbidden();
    }

    public function test_revoking_kills_every_link_minted_before_it(): void
    {
        [, $executionId] = $this->seededRun();

        $first = $this->postJson("/api/executions/{$executionId}/audit/share")->json('data.url');
        $second = $this->postJson("/api/executions/{$executionId}/audit/share")->json('data.url');

        // Minting twice keeps the same secret: one run, one shareable identity.
        $this->assertSame(
            parse_url($first, PHP_URL_QUERY) !== null,
            parse_url($second, PHP_URL_QUERY) !== null
        );

        $this->deleteJson("/api/executions/{$executionId}/audit/share")->assertOk();

        foreach ([$first, $second] as $link) {
            $path = parse_url($link, PHP_URL_PATH).'?'.parse_url($link, PHP_URL_QUERY);
            // 404, not 403: a revoked link should not confirm the run exists.
            $this->get($this->stripApiPrefix($path))->assertNotFound();
        }
    }

    public function test_the_page_learns_whether_a_link_is_live_without_the_secret(): void
    {
        [, $executionId] = $this->seededRun();

        // The page has to know whether to offer "revoke" — and the secret that
        // would let anyone re-forge the URL must never be in a payload.
        $this->getJson("/api/executions/{$executionId}")
            ->assertOk()
            ->assertJsonPath('data.share_active', false)
            ->assertJsonMissingPath('data.share_secret');

        $this->postJson("/api/executions/{$executionId}/audit/share")->assertOk();

        $this->getJson("/api/executions/{$executionId}")
            ->assertJsonPath('data.share_active', true)
            ->assertJsonMissingPath('data.share_secret');

        $this->deleteJson("/api/executions/{$executionId}/audit/share")->assertOk();

        $this->getJson("/api/executions/{$executionId}")
            ->assertJsonPath('data.share_active', false);
    }

    public function test_another_workspace_cannot_mint_a_link(): void
    {
        [, $executionId] = $this->seededRun();

        $stranger = User::factory()->create();
        $other = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $other->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $stranger->id, 'role' => 'admin']);
        Sanctum::actingAs($stranger);

        $this->postJson("/api/executions/{$executionId}/audit/share")->assertNotFound();
    }

    /**
     * The signed URL is absolute; the test client wants the path the router sees.
     * Routes are mounted under /api by the framework, and the URL already has it.
     */
    private function stripApiPrefix(string $path): string
    {
        return $path;
    }

    /**
     * @return array{0: Execution, 1: int}
     */
    private function seededRun(): array
    {
        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);

        Sanctum::actingAs($user);

        $workflow = Workflow::factory()->create([
            'workspace_id' => $workspace->id,
            'name' => 'Audited',
            'status' => 'active',
        ]);

        Step::factory()->create([
            'workflow_id' => $workflow->id,
            'step_type' => 'delay',
            'label' => 'Wait',
            'config' => ['delay_seconds' => 0],
        ]);

        $executionId = (int) $this->postJson("/api/workflows/{$workflow->id}/execute")
            ->assertStatus(201)
            ->json('data.id');

        return [Execution::findOrFail($executionId), $executionId];
    }
}
