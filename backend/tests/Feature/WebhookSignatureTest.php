<?php

namespace Tests\Feature;

use App\Models\Execution;
use App\Models\WebhookTrigger;
use App\Models\Workflow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class WebhookSignatureTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'test-signing-secret';

    private string $token = 'signed-token';

    protected function setUp(): void
    {
        parent::setUp();

        Bus::fake();
    }

    private function trigger(?string $secret = self::SECRET): WebhookTrigger
    {
        $workflow = Workflow::factory()->create(['status' => 'active']);

        return WebhookTrigger::create([
            'workflow_id' => $workflow->id,
            'token' => $this->token,
            'secret' => $secret,
            'is_active' => true,
        ]);
    }

    private function deliver(string $body, ?string $signature): \Illuminate\Testing\TestResponse
    {
        $headers = ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'];

        if ($signature !== null) {
            $headers['HTTP_X_WORKLESS_SIGNATURE'] = $signature;
        }

        return $this->call('POST', "/api/webhook/{$this->token}", [], [], [], $headers, $body);
    }

    public function test_a_valid_signature_is_accepted(): void
    {
        $this->trigger();

        $body = json_encode(['order' => 42]);
        $signature = 'sha256=' . hash_hmac('sha256', $body, self::SECRET);

        $this->deliver($body, $signature)->assertOk()->assertJson(['status' => 'accepted']);
        $this->assertSame(1, Execution::count());
    }

    public function test_a_missing_or_wrong_signature_is_rejected(): void
    {
        $this->trigger();

        $body = json_encode(['order' => 42]);

        $this->deliver($body, null)->assertStatus(401);
        $this->deliver($body, 'sha256=deadbeef')->assertStatus(401);
        $this->deliver($body, 'sha256=' . hash_hmac('sha256', '{"order":43}', self::SECRET))->assertStatus(401);

        $this->assertSame(0, Execution::count());
    }

    public function test_a_trigger_without_a_secret_keeps_the_legacy_behaviour(): void
    {
        $this->trigger(null);

        $this->deliver(json_encode(['x' => 1]), null)->assertOk();
        $this->assertSame(1, Execution::count());
    }

    public function test_the_api_returns_the_secret_once_and_hides_it_afterwards(): void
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

        $workflow = Workflow::factory()->create(['workspace_id' => $workspace->id]);

        $created = $this->postJson("/api/workflows/{$workflow->id}/webhooks", [])->assertCreated();
        $this->assertNotEmpty($created->json('data.secret'));

        $listed = $this->getJson("/api/workflows/{$workflow->id}/webhooks")->assertOk();
        $this->assertArrayNotHasKey('secret', $listed->json('data.0'));
    }
}
