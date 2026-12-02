<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Cache;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // Rate-limit state lives in the cache; start each test clean so a
        // global throttle cannot leak across the suite.
        Cache::flush();
    }
}
