interface Recognizer extends EventTarget {
  lang: string;
  interimResults: boolean;
  start(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const recognizer = (): (new () => Recognizer) | undefined => {
  const w = window as unknown as Record<string, new () => Recognizer>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const canListen = (): boolean => Boolean(recognizer());

/** Phones only allow speech that starts from a tap, so this unlocks it when the call button is pressed. */
export function unlockSpeech(): void {
  if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}

/** Says the words out loud and finishes when done. Without a voice, it waits about as long as reading takes. */
export function say(text: string, pitch: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const reading = 1200 + text.length * 55;
    const voices = 'speechSynthesis' in window ? speechSynthesis.getVoices() : [];
    // Some browsers never report that speech ended, so there is always a time limit.
    let timer = setTimeout(finish, voices.length ? reading * 3 : reading);
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      resolve();
    }
    function cancel() {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      finish();
    }
    if (signal.aborted) return cancel();
    signal.addEventListener('abort', cancel);
    if (!voices.length) return;
    const words = new SpeechSynthesisUtterance(text);
    words.lang = navigator.language;
    words.pitch = pitch;
    const showOnly = () => {
      clearTimeout(timer);
      timer = setTimeout(finish, reading);
    };
    // Some browsers list voices but play nothing, and end far sooner than anyone could speak.
    const startedAt = Date.now();
    words.onend = () => (Date.now() - startedAt < text.length * 20 ? showOnly() : finish());
    words.onerror = showOnly;
    speechSynthesis.speak(words);
  });
}

/** Listens until one sentence is finished. Gives null if the microphone can't be used. */
export function listen(signal: AbortSignal, onPartial: (text: string) => void): Promise<string | null> {
  const Recognizer = recognizer();
  if (!Recognizer) return Promise.resolve(null);
  return new Promise((resolve) => {
    let heard = '';
    let blocked = false;
    let quickEnds = 0;
    let startedAt = 0;
    const mic = new Recognizer();
    mic.lang = navigator.language;
    mic.interimResults = true;
    const start = () => {
      startedAt = Date.now();
      try {
        mic.start();
      } catch {
        done(null);
      }
    };
    const stop = () => {
      mic.onend = null;
      mic.abort();
      done(null);
    };
    function done(result: string | null) {
      signal.removeEventListener('abort', stop);
      resolve(result);
    }
    mic.onresult = (e) => {
      const last = e.results[e.results.length - 1]!;
      onPartial(last[0]!.transcript);
      if (last.isFinal) heard = last[0]!.transcript.trim();
    };
    mic.onerror = (e) => {
      if (e.error !== 'no-speech' && e.error !== 'aborted') blocked = true;
    };
    mic.onend = () => {
      if (heard) return done(heard);
      quickEnds = Date.now() - startedAt < 500 ? quickEnds + 1 : 0;
      // Silence ends a session, so keep listening unless it can't work at all.
      if (blocked || quickEnds > 3) done(null);
      else start();
    };
    if (signal.aborted) return done(null);
    signal.addEventListener('abort', stop);
    start();
  });
}
