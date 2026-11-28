<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UnauthenticatedTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_request_without_a_token_gets_401_json(): void
    {
        $this->get('/api/workflows')
            ->assertStatus(401)
            ->assertJson(['message' => 'Unauthenticated.']);
    }

    public function test_the_fallback_login_route_answers_json_not_html(): void
    {
        $this->get('/login')
            ->assertStatus(401)
            ->assertHeader('content-type', 'application/json');
    }
}
