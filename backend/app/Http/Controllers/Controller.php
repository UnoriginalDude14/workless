<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;

abstract class Controller
{
    /**
     * Clamp a pagination size to a sane range.
     *
     * A value of 0 or negative falls back to the default (the spec requires
     * the default, not 1), anything above the maximum is capped. Kept here as
     * the single source of truth so no endpoint can pass an unbounded
     * per_page again.
     */
    protected function perPage(Request $request, int $default = 20, int $max = 100): int
    {
        $perPage = $request->integer('per_page', $default);

        return $perPage <= 0 ? $default : min($perPage, $max);
    }
}
