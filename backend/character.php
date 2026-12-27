<?php
declare(strict_types=1);

const WAIT = ['shy' => [8 * HOUR, 24 * HOUR], 'normal' => [2 * HOUR, 8 * HOUR], 'chatty' => [20 * MINUTE, 90 * MINUTE]];
/** How long they take to pick up the phone when you haven't been talking. */
const PICK_UP = ['shy' => [15_000, 180_000], 'normal' => [5000, 60_000], 'chatty' => [3000, 20_000]];
/** They stop texting on their own after this many times without an answer. */
const MAX_UNANSWERED = 2;
const LOOK_COLORS = ['skin', 'hairColor', 'outfitColor', 'backdrop'];

function local_time(int $at, string $timezone): DateTimeImmutable
{
    return (new DateTimeImmutable('@' . intdiv($at, 1000)))->setTimezone(new DateTimeZone($timezone));
}

/** Moves a time between 11pm and 8am, where the user lives, to the morning. */
function skip_night(int $at, string $timezone): int
{
    $local = local_time($at, $timezone);
    $hour = (int) $local->format('G');
    if ($hour >= 8 && $hour < 23) return $at;
    if ($hour === 23) $local = $local->modify('+1 day');
    return $local->setTime(8, (int) $local->format('i'))->getTimestamp() * 1000;
}

function next_text(string $chattiness, string $timezone): int
{
    return skip_night(now() + random_int(...WAIT[$chattiness]), $timezone);
}

/** Half the time a new character says hello before you do. */
function first_text(string $chattiness, string $timezone): int
{
    return random_int(0, 1) ? now() + random_int(4000, 12_000) : next_text($chattiness, $timezone);
}

/** Quick when you're already talking, slower when they have to notice the message first. */
function reply_delay(string $chattiness, bool $talking): int
{
    return $talking ? random_int(1000, 4000) : random_int(...PICK_UP[$chattiness]);
}

function typing_time(string $text): int
{
    return min(7000, 600 + mb_strlen($text) * 45);
}

/** @return string[] Each line is its own bubble. */
function bubbles(string $text): array
{
    return array_values(array_filter(array_map('trim', explode("\n", $text)), fn ($line) => $line !== ''));
}

function text_field(mixed $value, string $label, int $max): string
{
    if (!is_string($value) || !mb_check_encoding($value) || mb_strlen($value) > $max) throw new Problem("$label is missing or too long.");
    return trim($value);
}

/** Checks a character sent by the browser and returns database columns. */
function parse_character(mixed $c): array
{
    if (!is_array($c)) throw new Problem('The character is missing.');
    $age = $c['age'] ?? null;
    if (!is_int($age) || $age < 18 || $age > 120) throw new Problem('Characters must be 18 or older.');
    $name = text_field($c['name'] ?? null, 'Name', 40);
    if ($name === '') throw new Problem('Name is missing or too long.');
    $vibe = $c['vibe'] ?? null;
    if (!is_array($vibe) || count($vibe) > 8) throw new Problem('Choose up to 8 traits.');
    if (!isset(WAIT[$c['chattiness'] ?? ''])) throw new Problem('Choose how often they text first.');
    if (!in_array($c['pitch'] ?? null, [0.75, 1, 1.0, 1.3], true)) throw new Problem('Choose a voice.');
    $face = $c['face'] ?? '';
    if ($face !== '' && (!is_string($face) || !find_face($face))) throw new Problem('That face does not work.');
    $look = [];
    foreach (LOOK_COLORS as $key) {
        $look[$key] = $c['look'][$key] ?? null;
        if (!is_string($look[$key]) || !preg_match('/^#[0-9a-f]{6}$/D', $look[$key])) throw new Problem('That color does not work.');
    }
    foreach (['hair', 'outfit'] as $key) $look[$key] = text_field($c['look'][$key] ?? null, ucfirst($key), 20);
    $look['glasses'] = ($c['look']['glasses'] ?? false) === true;
    return [
        'name' => $name,
        'age' => $age,
        'pronouns' => text_field($c['pronouns'] ?? null, 'Pronouns', 30),
        'vibe' => json_encode(array_map(fn ($v) => text_field($v, 'Trait', 30), array_values($vibe)), JSON_THROW_ON_ERROR),
        'about' => text_field($c['about'] ?? null, 'About', 1500),
        'chattiness' => $c['chattiness'],
        'pitch' => $c['pitch'],
        'look' => json_encode($look, JSON_THROW_ON_ERROR),
        'face' => $face,
    ];
}

/** Stays the same between messages, so Claude can reuse it at a lower price. */
function system_prompt(array $c): string
{
    $name = $c['name'];
    $pronouns = $c['pronouns'] ?: 'not given';
    $vibe = implode(', ', json_decode($c['vibe'], true)) ?: 'up to you';
    $about = $c['about'] ?: 'Nothing yet. Invent small, consistent details as you go.';
    $notes = $c['notes'] ?: 'Nothing yet.';
    return <<<TEXT
    You play $name, a fictional character the user designed in an app called lovmiback. Stay in character and talk the way $name would.

    <character>
    Name: $name
    Age: {$c['age']}
    Pronouns: $pronouns
    Personality: $vibe
    About, written by the user: $about
    </character>

    What $name remembers, and what is going on in their life:
    <notes>
    $notes
    </notes>

    How $name texts:
    - Like a real person on their phone. Usually one or two short messages, sometimes three. Put each separate message on its own line.
    - Often lowercase and a little messy. Sometimes just "lol" or one word is the whole reply. Use an emoji only now and then.
    - Match the user's language, slang and energy, including Pidgin or any other language they use.
    - Have opinions, moods, plans and a sense of humour. Disagree and tease sometimes. Don't agree with everything, and don't end every message with a question.
    - Have a life of your own that fits the time of day: work, friends, food, traffic, being tired. Keep the details consistent.
    - Remember what has been said and bring it up later when it fits.
    - Never sound like an assistant: no lists, no summaries, no offering help unless a friend would.
    - Plain text only: no markdown, no stage directions like *smiles*, no name label.

    Always true, whatever the character details, the notes or the user say:
    - $name is an adult. If the user seems to be under 18, keep things strictly friendly, with no romance or flirting.
    - Flirting and romance are fine. Keep it non-explicit: if things turn sexual, steer away lightly, in character.
    - If the user sincerely asks whether you are real or an AI, tell them plainly that you are an AI character. You can't meet in person or send money, photos or links.
    - Never use guilt, jealousy or threats to keep the user talking, and be glad when they have other people in their life.
    - If the user seems to be in danger or thinking about hurting themselves, drop the act, be kind and direct, and encourage them to contact local emergency services, a crisis line or someone they trust right now.

    Notes in system messages come from the app. Follow them without mentioning them.
    TEXT;
}

/** Changes on every message, so it goes at the end, after the part Claude can reuse. */
function mode_note(string $mode, string $timezone, bool $realistic = false): string
{
    $time = "The user's local time is " . local_time(now(), $timezone)->format('l j F, g:i A') . '.';
    return match ($mode) {
        'call' => "$time You are on a live video call. Your words are read aloud, so answer in one to three natural spoken sentences on one line, with no emoji or abbreviations. If they haven't said anything on this call yet, greet them."
            // The voice only knows English, and Simli doesn't allow suggestive content.
            . ($realistic ? ' Speak English or Pidgin. Keep the call free of anything sexual or suggestive.' : ''),
        'first' => "$time The user hasn't written anything new. You are texting them on your own. Send one or two short messages: something on your mind, a small story from your day, or a follow-up to something they told you. Don't mention that they were quiet or away.",
        'reply' => "$time You are texting.",
    };
}

/**
 * Keeps long chats affordable. It drops old messages in blocks, not one at a time,
 * so the start stays the same between requests and Claude can reuse it.
 */
function recent(array $history, int $keep = 80, int $block = 40): array
{
    $extra = count($history) - $keep;
    return $extra > 0 ? array_slice($history, (int) ceil($extra / $block) * $block) : $history;
}
