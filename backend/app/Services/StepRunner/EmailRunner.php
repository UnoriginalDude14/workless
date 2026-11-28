<?php

namespace App\Services\StepRunner;

use Illuminate\Support\Facades\Mail;

class EmailRunner implements StepRunnerInterface
{
    use InterpolatesInput;

    public function run(array $input, array $config): array
    {
        $to = trim($this->interpolate((string) ($config['to'] ?? ''), $input));
        $subject = $this->interpolate((string) ($config['subject'] ?? 'No Subject'), $input);
        $body = $this->interpolate((string) ($config['body'] ?? ''), $input);

        if ($to === '') {
            return [
                'success' => false,
                'error' => 'Recipient email (to) is required.',
            ];
        }

        if (! filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return [
                'success' => false,
                'error' => "Invalid recipient email address: '{$to}'.",
            ];
        }

        try {
            Mail::raw($body, function ($message) use ($to, $subject) {
                $message->to($to)->subject($subject);
            });

            return [
                'success' => true,
                'to' => $to,
                'subject' => $subject,
                'body' => $body,
            ];
        } catch (\Throwable $e) {
            return [
                'success' => false,
                'error' => $e->getMessage(),
            ];
        }
    }
}
