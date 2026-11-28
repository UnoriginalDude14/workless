<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Node.js Configuration
    |--------------------------------------------------------------------------
    |
    | Path to the Node.js binary used by the CodeRunner for executing user
    | JavaScript in a sandboxed VM environment.
    |
    */
    // Node.js binary. Defaults to `node` on PATH so the container and any
    // Linux/macOS host work; set WORKLESS_NODE_PATH for a pinned absolute path.
    'node_path' => env('WORKLESS_NODE_PATH', 'node'),

    /*
    |--------------------------------------------------------------------------
    | Sandbox Script Path
    |--------------------------------------------------------------------------
    |
    | Path to the Node.js sandbox script that executes user code in an
    | isolated VM context with timeout.
    |
    */
    'sandbox_path' => env('WORKLESS_SANDBOX_PATH', resource_path('js/sandbox.cjs')),

    /*
    |--------------------------------------------------------------------------
    | Execution retention
    |--------------------------------------------------------------------------
    |
    | Finished executions older than this many days are removed by the daily
    | `workless:purge-executions` command. 0 disables the purge.
    |
    */
    'retention_days' => (int) env('WORKLESS_RETENTION_DAYS', 30),
];
