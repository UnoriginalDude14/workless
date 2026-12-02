<?php

namespace Tests\Feature;

use App\Models\Step;
use App\Models\Team;
use App\Models\TeamMember;
use App\Models\User;
use App\Models\Workflow;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use JsonSchema\Validator;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The audit pack is consumed by tools we do not control (a SIEM, a compliance
 * export, another language). docs/audit.schema.json is the contract: this test
 * fails the day the payload stops matching it, and the `schema` const fails the
 * day someone bumps the version string without publishing a new file.
 */
class AuditSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_audit_pack_matches_the_published_schema(): void
    {
        $pack = $this->auditPack();

        $path = base_path('../docs/audit.schema.json');
        $schema = json_decode((string) file_get_contents($path));

        $this->assertNotNull($schema, 'docs/audit.schema.json is missing or is not valid JSON.');

        $validator = new Validator;
        // validate() takes its value by reference, so it needs a variable.
        $payload = json_decode((string) json_encode($pack));
        $validator->validate($payload, $schema);

        $errors = array_map(
            fn (array $error) => "{$error['property']}: {$error['message']}",
            $validator->getErrors()
        );

        $this->assertTrue(
            $validator->isValid(),
            "The audit pack no longer matches docs/audit.schema.json:\n- ".implode("\n- ", $errors)
        );
    }

    public function test_the_schema_const_names_the_payload_version(): void
    {
        $pack = $this->auditPack();
        $schema = json_decode((string) file_get_contents(base_path('../docs/audit.schema.json')));

        $this->assertSame($pack['schema'], $schema->properties->schema->const);
    }

    /**
     * @return array<string, mixed>
     */
    private function auditPack(): array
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

        $executionId = $this->postJson("/api/workflows/{$workflow->id}/execute")
            ->assertStatus(201)
            ->json('data.id');

        return $this->getJson("/api/executions/{$executionId}/audit")
            ->assertOk()
            ->json();
    }
}
