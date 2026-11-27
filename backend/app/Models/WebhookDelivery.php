<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WebhookDelivery extends Model
{
    protected $fillable = [
        'webhook_trigger_id',
        'idempotency_key',
        'execution_id',
    ];

    public function trigger(): BelongsTo
    {
        return $this->belongsTo(WebhookTrigger::class, 'webhook_trigger_id');
    }

    public function execution(): BelongsTo
    {
        return $this->belongsTo(Execution::class);
    }
}
