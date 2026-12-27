# lovmiback

Design a character, chat with them, and video call them. You don't always get to text first.

- **Design them:** face, hair, outfit, personality, backstory and voice.
- **Chat:** they read your text, type, and answer in short bubbles. You see when they're online, typing, or have seen your message.
- **They have a life:** once a day they update what they remember about you and what's going on with them.
- **They text first:** rarely, sometimes or a lot, even when the app is closed. They stay quiet from 11pm to 8am your time and stop after two unanswered texts.
- **Video call:** an animated character who listens, talks back and shows captions. You can type instead.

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
- Notifications go through your browser's notification service, but the message itself isn't sent that way.
- Your camera picture never leaves your device, and the character can't see you.
- On calls, your browser turns speech into text. Some browsers, including Chrome, send the audio to their own servers to do that.

## Limits

- On iPhone, notifications only work after you add the app to your Home Screen.
- Speaking on calls works in Chrome, Edge and Safari. In other browsers, type instead.
- The voice comes from your device, so it differs between devices.

## Development

Run these in two terminals, then open http://localhost:3000:

```bash
LOVMIBACK_DEMO=1 npm run api
```
```bash
npm run dev
```

`npm test` checks the backend and `npm run typecheck` checks the screens. What characters are told is in `backend/character.php`, along with when they text.
