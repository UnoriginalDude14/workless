<?php

namespace Tests\Feature;

use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RateLimitTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        // The limiter state lives in the cache; make each test start clean.
        Cache::flush();
    }

    public function test_login_is_capped_per_email_and_ip(): void
    {
        $user = User::factory()->create(['email' => 'brute@workless.test']);
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);

        for ($attempt = 1; $attempt <= 5; $attempt++) {
            $this->postJson('/api/auth/login', [
                'email' => 'brute@workless.test',
                'password' => 'wrong-password',
            ])->assertStatus(401);
        }

        $this->postJson('/api/auth/login', [
            'email' => 'brute@workless.test',
            'password' => 'wrong-password',
        ])->assertStatus(429);

        // Even the right password is refused while the bucket is full.
        $this->postJson('/api/auth/login', [
            'email' => 'brute@workless.test',
            'password' => 'Password123!',
        ])->assertStatus(429);
    }

    public function test_registration_is_capped_per_ip(): void
    {
        for ($attempt = 1; $attempt <= 10; $attempt++) {
            $this->postJson('/api/auth/register', [
                'name' => "Squatter {$attempt}",
                'email' => "squatter{$attempt}@workless.test",
                'password' => 'Password123!',
                'password_confirmation' => 'Password123!',
            ])->assertStatus(201);
        }

        $this->postJson('/api/auth/register', [
            'name' => 'Squatter 11',
            'email' => 'squatter11@workless.test',
            'password' => 'Password123!',
            'password_confirmation' => 'Password123!',
        ])->assertStatus(429);
    }

    public function test_public_webhooks_are_capped_per_token(): void
    {
        for ($hit = 1; $hit <= 60; $hit++) {
            $this->postJson('/api/webhook/unknown-token', [])->assertNotFound();
        }

        $this->postJson('/api/webhook/unknown-token', [])->assertStatus(429);
    }

    public function test_authenticated_api_is_capped_per_token(): void
    {
        config(['workless.rate_limits.api' => 5]);

        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);

        for ($i = 1; $i <= 5; $i++) {
            $this->getJson('/api/auth/me')->assertOk();
        }

        $this->getJson('/api/auth/me')->assertStatus(429)->assertHeader('Retry-After');
    }

    public function test_work_creating_writes_are_capped_tighter(): void
    {
        config(['workless.rate_limits.api_write' => 3]);

        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $team = Team::factory()->create(['workspace_id' => $workspace->id]);
        TeamMember::factory()->create(['team_id' => $team->id, 'user_id' => $user->id, 'role' => 'admin']);
        Sanctum::actingAs($user);

        for ($i = 1; $i <= 3; $i++) {
            $this->postJson('/api/workflows/import', []);
        }

        $this->postJson('/api/workflows/import', [])
            ->assertStatus(429)->assertHeader('Retry-After');
    }
}
