<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The Assistant starts runs too. Same constraint as the CLI value: Postgres and
 * SQLite both enforce `triggered_by`, and a missing value fails the insert at
 * the worst moment — after the agent already answered.
 *
 * Provenance is the product's argument, so the run says `assistant` rather than
 * borrowing `manual`.
 */
return new class extends Migration
{
    /** @var list<string> */
    private const VALUES = ['manual', 'webhook', 'schedule', 'sub_workflow', 'cli', 'assistant'];

    public function up(): void
    {
        $this->setValues(self::VALUES);
    }

    public function down(): void
    {
        $this->setValues(['manual', 'webhook', 'schedule', 'sub_workflow', 'cli']);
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
