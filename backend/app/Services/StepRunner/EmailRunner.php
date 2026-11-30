<?php

namespace App\Services\StepRunner;

use Illuminate\Mail\Mailer;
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
            $compose = function ($message) use ($to, $subject, $config) {
                $message->to($to)->subject($subject);

                if (! empty($config['from_address'])) {
                    $message->from(
                        (string) $config['from_address'],
                        (string) ($config['from_name'] ?? '')
                    );
                }
            };

            // An `smtp` integration (host/port/username/password) becomes a
            // dedicated mailer, so the workspace's own server is used without
            // touching the application's default mail configuration. Without
            // one, the application mailer is used exactly as before.
            $mailer = $this->integrationMailer($config);

            if ($mailer === null) {
                Mail::raw($body, $compose);
            } else {
                $mailer->raw($body, $compose);
            }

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

    /**
     * @param  array<string, mixed>  $config
     */
    private function integrationMailer(array $config): ?Mailer
    {
        $host = trim((string) ($config['host'] ?? ''));

        if ($host === '') {
            return null;
        }

        config(['mail.mailers.integration' => [
            'transport' => 'smtp',
            'host' => $host,
            'port' => (int) ($config['port'] ?? 587),
            'username' => $config['username'] ?? null,
            'password' => $config['password'] ?? null,
            'encryption' => $config['encryption'] ?? 'tls',
        ]]);

        return Mail::mailer('integration');
    }
}
