# lovmiback

Design a character, chat with them, and video call them. You don't always get to text first.

- **Design them:** face, hair, outfit, personality, backstory and voice.
- **Chat:** they read your text, type, and answer in short bubbles. You see when they're online, typing, or have seen your message.
- **They have a life:** once a day they update what they remember about you and what's going on with them.
- **They text first:** rarely, sometimes or a lot, even when the app is closed. They stay quiet from 11pm to 8am your time and stop after two unanswered texts.
- **Video call:** a realistic live face or an animated cartoon who listens, talks back and shows captions. You can type instead.

Characters are always AI and always adults. The app is for people 18 and over.

## How it's built

- `backend/` is plain PHP with a SQLite database. It has no framework and no packages.
- `app/`, `components/` and `lib/` are the screens, written in React. `npm run build` turns them into plain files in `out/`.

You need PHP 8.2 or newer with the `curl`, `mbstring`, `openssl` and `pdo_sqlite` extensions, SQLite 3.35 or newer, and [Node.js](https://nodejs.org) to build the screens.

## Try it

```bash
npm install
npm run build
LOVMIBACK_DEMO=1 npm run preview
```

Open http://localhost:8080. Demo replies are scripted, so they won't match what you say.

## Use real AI

Replies come from Claude, which is paid per use.

```bash
cp backend/config.example.php backend/config.php
```

Put your key from the [Claude Console](https://platform.claude.com) in `backend/config.php`, then run `npm run preview`. The default model, Claude Opus 5.6, requires Anthropic to keep request data for 30 days.

## Turn on realistic faces

Calls can show a lifelike talking face from [Simli](https://simli.com) with a voice from [Deepgram](https://deepgram.com). Both are paid services with free credit to start. Put both keys in `backend/config.php`:

```php
'simli_api_key' => 'your key from https://app.simli.com',
'deepgram_api_key' => 'your key from https://console.deepgram.com',
```

"Realistic" then appears when you design someone, with 20 ready-made faces. Each face comes with its own English voice. Without the keys, everyone gets the cartoon. If Simli is down or the time limit is reached, the call goes on with their picture and voice.

- **Limits:** each person can start 5 realistic calls a day, and the live face stays on for up to 10 minutes. Change both in `config.php`. Simli also limits how many calls can happen at once on your plan.
- **Simli's rules:** its terms don't allow sexual or suggestive content, so characters are told to avoid it on realistic calls. Ask Simli whether your use is fine before you launch a companion app.
- **Your own faces:** add them to `backend/faces.json` and rebuild. Only use a real person's face with their permission.

## Put it online

1. Run `npm run build`.
2. Upload `out/` and `backend/` next to each other, and point your domain at `out/`. Only `out/` should be public.
3. Make sure PHP can write to `backend/data/`.
4. Turn on HTTPS. Notifications, the microphone and the camera need it.
5. Add this cron job, with your own path:

```
* * * * * php /path/to/lovmiback/backend/cron.php
```

The cron job runs every minute and keeps checking until the next one. It sends replies and first texts when the app is closed, updates memories, and sends notifications. If your host stops long jobs, add `--once` to the end, and characters will check once a minute.

**Before you share a link:** there is no sign-up, so everyone who opens your site uses your key. Each person can send 20 messages a minute and 300 a day, but clearing cookies gets around that. Set a spending limit in the Claude Console.

## Privacy

- Characters, chats and memories are saved in your server's database. Whoever runs the server can read them.
- A private cookie connects you to your chats. If you clear it, you can't get them back, and they don't follow you to another device.
- Messages, character details and memories are sent to Anthropic to write each reply.
- On realistic calls, the character's words go to Deepgram and their voice goes to Simli. We ask Deepgram not to train on them. The face pictures load from Simli's site.
- Notifications go through your browser's notification service, but the message itself isn't sent that way.
- Your camera picture never leaves your device, and the character can't see you.
- On calls, your browser turns speech into text. Some browsers, including Chrome, send the audio to their own servers to do that.

## Limits

- On iPhone, notifications only work after you add the app to your Home Screen.
- Speaking on calls works in Chrome, Edge and Safari. In other browsers, type instead.
- The cartoon's voice comes from your device, so it differs between devices. Realistic voices speak English only.

## Development

Run these in two terminals, then open http://localhost:3000:

```bash
LOVMIBACK_DEMO=1 npm run api
```
```bash
npm run dev
```

`npm test` checks the backend and `npm run typecheck` checks the screens. What characters are told is in `backend/character.php`, along with when they text.
