<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A run that kept going after a handled step failure ends as
 * `completed_with_errors`, a value the original enum did not allow: on
 * PostgreSQL the final update failed and the run was lost.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->setValues(['pending', 'running', 'paused', 'completed', 'failed', 'cancelled', 'completed_with_errors']);
    }

    public function down(): void
    {
        $this->setValues(['pending', 'running', 'paused', 'completed', 'failed', 'cancelled']);
    }

    /**
     * @param  list<string>  $values
     */
    private function setValues(array $values): void
    {
        $connection = Schema::getConnection();

        if ($connection->getDriverName() === 'pgsql') {
            $list = implode("', '", $values);
            $connection->statement('ALTER TABLE executions DROP CONSTRAINT IF EXISTS executions_status_check');
            $connection->statement(
                "ALTER TABLE executions ADD CONSTRAINT executions_status_check CHECK (status IN ('{$list}'))"
            );

            return;
        }

        Schema::table('executions', function (Blueprint $table) use ($values) {
            $table->enum('status', $values)->default('pending')->change();
        });
    }
};
