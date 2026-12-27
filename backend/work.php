<?php
declare(strict_types=1);

/** Characters stop texting first when the user hasn't opened the app for this long. */
const GONE_AFTER = 7 * DAY;
const MAX_TRIES = 5;

function history(string $id): array
{
    // Notes left after a call have no text.
    $rows = run("SELECT id, sender, text FROM messages WHERE character_id = ? AND text != '' ORDER BY at, id", [$id])->fetchAll();
    return recent($rows);
}

function last_sent(string $id): int
{
    return (int) run("SELECT max(id) FROM messages WHERE character_id = ? AND sender = 'me'", [$id])->fetchColumn();
}

/** Finds characters with something to do now, for one user or for everyone. */
function due(?int $user = null, int $limit = 20): array
{
    $now = now();
    return run("SELECT c.id FROM characters c JOIN users u ON u.id = c.user_id
        WHERE c.next_at <= ? AND c.busy_until < ? AND c.tries < ? AND (? IS NULL OR c.user_id = ?)
        AND (c.next_mode = 'reply' OR (c.unanswered < ? AND u.seen_at > ?))
        ORDER BY c.next_mode = 'reply' DESC, c.next_at LIMIT ?",
        [$now, $now, MAX_TRIES, $user, $user, MAX_UNANSWERED, $now - GONE_AFTER, $limit])->fetchAll(PDO::FETCH_COLUMN);
}

/** Lets one character read and answer, or text first. Safe to call twice at once. */
function take_turn(string $id): void
{
    $start = now();
    // Only one of cron and the open app gets to do this.
    if (!run('UPDATE characters SET busy_until = ? WHERE id = ? AND next_at <= ? AND busy_until < ?', [$start + 90_000, $id, $start, $start])->rowCount()) return;
    $c = one('SELECT * FROM characters WHERE id = ?', [$id]);
    $user = one('SELECT * FROM users WHERE id = ?', [$c['user_id']]);
    $mode = $c['next_mode'];
    $timezone = $user['timezone'];

    if ($mode === 'first' && ($morning = skip_night($start, $timezone)) !== $start) {
        set_character($id, ['next_at' => $morning, 'busy_until' => 0]);
        return;
    }
    set_character($id, ['online_at' => $start] + ($mode === 'reply' ? ['read_at' => $start] : []));
    $sent = last_sent($id);
    try {
        $lines = bubbles(character_says($c, history($id), $mode, $timezone));
    } catch (Throwable $e) {
        if (!$e instanceof Problem) error_log((string) $e);
        $tries = $c['tries'] + 1;
        run('UPDATE characters SET busy_until = 0, tries = ?, next_at = ?, error = ? WHERE id = ? AND next_mode = ?', [
            $tries, now() + $tries * 5 * MINUTE,
            // Nobody asked for a first text, so a failure stays quiet.
            $mode === 'reply' ? ($e instanceof Problem ? $e->getMessage() : 'Something went wrong. Try again.') : '',
            $id, $mode,
        ]);
        return;
    }

    db()->exec('BEGIN IMMEDIATE');
    if (last_sent($id) !== $sent) {
        // The user wrote more meanwhile, so answer all of it instead.
        set_character($id, ['busy_until' => 0]);
        db()->exec('COMMIT');
        return;
    }
    // Each bubble appears after the time it takes to type. Waiting for Claude counts as typing.
    // Bubbles still on their way from an earlier reply come first.
    $previous = (int) run('SELECT max(at) FROM messages WHERE character_id = ?', [$id])->fetchColumn();
    $at = max(now(), max($start, $previous) + typing_time($lines[0]));
    foreach ($lines as $i => $line) {
        if ($i > 0) $at += typing_time($line);
        add_message($id, 'them', $line, $at);
    }
    set_character($id, [
        'busy_until' => 0, 'tries' => 0, 'error' => '', 'online_at' => $at,
        'unanswered' => $c['unanswered'] + 1, 'next_mode' => 'first', 'next_at' => next_text($c['chattiness'], $timezone),
    ]);
    db()->exec('COMMIT');
    if ($user['seen_at'] < now() - 12_000) notify($user);
}

/** Refreshes memories once a day, or sooner in a busy chat. Returns how many it did. */
function refresh_notes(int $limit = 5): int
{
    $rows = run("SELECT c.*, u.timezone, count(m.id) AS fresh, max(m.id) AS newest FROM characters c
        JOIN users u ON u.id = c.user_id JOIN messages m ON m.character_id = c.id AND m.id > c.notes_upto AND m.text != ''
        WHERE u.seen_at > ? GROUP BY c.id HAVING fresh >= 60 OR c.notes_at < ? ORDER BY c.notes_at LIMIT ?",
        [now() - 3 * DAY, now() - 20 * HOUR, $limit])->fetchAll();
    foreach ($rows as $c) {
        // Set first, so a failure waits an hour instead of repeating every minute.
        set_character($c['id'], ['notes_at' => now() - 19 * HOUR]);
        $chat = run("SELECT sender, text FROM messages WHERE character_id = ? AND id > ? AND id <= ? AND text != '' ORDER BY at, id",
            [$c['id'], $c['notes_upto'], $c['newest']])->fetchAll();
        try {
            $notes = update_notes($c, array_slice($chat, -200), $c['timezone']);
            set_character($c['id'], ['notes' => $notes, 'notes_at' => now(), 'notes_upto' => $c['newest']]);
        } catch (Problem $e) {
            error_log("Notes for {$c['id']}: {$e->getMessage()}");
        }
    }
    return count($rows);
}
