(() => {
  const dialog = document.getElementById('notification-test-dialog');
  const permission = document.getElementById('notification-permission');
  const status = document.getElementById('notification-test-status');
  const send = document.getElementById('notification-test-send');
  const local = document.getElementById('notification-local');
  const localStatus = document.getElementById('notification-local-status');
  const launcher = document.getElementById('fab-test');
  const connection = window.univalleConnection;
  const publicKey = 'BDYy5utejuQbLxDckucTsnTx16wQFQsdhATia5pXoBInhs-fZj6d-CDF2EiPfoT4Y0Fdc81X2xqJwNpa0oqNp2I';
  const endpoint = '/api/inbox/notification-test';
  let registration, timer, busy = false;
  let preparing, armed = false, asking = false;
  let clearedExpiry = 0;

  function deviceHint() {
    const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (ios && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches)) {
      return 'En iPhone o iPad, abre esta página en Safari, toca Compartir y selecciona Agregar a inicio. Abre la Bandeja desde ese icono (iOS 16.4 o posterior).';
    }
    if (!window.isSecureContext || !('serviceWorker' in navigator) || !('Notification' in window)) {
      return 'Este navegador no puede mostrar el aviso. En Android, abre la Bandeja directamente en Chrome.';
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
    local.disabled = asking || armed || !!hint || !registration || value === 'denied';
    send.disabled = busy || !!hint || !registration?.pushManager || value === 'denied' || !connection.connected();
  }

  function prepareWorker() {
    if (!preparing) {
      preparing = navigator.serviceWorker.register('./notificaciones-sw.js', { scope: './', updateViaCache: 'none' })
        .then(() => navigator.serviceWorker.ready)
        .then(active => { registration = active; updatePermission(); })
        .catch(() => {
          preparing = null;
          localStatus.textContent = 'No se pudo preparar el aviso. Abre esta página en Chrome y vuelve a intentarlo.';
        });
    }
    return preparing;
  }

  local.addEventListener('click', async () => {
    if (!registration || asking || armed) return;
    asking = true;
    updatePermission();
    try {
      const grant = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      armed = grant === 'granted' && dialog.open;
      localStatus.textContent = armed ? 'Prueba lista. Cambia de app ahora.' : 'Hace falta permitir las notificaciones para mostrar el aviso.';
    } catch {
      localStatus.textContent = 'El navegador no pudo pedir el permiso. Prueba desde Chrome.';
    } finally {
      asking = false;
      updatePermission();
    }
  });

  async function showLocalTest() {
    armed = false;
    try {
      await registration.showNotification('Univalle · Prueba en tu teléfono', {
        body: 'Así se verá una notificación de tu Bandeja.',
        icon: new URL('./pinguino-192.png?v=baile', location.href).href,
        tag: 'univalle-prueba-local', renotify: true, lang: 'es-CO'
      });
      localStatus.textContent = 'El navegador entregó el aviso al sistema. Si solo aparece en el panel, revisa las notificaciones flotantes.';
    } catch {
      localStatus.textContent = 'El teléfono rechazó el aviso. Revisa el permiso de notificaciones de Chrome o Univalle.';
    }
    updatePermission();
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
      let message = labels[data.status] || '';
      if (data.status === 'sent' && registration) {
        const shown = await registration.getNotifications({ tag: 'univalle-prueba' });
        if (shown.some(notice => notice.timestamp >= data.started)) {
          message = 'Este dispositivo recibió el aviso por internet. Si solo lo ves en el panel, revisa las notificaciones flotantes.';
        }
      }
      status.textContent = message;
      clearTimeout(timer);
      if (data.status === 'pending') timer = setTimeout(readStatus, 4000);
    } catch { /* The last visible status remains available offline. */ }
  }

  async function openTest() {
    if (!dialog.open) dialog.showModal();
    updatePermission();
    if (deviceHint()) return;
    await prepareWorker();
    await connection.ready;
    if (!connection.connected()) {
      status.textContent = 'Conecta tu Bandeja para enviar una prueba.';
      return;
    }
    updatePermission();
    await readStatus();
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
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    if (armed) localStatus.textContent = '';
    armed = false;
    document.querySelector('.fab').focus();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && armed && dialog.open) showLocalTest();
    if (dialog.open && !document.hidden) { updatePermission(); readStatus(); }
  });
  if (window.isSecureContext && 'serviceWorker' in navigator) prepareWorker();
  if (location.hash === '#prueba-aviso') openTest();
})();
