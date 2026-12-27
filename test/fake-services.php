<?php
// Stands in for Claude, Simli and Deepgram in tests. It saves the request and sends back what the test asked for.
$dir = getenv('FAKE_DIR');
$service = match (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH)) { '/compose/token' => 'simli', '/v1/speak' => 'deepgram', default => '' };
if ($service) {
    file_put_contents("$dir/$service.json", json_encode(['uri' => $_SERVER['REQUEST_URI'], 'key' => $_SERVER['HTTP_X_SIMLI_API_KEY'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '', 'body' => json_decode(file_get_contents('php://input'), true)]));
    if (is_file("$dir/$service.down")) { http_response_code(500); exit('down'); }
    exit($service === 'simli' ? '{"session_token":"pass-1","warnings":[]}' : str_repeat("\x01\x00", 16000));
}
file_put_contents("$dir/request.json", json_encode(['path' => $_SERVER['REQUEST_URI'], 'key' => $_SERVER['HTTP_X_API_KEY'] ?? '', 'beta' => $_SERVER['HTTP_ANTHROPIC_BETA'] ?? '', 'body' => json_decode(file_get_contents('php://input'), true)]));
[$status, $body] = json_decode(file_get_contents("$dir/reply.json"), true);
http_response_code($status);
header('Content-Type: application/json');
echo json_encode($body);
