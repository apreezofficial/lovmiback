<?php
declare(strict_types=1);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

ini_set('display_errors', PHP_SAPI === 'cli' ? '1' : '0');
ini_set('log_errors', '1');
date_default_timezone_set('UTC');
mb_internal_encoding('UTF-8');

require __DIR__ . '/db.php';
require __DIR__ . '/character.php';
require __DIR__ . '/claude.php';
require __DIR__ . '/face.php';
require __DIR__ . '/push.php';
require __DIR__ . '/work.php';

/** A problem worth showing to the user, with its HTTP status. */
final class Problem extends RuntimeException
{
    public function __construct(string $message, public readonly int $status = 400)
    {
        parent::__construct($message);
    }
}

/** Reads a setting. An environment variable such as LOVMIBACK_MODEL or SIMLI_API_KEY wins over config.php. */
function config(string $key): mixed
{
    static $file = null;
    $file ??= (is_file(__DIR__ . '/config.php') ? require __DIR__ . '/config.php' : []) + require __DIR__ . '/config.example.php';
    $env = getenv((str_ends_with($key, '_api_key') ? '' : 'LOVMIBACK_') . strtoupper($key));
    return $env === false || $env === '' ? ($file[$key] ?? null) : $env;
}

/** The time in milliseconds, the same unit the browser uses. */
function now(): int
{
    return (int) floor(microtime(true) * 1000);
}
