<?php
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';

const COOKIE = 'lovmiback';
const COOKIE_DAYS = 400;

function send_json(mixed $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function set_token(string $token): void
{
    $secure = ($_SERVER['HTTPS'] ?? 'off') !== 'off' || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    setcookie(COOKIE, $token, ['expires' => time() + COOKIE_DAYS * 86400, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
}

function current_user(): ?array
{
    $token = $_COOKIE[COOKIE] ?? '';
    return is_string($token) && $token !== '' ? one('SELECT * FROM users WHERE token_hash = ?', [hash('sha256', $token)]) : null;
}

function timezone_of(array $body): string
{
    $zone = $body['timezone'] ?? null;
    return is_string($zone) && in_array($zone, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true) ? $zone : 'UTC';
}

/** There is no sign-up. A private cookie remembers who you are. */
function new_user(array $body): array
{
    if (!allow('new:' . hash('sha256', $_SERVER['REMOTE_ADDR'] ?? ''), 50, HOUR)) throw new Problem('Too many new people from this network. Try again later.', 429);
    $token = bin2hex(random_bytes(32));
    set_token($token);
    return one('INSERT INTO users (token_hash, timezone, seen_at) VALUES (?, ?, ?) RETURNING *', [hash('sha256', $token), timezone_of($body), now()]);
}

function own_character(array $user, array $body): array
{
    $id = $body['id'] ?? null;
    return (is_string($id) ? one('SELECT * FROM characters WHERE id = ? AND user_id = ?', [$id, $user['id']]) : null)
        ?? throw new Problem('That character is gone.', 404);
}

function check_limits(array $user): void
{
    if (!allow("minute:{$user['id']}", 20, MINUTE)) throw new Problem('Slow down a little. Try again in a minute.', 429);
    if (!allow("day:{$user['id']}", (int) config('daily_limit'), DAY)) throw new Problem("That's all the messages for today. Come back tomorrow.", 429);
}

function sync(array $user, array $body): array
{
    $now = now();
    $id = $user['id'];
    if (($body['visible'] ?? false) === true) {
        run('UPDATE users SET seen_at = ?, timezone = ? WHERE id = ?', [$now, timezone_of($body), $id]);
        if (is_string($body['open'] ?? null)) run('UPDATE characters SET user_read_at = ? WHERE id = ? AND user_id = ?', [$now, $body['open'], $id]);
        // Browsers cap how long a cookie lasts, so renew it now and then.
        if (random_int(1, 200) === 1) set_token($_COOKIE[COOKIE]);
    }
    $rows = run("SELECT c.*,
        (SELECT count(*) FROM messages m WHERE m.character_id = c.id AND m.sender = 'them' AND NOT m.spoken AND m.at > c.user_read_at AND m.at <= ?) AS unread,
        (SELECT count(*) FROM messages m WHERE m.character_id = c.id AND m.at > ?) AS coming
        FROM characters c WHERE c.user_id = ? ORDER BY c.rowid DESC", [$now, $now, $id])->fetchAll();
    $since = is_int($body['since'] ?? null) ? $body['since'] : 0;
    $messages = run('SELECT * FROM (SELECT m.* FROM messages m JOIN characters c ON c.id = m.character_id
        WHERE c.user_id = ? AND m.at > ? AND m.at <= ? ORDER BY m.at DESC, m.id DESC LIMIT 3000) ORDER BY at, id', [$id, $since, $now])->fetchAll();
    return [
        'now' => $now,
        'faces' => has_faces(),
        'due' => due($id, 1) !== [],
        'characters' => array_map(fn ($c) => [
            'id' => $c['id'], 'name' => $c['name'], 'age' => $c['age'], 'pronouns' => $c['pronouns'],
            'vibe' => json_decode($c['vibe']), 'about' => $c['about'], 'chattiness' => $c['chattiness'],
            'pitch' => $c['pitch'], 'face' => $c['face'], 'look' => json_decode($c['look']), 'unread' => $c['unread'], 'error' => $c['error'],
            'typing' => $c['busy_until'] > $now || $c['coming'] > 0,
            'onlineAt' => min($c['online_at'], $now), 'readAt' => $c['read_at'],
        ], $rows),
        'messages' => array_map(fn ($m) => [
            'id' => (string) $m['id'], 'characterId' => $m['character_id'], 'from' => $m['sender'], 'text' => $m['text'], 'at' => $m['at'],
            'spoken' => (bool) $m['spoken'], 'callSeconds' => $m['call_seconds'],
        ], $messages),
    ];
}

function answer(string $do, array $body): array
{
    $user = current_user();
    if ($do === 'create') {
        $columns = parse_character($body['character'] ?? null);
        $user ??= new_user($body);
        if (run('SELECT count(*) FROM characters WHERE user_id = ?', [$user['id']])->fetchColumn() >= 50) throw new Problem('You have 50 characters already. Delete one first.');
        $columns += [
            'id' => bin2hex(random_bytes(12)), 'user_id' => $user['id'], 'notes_at' => now(), 'online_at' => now(),
            'next_at' => first_text($columns['chattiness'], $user['timezone']),
        ];
        run('INSERT INTO characters (' . implode(', ', array_keys($columns)) . ') VALUES (' . rtrim(str_repeat('?, ', count($columns)), ', ') . ')', array_values($columns));
        return ['id' => $columns['id']];
    }
    if (!$user) {
        if ($do === 'sync') return ['now' => now(), 'faces' => has_faces(), 'due' => false, 'characters' => [], 'messages' => []];
        throw new Problem('Your chats are not on this device.', 401);
    }

    switch ($do) {
        case 'sync':
            return sync($user, $body);

        case 'work':
            // The page calls this when someone is due, so replies don't wait for cron.
            ignore_user_abort(true);
            set_time_limit(100);
            foreach (due($user['id'], 3) as $id) take_turn($id);
            return ['ok' => true];

        case 'update':
            $c = own_character($user, $body);
            $columns = parse_character($body['character'] ?? null);
            if ($columns['chattiness'] !== $c['chattiness'] && $c['next_mode'] === 'first') $columns['next_at'] = next_text($columns['chattiness'], $user['timezone']);
            set_character($c['id'], $columns);
            return ['ok' => true];

        case 'delete':
            run('DELETE FROM characters WHERE id = ?', [own_character($user, $body)['id']]);
            return ['ok' => true];

        case 'send':
            $c = own_character($user, $body);
            $text = text_field($body['text'] ?? null, 'Message', 2000);
            if ($text === '') throw new Problem('Message is missing or too long.');
            check_limits($user);
            $now = now();
            add_message($c['id'], 'me', $text, $now);
            $waiting = $c['next_mode'] === 'reply' && $c['error'] === '';
            // If they were already about to answer, give the user a moment to finish typing.
            $next = $now + reply_delay($c['chattiness'], $c['online_at'] > $now - 3 * MINUTE);
            set_character($c['id'], ['next_mode' => 'reply', 'next_at' => $waiting ? max($c['next_at'], $now + 1500) : $next, 'unanswered' => 0, 'tries' => 0, 'error' => '']);
            return ['ok' => true];

        case 'retry':
            $c = own_character($user, $body);
            check_limits($user);
            if ($c['next_mode'] === 'reply') set_character($c['id'], ['next_at' => now(), 'tries' => 0, 'error' => '']);
            return ['ok' => true];

        case 'call':
            $c = own_character($user, $body);
            check_limits($user);
            set_time_limit(100);
            $said = isset($body['said']) ? text_field($body['said'], 'Message', 1000) : '';
            if ($said !== '') add_message($c['id'], 'me', $said, now(), spoken: true);
            // Nobody texts in the middle of their own call, and a call answers any waiting text.
            set_character($c['id'], ['next_mode' => 'first', 'next_at' => next_text($c['chattiness'], $user['timezone']), 'online_at' => now(), 'read_at' => now(), 'unanswered' => 0, 'error' => '']);
            $words = implode(' ', bubbles(character_says($c, history($c['id']), 'call', $user['timezone'])));
            add_message($c['id'], 'them', $words, now(), spoken: true);
            $voice = $c['face'] !== '' && has_faces() ? spoken($words, find_face($c['face'])['voice']) : null;
            return ['text' => $words, 'audio' => $voice === null ? null : base64_encode($voice)];

        case 'face':
            $c = own_character($user, $body);
            if ($c['face'] === '' || !has_faces()) throw new Problem('Realistic calls are not set up.', 503);
            if (!allow("face:{$user['id']}", (int) config('daily_video_calls'), DAY)) throw new Problem('No more live video today.', 429);
            return ['token' => face_token($c['face'])];

        case 'end':
            $c = own_character($user, $body);
            $seconds = $body['seconds'] ?? null;
            if (!is_int($seconds) || $seconds < 0 || $seconds > 86_400) throw new Problem('That call length does not work.');
            add_message($c['id'], 'me', '', now(), callSeconds: $seconds);
            set_character($c['id'], ['online_at' => now()]);
            return ['ok' => true];

        case 'push-key':
            return ['key' => push_public_key()];

        case 'push-on':
            if (!is_push_endpoint($body['endpoint'] ?? null)) throw new Problem('This browser cannot get notifications here.');
            run('UPDATE users SET push_endpoint = ? WHERE id = ?', [$body['endpoint'], $user['id']]);
            return ['ok' => true];

        case 'unread':
            // Looks a little ahead, because the notification arrives while they are still typing.
            return ['messages' => run("SELECT c.id, c.name, m.text FROM messages m JOIN characters c ON c.id = m.character_id
                WHERE c.user_id = ? AND m.sender = 'them' AND NOT m.spoken AND m.at > c.user_read_at AND m.at <= ? ORDER BY m.at DESC LIMIT 5",
                [$user['id'], now() + 30_000])->fetchAll()];
    }
    throw new Problem('Unknown request.', 404);
}

try {
    // Other sites can't send this type without permission, which protects the cookie.
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) throw new Problem('Send JSON.', 415);
    $body = json_decode((string) file_get_contents('php://input', length: 100_000), true);
    if (!is_array($body)) throw new Problem('Send JSON.');
    send_json(answer((string) ($_GET['do'] ?? ''), $body));
} catch (Problem $e) {
    send_json(['error' => $e->getMessage()], $e->status);
} catch (Throwable $e) {
    error_log((string) $e);
    send_json(['error' => 'Something went wrong. Try again.'], 500);
}
