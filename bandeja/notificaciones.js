(() => {
  const dialog = document.getElementById('notification-test-dialog');
  const permission = document.getElementById('notification-permission');
  const status = document.getElementById('notification-test-status');
  const send = document.getElementById('notification-test-send');
  const launcher = document.getElementById('fab-test');
  const connection = window.univalleConnection;
  const publicKey = 'BDYy5utejuQbLxDckucTsnTx16wQFQsdhATia5pXoBInhs-fZj6d-CDF2EiPfoT4Y0Fdc81X2xqJwNpa0oqNp2I';
  const endpoint = '/api/inbox/notification-test';
  let registration, timer, busy = false;
  let clearedExpiry = 0;

  function deviceHint() {
    const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (ios && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches)) {
      return 'En iPhone o iPad, abre esta página en Safari, toca Compartir y selecciona Agregar a inicio. Abre la Bandeja desde ese icono (iOS 16.4 o posterior).';
    }
    if (!window.isSecureContext || !('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) {
      return 'Este navegador no admite notificaciones push. Abre la Bandeja en un navegador compatible.';
    }
    return '';
  }

  function updatePermission() {
    const hint = deviceHint();
    const value = window.Notification?.permission;
    permission.textContent = hint || ({
      granted: 'Permiso de este dispositivo: permitido.',
      denied: 'Permiso bloqueado. Habilita las notificaciones de esta Bandeja en los ajustes del navegador o del sistema.',
      default: 'Permiso de este dispositivo: pendiente. Se pedirá al enviar la prueba.'
    })[value];
    send.disabled = busy || !!hint || !registration || value === 'denied' || !connection.connected();
  }

  async function readStatus() {
    if (!dialog.open || document.hidden || busy || !connection.connected()) return;
    try {
      const response = await connection.request(endpoint, { cache: 'no-store' });
      if (!response.ok || busy) return;
      const data = await response.json();
      if (busy || !dialog.open || !data.status || Date.now() - data.started > 180000) return;
      const labels = {
        pending: 'Prueba programada. Cambia a TikTok o YouTube ahora.',
        sent: 'El servicio de notificaciones aceptó la prueba. Revisa también el centro de notificaciones.',
        expired: 'El permiso de envío caducó. Toca Enviar prueba para renovarlo.',
        failed: 'El servicio de notificaciones no pudo enviar la prueba. Puedes reintentar.'
      };
      if (data.status === 'expired' && data.started !== clearedExpiry && registration) {
        const previous = await registration.pushManager.getSubscription();
        if (previous) await previous.unsubscribe();
        clearedExpiry = data.started;
      }
      status.textContent = labels[data.status] || '';
      clearTimeout(timer);
      if (data.status === 'pending') timer = setTimeout(readStatus, 4000);
    } catch { /* The last visible status remains available offline. */ }
  }

  async function openTest() {
    if (!dialog.open) dialog.showModal();
    updatePermission();
    if (deviceHint()) return;
    await connection.ready;
    if (!connection.connected()) {
      status.textContent = 'Conecta tu Bandeja para enviar una prueba.';
      return;
    }
    try {
      await navigator.serviceWorker.register('./notificaciones-sw.js', { scope: './', updateViaCache: 'none' });
      registration = await navigator.serviceWorker.ready;
      updatePermission();
      await readStatus();
    } catch {
      status.textContent = 'No se pudo preparar el servicio de notificaciones. Vuelve a abrir la prueba.';
    }
  }

  send.addEventListener('click', async () => {
    if (busy || !registration) return;
    busy = true;
    updatePermission();
    status.textContent = 'Preparando la prueba…';
    clearTimeout(timer);
    try {
      // Subscribe directly from the tap so the browser can ask for permission.
      const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const response = await connection.request(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(subscription)
      });
      const result = await response.json();
      if (!response.ok) {
        status.textContent = result.error || 'No se pudo programar la prueba.';
        return;
      }
      status.textContent = '¡Listo! Cambia de app. El aviso se enviará en 12 segundos.';
      timer = setTimeout(readStatus, 15000);
    } catch {
      status.textContent = window.Notification?.permission === 'denied'
        ? 'La prueba necesita permiso para mostrar notificaciones.'
        : 'No se pudo activar el envío en este navegador. Revisa la conexión y vuelve a intentarlo.';
    } finally {
      busy = false;
      updatePermission();
    }
  });

  launcher.addEventListener('click', openTest);
  dialog.addEventListener('close', () => { clearTimeout(timer); document.querySelector('.fab').focus(); });
  document.addEventListener('visibilitychange', () => {
    if (dialog.open && !document.hidden) { updatePermission(); readStatus(); }
  });
  if (location.hash === '#prueba-aviso') openTest();
})();
