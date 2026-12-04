self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  const url = new URL(event.request.url);
  const app = new URL(self.registration.scope);
  if (url.origin !== app.origin || url.pathname !== app.pathname) return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Univalle</title><main style="font:1.1rem system-ui;padding:2rem"><h1>Univalle</h1><p>Conéctate a internet para cargar tu Bandeja.</p><a href="./">Volver a intentar</a></main></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )));
});

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Univalle · Notificación de prueba', {
    body: 'Así se ve un aviso de nueva tarea en tu dispositivo.',
    icon: new URL('pinguino-192.png?v=baile', self.registration.scope).href,
    tag: 'univalle-prueba', renotify: true,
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
