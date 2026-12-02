<?php

namespace App\Rules;

use Closure;
use Cron\CronExpression;
use Illuminate\Contracts\Validation\ValidationRule;

class ValidCronExpression implements ValidationRule
{
    /**
     * Reject a cron expression the scheduler could never parse, so a schedule
     * is refused at write time instead of silently never firing.
     */
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! CronExpression::isValidExpression((string) $value)) {
            $fail('The '.$attribute.' must be a valid cron expression (five fields: minute, hour, day of month, month, day of week), e.g. "*/5 * * * *".');
        }
    }
}
