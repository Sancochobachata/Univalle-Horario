(() => {
  const privateSite = 'https://univalle-horario-privado.cgalviz007.chatgpt.site';
  const bridge = 'https://univalle-horario-demo.cgalviz007.chatgpt.site';
  const tokenKey = 'univalle.bandeja.connection';
  const pairingKey = 'univalle.bandeja.pairing';
  const notice = document.getElementById('bandeja-conexion-estado');
  const connect = document.getElementById('bandeja-conectar');
  const disconnect = document.getElementById('bandeja-desconectar');
  const panel = document.getElementById('bandeja-conexion');
  const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');

  function readToken() {
    try { return localStorage.getItem(tokenKey); } catch { return null; }
  }

  let token = readToken();
  function update(message) {
    panel.hidden = false;
    connect.hidden = Boolean(token);
    disconnect.hidden = !token;
    notice.textContent = message || (token ? 'Bandeja conectada a tu cuenta.' : 'Conecta tu cuenta para ver tus correos privados.');
  }

  function clearToken() {
    token = null;
    try { localStorage.removeItem(tokenKey); } catch { /* The session is also cleared in memory. */ }
    window.dispatchEvent(new Event('univalle-disconnected'));
  }

  async function finishPairing() {
    const fragment = new URLSearchParams(location.hash.slice(1));
    const code = fragment.get('code');
    const state = fragment.get('state');
    if (!code) {
      update();
      return;
    }
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const proof = JSON.parse(sessionStorage.getItem(pairingKey) || 'null');
      sessionStorage.removeItem(pairingKey);
      if (!proof || proof.state !== state) throw new Error();
      notice.textContent = 'Conectando tu Bandeja…';
      panel.hidden = false;
      connect.hidden = true;
      const result = await fetch(bridge + '/session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, state, verifier: proof.verifier }), cache: 'no-store'
      });
      if (!result.ok) throw new Error();
      const data = await result.json();
      if (!/^[a-f0-9]{64}$/.test(data.token)) throw new Error();
      token = data.token;
      try { localStorage.setItem(tokenKey, token); } catch { /* Keep this visit connected in memory. */ }
      update();
    } catch {
      update('La conexión no se completó. Vuelve a intentarlo en esta misma pestaña.');
    }
  }

  connect.addEventListener('click', async () => {
    connect.disabled = true;
    try {
      const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
      const state = hex(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      sessionStorage.setItem(pairingKey, JSON.stringify({ verifier, state }));
      const url = new URL('/conectar', privateSite);
      url.searchParams.set('challenge', challenge);
      url.searchParams.set('state', state);
      location.assign(url.href);
    } catch {
      update('Este navegador no pudo iniciar la conexión. Inténtalo en Chrome o Safari.');
    } finally {
      connect.disabled = false;
    }
  });

  disconnect.addEventListener('click', async () => {
    disconnect.disabled = true;
    try {
      const response = await fetch(bridge + '/session/close', {
        method: 'POST', headers: { 'X-Univalle-Session': token }
      });
      if (!response.ok && response.status !== 401) throw new Error();
      clearToken();
      update();
    } catch {
      update('No se pudo desconectar este navegador. Puedes reintentar.');
    } finally {
      disconnect.disabled = false;
    }
  });

  window.univalleConnection = {
    ready: finishPairing(),
    connected: () => Boolean(token),
    async request(path, options = {}) {
      if (!token) return new Response(null, { status: 401 });
      const headers = new Headers(options.headers);
      headers.set('X-Univalle-Session', token);
      const response = await fetch(bridge + path, { ...options, headers, cache: 'no-store' });
      if (response.status === 401) {
        clearToken();
        update('Tu sesión caducó. Conecta la Bandeja de nuevo.');
      }
      return response;
    }
  };
})();
