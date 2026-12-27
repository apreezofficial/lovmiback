# lovmiback

Design a character, chat with them, and video call them. You don't always get to text first.

- **Design them:** face, hair, outfit, personality, backstory and voice.
- **Chat:** they text like a person, in short bubbles, and remember your conversation.
- **They text first:** rarely, sometimes or a lot. They stay quiet at night and stop after two unanswered texts.
- **Video call:** an animated character who listens, talks back and shows captions. You can type instead.

Characters are always AI and always adults. The app is for people 18 and over.

## Try it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm install
LOVMIBACK_DEMO=1 npm run dev
```

Open http://localhost:3000. Demo replies are scripted, so they won't match what you say.

## Use real AI

Replies come from Claude, which is paid per use.

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run dev
```

To use a key instead, copy `.env.example` to `.env.local` and fill it in. On a hosted site, add the key to your host's settings. The default model, Claude Opus 5.6, requires Anthropic to keep request data for 30 days.

**Before you share a link:** there are no accounts, so everyone who opens your site uses your key. Each visitor is limited to about 20 messages a minute, but that limit is basic. Set a spending limit in the Claude Console.

## Privacy

- Characters and chats are saved only in your browser. Clearing the browser's data deletes them, and they don't follow you to another device.
- Messages and character details are sent to Anthropic to write each reply.
- Your camera picture never leaves your device, and the character can't see you.
- On calls, your browser turns speech into text. Some browsers, including Chrome, send the audio to their own servers to do that.

## Limits

- They can only text you first while the app is open in a tab. If a text came due while it was closed, it arrives when you come back.
- Speaking on calls works in Chrome, Edge and Safari. In other browsers, type instead.
- The voice comes from your device, so it differs between devices.

## Development

```bash
npm test
npm run typecheck
npm run build
```

What characters are told is in `lib/prompt.ts`, and when they text first is in `lib/timing.ts`.
