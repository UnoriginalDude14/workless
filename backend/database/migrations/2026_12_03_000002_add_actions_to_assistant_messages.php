<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The Assistant can now act, so a turn is not only a question or an answer: an
 * executed action is a third kind of message, with its payload.
 *
 * `data` holds {action, params, ok, execution_id, error} so the page can render a
 * card and link to the run without parsing prose.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->setRoles(['user', 'assistant', 'action']);

        Schema::table('assistant_messages', function (Blueprint $table) {
            $table->jsonb('data')->nullable()->after('content');
        });
    }

    public function down(): void
    {
        Schema::table('assistant_messages', function (Blueprint $table) {
            $table->dropColumn('data');
        });

        $this->setRoles(['user', 'assistant']);
    }

    /**
     * @param  list<string>  $values
     */
    private function setRoles(array $values): void
    {
        $connection = Schema::getConnection();

        if ($connection->getDriverName() === 'pgsql') {
            $list = implode("', '", $values);
            $connection->statement('ALTER TABLE assistant_messages DROP CONSTRAINT IF EXISTS assistant_messages_role_check');
            $connection->statement(
                "ALTER TABLE assistant_messages ADD CONSTRAINT assistant_messages_role_check CHECK (role IN ('{$list}'))"
            );

            return;
        }

        Schema::table('assistant_messages', function (Blueprint $table) use ($values) {
            $table->enum('role', $values)->change();
        });
    }
};
