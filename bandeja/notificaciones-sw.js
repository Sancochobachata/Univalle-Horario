self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Univalle · Notificación de prueba', {
    body: 'Así se ve un aviso de nueva tarea en tu dispositivo.',
    icon: new URL('icono-192.png', self.registration.scope).href,
    tag: 'univalle-prueba',
    lang: 'es-CO'
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const base = new URL(self.registration.scope);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const inbox = windows.find(client => {
      const url = new URL(client.url);
      return url.origin === base.origin && url.pathname === base.pathname;
    });
    if (inbox) return inbox.focus();
    return self.clients.openWindow(base.href);
  })());
});
