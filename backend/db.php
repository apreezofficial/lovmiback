<?php
declare(strict_types=1);

function db(): PDO
{
    static $db = null;
    if ($db) return $db;
    $path = (string) config('database');
    if ($path !== ':memory:' && !is_dir(dirname($path))) mkdir(dirname($path), 0700, true);
    $db = new PDO('sqlite:' . $path, options: [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $db->exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON');
    if ((int) $db->query('PRAGMA user_version')->fetchColumn() < 1) {
        $db->exec(<<<'SQL'
        BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            token_hash TEXT NOT NULL UNIQUE,
            timezone TEXT NOT NULL,
            push_endpoint TEXT,
            seen_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS characters (
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
            name TEXT NOT NULL, age INTEGER NOT NULL, pronouns TEXT NOT NULL, vibe TEXT NOT NULL,
            about TEXT NOT NULL, chattiness TEXT NOT NULL, pitch REAL NOT NULL, look TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '', notes_at INTEGER NOT NULL, notes_upto INTEGER NOT NULL DEFAULT 0,
            next_mode TEXT NOT NULL DEFAULT 'first', next_at INTEGER NOT NULL,
            busy_until INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '',
            unanswered INTEGER NOT NULL DEFAULT 0,
            online_at INTEGER NOT NULL, read_at INTEGER NOT NULL DEFAULT 0, user_read_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS characters_user ON characters (user_id);
        CREATE INDEX IF NOT EXISTS characters_next ON characters (next_at);
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            character_id TEXT NOT NULL REFERENCES characters ON DELETE CASCADE,
            sender TEXT NOT NULL CHECK (sender IN ('me', 'them')),
            text TEXT NOT NULL, at INTEGER NOT NULL,
            spoken INTEGER NOT NULL DEFAULT 0, call_seconds INTEGER
        );
        CREATE INDEX IF NOT EXISTS messages_chat ON messages (character_id, at);
        CREATE TABLE IF NOT EXISTS hits (name TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
        PRAGMA user_version = 1;
        COMMIT;
        SQL);
    }
    if ((int) $db->query('PRAGMA user_version')->fetchColumn() < 2) {
        $db->exec('BEGIN IMMEDIATE');
        // Another request may have made the change while this one waited.
        if ((int) $db->query('PRAGMA user_version')->fetchColumn() < 2) {
            $db->exec("ALTER TABLE characters ADD COLUMN face TEXT NOT NULL DEFAULT ''; PRAGMA user_version = 2");
        }
        $db->exec('COMMIT');
    }
    return $db;
}

function run(string $sql, array $values = []): PDOStatement
{
    $statement = db()->prepare($sql);
    $statement->execute($values);
    return $statement;
}

function one(string $sql, array $values = []): ?array
{
    return run($sql, $values)->fetch() ?: null;
}

/** Changes some columns of one character. Column names always come from our own code. */
function set_character(string $id, array $columns): void
{
    $set = implode(', ', array_map(fn ($name) => "$name = ?", array_keys($columns)));
    run("UPDATE characters SET $set WHERE id = ?", [...array_values($columns), $id]);
}

function add_message(string $character, string $sender, string $text, int $at, bool $spoken = false, ?int $callSeconds = null): void
{
    run('INSERT INTO messages (character_id, sender, text, at, spoken, call_seconds) VALUES (?, ?, ?, ?, ?, ?)',
        [$character, $sender, $text, $at, (int) $spoken, $callSeconds]);
}

/** Counts something in a time window and says whether it is still allowed. */
function allow(string $name, int $limit, int $window): bool
{
    $now = now();
    $count = run('INSERT INTO hits VALUES (?, 1, ?) ON CONFLICT (name) DO UPDATE SET
        count = CASE WHEN reset_at < ? THEN 1 ELSE count + 1 END,
        reset_at = CASE WHEN reset_at < ? THEN excluded.reset_at ELSE reset_at END
        RETURNING count', [$name, $now + $window, $now, $now])->fetchColumn();
    return $count <= $limit;
}
