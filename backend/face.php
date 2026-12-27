<?php
declare(strict_types=1);

/** Realistic calls need both services: Simli draws the face and Deepgram speaks. */
function has_faces(): bool
{
    return config('simli_api_key') && config('deepgram_api_key');
}

/** Simli's ready-made faces, each with a voice that suits it. */
function find_face(string $id): ?array
{
    static $faces = null;
    $faces ??= array_column(json_decode((string) file_get_contents(__DIR__ . '/faces.json'), true), null, 'id');
    return $faces[$id] ?? null;
}

/** Sends JSON and returns the answer, or null after writing the problem to the log. */
function post_json(string $service, string $url, array $headers, array $body): ?string
{
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_POSTFIELDS => json_encode($body, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', ...$headers],
    ]);
    $answer = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    if (is_string($answer) && $status === 200) return $answer;
    error_log("$service request failed ($status): " . (is_string($answer) ? substr($answer, 0, 300) : curl_error($curl)));
    return null;
}

/** A pass for one call. The browser uses it to reach Simli, so our key stays on the server. */
function face_token(string $face): string
{
    $answer = post_json('Simli', (getenv('LOVMIBACK_SIMLI_URL') ?: 'https://api.simli.ai') . '/compose/token', ['x-simli-api-key: ' . config('simli_api_key')], [
        'faceId' => $face,
        'handleSilence' => true,
        'maxSessionLength' => (int) config('video_call_minutes') * 60,
        'maxIdleTime' => 120,
    ]);
    return json_decode((string) $answer, true)['session_token'] ?? throw new Problem('The live face is not available right now.', 502);
}

/** Speaks the words as raw 16 kHz sound, the format Simli needs. Null means the browser's own voice is used. */
function spoken(string $words, string $voice): ?string
{
    $query = http_build_query(['model' => $voice, 'encoding' => 'linear16', 'sample_rate' => 16000, 'container' => 'none', 'mip_opt_out' => 'true']);
    return post_json('Deepgram', (getenv('LOVMIBACK_DEEPGRAM_URL') ?: 'https://api.deepgram.com') . "/v1/speak?$query",
        ['Authorization: Token ' . config('deepgram_api_key')], ['text' => mb_substr($words, 0, 2000)]);
}
