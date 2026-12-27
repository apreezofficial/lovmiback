<?php
// Stands in for the Claude API in tests. It saves the request and sends back what the test asked for.
$dir = getenv('FAKE_DIR');
file_put_contents("$dir/request.json", json_encode(['path' => $_SERVER['REQUEST_URI'], 'key' => $_SERVER['HTTP_X_API_KEY'] ?? '', 'beta' => $_SERVER['HTTP_ANTHROPIC_BETA'] ?? '', 'body' => json_decode(file_get_contents('php://input'), true)]));
[$status, $body] = json_decode(file_get_contents("$dir/reply.json"), true);
http_response_code($status);
header('Content-Type: application/json');
echo json_encode($body);
