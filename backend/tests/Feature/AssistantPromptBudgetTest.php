<?php

namespace Tests\Feature;

use App\Models\AssistantMessage;
use App\Models\User;
use App\Models\Workspace;
use App\Services\AssistantService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Tests\TestCase;

/**
 * The prompt has a ceiling, and the ceiling is a decision.
 *
 * Issue #72 was opened on the premise that twelve messages of 8 000 characters
 * reach the prompt whole (~96 000 characters) and overflow Windows' argv. They
 * do not: `oneLine()` truncates every history line to 200. What remained after
 * the measurement was real but smaller — the budget was an accident of that
 * truncation, never a number anyone chose. These tests pin the number.
 */
class AssistantPromptBudgetTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{0: Workspace, 1: Collection<int, AssistantMessage>}
     */
    private function thread(int $turns, int $length): array
    {
        $workspace = Workspace::factory()->create(['name' => 'Atelier']);
        $user = User::factory()->create();

        $history = collect();

        for ($i = 1; $i <= $turns; $i++) {
            $history->push(AssistantMessage::create([
                'workspace_id' => $workspace->id,
                'user_id' => $user->id,
                'role' => $i % 2 === 0 ? 'assistant' : 'user',
                'content' => "tour {$i} ".str_repeat('x', $length),
            ]));
        }

        return [$workspace, $history];
    }

    private function prompt(Workspace $workspace, $history, string $question): string
    {
        return app(AssistantService::class)->prompt($workspace, $history, $question);
    }

    public function test_the_prompt_never_exceeds_the_declared_budget(): void
    {
        config(['workless.assistant.prompt_max' => 3000]);

        [$workspace, $history] = $this->thread(12, 8000);

        $prompt = $this->prompt($workspace, $history, 'Et ensuite ?');

        $this->assertLessThanOrEqual(
            3000,
            strlen($prompt),
            'The budget is a number the service respects, not a side effect.'
        );

        // The newest turn survives; the oldest is the one that goes.
        $this->assertStringContainsString('tour 12', $prompt);
        $this->assertStringNotContainsString('tour 1 ', $prompt);
        $this->assertMatchesRegularExpression('/\d+ earlier turn\(s\) omitted for length/', $prompt);
    }

    public function test_the_question_is_never_cut_even_when_it_costs_the_whole_history(): void
    {
        config(['workless.assistant.prompt_max' => 3000]);

        [$workspace, $history] = $this->thread(12, 8000);

        // The request endpoint accepts 8 000 characters; the question is the one
        // part of the prompt that must arrive whole.
        $question = str_repeat('q', 8000);

        $prompt = $this->prompt($workspace, $history, $question);

        $this->assertStringEndsWith('User: '.$question, $prompt);
        $this->assertStringContainsString('12 earlier turn(s) omitted for length', $prompt);
    }

    public function test_a_short_thread_is_left_alone(): void
    {
        [$workspace, $history] = $this->thread(3, 40);

        $prompt = $this->prompt($workspace, $history, 'Où en est le workflow ?');

        $this->assertStringContainsString('tour 1', $prompt);
        $this->assertStringContainsString('tour 3', $prompt);
        $this->assertStringNotContainsString('omitted', $prompt);
        $this->assertLessThanOrEqual(config('workless.assistant.prompt_max'), strlen($prompt));
    }
}
