<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A schedule created from a builder node belongs to that node: editing the
 * node updates it, deleting the node removes it, and a row somebody created on
 * the Schedules page (step_id null) is never touched.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('schedules', function (Blueprint $table) {
            $table->foreignId('step_id')
                ->nullable()
                ->after('workflow_id')
                ->constrained('steps')
                ->cascadeOnDelete();

            $table->unique('step_id');
        });
    }

    public function down(): void
    {
        Schema::table('schedules', function (Blueprint $table) {
            $table->dropUnique(['step_id']);
            $table->dropConstrainedForeignId('step_id');
        });
    }
};
