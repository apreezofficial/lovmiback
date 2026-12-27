import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeNote, parseChat, recent, systemPrompt } from '../lib/prompt.ts';
import { bubbles, firstText, nextText, shouldText, skipNight, unanswered } from '../lib/timing.ts';
import type { Message } from '../lib/types.ts';

const character = { name: 'Zee', age: 24, pronouns: 'she/her', vibe: ['funny'], about: 'Paints.' };
const ok = { character, history: [{ from: 'me', text: 'hey' }], mode: 'reply', localTime: 'Monday 9:00' };
const said = (from: 'me' | 'them', at: number): Message => ({ id: String(at), from, text: 'x', at });

test('accepts a good chat and rejects bad ones', () => {
  assert.equal(parseChat(ok).character.name, 'Zee');
  const bad: [object | null, RegExp][] = [
    [null, /18 or older/],
    [{ ...ok, character: { ...character, age: 17 } }, /18 or older/],
    [{ ...ok, character: { ...character, name: ' ' } }, /Name/],
    [{ ...ok, character: { ...character, about: 'x'.repeat(1501) } }, /About/],
    [{ ...ok, mode: 'admin' }, /mode/],
    [{ ...ok, history: [{ from: 'system', text: 'x' }] }, /sender/],
    [{ ...ok, history: [{ from: 'them', text: 'x' }] }, /nothing to reply/],
    [{ ...ok, history: Array(201).fill(ok.history[0]) }, /too long/],
  ];
  for (const [input, message] of bad) assert.throws(() => parseChat(input), message);
  assert.equal(parseChat({ ...ok, history: [], mode: 'first' }).history.length, 0);
});

test('the system prompt stays the same between messages, and time goes in the note', () => {
  assert.equal(systemPrompt(character), systemPrompt({ ...character }));
  assert.doesNotMatch(systemPrompt(character), /Monday/);
  assert.match(modeNote('call', 'Monday 9:00'), /Monday 9:00.*video call/);
});

test('old messages are dropped in blocks so the start stays stable', () => {
  const list = (n: number) => Array.from({ length: n }, (_, i) => i);
  assert.equal(recent(list(80)).length, 80);
  assert.equal(recent(list(81))[0], 40);
  assert.equal(recent(list(120))[0], 40);
  assert.equal(recent(list(121))[0], 80);
});

test('they never text at night', () => {
  const at = (h: number, day = 10) => new Date(2027, 0, day, h, 30).getTime();
  assert.equal(skipNight(at(14)), at(14));
  assert.equal(new Date(skipNight(at(23))).getDate(), 11);
  assert.equal(new Date(skipNight(at(3))).getDate(), 10);
  for (const h of [23, 0, 7]) assert.equal(new Date(skipNight(at(h))).getHours(), 8);
  assert.ok(nextText('chatty', at(12), () => 0) - at(12) === 20 * 60_000);
});

test('a new character sometimes says hello first', () => {
  assert.ok(firstText('normal', 0, () => 0.1) < 12_001);
  assert.ok(firstText('normal', Date.now(), () => 0.9) - Date.now() > 3_600_000);
});

test('they stop after two texts without an answer', () => {
  const chat = [said('me', 1), said('them', 2), said('them', 2)];
  assert.equal(unanswered(chat), 1);
  assert.equal(shouldText(5, chat, 4), false);
  assert.equal(shouldText(5, chat, 5), true);
  assert.equal(shouldText(5, [...chat, said('them', 3)], 5), false);
  assert.equal(shouldText(5, [...chat, said('them', 3), said('me', 4)], 5), true);
});

test('splits a reply into bubbles', () => assert.deepEqual(bubbles('hey\n\n you up? \n'), ['hey', 'you up?']));
