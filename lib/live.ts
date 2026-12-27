import { liveFacePass } from './store.ts';

/** Raw 16-bit sound at 16,000 samples a second. */
const BYTES_PER_SECOND = 32_000;
const CHUNK = 6000;

export interface LiveFace {
  say(sound: Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<void>;
  stop(): void;
}

/** Waits, but gives up early when the signal says so. */
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  if (signal.aborted) return resolve();
  const done = () => {
    clearTimeout(timer);
    signal.removeEventListener('abort', done);
    resolve();
  };
  const timer = setTimeout(done, ms);
  signal.addEventListener('abort', done);
});

/** Connects the live face. `onLost` runs if it drops later, for example at the time limit. */
export async function connectFace(id: string, video: HTMLVideoElement, audio: HTMLAudioElement, signal: AbortSignal, onLost: () => void): Promise<LiveFace> {
  // Loaded only for realistic calls, so the rest of the app stays small.
  const [{ SimliClient, LogLevel }, token] = await Promise.all([import('simli-client'), liveFacePass(id, signal)]);
  signal.throwIfAborted();
  const client = new SimliClient(token, video, audio, null, LogLevel.ERROR);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    client.stop().catch(() => {});
  };
  signal.addEventListener('abort', stop);
  const lost = () => {
    if (stopped) return;
    stop();
    onLost();
  };
  try {
    await client.start();
  } catch (error) {
    stop();
    throw error;
  }
  signal.throwIfAborted();
  client.on('stop', lost);
  client.on('error', lost);

  return {
    stop,
    async say(sound, turn) {
      const length = (sound.length / BYTES_PER_SECOND) * 1000;
      const quiet = new AbortController();
      const onSilent = () => quiet.abort();
      const clear = () => !stopped && client.ClearBuffer();
      turn.addEventListener('abort', clear);
      for (let i = 0; i < sound.length; i += CHUNK) client.sendAudioData(sound.slice(i, i + CHUNK));
      await wait(length * 0.9, turn);
      // The face runs slightly behind, so wait until it says it's done, but not forever.
      client.on('silent', onSilent);
      await wait(length * 0.1 + 1500, AbortSignal.any([turn, quiet.signal]));
      client.off('silent', onSilent);
      turn.removeEventListener('abort', clear);
    },
  };
}

let context: AudioContext | undefined;

/** Phones only allow sound that starts from a tap, so this runs when the call button is pressed. */
export function unlockSound(): void {
  context ??= new AudioContext();
  void context.resume();
}

/** Plays the voice without a live face. Finishes when the sound does. */
export function playSound(sound: Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<void> {
  unlockSound();
  const samples = new Int16Array(sound.buffer, sound.byteOffset, sound.length >> 1);
  const buffer = context!.createBuffer(1, samples.length, 16_000);
  buffer.copyToChannel(Float32Array.from(samples, (s) => s / 32_768), 0);
  const source = context!.createBufferSource();
  source.buffer = buffer;
  source.connect(context!.destination);
  source.start();
  return wait(buffer.duration * 1000 + 200, signal).then(() => source.stop());
}
