<?php

namespace Tests\Unit;

use App\Services\StepRunner\ConditionRunner;
use App\Services\StepRunner\EmailRunner;
use App\Services\StepRunner\HttpRequestRunner;
use App\Services\StepRunner\LoopRunner;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class TemplatingRunnersTest extends TestCase
{
    public function test_http_interpolates_url_headers_and_string_body(): void
    {
        Http::fake(['api.example.com/*' => Http::response(['ok' => true], 200)]);

        $result = (new HttpRequestRunner())->run(
            ['user' => ['id' => 42], 'token' => 'abc', 'name' => 'Ada'],
            [
                'method' => 'POST',
                'url' => 'https://api.example.com/users/{{user.id}}',
                'headers' => ['Authorization' => 'Bearer {{token}}'],
                'body' => '{"name":"{{name}}"}',
            ]
        );

        $this->assertTrue($result['success']);

        Http::assertSent(function (Request $request) {
            return $request->url() === 'https://api.example.com/users/42'
                && $request->hasHeader('Authorization', 'Bearer abc')
                && $request->body() === '{"name":"Ada"}';
        });
    }

    public function test_http_headers_sent_as_a_json_string_are_decoded(): void
    {
        Http::fake(['api.example.com/*' => Http::response([], 200)]);

        (new HttpRequestRunner())->run(
            ['token' => 'abc'],
            [
                'url' => 'https://api.example.com/x',
                'headers' => '{"Authorization":"Bearer {{token}}"}',
            ]
        );

        Http::assertSent(fn (Request $request) => $request->hasHeader('Authorization', 'Bearer abc'));
    }

    public function test_http_interpolates_nested_array_bodies(): void
    {
        Http::fake(['api.example.com/*' => Http::response([], 201)]);

        (new HttpRequestRunner())->run(
            ['order' => ['id' => 7], 'email' => 'ada@example.com'],
            [
                'method' => 'POST',
                'url' => 'https://api.example.com/orders',
                'body' => [
                    'order_id' => '{{order.id}}',
                    'customer' => ['email' => '{{email}}'],
                    'static' => 3,
                ],
            ]
        );

        Http::assertSent(function (Request $request) {
            $payload = json_decode($request->body(), true);

            return $payload['order_id'] === '7'
                && $payload['customer']['email'] === 'ada@example.com'
                && $payload['static'] === 3;
        });
    }

    public function test_http_exposes_json_and_reports_failures(): void
    {
        Http::fake([
            'api.example.com/ok' => Http::response(['id' => 9, 'status' => 'done'], 200),
            'api.example.com/bad' => Http::response(['error' => 'nope'], 422),
        ]);

        $runner = new HttpRequestRunner();

        $ok = $runner->run([], ['url' => 'https://api.example.com/ok']);
        $this->assertTrue($ok['success']);
        $this->assertSame('done', $ok['data']['json']['status']);
        $this->assertSame(9, $ok['data']['json']['id']);

        $bad = $runner->run([], ['url' => 'https://api.example.com/bad']);
        $this->assertFalse($bad['success']);
        $this->assertSame(422, $bad['status']);
        $this->assertStringContainsString('HTTP 422', $bad['error']);
    }

    public function test_email_interpolates_recipient_subject_and_body(): void
    {
        Mail::fake();

        $result = (new EmailRunner())->run(
            ['customer' => ['email' => 'ada@example.com', 'name' => 'Ada'], 'order_id' => 7],
            [
                'to' => '{{customer.email}}',
                'subject' => 'Order {{order_id}} confirmed',
                'body' => 'Hello {{customer.name}}, your order {{order_id}} is ready.',
            ]
        );

        $this->assertTrue($result['success']);
        $this->assertSame('ada@example.com', $result['to']);
        $this->assertSame('Order 7 confirmed', $result['subject']);
        $this->assertSame('Hello Ada, your order 7 is ready.', $result['body']);
    }

    public function test_email_rejects_an_invalid_address_after_interpolation(): void
    {
        Mail::fake();

        $result = (new EmailRunner())->run(['name' => 'Ada'], ['to' => '{{name}}', 'subject' => 'x', 'body' => 'y']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('Invalid recipient', $result['error']);
    }

    public function test_loop_condition_value_is_interpolated(): void
    {
        $result = (new LoopRunner())->run(
            ['target' => 2, 'count' => 2, '_loop_iteration' => 2],
            [
                'condition_field' => 'count',
                'condition_operator' => '==',
                'condition_value' => '{{target}}',
            ]
        );

        $this->assertTrue($result['loop_complete']);
        $this->assertSame('condition_met', $result['data']['_loop_exit_reason']);
    }

    public function test_condition_expected_value_is_interpolated(): void
    {
        $result = (new ConditionRunner())->run(
            ['expected' => 'active', 'order' => ['status' => 'active']],
            [
                'field' => 'order.status',
                'operator' => 'equals',
                'value' => '{{expected}}',
            ]
        );

        $this->assertTrue($result['result']);
    }
}
