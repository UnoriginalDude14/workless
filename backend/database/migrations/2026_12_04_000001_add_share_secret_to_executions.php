<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A run can be shared as a read-only document, without giving anyone an account.
 *
 * The secret travels **inside the signed URL**, so the signature covers it: the
 * link stops working the moment the column is cleared, without a share table and
 * without a revocation list. Nullable, so every existing execution simply has
 * nothing to share.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('executions', function (Blueprint $table) {
            $table->string('share_secret', 64)->nullable()->after('error_message');
        });
    }

    public function down(): void
    {
        Schema::table('executions', function (Blueprint $table) {
            $table->dropColumn('share_secret');
        });
    }
};
