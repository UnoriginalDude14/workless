<?php

namespace Tests\Feature;

use Tests\TestCase;

/**
 * The Assistant answers synchronously: `POST /api/assistant/messages` stays open
 * for the whole agent run. Two timeouts therefore have to agree, and they are
 * written in two different languages — PHP config and nginx.conf — so nothing
 * but a test keeps them honest.
 *
 * When nginx gives up first, the browser gets a 504, the backend finishes,
 * **stores the answer**, and the user is told the run failed when it succeeded
 * (#71). Silent, and worse than a visible failure.
 */
class AssistantTimeoutTest extends TestCase
{
    public function test_nginx_waits_longer_for_the_assistant_than_the_assistant_waits_for_the_agent(): void
    {
        $conf = (string) file_get_contents(base_path('../nginx.conf'));
        $server = (int) config('workless.assistant.timeout');

        $this->assertGreaterThan(0, $server, 'WORKLESS_ASSISTANT_TIMEOUT must be a positive number of seconds.');
        $this->assertMatchesRegularExpression(
            '#location ~ \^/api/assistant#',
            $conf,
            'nginx.conf has no location for /api/assistant: the assistant would fall back to the generic 120 s cap.'
        );

        preg_match('#location ~ \^/api/assistant\s*\{(.*?)\n    \}#s', $conf, $block);

        $this->assertNotEmpty($block, 'The /api/assistant location block could not be read from nginx.conf.');

        preg_match('#fastcgi_read_timeout\s+(\d+)s#', $block[1], $timeout);
        $this->assertNotEmpty($timeout, 'The /api/assistant location has no fastcgi_read_timeout.');

        $proxy = (int) $timeout[1];

        $this->assertGreaterThan(
            $server,
            $proxy,
            "nginx waits {$proxy}s for /api/assistant but the assistant waits {$server}s for the agent: "
            .'the answer would be stored after the browser already got a 504. Raise fastcgi_read_timeout in nginx.conf.'
        );
    }

    public function test_the_assistant_routes_are_the_ones_the_location_covers(): void
    {
        // The location is a prefix regex; a route mounted somewhere else would
        // silently fall back to the generic cap.
        $routes = collect(app('router')->getRoutes()->getRoutes())
            ->map(fn ($route) => $route->uri())
            ->filter(fn (string $uri) => str_contains($uri, 'assistant'))
            ->values()
            ->all();

        $this->assertNotEmpty($routes, 'No assistant routes are registered.');

        foreach ($routes as $uri) {
            $this->assertStringStartsWith(
                'api/assistant',
                $uri,
                "Route /{$uri} is an assistant route but would not match nginx's ^/api/assistant location."
            );
        }
    }
}
