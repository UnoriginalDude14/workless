<?php

namespace App\Rules;

use App\Services\StepRunner\StepRunnerService;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

class ValidStepType implements ValidationRule
{
    /**
     * Reject a step type that no runner can execute and no trigger resolves,
     * naming the accepted types so the caller can show a useful error.
     */
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $types = app(StepRunnerService::class)->validStepTypes();

        if (! in_array((string) $value, $types, true)) {
            $fail('Unknown step type "'.$value.'". Accepted: '.implode(', ', $types));
        }
    }
}
