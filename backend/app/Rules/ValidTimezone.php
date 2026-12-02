<?php

namespace App\Rules;

use Closure;
use DateTimeZone;
use Illuminate\Contracts\Validation\ValidationRule;

class ValidTimezone implements ValidationRule
{
    /**
     * Reject a timezone the scheduler could never resolve (e.g. a typo), so a
     * schedule is refused at write time instead of failing on every tick.
     */
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! in_array((string) $value, DateTimeZone::listIdentifiers(), true)) {
            $fail('The '.$attribute.' must be a valid IANA timezone, e.g. "Europe/Paris".');
        }
    }
}
