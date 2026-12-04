<?php

namespace Tests\Feature;

use App\Models\ApiKey;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Keys exist so an external caller does not need a user session. The tests
 * therefore create the key as an admin, then wipe the session before using it —
 * a key that only works while the user is logged in would be useless.
 */
class ApiKeyTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Workspace $workspace;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $this->workspace->id]);
        TeamMember::factory()->create([
            'team_id' => $team->id,
            'user_id' => $this->user->id,
            'role' => 'admin',
        ]);

        Sanctum::actingAs($this->user);
    }

    /**
     * @return array{id: int, key: string}
     */
    private function createKey(string $name = 'CI'): array
    {
        $response = $this->postJson('/api/keys', ['name' => $name])->assertStatus(201);

        return ['id' => $response->json('data.id'), 'key' => $response->json('data.key')];
    }

    private function asKey(string $key): static
    {
        // Drop the acting session: the key must authenticate on its own.
        Auth::forgetGuards();

        return $this->withHeader('Authorization', 'Bearer '.$key);
    }

    public function test_the_plaintext_is_shown_once_and_only_its_hash_is_stored(): void
    {
        $created = $this->createKey('CI');

        $this->assertStringStartsWith(ApiKey::TOKEN_PREFIX, $created['key']);

        $stored = ApiKey::firstOrFail();
        $this->assertSame(hash('sha256', $created['key']), $stored->key_hash);
        $this->assertNotSame($created['key'], $stored->key_hash);

        $listed = $this->getJson('/api/keys')->assertOk()->json('data.0');

        $this->assertSame('CI', $listed['name']);
        $this->assertArrayHasKey('last_used_at', $listed);
        $this->assertArrayNotHasKey('key', $listed);
        $this->assertArrayNotHasKey('key_hash', $listed);
    }

    public function test_a_key_authenticates_a_request_and_touches_last_used_at(): void
    {
        $created = $this->createKey();

        $this->assertNull(ApiKey::firstOrFail()->last_used_at);

        $this->asKey($created['key'])->getJson('/api/workflows')->assertOk();

        $this->assertNotNull(ApiKey::firstOrFail()->last_used_at);
    }

    public function test_a_key_never_reaches_another_workspaces_workflow(): void
    {
        $created = $this->createKey();

        $mine = Workflow::factory()->create(['workspace_id' => $this->workspace->id]);
        $theirs = Workflow::factory()->create([
            'workspace_id' => Workspace::factory()->create()->id,
        ]);

        $this->asKey($created['key'])->getJson("/api/workflows/{$mine->id}")->assertOk();
        $this->asKey($created['key'])->getJson("/api/workflows/{$theirs->id}")->assertNotFound();
    }

    public function test_a_revoked_key_stops_working_immediately(): void
    {
        $created = $this->createKey();

        $this->deleteJson("/api/keys/{$created['id']}")->assertOk();

        $this->asKey($created['key'])->getJson('/api/workflows')->assertUnauthorized();
    }

    public function test_an_expired_key_is_refused(): void
    {
        $plaintext = ApiKey::generateToken();

        ApiKey::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Old',
            'key_hash' => ApiKey::hashToken($plaintext),
            'expires_at' => now()->subMinute(),
        ]);

        $this->asKey($plaintext)->getJson('/api/workflows')->assertUnauthorized();
    }

    public function test_a_key_cannot_mint_or_revoke_keys(): void
    {
        $created = $this->createKey();

        $this->asKey($created['key'])->getJson('/api/keys')->assertForbidden();
        $this->asKey($created['key'])->postJson('/api/keys', ['name' => 'Second'])->assertForbidden();
        $this->asKey($created['key'])->deleteJson("/api/keys/{$created['id']}")->assertForbidden();
    }

    public function test_two_keys_on_one_address_do_not_share_a_bucket(): void
    {
        config(['workless.rate_limits.api' => 2]);

        $first = $this->createKey('one');
        $second = $this->createKey('two');

        $this->asKey($first['key'])->getJson('/api/workflows')->assertOk();
        $this->asKey($first['key'])->getJson('/api/workflows')->assertOk();
        $this->asKey($first['key'])->getJson('/api/workflows')->assertStatus(429);

        // Same address, another key: its own budget, not the neighbour's.
        $this->asKey($second['key'])->getJson('/api/workflows')->assertOk();
    }

    public function test_one_workspace_cannot_revoke_another_workspaces_key(): void
    {
        $this->createKey();

        $foreign = ApiKey::create([
            'workspace_id' => Workspace::factory()->create()->id,
            'name' => 'Theirs',
            'key_hash' => ApiKey::hashToken(ApiKey::generateToken()),
        ]);

        $this->deleteJson("/api/keys/{$foreign->id}")->assertNotFound();
        $this->assertDatabaseHas('api_keys', ['id' => $foreign->id]);
    }
}
