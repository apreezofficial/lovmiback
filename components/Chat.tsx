'use client';
import { useEffect, useRef, useState } from 'react';
import type { Character, Message } from '@/lib/types';
import { retry, send } from '@/lib/store';
import { Avatar } from './Avatar';

export const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (at: number) => new Date(at).toDateString();
export const callLength = (s: number) => (s < 60 ? `${s} sec` : `${Math.round(s / 60)} min`);

function dayName(at: number): string {
  if (day(at) === day(Date.now())) return 'Today';
  if (day(at) === day(Date.now() - 86_400_000)) return 'Yesterday';
  return new Date(at).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}

/** "online" while they're in the chat, and for a minute after. */
function presence(c: Character, now: number): string {
  if (c.typing) return 'typing…';
  if (now - c.onlineAt < 60_000) return 'online';
  return `last seen ${day(c.onlineAt) === day(now) ? '' : `${dayName(c.onlineAt).toLowerCase()} at `}${clock(c.onlineAt)}`;
}

export function Chat({ character: c, messages, now, onBack, onEdit, onCall }: {
  character: Character; messages: Message[]; now: number; onBack: () => void; onEdit: () => void; onCall: () => void;
}) {
  const [text, setText] = useState('');
  /** Shown at once, before the server has it. */
  const [sending, setSending] = useState<string[]>([]);
  const [failed, setFailed] = useState('');
  const { typing } = c;
  const error = failed || c.error;
  const end = useRef<HTMLDivElement>(null);
  const shown = messages.filter((m) => !m.spoken);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [shown.length, sending.length, typing, error]);

  const lastMine = shown.findLast((m) => m.from === 'me' && m.callSeconds === null);

  const submit = async () => {
    const said = text.trim();
    if (!said) return;
    setText('');
    setFailed('');
    setSending((all) => [...all, said]);
    try {
      await send(c.id, said);
    } catch (e) {
      setFailed((e as Error).message);
      setText((now) => (now ? `${said}\n${now}` : said));
    }
    setSending((all) => all.toSpliced(all.indexOf(said), 1));
  };

  return (
    <section className="chat" style={{ '--tint': c.look.backdrop } as React.CSSProperties}>
      <header>
        <button className="back" onClick={onBack} aria-label="Back to chats">←</button>
        <button className="who" onClick={onEdit} title={`Edit ${c.name}`}><Avatar look={c.look} /><span className="info"><strong>{c.name}</strong><span>{presence(c, now)}</span></span></button>
        <button className="primary" onClick={onCall}>Video call</button>
      </header>
      <div className="messages" role="log" aria-live="polite">
        {!shown.length && !sending.length && !typing && <p className="hint">Say hi, or wait and see if {c.name} texts first.</p>}
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const next = shown[i + 1];
          return (
            <div key={m.id} className="line">
              {(!prev || day(prev.at) !== day(m.at)) && <p className="day">{dayName(m.at)}</p>}
              {m.callSeconds !== null
                ? <p className="day">Video call, {callLength(m.callSeconds)}</p>
                : <p className={`bubble ${m.from}`}>{m.text}</p>}
              {m.callSeconds === null && (next?.from !== m.from || next.at - m.at > 300_000) && <time className={m.from}>{clock(m.at)}{m === lastMine && c.readAt >= m.at && ', seen'}</time>}
            </div>
          );
        })}
        {sending.map((said, i) => <div key={i} className="line"><p className="bubble me sending">{said}</p></div>)}
        {typing && <p className="bubble them dots" aria-label={`${c.name} is typing`}><i /><i /><i /></p>}
        {error && <p className="error">{error} {c.error && <button onClick={() => retry(c.id).catch((e: Error) => setFailed(e.message))}>Try again</button>}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <textarea
          rows={1}
          maxLength={2000}
          aria-label={`Message ${c.name}`}
          placeholder="Message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <button className="primary" disabled={!text.trim()}>Send</button>
      </form>
    </section>
  );
}
