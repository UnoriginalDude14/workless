<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Nested runs are triggered by their parent workflow, not by a human: the
 * executions.triggered_by enum needs the extra value or the insert fails.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->setValues(['manual', 'webhook', 'schedule', 'sub_workflow']);
    }

    public function down(): void
    {
        $this->setValues(['manual', 'webhook', 'schedule']);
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
