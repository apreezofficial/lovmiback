import type { Mode } from './types.ts';

const LINES: Record<Mode, string[]> = {
  first: ['okay random question\nbeach day or stay in bed all day', 'just burnt my toast. again\nthis is who i am now', 'you will not believe the day i just had'],
  reply: ['haha wait go on', 'hmm i actually disagree with you there\nbut fine, convince me', 'okay that is lowkey the best thing i have heard today', 'noted. filing that under things i will tease you about later'],
  call: ['Hey, there you are. How has your day been?', 'Honestly, I would have done the same thing.', 'Wait, tell me that part again, slower.'],
};

/** Scripted lines for trying the app without an AI key. */
export function demoReply(mode: Mode, turn: number): string {
  const lines = LINES[mode];
  return lines[turn % lines.length]!;
}
