<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workflows', function (Blueprint $table) {
            $table->index('workspace_id');
        });

        Schema::table('executions', function (Blueprint $table) {
            $table->index('workflow_id');
            $table->index('status');
            $table->index(['workflow_id', 'created_at']);
        });

        Schema::table('steps', function (Blueprint $table) {
            $table->index('workflow_id');
        });

        Schema::table('execution_step_results', function (Blueprint $table) {
            $table->index('execution_id');
        });

        Schema::table('execution_logs', function (Blueprint $table) {
            $table->index('execution_id');
        });
    }

    public function down(): void
    {
        Schema::table('workflows', function (Blueprint $table) {
            $table->dropIndex(['workspace_id']);
        });

        Schema::table('executions', function (Blueprint $table) {
            $table->dropIndex(['workflow_id']);
            $table->dropIndex(['status']);
            $table->dropIndex(['workflow_id', 'created_at']);
        });

        Schema::table('steps', function (Blueprint $table) {
            $table->dropIndex(['workflow_id']);
        });

        Schema::table('execution_step_results', function (Blueprint $table) {
            $table->dropIndex(['execution_id']);
        });

        Schema::table('execution_logs', function (Blueprint $table) {
            $table->dropIndex(['execution_id']);
        });
    }
};
