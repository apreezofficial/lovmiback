<?php
// Copy this file to config.php and fill it in. config.php is never committed.
return [
    // Your key from https://platform.claude.com.
    'anthropic_api_key' => '',
    // A cheaper model such as claude-sonnet-5-6 or claude-haiku-5-5 also works.
    'model' => 'claude-opus-5-6',
    // Set to true to try the app with scripted replies and no AI.
    'demo' => false,
    // Realistic faces and voices on calls. Leave these empty to use the cartoon only.
    // Keys: https://app.simli.com for the face, https://console.deepgram.com for the voice.
    'simli_api_key' => '',
    'deepgram_api_key' => '',
    // How many realistic calls one person can start in a day, and how long the live face stays on.
    'daily_video_calls' => 5,
    'video_call_minutes' => 10,
    // The most messages and call turns one person can send in a day.
    'daily_limit' => 300,
    // Where the database is saved. Keep it outside the public folder.
    'database' => __DIR__ . '/data/lovmiback.sqlite',
    // Notification services use this to reach the site owner. A mailto: or https: address.
    'contact' => 'https://github.com/apreezofficial/lovmiback',
];
