<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * `duration_ms` was a 32-bit integer: 2 147 483 647 ms, about 24.8 days.
 *
 * An execution's duration is measured from `started_at`, and a run can now stay
 * paused on an approval for as long as the person takes — resume it after a
 * month and the value overflows. Postgres answers `value "…" is out of range for
 * type integer` and the UPDATE fails, so the run cannot even be closed. The
 * column is widened rather than clamped: a duration that large is real, and
 * silently reporting 24 days would be the same lie this project keeps removing.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('executions', function (Blueprint $table) {
            $table->bigInteger('duration_ms')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('executions', function (Blueprint $table) {
            $table->integer('duration_ms')->nullable()->change();
        });
    }
};
