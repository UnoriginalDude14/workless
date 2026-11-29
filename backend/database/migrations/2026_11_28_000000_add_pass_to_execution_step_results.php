<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A step inside a loop runs several times in the same execution. The result row
 * keeps the latest pass, and `pass` says how many times the step ran — without
 * it a loop looked like a single execution in the timeline.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('execution_step_results', function (Blueprint $table) {
            $table->unsignedSmallInteger('pass')->default(1)->after('attempt_number');
        });
    }

    public function down(): void
    {
        Schema::table('execution_step_results', function (Blueprint $table) {
            $table->dropColumn('pass');
        });
    }
};
