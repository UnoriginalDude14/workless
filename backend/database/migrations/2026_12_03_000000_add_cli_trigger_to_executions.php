<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The CLI starts executions too, and Postgres enforces `triggered_by` with a
 * CHECK constraint: without this value the insert fails. SQLite has no such
 * constraint, which is exactly why the CI (Postgres) caught it and the local
 * run did not.
 *
 * Provenance is part of the product's argument — "who started this run" — so the
 * CLI says `cli` rather than reusing `manual`.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->setValues(['manual', 'webhook', 'schedule', 'sub_workflow', 'cli']);
    }

    public function down(): void
    {
        $this->setValues(['manual', 'webhook', 'schedule', 'sub_workflow']);
    }

    /**
     * @param  list<string>  $values
     */
    private function setValues(array $values): void
    {
        $connection = Schema::getConnection();

        if ($connection->getDriverName() === 'pgsql') {
            $list = implode("', '", $values);
            $connection->statement('ALTER TABLE executions DROP CONSTRAINT IF EXISTS executions_triggered_by_check');
            $connection->statement(
                "ALTER TABLE executions ADD CONSTRAINT executions_triggered_by_check CHECK (triggered_by IN ('{$list}'))"
            );

            return;
        }

        Schema::table('executions', function (Blueprint $table) use ($values) {
            $table->enum('triggered_by', $values)->change();
        });
    }
};
