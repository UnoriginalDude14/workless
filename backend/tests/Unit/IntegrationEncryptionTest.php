<?php

namespace Tests\Unit;

use App\Models\Integration;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class IntegrationEncryptionTest extends TestCase
{
    use RefreshDatabase;

    public function test_credentials_are_encrypted_at_rest_and_decrypted_on_read(): void
    {
        $workspace = Workspace::factory()->create();

        $integration = Integration::create([
            'workspace_id' => $workspace->id,
            'type' => 'discord',
            'config_encrypted' => encrypt(json_encode(['webhook_url' => 'https://discord.com/api/webhooks/1/secret-token'])),
        ]);

        $stored = DB::table('integrations')->where('id', $integration->id)->value('config_encrypted');

        $this->assertNotSame(
            '{"webhook_url":"https://discord.com/api/webhooks/1/secret-token"}',
            $stored
        );
        $this->assertStringNotContainsString('secret-token', (string) $stored);

        $this->assertSame(
            ['webhook_url' => 'https://discord.com/api/webhooks/1/secret-token'],
            $integration->fresh()->config
        );
        $this->assertTrue($integration->fresh()->hasConfig());
    }

    public function test_the_ciphertext_never_leaves_through_serialisation(): void
    {
        $workspace = Workspace::factory()->create();
        $integration = Integration::create([
            'workspace_id' => $workspace->id,
            'type' => 'slack',
            'config_encrypted' => encrypt(json_encode(['webhook_url' => 'https://hooks.slack.com/services/T/B/X'])),
        ]);

        $array = $integration->toArray();

        $this->assertArrayNotHasKey('config_encrypted', $array);
        $this->assertArrayNotHasKey('config', $array);
    }

    public function test_a_tampered_payload_returns_empty_and_does_not_throw(): void
    {
        $workspace = Workspace::factory()->create();
        $integration = Integration::create([
            'workspace_id' => $workspace->id,
            'type' => 'telegram',
            'config_encrypted' => encrypt(json_encode(['bot_token' => '123:abc'])),
        ]);

        DB::table('integrations')->where('id', $integration->id)->update(['config_encrypted' => 'not-a-valid-payload']);

        $this->assertSame([], $integration->fresh()->config);
        $this->assertFalse($integration->fresh()->hasConfig());
    }
}
