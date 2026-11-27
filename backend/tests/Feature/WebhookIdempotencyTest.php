<?php

namespace Tests\Feature;

use App\Jobs\DispatcherJob;
use App\Models\Execution;
use App\Models\WebhookDelivery;
use App\Models\WebhookTrigger;
use App\Models\Workflow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class WebhookIdempotencyTest extends TestCase
{
    use RefreshDatabase;

    private string $token = 'tok-abc-123';

    private WebhookTrigger $trigger;

    protected function setUp(): void
    {
        parent::setUp();

        Bus::fake();

        $workflow = Workflow::factory()->create(['status' => 'active']);

        $this->trigger = WebhookTrigger::create([
            'workflow_id' => $workflow->id,
            'token' => $this->token,
            'is_active' => true,
        ]);
    }

    public function test_without_a_key_every_delivery_starts_a_new_execution(): void
    {
        $first = $this->postJson("/api/webhook/{$this->token}", ['a' => 1]);
        $second = $this->postJson("/api/webhook/{$this->token}", ['a' => 1]);

        $first->assertOk()->assertJson(['idempotent' => false]);
        $second->assertOk()->assertJson(['idempotent' => false]);
        $this->assertNotSame($first->json('execution_id'), $second->json('execution_id'));
        $this->assertSame(2, Execution::count());
    }

    public function test_the_same_key_returns_the_first_execution(): void
    {
        $first = $this->postJson("/api/webhook/{$this->token}", ['order' => 42], [
            'Idempotency-Key' => 'delivery-1',
        ]);

        $second = $this->postJson("/api/webhook/{$this->token}", ['order' => 42], [
            'Idempotency-Key' => 'delivery-1',
        ]);

        $first->assertOk()->assertJson(['status' => 'accepted', 'idempotent' => false]);
        $second->assertOk()->assertJson(['status' => 'duplicate', 'idempotent' => true]);

        $this->assertSame($first->json('execution_id'), $second->json('execution_id'));
        $this->assertSame(1, Execution::count());
        $this->assertSame(1, WebhookDelivery::count());
        Bus::assertDispatchedTimes(DispatcherJob::class, 1);
    }

    public function test_different_keys_create_different_executions(): void
    {
        $first = $this->postJson("/api/webhook/{$this->token}", [], ['Idempotency-Key' => 'a']);
        $second = $this->postJson("/api/webhook/{$this->token}", [], ['Idempotency-Key' => 'b']);

        $this->assertNotSame($first->json('execution_id'), $second->json('execution_id'));
        $this->assertSame(2, Execution::count());
    }

    public function test_the_x_idempotency_key_header_is_accepted(): void
    {
        $first = $this->postJson("/api/webhook/{$this->token}", [], ['X-Idempotency-Key' => 'h1']);
        $second = $this->postJson("/api/webhook/{$this->token}", [], ['X-Idempotency-Key' => 'h1']);

        $this->assertSame($first->json('execution_id'), $second->json('execution_id'));
        $this->assertTrue($second->json('idempotent'));
    }

    public function test_an_inactive_trigger_cannot_be_replayed_or_started(): void
    {
        $this->trigger->update(['is_active' => false]);

        $this->postJson("/api/webhook/{$this->token}", [], ['Idempotency-Key' => 'x'])->assertNotFound();
        $this->assertSame(0, Execution::count());
    }
}
