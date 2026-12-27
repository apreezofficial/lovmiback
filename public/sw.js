// Shows a notification when a character texts while the app is closed.
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let shown = [];
    try {
      const res = await fetch('/api/?do=unread', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      shown = (await res.json()).messages ?? [];
    } catch {
      // Browsers require a notification for every push, so show a plain one below.
    }
    const newest = shown[0];
    const lines = shown.filter((m) => m.id === newest?.id).map((m) => m.text).reverse();
    await self.registration.showNotification(newest?.name ?? 'lovmiback', { body: lines.join('\n') || 'You have a new message', tag: newest?.id ?? 'new' });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window' });
    await (pages[0] ? pages[0].focus() : self.clients.openWindow('/'));
  })());
});
