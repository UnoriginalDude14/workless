<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Optional HMAC secret per webhook trigger. When set, deliveries must carry
 * X-Workless-Signature: sha256=<hmac of the raw body>.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('webhook_triggers', function (Blueprint $table) {
            $table->text('secret')->nullable()->after('token');
        });
    }

    public function down(): void
    {
        Schema::table('webhook_triggers', function (Blueprint $table) {
            $table->dropColumn('secret');
        });
    }
};
