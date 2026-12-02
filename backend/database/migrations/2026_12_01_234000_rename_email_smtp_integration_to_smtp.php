<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // The integrations page used to save the SMTP credential under
        // `email_smtp`; the resolver reads `smtp`. Rename the existing rows.
        DB::table('integrations')->where('type', 'email_smtp')->update(['type' => 'smtp']);
    }

    public function down(): void
    {
        // Best-effort reverse of a data migration (rollback restores the old,
        // broken name for every SMTP credential).
        DB::table('integrations')->where('type', 'smtp')->update(['type' => 'email_smtp']);
    }
};
