<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Log;

class Integration extends Model
{
    protected $fillable = [
        'workspace_id',
        'type',
        'config_encrypted',
    ];

    protected $hidden = ['config_encrypted'];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    /**
     * Decrypted credentials. Never serialised: `config_encrypted` is hidden and
     * this attribute is only read by the runtime (runners, controllers).
     */
    protected function config(): Attribute
    {
        return Attribute::make(
            get: function (): array {
                if (empty($this->config_encrypted)) {
                    return [];
                }

                try {
                    $decoded = json_decode(decrypt($this->config_encrypted), true);

                    return is_array($decoded) ? $decoded : [];
                } catch (\Throwable $e) {
                    // Wrong APP_KEY or tampered payload: never leak, never 500.
                    Log::warning('Integration config could not be decrypted', [
                        'integration_id' => $this->id,
                        'error' => $e->getMessage(),
                    ]);

                    return [];
                }
            },
        );
    }

    public function hasConfig(): bool
    {
        return $this->config !== [];
    }

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}
