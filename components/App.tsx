'use client';
import { useEffect, useState } from 'react';
import { canNotify, create, open, remove, turnOnNotifications, update, useStore } from '@/lib/store';
import { unlockSound } from '@/lib/live';
import { unlockSpeech } from '@/lib/voice';
import { Avatar } from './Avatar';
import { Call } from './Call';
import { Chat, callLength, clock } from './Chat';
import { Designer } from './Designer';

type View = 'chats' | 'new' | 'edit' | 'call';

function NotifyButton() {
  const [ask, setAsk] = useState(() => canNotify() && Notification.permission === 'default');
  const [failed, setFailed] = useState(false);
  if (!ask) return null;
  const turnOn = async () => {
    try {
      await turnOnNotifications();
      setAsk(false);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };
  return (
    <>
      <button onClick={() => void turnOn()}>Notify me when they text</button>
      {failed && <p className="error" role="alert">Notifications didn’t turn on. Try again.</p>}
    </>
  );
}

export function App() {
  const store = useStore();
  const [view, setView] = useState<View>('chats');

  const unread = store?.characters.reduce((sum, c) => sum + c.unread, 0) ?? 0;
  useEffect(() => {
    document.title = unread ? `(${unread}) lovmiback` : 'lovmiback';
  }, [unread]);

  if (!store) return null;
  const current = store.characters.find((c) => c.id === store.openId);
  const lastAt = (id: string) => store.chats[id]?.at(-1)?.at ?? 0;
  const people = [...store.characters].sort((a, b) => lastAt(b.id) - lastAt(a.id));

  if (view === 'new') {
    return <Designer faces={store.faces} onCancel={() => setView('chats')} onSave={async (d) => { await create(d); setView('chats'); }} />;
  }
  if (view === 'edit' && current) {
    return <Designer faces={store.faces} start={current} onCancel={() => setView('chats')} onSave={async (d) => { await update(current.id, d); setView('chats'); }} onDelete={async () => { await remove(current.id); setView('chats'); }} />;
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
                    <Avatar who={c} />
                    <span className="info">
                      <strong>{c.name}</strong>
                      <span>{c.typing ? 'typing…' : !last ? 'No messages yet' : last.callSeconds !== null ? `Video call, ${callLength(last.callSeconds)}` : last.text}</span>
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
        <footer>{store.offline && <p className="error" role="status">Can’t connect. Trying again…</p>}{people.length > 0 && <NotifyButton />}<p>18+ only. Everyone here is an AI.</p></footer>
      </nav>
      {current && (
        <Chat key={current.id} character={current} messages={store.chats[current.id] ?? []} now={store.now}
          onBack={() => open(null)} onEdit={() => setView('edit')} onCall={() => { unlockSpeech(); unlockSound(); setView('call'); }} />
      )}
    </main>
  );
}
