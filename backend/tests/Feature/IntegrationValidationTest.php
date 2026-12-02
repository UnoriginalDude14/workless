<?php

namespace Tests\Feature;

use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class IntegrationValidationTest extends TestCase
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

    public function test_slack_requires_webhook_url_and_rejects_unknown_keys(): void
    {
        $this->postJson('/api/integrations/slack/connect', ['config' => ['foo' => 'bar']])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['config.webhook_url', 'config.foo']);
    }

    public function test_discord_requires_webhook_url(): void
    {
        $this->postJson('/api/integrations/discord/connect', ['config' => ['url' => 'x']])
            ->assertStatus(422)
            ->assertJsonValidationErrors('config.webhook_url');
    }

    public function test_telegram_requires_bot_token_and_chat_id(): void
    {
        $this->postJson('/api/integrations/telegram/connect', ['config' => ['bot_token' => '123:abc']])
            ->assertStatus(422)
            ->assertJsonValidationErrors('config.chat_id');
    }

    public function test_smtp_requires_host(): void
    {
        $this->postJson('/api/integrations/smtp/connect', ['config' => ['username' => 'u']])
            ->assertStatus(422)
            ->assertJsonValidationErrors('config.host');
    }

    public function test_openai_requires_an_api_key(): void
    {
        $this->postJson('/api/integrations/openai/connect', ['config' => ['model' => 'gpt-4']])
            ->assertStatus(422)
            ->assertJsonValidationErrors('config.api_key');
    }

    public function test_anthropic_requires_an_api_key(): void
    {
        $this->postJson('/api/integrations/anthropic/connect', ['config' => ['model' => 'claude-3']])
            ->assertStatus(422)
            ->assertJsonValidationErrors('config.api_key');
    }

    public function test_an_unknown_type_is_stored_as_a_free_form_credential(): void
    {
        // `http_request` resolves any named credential, so refusing an unknown
        // name would contradict that contract. The typo stays visible instead:
        // the integrations list reports it as used by no step type.
        $this->postJson('/api/integrations/slak/connect', ['config' => ['webhook_url' => 'https://x']])
            ->assertStatus(201)
            ->assertJsonPath('data.type', 'slak');

        $this->getJson('/api/integrations')
            ->assertOk()
            ->assertJsonPath('data.0.type', 'slak')
            ->assertJsonPath('data.0.used_by_step_types', []);
    }

    public function test_a_non_scalar_value_is_a_422_not_a_500(): void
    {
        // Used to reach trim() as an array and blow up with "Array to string
        // conversion" (500) instead of a named 422.
        $this->postJson('/api/integrations/slack/connect', [
            'config' => ['webhook_url' => ['a', 'b']],
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('config.webhook_url');
    }

    public function test_a_valid_slack_config_is_accepted(): void
    {
        $this->postJson('/api/integrations/slack/connect', [
            'config' => ['webhook_url' => 'https://hooks.slack.com/services/T000/B000/X'],
        ])->assertStatus(201)->assertJsonPath('data.type', 'slack');
    }

    public function test_a_free_form_named_credential_is_accepted(): void
    {
        // `github` is a named credential for http_request, no fixed shape.
        $this->postJson('/api/integrations/github/connect', [
            'config' => ['token' => 'ghp_example'],
        ])->assertStatus(201)->assertJsonPath('data.type', 'github');
    }
}
