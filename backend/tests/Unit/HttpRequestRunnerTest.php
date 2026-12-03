<?php

namespace Tests\Unit;

use App\Services\StepRunner\HttpRequestRunner;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class HttpRequestRunnerTest extends TestCase
{
    public function test_loopback_is_refused(): void
    {
        Http::fake();

        $result = (new HttpRequestRunner)->run([], ['url' => 'http://127.0.0.1/admin']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('private or reserved', $result['error']);
        $this->assertStringContainsString('127.0.0.1', $result['error']);
        Http::assertNothingSent();
    }

    public function test_the_metadata_endpoint_is_refused(): void
    {
        Http::fake();

        $result = (new HttpRequestRunner)->run([], [
            'url' => 'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
        ]);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('169.254.169.254', $result['error']);
        Http::assertNothingSent();
    }

    public function test_a_name_resolving_to_a_private_address_is_refused(): void
    {
        Http::fake();

        // `localhost` is a name, not a literal IP: the check has to resolve it,
        // otherwise a public-looking name would reach the loopback.
        $result = (new HttpRequestRunner)->run([], ['url' => 'http://localhost:8000/api/auth/me']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('127.0.0.1', $result['error']);
        Http::assertNothingSent();
    }

    public function test_a_private_literal_is_refused(): void
    {
        Http::fake();

        foreach (['http://10.0.0.5/', 'http://192.168.1.1/', 'http://172.16.0.1/', 'http://[::1]/'] as $url) {
            $result = (new HttpRequestRunner)->run([], ['url' => $url]);

            $this->assertFalse($result['success'], $url.' should be refused');
        }

        Http::assertNothingSent();
    }

    public function test_another_scheme_is_refused(): void
    {
        Http::fake();

        $result = (new HttpRequestRunner)->run([], ['url' => 'file:///etc/passwd']);

        $this->assertFalse($result['success']);
        $this->assertStringContainsString('http://', $result['error']);
        Http::assertNothingSent();
    }

    public function test_a_public_url_is_called_and_a_redirect_is_not_followed(): void
    {
        Http::fake([
            'https://public.example/start' => Http::response('', 302, [
                'Location' => 'http://127.0.0.1/secret',
            ]),
        ]);

        $result = (new HttpRequestRunner)->run([], ['url' => 'https://public.example/start']);

        // The 3xx comes back as the step result: nothing chases the Location
        // header into a target the guard would have refused.
        $this->assertSame(302, $result['status']);
        $this->assertSame('', $result['body']);
        Http::assertSentCount(1);
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '127.0.0.1'));
    }

    public function test_the_opt_in_allows_a_private_target(): void
    {
        config(['workless.http.allow_private' => true]);

        Http::fake(['http://192.168.1.10/status' => Http::response(['ok' => true], 200)]);

        $result = (new HttpRequestRunner)->run([], ['url' => 'http://192.168.1.10/status']);

        $this->assertTrue($result['success']);
        $this->assertSame(200, $result['status']);
    }
}
