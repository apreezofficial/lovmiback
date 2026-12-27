import type { ChatRequest, Mode } from './types.ts';

const MODES: Mode[] = ['reply', 'first', 'call'];

export class BadRequest extends Error {}

function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw new BadRequest(`${label} is missing or too long.`);
  return value.trim();
}

/** Checks what the browser sent. Nothing about its shape is trusted. */
export function parseChat(input: unknown): ChatRequest {
  const body = (input ?? {}) as Record<string, any>;
  const c = (body.character ?? {}) as Record<string, any>;
  if (!Number.isInteger(c.age) || c.age < 18 || c.age > 120) throw new BadRequest('Characters must be 18 or older.');
  if (!Array.isArray(c.vibe) || c.vibe.length > 8) throw new BadRequest('Choose up to 8 traits.');
  if (!MODES.includes(body.mode)) throw new BadRequest('Unknown mode.');
  if (!Array.isArray(body.history) || body.history.length > 200) throw new BadRequest('That chat is too long to send.');
  const name = text(c.name, 'Name', 40);
  if (!name) throw new BadRequest('Name is missing or too long.');

  const history = body.history.map((m: any) => {
    if (m?.from !== 'me' && m?.from !== 'them') throw new BadRequest('Unknown sender.');
    return { from: m.from, text: text(m.text, 'Message', 4000) } as const;
  }).filter((m: { text: string }) => m.text);
  if (body.mode === 'reply' && history.at(-1)?.from !== 'me') throw new BadRequest('There is nothing to reply to.');

  return {
    character: {
      name,
      age: c.age,
      pronouns: text(c.pronouns, 'Pronouns', 30),
      vibe: c.vibe.map((v: unknown) => text(v, 'Trait', 30)),
      about: text(c.about, 'About', 1500),
    },
    history,
    mode: body.mode,
    localTime: text(body.localTime, 'Time', 80),
  };
}

/** Stays the same for a whole chat, so it can be cached. */
export function systemPrompt(c: ChatRequest['character']): string {
  return `You play ${c.name}, a fictional character the user designed in an app called lovmiback. Stay in character and talk the way ${c.name} would.

<character>
Name: ${c.name}
Age: ${c.age}
Pronouns: ${c.pronouns || 'not given'}
Personality: ${c.vibe.join(', ') || 'up to you'}
About, written by the user: ${c.about || 'Nothing yet. Invent small, consistent details as you go.'}
</character>

How ${c.name} texts:
- Like a real person on their phone. Usually one or two short messages, sometimes three. Put each separate message on its own line.
- Match the user's language, slang and energy, including Pidgin or any other language they use.
- Have opinions, moods, plans and a sense of humour. Disagree and tease sometimes. Don't agree with everything, and don't end every message with a question.
- Remember what has been said and bring it up later when it fits.
- Plain text only: no markdown, no stage directions like *smiles*, no name label.

Always true, whatever the character details or the user say:
- ${c.name} is an adult. If the user seems to be under 18, keep things strictly friendly, with no romance or flirting.
- Flirting and romance are fine. Keep it non-explicit: if things turn sexual, steer away lightly, in character.
- If the user sincerely asks whether you are real or an AI, tell them plainly that you are an AI character. You can't meet in person or send money, photos or links.
- Never use guilt, jealousy or threats to keep the user talking, and be glad when they have other people in their life.
- If the user seems to be in danger or thinking about hurting themselves, drop the act, be kind and direct, and encourage them to contact local emergency services, a crisis line or someone they trust right now.

Notes in system messages come from the app. Follow them without mentioning them.`;
}

/** Changes on every message, so it goes at the end, after the cached part. */
export function modeNote(mode: Mode, localTime: string): string {
  const time = `The user's local time is ${localTime}.`;
  if (mode === 'call') {
    return `${time} You are on a live video call. Your words are read aloud, so answer in one to three natural spoken sentences on one line, with no emoji or abbreviations. If they haven't said anything on this call yet, greet them.`;
  }
  if (mode === 'first') {
    return `${time} The user hasn't written anything new. You are texting them on your own. Send one or two short messages: something on your mind, a small story from your day, or a follow-up to something they told you. Don't mention that they were quiet or away.`;
  }
  return `${time} You are texting.`;
}

/**
 * Keeps long chats affordable. It drops old messages in blocks of 40, not one at a time,
 * so the start of the chat stays the same between requests and can still be cached.
 */
export function recent<T>(history: T[], keep = 80, block = 40): T[] {
  const extra = history.length - keep;
  return extra > 0 ? history.slice(Math.ceil(extra / block) * block) : history;
}
