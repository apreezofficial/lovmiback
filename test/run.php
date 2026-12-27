<?php
// Run with: php test/run.php
declare(strict_types=1);

$dir = sys_get_temp_dir() . '/lovmiback-test-' . getmypid();
mkdir($dir);
putenv("LOVMIBACK_DATABASE=$dir/test.sqlite");
putenv('LOVMIBACK_DEMO=0');
putenv('ANTHROPIC_API_KEY=test-key');
putenv('LOVMIBACK_MODEL=claude-opus-5-6');
putenv('LOVMIBACK_API_URL=http://127.0.0.1:18765');
putenv('LOVMIBACK_SIMLI_URL=http://127.0.0.1:18765');
putenv('LOVMIBACK_DEEPGRAM_URL=http://127.0.0.1:18765');
putenv('SIMLI_API_KEY=simli-key');
putenv('DEEPGRAM_API_KEY=deepgram-key');
putenv("FAKE_DIR=$dir");
ini_set('error_log', "$dir/errors.log");
require __DIR__ . '/../backend/bootstrap.php';
ini_set('error_log', "$dir/errors.log");

$quiet = [['file', '/dev/null', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']];
$servers = [
    proc_open([PHP_BINARY, '-S', '127.0.0.1:18765', __DIR__ . '/fake-services.php'], $quiet, $pipes),
    proc_open([PHP_BINARY, '-S', '127.0.0.1:18766', '-t', __DIR__ . '/../public'], $quiet, $pipes),
];
register_shutdown_function(function () use ($servers, $dir) {
    foreach ($servers as $server) proc_terminate($server);
    array_map(unlink(...), glob("$dir/*"));
    rmdir($dir);
});
foreach ([18765, 18766] as $port) for ($i = 0; $i < 100 && !($s = @fsockopen('127.0.0.1', $port)); $i++) usleep(50_000);

$passed = $failed = 0;
function test(string $name, callable $body): void
{
    global $passed, $failed;
    try {
        $body();
        $passed++;
        echo "ok    $name\n";
    } catch (Throwable $e) {
        $failed++;
        echo "FAIL  $name\n      {$e->getMessage()} (line {$e->getLine()})\n";
    }
}
function same(mixed $want, mixed $got, string $what = ''): void
{
    if ($want !== $got) throw new Exception("$what wanted " . json_encode($want) . ', got ' . json_encode($got));
}
function claude_will(int $status, array $body): void
{
    global $dir;
    file_put_contents("$dir/reply.json", json_encode([$status, $body]));
}
function claude_says(string $text): void
{
    claude_will(200, ['stop_reason' => 'end_turn', 'content' => [['type' => 'thinking', 'thinking' => ''], ['type' => 'text', 'text' => $text]]]);
}
function claude_got(): array
{
    global $dir;
    return json_decode(file_get_contents("$dir/request.json"), true);
}
/** Calls the API over HTTP and returns the status, JSON and cookie. */
function call(string $do, array $body = [], string $cookie = '', string $type = 'application/json'): array
{
    $headers = [];
    $curl = curl_init("http://127.0.0.1:18766/api/?do=$do");
    curl_setopt_array($curl, [CURLOPT_POSTFIELDS => json_encode((object) $body), CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ["Content-Type: $type", "Cookie: $cookie"],
        CURLOPT_HEADERFUNCTION => function ($_, $line) use (&$headers) { $headers[] = $line; return strlen($line); }]);
    $json = json_decode((string) curl_exec($curl), true);
    $set = preg_grep('/^set-cookie/i', $headers);
    return [curl_getinfo($curl, CURLINFO_RESPONSE_CODE), $json, $set ? trim(preg_replace('/^set-cookie:\s*([^;]+);.*$/is', '$1', reset($set))) : '', implode($set)];
}

$zee = ['name' => 'Zee', 'age' => 24, 'pronouns' => 'she/her', 'vibe' => ['funny'], 'about' => 'Paints.', 'chattiness' => 'normal', 'pitch' => 1,
    'look' => ['skin' => '#a86b3f', 'hair' => 'curls', 'hairColor' => '#17131a', 'outfit' => 'tee', 'outfitColor' => '#fdfbf7', 'glasses' => false, 'backdrop' => '#9cc4f5']];
$cookie = $id = '';
$row = function () use (&$id) { return one('SELECT * FROM characters WHERE id = ?', [$id]); };
$texts = fn () => array_column(run("SELECT text FROM messages WHERE sender = 'them' ORDER BY at, id")->fetchAll(), 'text');

test('rejects bad characters', function () use ($zee) {
    foreach ([['age' => 17], ['age' => '24'], ['name' => ' '], ['about' => str_repeat('x', 1501)], ['chattiness' => 'x'], ['pitch' => 9], ['look' => ['skin' => 'red;x']], ['face' => 'nobody'], ['vibe' => 'x']] as $bad) {
        same(400, call('create', ['character' => $bad + $zee])[0], json_encode($bad));
    }
    same(415, call('create', ['character' => $zee], type: 'text/plain')[0]);
    same(0, (int) run('SELECT count(*) FROM users')->fetchColumn(), 'users');
});

test('creates a character and a private cookie', function () use ($zee, &$cookie, &$id) {
    [$status, $json, $cookie, $raw] = call('create', ['character' => $zee, 'timezone' => 'Africa/Lagos']);
    $id = $json['id'];
    same(200, $status);
    same(1, preg_match('/httponly/i', $raw) & preg_match('/samesite=lax/i', $raw), 'cookie flags');
    same('Africa/Lagos', one('SELECT timezone FROM users')['timezone']);
    same('Zee', call('sync', cookie: $cookie)[1]['characters'][0]['name']);
});

test('other people cannot see or touch it', function () use ($zee, &$id) {
    $other = call('create', ['character' => $zee])[2];
    foreach (['send' => ['text' => 'x'], 'delete' => [], 'update' => ['character' => $zee], 'call' => [], 'retry' => [], 'end' => ['seconds' => 1]] as $do => $more) {
        same(404, call($do, ['id' => $id] + $more, $other)[0], $do);
        same(401, call($do, ['id' => $id] + $more)[0], $do);
    }
    same(1, count(call('sync', cookie: $other)[1]['characters']));
});

test('answers a text, one typed bubble at a time', function () use (&$cookie, &$id, $row, $texts) {
    claude_says("hey you\n\nhow was work");
    same(200, call('send', ['id' => $id, 'text' => 'hi Zee'], $cookie)[0]);
    same('reply', $row()['next_mode']);
    same(0, $row()['read_at'], 'read before their turn');
    set_character($id, ['next_at' => now()]);
    call('work', cookie: $cookie);
    same(['hey you', 'how was work'], $texts());
    same([], array_filter(call('sync', cookie: $cookie)[1]['messages'], fn ($m) => $m['text'] === 'how was work'), 'shown too early');
    same(true, call('sync', cookie: $cookie)[1]['characters'][0]['typing']);
    same(true, $row()['read_at'] > 0);
    same('first', $row()['next_mode']);
    $got = claude_got();
    same('/v1/messages', $got['path']);
    same('test-key', $got['key']);
    same('claude-opus-5-6', $got['body']['model']);
    same('hi Zee', $got['body']['messages'][0]['content'][0]['text']);
    same('system', $got['body']['messages'][1]['role']);
    same(1, preg_match('/Name: Zee/', $got['body']['system'][0]['text']));
    same(0, preg_match('/local time is/', $got['body']['system'][0]['text']), 'time in the reused part');
});

test('shows a failed reply and tries again', function () use (&$cookie, &$id, $row, $texts) {
    claude_will(500, ['error' => 'x']);
    call('send', ['id' => $id, 'text' => 'you there?'], $cookie);
    set_character($id, ['next_at' => now()]);
    call('work', cookie: $cookie);
    same('The AI service had a problem. Try again.', call('sync', cookie: $cookie)[1]['characters'][0]['error']);
    same(true, $row()['next_at'] > now() + 4 * MINUTE, 'waits before trying again');
    claude_says('yes sorry');
    call('retry', ['id' => $id], $cookie);
    call('work', cookie: $cookie);
    same('yes sorry', $texts()[2]);
    same('', $row()['error']);
});

test('only one worker answers when cron and the page run together', function () use (&$cookie, &$id, $texts) {
    claude_says('just once');
    call('send', ['id' => $id, 'text' => 'one more'], $cookie);
    set_character($id, ['next_at' => now()]);
    $runs = array_map(fn () => proc_open([PHP_BINARY, '-r', 'require $argv[1]; take_turn($argv[2]);', __DIR__ . '/../backend/bootstrap.php', $id], [], $p), range(1, 4));
    foreach ($runs as $run) proc_close($run);
    same(1, count(array_keys($texts(), 'just once')));
});

test('cron sends first texts, and stops after two without an answer', function () use (&$id, $row, $texts) {
    claude_says('guess what');
    // Use a timezone where it is the middle of the day.
    $offset = 12 - (int) gmdate('G');
    run('UPDATE users SET timezone = ?', [sprintf('%s%02d:00', $offset < 0 ? '-' : '+', abs($offset))]);
    set_character($id, ['unanswered' => 0]);
    run('UPDATE characters SET next_at = ? WHERE id != ?', [now() + DAY, $id]);
    for ($i = 0; $i < 3; $i++) {
        set_character($id, ['next_at' => now()]);
        exec(PHP_BINARY . ' ' . escapeshellarg(__DIR__ . '/../backend/cron.php') . ' --once 2>&1', $out, $code);
        same(0, $code, implode($out));
    }
    same(2, count(array_keys($texts(), 'guess what')));
    $users = array_values(array_filter(claude_got()['body']['messages'], fn ($m) => $m['role'] === 'user'));
    same('(no new message)', end($users)['content'][0]['text']);
    set_character($id, ['unanswered' => 0, 'next_at' => now()]);
    run('UPDATE users SET seen_at = ?', [now() - 8 * DAY]);
    same([], due(), 'texts someone who left');
    run('UPDATE users SET seen_at = ?', [now()]);
});

test('they never text first at night', function () {
    $at = fn (string $time) => (new DateTimeImmutable($time, new DateTimeZone('Africa/Lagos')))->getTimestamp() * 1000;
    $moved = fn (string $time) => local_time(skip_night($at($time), 'Africa/Lagos'), 'Africa/Lagos')->format('Y-m-d H:i');
    same('2027-01-10 14:30', $moved('2027-01-10 14:30'));
    same('2027-01-11 08:30', $moved('2027-01-10 23:30'));
    same('2027-01-10 08:30', $moved('2027-01-10 00:30'));
    same('2027-01-10 08:30', $moved('2027-01-10 07:30'));
});

test('keeps notes about you and uses them', function () use (&$id, $row) {
    claude_says('About the user: has an exam on Friday');
    set_character($id, ['notes_at' => 0]);
    refresh_notes();
    same('About the user: has an exam on Friday', $row()['notes']);
    same(true, $row()['notes_upto'] > 0);
    same(1, preg_match('/exam on Friday/', system_prompt($row())));
    set_character($id, ['notes_at' => 0]);
    same(0, count(array_filter([$row()], fn ($r) => $r['notes_upto'] < last_sent($id))), 'nothing new');
});

test('calls talk back and are kept out of unread', function () use (&$cookie, &$id) {
    claude_says("Hey!\nGood to see you.");
    same('Hey! Good to see you.', call('call', ['id' => $id], $cookie)[1]['text']);
    call('sync', ['visible' => true, 'open' => $id], $cookie);
    call('call', ['id' => $id, 'said' => 'my day was good'], $cookie);
    same(200, call('end', ['id' => $id, 'seconds' => 12], $cookie)[0]);
    $all = call('sync', cookie: $cookie)[1];
    same(12, end($all['messages'])['callSeconds']);
});

test('realistic calls get a live face and a voice', function () use (&$cookie, &$id, $zee, $dir) {
    $read = fn (string $name) => json_decode(file_get_contents("$dir/$name.json"), true);
    run('DELETE FROM hits');
    claude_says('Hi you.');
    same(null, call('call', ['id' => $id], $cookie)[1]['audio'], 'cartoon');
    same(503, call('face', ['id' => $id], $cookie)[0], 'cartoon');
    $face = json_decode(file_get_contents(__DIR__ . '/../backend/faces.json'), true)[1];
    same(200, call('update', ['id' => $id, 'character' => ['face' => $face['id']] + $zee], $cookie)[0]);
    $all = call('sync', cookie: $cookie)[1];
    same([true, $face['id']], [$all['faces'], $all['characters'][0]['face']]);
    same('pass-1', call('face', ['id' => $id], $cookie)[1]['token']);
    same(['faceId' => $face['id'], 'handleSilence' => true, 'maxSessionLength' => 600, 'maxIdleTime' => 120], $read('simli')['body']);
    same('simli-key', $read('simli')['key']);
    same(32000, strlen(base64_decode(call('call', ['id' => $id], $cookie)[1]['audio'])));
    same('Token deepgram-key', $read('deepgram')['key']);
    same(['text' => 'Hi you.'], $read('deepgram')['body']);
    same(1, preg_match("/model={$face['voice']}&encoding=linear16&sample_rate=16000&container=none/", $read('deepgram')['uri']));
    same(1, preg_match('/sexual or suggestive/', array_last(claude_got()['body']['messages'])['content']));

    touch("$dir/deepgram.down");
    touch("$dir/simli.down");
    same(['text' => 'Hi you.', 'audio' => null], call('call', ['id' => $id], $cookie)[1], 'still talks without a voice service');
    same(502, call('face', ['id' => $id], $cookie)[0]);
    unlink("$dir/simli.down");
    same([200, 200, 200, 429], array_map(fn () => call('face', ['id' => $id], $cookie)[0], range(1, 4)), 'daily limit');
});

test('an older database gets the new column', function () use ($dir) {
    $code = 'require $argv[1]; $d = new PDO("sqlite:" . config("database")); $d->exec("CREATE TABLE characters (id TEXT); INSERT INTO characters VALUES (1); PRAGMA user_version = 1"); echo json_encode(one("SELECT * FROM characters"));';
    exec("LOVMIBACK_DATABASE=$dir/old.sqlite " . PHP_BINARY . ' -r ' . escapeshellarg($code) . ' ' . escapeshellarg(__DIR__ . '/../backend/bootstrap.php') . ' 2>&1', $out);
    same('{"id":"1","face":""}', implode($out));
});

test('limits how fast someone can send', function () use (&$cookie, &$id) {
    run('DELETE FROM hits');
    $codes = array_map(fn () => call('send', ['id' => $id, 'text' => 'x'], $cookie)[0], range(1, 21));
    same([200, 429], [$codes[19], $codes[20]]);
});

test('notification passes are signed correctly', function () {
    $key = openssl_pkey_get_public(openssl_pkey_get_details(push_key())['key']);
    for ($i = 0; $i < 300; $i++) {
        [$head, $claims, $signature] = explode('.', push_token("https://fcm.googleapis.com/$i"));
        $raw = base64_decode(strtr($signature, '-_', '+/'));
        same(64, strlen($raw));
        $int = function (string $n) { $n = ltrim($n, "\0"); if (ord($n[0]) > 127) $n = "\0$n"; return "\x02" . chr(strlen($n)) . $n; };
        $der = $int(substr($raw, 0, 32)) . $int(substr($raw, 32));
        same(1, openssl_verify("$head.$claims", "\x30" . chr(strlen($der)) . $der, $key, OPENSSL_ALGO_SHA256));
    }
    same(65, strlen(base64_decode(strtr(push_public_key(), '-_', '+/'))));
    foreach (['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evilpush.apple.com/x', 'https://fcm.googleapis.com:22/x', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/'] as $bad) same(false, is_push_endpoint($bad), $bad);
    foreach (['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?token=x'] as $good) same(true, is_push_endpoint($good), $good);
});

test('deleting a character deletes the chat', function () use (&$cookie, &$id) {
    same(200, call('delete', ['id' => $id], $cookie)[0]);
    same(0, (int) run('SELECT count(*) FROM messages WHERE character_id = ?', [$id])->fetchColumn());
});

echo "\n$passed passed, $failed failed\n";
if ($failed && is_file("$dir/errors.log")) echo file_get_contents("$dir/errors.log");
exit($failed ? 1 : 0);
