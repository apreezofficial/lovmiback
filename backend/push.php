<?php
declare(strict_types=1);

/** The only places browsers use for notifications. Anything else could point our server at private addresses. */
const PUSH_HOSTS = '/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/D';

function is_push_endpoint(mixed $url): bool
{
    if (!is_string($url) || strlen($url) > 1000) return false;
    $parts = parse_url($url);
    return ($parts['scheme'] ?? '') === 'https' && !isset($parts['port'])
        && !isset($parts['user']) && preg_match(PUSH_HOSTS, $parts['host'] ?? '') === 1;
}

function base64url(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

/** The site's own notification key, made once and kept in the database. */
function push_key(): OpenSSLAsymmetricKey
{
    $pem = run("SELECT value FROM settings WHERE name = 'push_key'")->fetchColumn();
    if (!$pem) {
        openssl_pkey_export(openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']), $pem);
        run("INSERT OR IGNORE INTO settings VALUES ('push_key', ?)", [$pem]);
        $pem = run("SELECT value FROM settings WHERE name = 'push_key'")->fetchColumn();
    }
    return openssl_pkey_get_private($pem);
}

function push_public_key(): string
{
    $ec = openssl_pkey_get_details(push_key())['ec'];
    return base64url("\x04" . str_pad($ec['x'], 32, "\0", STR_PAD_LEFT) . str_pad($ec['y'], 32, "\0", STR_PAD_LEFT));
}

/** A signed pass that proves the notification comes from this site. */
function push_token(string $endpoint): string
{
    $parts = parse_url($endpoint);
    $token = base64url('{"typ":"JWT","alg":"ES256"}') . '.' . base64url(json_encode([
        'aud' => "https://{$parts['host']}",
        'exp' => time() + 12 * 3600,
        'sub' => config('contact'),
    ], JSON_UNESCAPED_SLASHES));
    openssl_sign($token, $der, push_key(), OPENSSL_ALGO_SHA256);
    // OpenSSL wraps the two halves of a signature. Notification services want them bare.
    $rLength = ord($der[3]);
    $r = substr($der, 4, $rLength);
    $s = substr($der, 6 + $rLength);
    $bare = fn (string $half) => str_pad(ltrim($half, "\0"), 32, "\0", STR_PAD_LEFT);
    return $token . '.' . base64url($bare($r) . $bare($s));
}

/** Wakes the user's browser. The message itself is not sent, so no notification service sees it. */
function notify(array $user): void
{
    if (!$user['push_endpoint']) return;
    $curl = curl_init($user['push_endpoint']);
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => '',
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['TTL: 86400', 'Urgency: high', 'Authorization: vapid t=' . push_token($user['push_endpoint']) . ', k=' . push_public_key()],
    ]);
    curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    if ($status === 404 || $status === 410) run('UPDATE users SET push_endpoint = NULL WHERE id = ?', [$user['id']]);
    elseif ($status >= 300 || $status === 0) error_log("Notification failed ($status)");
}
