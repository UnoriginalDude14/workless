<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/**
 * The route count is quoted in docs/api.md so a contributor can tell whether
 * their clone is healthy. Keeping the number honest is the guard #34 asked for:
 * adding a route without updating the doc fails here instead of shipping a page
 * that contradicts the router.
 */
class DocumentationTest extends TestCase
{
    public function test_the_documented_api_route_count_matches_the_router(): void
    {
        $documented = $this->documentedRouteCount();

        $this->assertNotNull($documented, 'docs/api.md no longer states the API route count.');

        $actual = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => str_starts_with($route->uri(), 'api/'))
            ->count();

        $this->assertSame(
            $actual,
            $documented,
            "docs/api.md says {$documented} routes but the router has {$actual}: update the count."
        );
    }

    private function documentedRouteCount(): ?int
    {
        // base_path() is backend/; the docs live at the repository root.
        $doc = file_get_contents(base_path('../docs/api.md'));

        if ($doc === false || preg_match('/#\s*(\d+)\s+routes?\b/', $doc, $matches) !== 1) {
            return null;
        }

        return (int) $matches[1];
    }
}
