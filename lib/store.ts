import { useSyncExternalStore } from 'react';
import { recent } from './prompt.ts';
import { bubbles, firstText, nextText, shouldText } from './timing.ts';
import type { Character, ChatRequest, Message, Mode } from './types.ts';

const KEY = 'lovmiback:v1';
const RETRY_FIRST = 10 * 60_000;

interface State {
  characters: Character[];
  chats: Record<string, Message[]>;
  /** The fields below are not saved. */
  typing: Record<string, boolean>;
  errors: Record<string, string>;
  openId: string | null;
}

const EMPTY: State = { characters: [], chats: {}, typing: {}, errors: {}, openId: null };
let state: State | null = null;
const listeners = new Set<() => void>();
const pending = new Map<string, AbortController>();

function load(): Pick<State, 'characters' | 'chats'> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { characters: saved.characters ?? [], chats: saved.chats ?? {} };
  } catch {
    return { characters: [], chats: {} };
  }
}

const get = (): State => (state ??= { ...EMPTY, ...load() });

function change(part: Partial<State>): void {
  state = { ...get(), ...part };
  if (part.characters || part.chats) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ characters: state.characters, chats: state.chats }));
    } catch (error) {
      console.error('Could not save. The browser storage may be full.', error);
    }
  }
  listeners.forEach((tell) => tell());
}

function subscribe(tell: () => void): () => void {
  // Another tab changed something, so read it again.
  const sync = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) {
      state = { ...get(), ...load() };
      tell();
    }
  };
  listeners.add(tell);
  addEventListener('storage', sync);
  return () => {
    listeners.delete(tell);
    removeEventListener('storage', sync);
  };
}

/** Returns null while the page is still loading, because chats live only in the browser. */
export const useStore = (): State | null => useSyncExternalStore(subscribe, get, () => null);

const find = (id: string) => get().characters.find((c) => c.id === id);
export const chatOf = (id: string): Message[] => get().chats[id] ?? [];
const edit = (id: string, part: Partial<Character>) => change({ characters: get().characters.map((c) => (c.id === id ? { ...c, ...part } : c)) });
const append = (id: string, ...messages: Message[]) => change({ chats: { ...get().chats, [id]: [...chatOf(id), ...messages] } });
const message = (from: Message['from'], text: string, extra: Partial<Message> = {}): Message => ({ id: crypto.randomUUID(), from, text, at: Date.now(), ...extra });

export function create(draft: Omit<Character, 'id' | 'nextTextAt' | 'unread'>): string {
  const id = crypto.randomUUID();
  change({ characters: [{ ...draft, id, unread: 0, nextTextAt: firstText(draft.chattiness, Date.now()) }, ...get().characters] });
  return id;
}

export function update(id: string, draft: Omit<Character, 'id' | 'nextTextAt' | 'unread'>): void {
  const old = find(id);
  if (!old) return;
  const nextTextAt = draft.chattiness === old.chattiness ? old.nextTextAt : nextText(draft.chattiness, Date.now());
  edit(id, { ...draft, id, unread: old.unread, nextTextAt });
}

export function remove(id: string): void {
  stop(id);
  const { [id]: _, ...chats } = get().chats;
  change({ characters: get().characters.filter((c) => c.id !== id), chats, openId: null });
}

export function open(id: string | null): void {
  change({ openId: id });
  if (id && find(id)?.unread) edit(id, { unread: 0 });
}

function setBusy(id: string, typing: boolean, error = ''): void {
  const s = get();
  change({ typing: { ...s.typing, [id]: typing }, errors: { ...s.errors, [id]: error } });
}

export function stop(id: string): void {
  pending.get(id)?.abort();
  pending.delete(id);
  if (get().typing[id]) setBusy(id, false);
}

async function ask(id: string, mode: Mode): Promise<string> {
  const c = find(id)!;
  const controller = new AbortController();
  pending.get(id)?.abort();
  pending.set(id, controller);
  const body: ChatRequest = {
    character: { name: c.name, age: c.age, pronouns: c.pronouns, vibe: c.vibe, about: c.about },
    history: recent(chatOf(id).filter((m) => m.text)).map(({ from, text }) => ({ from, text })),
    mode,
    localTime: new Date().toLocaleString('en', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }),
  };
  try {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Something went wrong. Try again.');
    const text = await res.text();
    if (!bubbles(text).length) throw new Error('No reply came back. Try again.');
    // The character may have been deleted, or a newer message sent, while this was on its way.
    if (controller.signal.aborted || !find(id)) throw new DOMException('Stopped', 'AbortError');
    return text;
  } finally {
    if (pending.get(id) === controller) pending.delete(id);
  }
}

const stopped = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';
const explain = (error: unknown) => (error instanceof TypeError ? 'You seem to be offline. Try again.' : (error as Error).message);

/** Gets a text back for whatever was said last. */
export async function getReply(id: string): Promise<void> {
  setBusy(id, true);
  try {
    const text = await ask(id, 'reply');
    receive(id, text, Date.now());
    setBusy(id, false);
  } catch (error) {
    if (!stopped(error)) setBusy(id, false, explain(error));
  }
}

export function send(id: string, text: string): void {
  append(id, message('me', text));
  void getReply(id);
}

function receive(id: string, text: string, at: number): void {
  const c = find(id)!;
  const lines = bubbles(text);
  append(id, ...lines.map((line) => message('them', line, { at })));
  const seen = get().openId === id && document.visibilityState === 'visible';
  edit(id, { nextTextAt: nextText(c.chattiness, Date.now()), unread: seen ? 0 : c.unread + lines.length });
  if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(c.name, { body: lines.join('\n'), tag: id });
    } catch {
      // Phones only allow notifications from a service worker. The unread count still shows.
    }
  }
}

/** Lets anyone whose time has come send a text on their own. */
export async function textFirst(): Promise<void> {
  // Only one tab does this, or every open tab would send its own.
  await navigator.locks.request('lovmiback-first', { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    for (const { id } of get().characters) {
      const c = find(id);
      if (!c || pending.has(id) || !shouldText(c.nextTextAt, chatOf(id), Date.now())) continue;
      if (get().openId === id) setBusy(id, true);
      try {
        const text = await ask(id, 'first');
        // A text that was due while the app was closed keeps the time it was due.
        receive(id, text, Math.min(Date.now(), Math.max(c.nextTextAt, (chatOf(id).at(-1)?.at ?? 0) + 1)));
      } catch (error) {
        // Nobody asked for this text, so a failure waits quietly.
        if (!stopped(error) && find(id)) edit(id, { nextTextAt: Date.now() + RETRY_FIRST });
      }
      if (!pending.has(id) && get().typing[id]) setBusy(id, false);
    }
  });
}

/** One turn of a video call. Leave out `said` to have them speak first. */
export async function speak(id: string, said?: string): Promise<string> {
  if (said) append(id, message('me', said, { spoken: true }));
  // Nobody texts in the middle of their own call.
  edit(id, { nextTextAt: nextText(find(id)!.chattiness, Date.now()) });
  const text = bubbles(await ask(id, 'call')).join(' ');
  append(id, message('them', text, { spoken: true }));
  return text;
}

export function endCall(id: string, seconds: number): void {
  stop(id);
  const c = find(id);
  if (!c) return;
  append(id, message('me', '', { callSeconds: seconds }));
  edit(id, { nextTextAt: nextText(c.chattiness, Date.now()) });
}
