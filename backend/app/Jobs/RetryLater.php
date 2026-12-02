<?php

namespace App\Jobs;

use RuntimeException;

/**
 * Signals that a step's delayed retry yielded the worker: the job is released
 * for the backoff window instead of the worker sleeping in place.
 */
final class RetryLater extends RuntimeException
{
    public int $delayMs;

    public function __construct(int $delayMs)
    {
        parent::__construct("Retrying in {$delayMs} ms.");

        $this->delayMs = $delayMs;
    }
}
