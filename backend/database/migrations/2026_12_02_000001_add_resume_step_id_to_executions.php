<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The resume cursor used to live in `executions.input_data`, next to the real
 * payload: a finished run kept `_resume_from_step_id` for ever, and retrying it
 * "from the start" then reused the cursor and skipped the first step. It is
 * dispatcher state, not an input, so it gets its own column — and the
 * dispatcher clears it when the run reaches a terminal status.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('executions', function (Blueprint $table) {
            $table->foreignId('resume_step_id')
                ->nullable()
                ->after('workflow_version_id')
                ->constrained('steps')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('executions', function (Blueprint $table) {
            $table->dropConstrainedForeignId('resume_step_id');
        });
    }
};
