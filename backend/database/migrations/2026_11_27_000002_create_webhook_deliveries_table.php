<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Webhook replay protection: one delivery per (trigger, idempotency key).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('webhook_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('webhook_trigger_id')->constrained()->cascadeOnDelete();
            $table->string('idempotency_key', 191);
            $table->foreignId('execution_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();

            $table->unique(['webhook_trigger_id', 'idempotency_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('webhook_deliveries');
    }
};
