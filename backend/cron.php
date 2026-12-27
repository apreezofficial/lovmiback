<?php
// Run this every minute:  * * * * * php /path/to/lovmiback/backend/cron.php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);
require __DIR__ . '/bootstrap.php';

db();
// If the last run is still going, let it finish.
$lock = fopen(sys_get_temp_dir() . '/lovmiback-' . md5((string) config('database')) . '.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0);

// Cron can only start once a minute, so stay and check every two seconds.
$end = now() + (in_array('--once', $argv, true) ? 0 : 55_000);
do {
    foreach (due() as $id) take_turn($id);
    if (now() < $end) sleep(2);
} while (now() < $end);

refresh_notes();
run('DELETE FROM hits WHERE reset_at < ?', [now()]);
