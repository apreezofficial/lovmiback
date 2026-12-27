import { useSyncExternalStore } from 'react';
import type { Character, Draft, Message } from './types.ts';

interface State {
  characters: Character[];
  chats: Record<string, Message[]>;
  openId: string | null;
  /** The server's clock, from the last update. */
  now: number;
  offline: boolean;
  /** Whether this server is set up for realistic faces. */
  faces: boolean;
}

/** Messages can be saved slightly out of order, so each update looks back a little. */
const OVERLAP = 5000;
const VISIBLE_EVERY = 2500;
const HIDDEN_EVERY = 20_000;

let state: State | null = null;
let openId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let working = false;
let latest = 0;
const listeners = new Set<() => void>();

async function api<T>(action: string, body: object = {}, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/?do=${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('You seem to be offline. Try again.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(json?.error ?? 'Something went wrong. Try again.');
  return json as T;
}

function change(next: State): void {
  state = next;
  listeners.forEach((tell) => tell());
}

const byTime = (a: Message, b: Message) => a.at - b.at || Number(a.id) - Number(b.id);

/** Gets anything new from the server, and lets it know which chat is on screen. */
export async function sync(): Promise<void> {
  clearTimeout(timer);
  const order = ++latest;
  const visible = document.visibilityState === 'visible';
  const old = state;
  try {
    const got = await api<{ now: number; due: boolean; faces: boolean; characters: Character[]; messages: Message[] }>('sync', {
      since: old?.now ? old.now - OVERLAP : 0,
      visible,
      open: openId,
    });
    if (order !== latest) return;
    const chats: State['chats'] = {};
    for (const c of got.characters) chats[c.id] = state?.chats[c.id] ?? [];
    const fresh = new Map<string, Message[]>();
    for (const m of got.messages) {
      if (!chats[m.characterId]!.some((known) => known.id === m.id)) fresh.set(m.characterId, [...(fresh.get(m.characterId) ?? []), m]);
    }
    for (const [id, list] of fresh) chats[id] = [...chats[id]!, ...list].sort(byTime);
    change({ characters: got.characters, chats, now: got.now, faces: got.faces, openId, offline: false });
    if (got.due && !working) {
      // Someone is ready to read or text. Cron would get to it, but this is quicker.
      working = true;
      void api('work').catch(() => {}).finally(() => {
        working = false;
        void sync();
      });
    }
  } catch {
    if (order !== latest) return;
    change({ ...(state ?? { characters: [], chats: {}, now: 0, faces: false }), openId, offline: true });
  }
  if (listeners.size) timer = setTimeout(() => void sync(), document.visibilityState === 'visible' ? VISIBLE_EVERY : HIDDEN_EVERY);
}

const onVisible = () => document.visibilityState === 'visible' && void sync();

function subscribe(tell: () => void): () => void {
  if (!listeners.size) {
    document.addEventListener('visibilitychange', onVisible);
    queueMicrotask(() => void sync());
  }
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
    if (!listeners.size) {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}

/** Returns null until the first answer from the server. */
export const useStore = (): State | null => useSyncExternalStore(subscribe, () => state, () => null);

export function open(id: string | null): void {
  openId = id;
  if (state) change({ ...state, openId, characters: state.characters.map((c) => (c.id === id ? { ...c, unread: 0 } : c)) });
  void sync();
}

export async function create(character: Draft): Promise<void> {
  const { id } = await api<{ id: string }>('create', { character });
  openId = id;
  await sync();
}

export async function update(id: string, character: Draft): Promise<void> {
  await api('update', { id, character });
  await sync();
}

export async function remove(id: string): Promise<void> {
  await api('delete', { id });
  openId = null;
  await sync();
}

export async function send(id: string, text: string): Promise<void> {
  await api('send', { id, text });
  await sync();
}

export async function retry(id: string): Promise<void> {
  await api('retry', { id });
  await sync();
}

/** One turn of a video call. Leave out `said` to have them speak first. */
export async function speak(id: string, signal: AbortSignal, said?: string): Promise<{ text: string; sound: Uint8Array<ArrayBuffer> | null }> {
  const { text, audio } = await api<{ text: string; audio: string | null }>('call', { id, said }, signal);
  return { text, sound: audio ? Uint8Array.from(atob(audio), (c) => c.charCodeAt(0)) : null };
}

/** A pass that lets this browser show the live face for one call. */
export async function liveFacePass(id: string, signal: AbortSignal): Promise<string> {
  return (await api<{ token: string }>('face', { id }, signal)).token;
}

export async function endCall(id: string, seconds: number): Promise<void> {
  await api('end', { id, seconds }).catch(() => {});
  await sync();
}

export const canNotify = (): boolean => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Asks the browser for permission, so texts arrive even when the app is closed. */
export async function turnOnNotifications(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') return;
  await navigator.serviceWorker.register('/sw.js');
  const worker = await navigator.serviceWorker.ready;
  const { key } = await api<{ key: string }>('push-key');
  const bytes = Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  await api('push-on', { endpoint: subscription.endpoint });
}
