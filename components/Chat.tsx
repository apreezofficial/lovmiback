'use client';
import { useEffect, useRef, useState } from 'react';
import type { Character, Message } from '@/lib/types';
import { getReply, send } from '@/lib/store';
import { Avatar } from './Avatar';

export const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (at: number) => new Date(at).toDateString();
export const callLength = (s: number) => (s < 60 ? `${s} sec` : `${Math.round(s / 60)} min`);

function dayName(at: number): string {
  if (day(at) === day(Date.now())) return 'Today';
  if (day(at) === day(Date.now() - 86_400_000)) return 'Yesterday';
  return new Date(at).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}

export function Chat({ character: c, messages, typing, error, onBack, onEdit, onCall }: {
  character: Character; messages: Message[]; typing: boolean; error: string; onBack: () => void; onEdit: () => void; onCall: () => void;
}) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const shown = messages.filter((m) => !m.spoken);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [shown.length, typing, error]);

  const submit = () => {
    const said = text.trim();
    if (!said) return;
    setText('');
    send(c.id, said);
  };

  return (
    <section className="chat" style={{ '--tint': c.look.backdrop } as React.CSSProperties}>
      <header>
        <button className="back" onClick={onBack} aria-label="Back to chats">←</button>
        <button className="who" onClick={onEdit} title={`Edit ${c.name}`}><Avatar look={c.look} /><strong>{c.name}</strong></button>
        <button className="primary" onClick={onCall}>Video call</button>
      </header>
      <div className="messages" role="log" aria-live="polite">
        {!shown.length && !typing && <p className="hint">Say hi, or wait and see if {c.name} texts first.</p>}
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const next = shown[i + 1];
          return (
            <div key={m.id} className="line">
              {(!prev || day(prev.at) !== day(m.at)) && <p className="day">{dayName(m.at)}</p>}
              {m.callSeconds !== undefined
                ? <p className="day">Video call, {callLength(m.callSeconds)}</p>
                : <p className={`bubble ${m.from}`}>{m.text}</p>}
              {m.callSeconds === undefined && (next?.from !== m.from || next.at - m.at > 300_000) && <time className={m.from}>{clock(m.at)}</time>}
            </div>
          );
        })}
        {typing && <p className="bubble them dots" aria-label={`${c.name} is typing`}><i /><i /><i /></p>}
        {error && <p className="error">{error} <button onClick={() => void getReply(c.id)}>Try again</button></p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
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
              submit();
            }
          }}
        />
        <button className="primary" disabled={!text.trim()}>Send</button>
      </form>
    </section>
  );
}
