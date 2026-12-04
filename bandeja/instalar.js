(() => {
  const dialog = document.getElementById('install-dialog');
  const install = document.getElementById('install-confirm');
  const help = document.getElementById('install-help');
  const standalone = matchMedia('(display-mode: standalone)');
  let promptEvent;
  let installed = standalone.matches || navigator.standalone === true;

  function render() {
    install.hidden = installed || !promptEvent;
    if (installed) {
      help.textContent = 'Univalle ya está instalada en este dispositivo.';
    } else if (promptEvent) {
      help.textContent = 'Toca Instalar Univalle y confirma en tu dispositivo.';
    } else if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))) {
      help.textContent = 'En Safari, toca Compartir y luego Agregar a inicio.';
    } else if (/Android/.test(navigator.userAgent)) {
      help.textContent = 'Abre esta página en Chrome. En el menú ⋮, toca «Instalar y crear acceso directo» o «Agregar a la pantalla principal» y confirma.';
    } else {
      help.textContent = 'En Chrome o Edge, abre el menú del navegador y elige instalar esta página como aplicación.';
    }
  }

  function openInstall() {
    render();
    if (!dialog.open) dialog.showModal();
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    render();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    promptEvent = null;
    render();
  });
  install.addEventListener('click', async () => {
    if (!promptEvent) return;
    const event = promptEvent;
    promptEvent = null;
    install.disabled = true;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      render();
      if (choice.outcome === 'accepted' && !installed) help.textContent = 'Instalación aceptada. Busca el pingüino de Univalle en tu pantalla de inicio.';
    } catch { render(); }
    finally { install.disabled = false; }
  });
  document.getElementById('fab-install').addEventListener('click', openInstall);
  if (location.hash === '#instalar') openInstall();
})();
