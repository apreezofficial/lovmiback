'use client';
import { useEffect, useRef, useState } from 'react';
import { endCall, speak } from '@/lib/store';
import { faceImage } from '@/lib/faces';
import { connectFace, playSound, type LiveFace } from '@/lib/live';
import type { Character } from '@/lib/types';
import { canListen, listen, say } from '@/lib/voice';
import { Avatar } from './Avatar';

type Phase = 'ringing' | 'listening' | 'thinking' | 'talking' | 'waiting';

const LABEL: Record<Phase, string> = { ringing: 'Ringing…', listening: 'Listening', thinking: '…', talking: '', waiting: 'Type to talk' };

export function Call({ character: c, onEnd }: { character: Character; onEnd: () => void }) {
  const [phase, setPhase] = useState<Phase>('ringing');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const [typed, setTyped] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const self = useRef<HTMLVideoElement>(null);
  const answeredAt = useRef(0);
  const turn = useRef<AbortController>(null);
  const micOn = useRef(true);
  const faceVideo = useRef<HTMLVideoElement>(null);
  const faceSound = useRef<HTMLAudioElement>(null);
  const face = useRef<LiveFace>(null);
  const [live, setLive] = useState(false);
  const photo = faceImage(c.face);

  /** Waits for the user, or goes quiet if the microphone is off or blocked. */
  async function hear(): Promise<void> {
    const mine = next();
    setPhase(micOn.current && canListen() ? 'listening' : 'waiting');
    if (!micOn.current) return;
    const said = await listen(mine.signal, setCaption);
    if (mine.signal.aborted) return;
    if (said) void talk(said);
    else setPhase('waiting');
  }

  async function talk(said?: string): Promise<void> {
    const mine = next();
    setError('');
    setCaption(said ?? '');
    setPhase('thinking');
    try {
      const { text: words, sound } = await speak(c.id, mine.signal, said);
      if (mine.signal.aborted) return;
      setCaption(words);
      setPhase('talking');
      if (sound && face.current) await face.current.say(sound, mine.signal);
      else if (sound) await playSound(sound, mine.signal);
      else await say(words, c.pitch, mine.signal);
    } catch (e) {
      if (mine.signal.aborted) return;
      setError((e as Error).message);
    }
    if (!mine.signal.aborted) void hear();
  }

  /** Only one thing happens at a time, so starting a new turn stops the last one. */
  function next(): AbortController {
    turn.current?.abort();
    return (turn.current = new AbortController());
  }

  const start = useRef(talk);
  useEffect(() => {
    const call = new AbortController();
    const lost = () => {
      face.current = null;
      setLive(false);
    };
    const ring = setTimeout(async () => {
      if (c.face) {
        // They pick up once the live face is ready. If it takes too long, the call goes on with their picture.
        const giveUp = AbortSignal.any([call.signal, AbortSignal.timeout(15_000)]);
        const connecting = connectFace(c.id, faceVideo.current!, faceSound.current!, call.signal, lost);
        const late = new Promise<null>((resolve) => giveUp.addEventListener('abort', () => resolve(null)));
        const ready = await Promise.race([connecting, late]).catch((e) => {
          console.warn('The live face is not available.', e);
          return null;
        });
        if (ready) face.current = ready;
        else connecting.then((f) => f.stop(), () => {});
        if (call.signal.aborted) return;
        setLive(Boolean(ready));
      }
      answeredAt.current = Date.now();
      void start.current();
    }, c.face ? 300 : 1800);
    const timer = setInterval(() => answeredAt.current && setSeconds(Math.floor((Date.now() - answeredAt.current) / 1000)), 500);
    return () => {
      clearTimeout(ring);
      clearInterval(timer);
      turn.current?.abort();
      call.abort();
    };
  }, [c.id, c.face]);

  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | undefined;
    let gone = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user' } }).then((s) => {
      if (gone) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      if (self.current) self.current.srcObject = s;
    }).catch(() => !gone && setCamera(false));
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);

  const hangUp = () => {
    turn.current?.abort();
    if (answeredAt.current) void endCall(c.id, Math.round((Date.now() - answeredAt.current) / 1000));
    onEnd();
  };
  const toggleMic = () => {
    micOn.current = !mic;
    setMic(!mic);
    if (phase === 'listening' || phase === 'waiting') void hear();
  };

  return (
    <section className={`call ${phase}${photo ? ' real' : ''}${live ? ' live' : ''}`} style={{ background: c.look.backdrop }} aria-label={`Video call with ${c.name}`}>
      {photo && <img className="blur" src={photo} alt="" />}
      <Avatar who={c} talking={phase === 'talking'} label={c.name} />
      {photo && <><video ref={faceVideo} className="face" autoPlay playsInline muted aria-hidden /><audio ref={faceSound} autoPlay /></>}
      <header>
        <strong>{c.name}</strong>
        <span>{phase === 'ringing' ? 'Ringing…' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</span>
        {photo && <span>AI video</span>}
      </header>
      {camera && <video ref={self} className="self" autoPlay muted playsInline aria-label="Your camera" />}
      <div className="bottom">
        <p className="caption" aria-live="polite">{error || caption || (phase === 'ringing' ? '' : LABEL[phase])}</p>
        <form onSubmit={(e) => { e.preventDefault(); const said = typed.trim(); if (said) { setTyped(''); void talk(said); } }}>
          <input aria-label="Type instead of talking" placeholder={phase === 'listening' ? 'Listening, or type here' : 'Type to talk'} maxLength={1000} value={typed} disabled={phase === 'ringing'} onChange={(e) => setTyped(e.target.value)} />
        </form>
        <div className="controls">
          {canListen() && <button aria-pressed={!mic} onClick={toggleMic}>{mic ? 'Mute' : 'Unmute'}</button>}
          <button aria-pressed={!camera} onClick={() => setCamera(!camera)}>{camera ? 'Camera off' : 'Camera on'}</button>
          <button className="end" onClick={hangUp}>End</button>
        </div>
      </div>
    </section>
  );
}
