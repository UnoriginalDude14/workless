<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Cron triggers: a schedule row only fires if this command runs every minute.
// `schedule:work` (or the cron entry) is what keeps scheduled workflows alive.
Schedule::command('schedule:check')->everyMinute()->withoutOverlapping();
