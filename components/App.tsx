'use client';
import { useEffect, useState } from 'react';
import { create, open, remove, textFirst, update, useStore } from '@/lib/store';
import { unlockSpeech } from '@/lib/voice';
import { Avatar } from './Avatar';
import { Call } from './Call';
import { Chat, callLength, clock } from './Chat';
import { Designer } from './Designer';

type View = 'chats' | 'new' | 'edit' | 'call';

function NotifyButton() {
  const [ask, setAsk] = useState(() => 'Notification' in window && Notification.permission === 'default');
  if (!ask) return null;
  return <button onClick={() => void Notification.requestPermission().then(() => setAsk(false))}>Notify me when they text</button>;
}

export function App() {
  const store = useStore();
  const [view, setView] = useState<View>('chats');

  useEffect(() => {
    const check = () => void textFirst();
    check();
    const timer = setInterval(check, 3000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === 'visible' && store?.openId) open(store.openId);
    };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [store?.openId]);

  const unread = store?.characters.reduce((sum, c) => sum + c.unread, 0) ?? 0;
  useEffect(() => {
    document.title = unread ? `(${unread}) lovmiback` : 'lovmiback';
  }, [unread]);

  if (!store) return null;
  const current = store.characters.find((c) => c.id === store.openId);
  const lastAt = (id: string) => store.chats[id]?.at(-1)?.at ?? 0;
  const people = [...store.characters].sort((a, b) => lastAt(b.id) - lastAt(a.id));

  if (view === 'new') {
    return <Designer onCancel={() => setView('chats')} onSave={(d) => { open(create(d)); setView('chats'); }} />;
  }
  if (view === 'edit' && current) {
    return <Designer start={current} onCancel={() => setView('chats')} onSave={(d) => { update(current.id, d); setView('chats'); }} onDelete={() => { remove(current.id); setView('chats'); }} />;
  }
  if (view === 'call' && current) return <Call character={current} onEnd={() => setView('chats')} />;
  return (
    <main className={current ? 'home has-chat' : 'home'}>
      <nav aria-label="Chats">
        <header><h1>lovmiback</h1>{people.length > 0 && <button onClick={() => setView('new')}>New</button>}</header>
        {people.length ? (
          <ul>
            {people.map((c) => {
              const last = store.chats[c.id]?.filter((m) => !m.spoken).at(-1);
              return (
                <li key={c.id}>
                  <button aria-current={c.id === current?.id} onClick={() => open(c.id)}>
                    <Avatar look={c.look} />
                    <span className="info">
                      <strong>{c.name}</strong>
                      <span>{store.typing[c.id] ? 'typing…' : !last ? 'No messages yet' : last.callSeconds !== undefined ? `Video call, ${callLength(last.callSeconds)}` : last.text}</span>
                    </span>
                    <span className="side">{last && <time>{clock(last.at)}</time>}{c.unread > 0 && <b aria-label={`${c.unread} unread`}>{c.unread}</b>}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty">
            <p>Design someone. Text them, call them, and don’t be surprised if they text you first.</p>
            <button className="primary" onClick={() => setView('new')}>Design someone</button>
          </div>
        )}
        <footer>{people.length > 0 && <NotifyButton />}<p>18+ only. Everyone here is an AI.</p></footer>
      </nav>
      {current && (
        <Chat key={current.id} character={current} messages={store.chats[current.id] ?? []} typing={Boolean(store.typing[current.id])} error={store.errors[current.id] ?? ''}
          onBack={() => open(null)} onEdit={() => setView('edit')} onCall={() => { unlockSpeech(); setView('call'); }} />
      )}
    </main>
  );
}
