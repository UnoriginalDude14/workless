<?php

/**
 * Starter workflows. Instantiating one copies its steps and connections into
 * the caller's workspace; nothing is linked back to the template afterwards.
 */
return [
    'slack-notify' => [
        'name' => 'Webhook → Slack',
        'description' => 'Notifie un salon Slack à chaque appel du webhook.',
        'category' => 'Notifications',
        'icon' => 'Zap',
        'steps' => [
            [
                'key' => 'hook', 'type' => 'webhook', 'label' => 'Webhook entrant',
                'config' => [], 'x' => 0, 'y' => 120,
            ],
            [
                'key' => 'notify', 'type' => 'slack_message', 'label' => 'Notifier Slack',
                'config' => [
                    'webhook_url' => '',
                    'text' => 'Nouvel événement reçu : {{input}}',
                ], 'x' => 280, 'y' => 120,
            ],
        ],
        'connections' => [
            ['from' => 'hook', 'to' => 'notify'],
        ],
    ],

    'ai-triage' => [
        'name' => 'Triage IA → Discord',
        'description' => 'Classe un ticket entrant avec un LLM, puis prévient Discord.',
        'category' => 'IA',
        'icon' => 'Workflow',
        'steps' => [
            [
                'key' => 'hook', 'type' => 'webhook', 'label' => 'Ticket entrant',
                'config' => [], 'x' => 0, 'y' => 120,
            ],
            [
                'key' => 'triage', 'type' => 'ai', 'label' => 'Classer le ticket',
                'config' => [
                    'provider' => 'openai',
                    'model' => 'gpt-4o-mini',
                    'prompt' => "Classe ce ticket en une phrase, puis donne sa priorité (urgent/normal) :\n{{input}}",
                    'max_tokens' => 200,
                ], 'x' => 280, 'y' => 120,
            ],
            [
                'key' => 'notify', 'type' => 'discord_message', 'label' => 'Prévenir Discord',
                'config' => [
                    'webhook_url' => '',
                    'content' => "Ticket classé : {{response}}",
                ], 'x' => 560, 'y' => 120,
            ],
        ],
        'connections' => [
            ['from' => 'hook', 'to' => 'triage'],
            ['from' => 'triage', 'to' => 'notify'],
        ],
    ],

    'daily-report' => [
        'name' => 'Rapport quotidien par email',
        'description' => 'Interroge une URL de statut chaque matin et envoie le résultat par email.',
        'category' => 'Monitoring',
        'icon' => 'Clock',
        'steps' => [
            [
                'key' => 'cron', 'type' => 'schedule', 'label' => 'Chaque matin',
                'config' => [], 'x' => 0, 'y' => 160,
            ],
            [
                'key' => 'fetch', 'type' => 'http_request', 'label' => 'Lire le statut',
                'config' => [
                    'method' => 'GET',
                    'url' => 'https://status.example.com/api/summary',
                    'headers' => '{}',
                    'timeout' => 15,
                ], 'x' => 280, 'y' => 160,
            ],
            [
                'key' => 'mail', 'type' => 'email', 'label' => 'Envoyer le rapport',
                'config' => [
                    'to' => '',
                    'subject' => 'Rapport quotidien',
                    'body' => "Statut du jour :\n{{body}}",
                ], 'x' => 560, 'y' => 160,
            ],
        ],
        'connections' => [
            ['from' => 'cron', 'to' => 'fetch'],
            ['from' => 'fetch', 'to' => 'mail'],
        ],
    ],
];
