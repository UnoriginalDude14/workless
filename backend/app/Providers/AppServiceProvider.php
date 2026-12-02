<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Login is the one endpoint an anonymous attacker can hammer; key it on
        // the email + IP so one account cannot be brute-forced from many IPs.
        RateLimiter::for('login', fn (Request $request) => Limit::perMinute(5)
            ->by(mb_strtolower((string) $request->input('email')).'|'.$request->ip()));

        RateLimiter::for('register', fn (Request $request) => Limit::perHour(10)
            ->by($request->ip()));

        // Incoming webhooks are public: cap them per token and per IP so a leak
        // of one token cannot flood the queue.
        RateLimiter::for('webhook', fn (Request $request) => Limit::perMinute(60)
            ->by((string) $request->route('token').'|'.$request->ip()));

        // Every authenticated route is throttled per token (the Sanctum user).
        RateLimiter::for('api', fn (Request $request) => Limit::perMinute((int) config('workless.rate_limits.api', 120))
            ->by((string) ($request->user()?->id ?? $request->ip())));

        // The endpoints that enqueue work are capped tighter than reads: a
        // client that loops `execute` would otherwise grow the queue unbounded.
        RateLimiter::for('api-write', fn (Request $request) => Limit::perMinute((int) config('workless.rate_limits.api_write', 60))
            ->by((string) ($request->user()?->id ?? $request->ip())));
    }
}
