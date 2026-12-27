import type { Chattiness, Message } from './types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WAIT: Record<Chattiness, [min: number, max: number]> = {
  shy: [8 * HOUR, 24 * HOUR],
  normal: [2 * HOUR, 8 * HOUR],
  chatty: [20 * MINUTE, 90 * MINUTE],
};
/** They stop texting on their own after this many messages without an answer. */
const MAX_UNANSWERED = 2;

/** Moves a time between 11pm and 8am to the morning. */
export function skipNight(at: number): number {
  const d = new Date(at);
  if (d.getHours() >= 8 && d.getHours() < 23) return at;
  if (d.getHours() >= 23) d.setDate(d.getDate() + 1);
  d.setHours(8, d.getMinutes(), 0, 0);
  return d.getTime();
}

export function nextText(chattiness: Chattiness, now: number, random = Math.random): number {
  const [min, max] = WAIT[chattiness];
  return skipNight(now + min + random() * (max - min));
}

/** Half the time a new character says hello before you do. */
export function firstText(chattiness: Chattiness, now: number, random = Math.random): number {
  return random() < 0.5 ? now + 4000 + random() * 8000 : nextText(chattiness, now, random);
}

/** How many times in a row they have texted without an answer. Lines sent together count once. */
export function unanswered(messages: Message[]): number {
  const times = new Set<number>();
  for (let i = messages.length - 1; i >= 0 && messages[i]!.from === 'them'; i--) times.add(messages[i]!.at);
  return times.size;
}

export function shouldText(nextTextAt: number, messages: Message[], now: number): boolean {
  return now >= nextTextAt && unanswered(messages) < MAX_UNANSWERED;
}

/** Each line is its own bubble. */
export const bubbles = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);
