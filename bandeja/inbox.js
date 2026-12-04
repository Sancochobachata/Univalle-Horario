const academicInbox = {
  items: [],
  checkedAt: null,
  load: null,
  error: '',
  selected: null,
  showArchived: false,
  saving: new Set(),
  toastTimeout: null
};

const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let inboxEmailRequest;

function escapeInboxHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function academicCalendarItems() {
  return academicInbox.items.filter((item) => item.due && !item.cancelled && item.userState === 'open');
}

function academicSubject(subject) {
  if (Object.hasOwn(subjects, subject)) {
    return { label: subjects[subject].name, accent: subjects[subject].color };
  }

  const label = subject || 'General';
  const name = label.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const key = [
    [/\bingles\b/, 'ingles'],
    [/matematica|calculo|algebra/, 'matematicas'],
    [/estadistica/, 'estadistica'],
    [/laboratorio|\blab\b/, 'expLab'],
    [/experimentacion|exp\. cientifica|teoria/, 'expTeoria'],
    [/ciencias naturales|biologia|ecologia/, 'ciencias'],
    [/taller.*icn/, 'taller'],
    [/quimica/, 'quimica']
  ].find(([pattern]) => pattern.test(name))?.[1];

  return { label, accent: key === 'quimica' ? '#5eead4' : subjects[key]?.color ?? '#cbd5e1' };
}

const inboxDateOptions = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' };
const inboxDateOnly = new Intl.DateTimeFormat('es-CO', inboxDateOptions);
const inboxDateAndTime = new Intl.DateTimeFormat('es-CO', { ...inboxDateOptions, hour: 'numeric', minute: '2-digit' });

function inboxDateField(label, iso) {
  const field = document.createElement('div');
  const name = inboxControl('dt', label, 'inbox-date-label');
  const value = document.createElement('dd');
  if (iso) {
    const timed = iso.includes('T');
    const date = new Date(timed ? iso : iso + 'T12:00:00-05:00');
    const formatter = timed ? inboxDateAndTime : inboxDateOnly;
    const time = inboxControl('time', formatter.format(date), 'inbox-date');
    time.dateTime = iso;
    value.append(time);
  } else {
    value.append(inboxControl('span', 'Por confirmar', 'inbox-badge inbox-badge-uncertain'));
  }
  field.append(name, value);
  return field;
}

function inboxStatus(item, today, now, deadline) {
  if (item.cancelled) return ['Cancelada', 'neutral'];
  if (item.userState === 'done') return ['Completada', 'done'];
  if (!deadline) return null;
  const day = item.due.slice(0, 10);
  if (day < today || (deadline.includes('T') && Date.parse(deadline) <= now.getTime())) return ['Vencida', 'urgent'];
  if (day === today) return ['Vence hoy', 'urgent'];
  return null;
}

function inboxControl(tag, label, className) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = label;
  if (tag === 'button') element.type = 'button';
  return element;
}

function inboxAction(tag, label, icon, extraClass = '') {
  const action = inboxControl(tag, label, ('inbox-action ' + extraClass).trim());
  const symbol = document.createElement('span');
  symbol.setAttribute('aria-hidden', 'true');
  symbol.textContent = icon;
  action.prepend(symbol);
  return action;
}

function inboxToast(message, options = {}) {
  const toast = document.getElementById('inbox-toast');
  const dismiss = document.getElementById('inbox-toast-dismiss');
  const undo = document.getElementById('inbox-toast-undo');
  clearTimeout(academicInbox.toastTimeout);
  document.getElementById('inbox-toast-message').textContent = message;
  document.getElementById('inbox-toast-gif').hidden = !options.celebrate;
  undo.hidden = !options.undo;
  undo.onclick = options.undo || null;
  dismiss.onclick = () => { toast.hidden = true; };
  toast.hidden = false;
  if (!options.undo) {
    academicInbox.toastTimeout = setTimeout(() => { toast.hidden = true; }, 3000);
  }
}

async function copyGmailSearch(item, button) {
  // Gmail supports this operator in search on both desktop and mobile.
  const search = 'rfc822msgid:' + item.rfcMessageId;
  try {
    await navigator.clipboard.writeText(search);
    inboxToast('Búsqueda copiada. Pégala en Gmail.');
  } catch {
    const input = document.createElement('input');
    input.readOnly = true;
    input.className = 'inbox-copy-field';
    input.setAttribute('aria-label', 'Búsqueda exacta del mensaje');
    input.value = search;
    button.after(input);
    input.select();
  }
}

function inboxOriginalLink(item, label) {
  if (!item.messageId) return null;
  const link = inboxAction('a', label, '↗');
  link.href = item.originalUrl || new URL(
    '/correo-original/' + encodeURIComponent(item.messageId),
    'https://univalle-horario-privado.cgalviz007.chatgpt.site'
  ).href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function gmailMobileApp() {
  if (/Android/i.test(navigator.userAgent)) {
    const store = 'https://play.google.com/store/apps/details?id=com.google.android.gm';
    return {
      href: 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;' +
        'package=com.google.android.gm;S.browser_fallback_url=' + encodeURIComponent(store) + ';end',
      store, storeName: 'Google Play'
    };
  }
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
    return { href: 'googlegmail://', store: 'https://apps.apple.com/app/id422689480', storeName: 'App Store' };
  }
  return null;
}

async function copyInboxSubject(subject, status) {
  const success = 'Asunto copiado. Pégalo en la búsqueda de Gmail.';
  try {
    await navigator.clipboard.writeText(subject);
    status.textContent = success;
  } catch {
    const field = document.createElement('textarea');
    field.readOnly = true;
    field.className = 'inbox-copy-field';
    field.setAttribute('aria-label', 'Asunto original del correo');
    field.value = subject;
    status.replaceChildren('Mantén pulsado el asunto y elige Copiar.', field);
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
    try {
      if (document.execCommand('copy')) status.textContent = success;
    } catch { /* The selected subject remains available for manual copying. */ }
  }
}

function inboxGmailActions(item, actions) {
  const status = inboxControl('div', '', 'inbox-mail-feedback');
  status.setAttribute('role', 'status');
  const copy = inboxAction('button', 'Copiar asunto', '📋');
  copy.addEventListener('click', () => {
    if (item.emailSubject) return copyInboxSubject(item.emailSubject, status);
    status.textContent = item.emailSubject === '' ? 'Este correo llegó sin asunto.' : 'El asunto está pendiente de sincronizar.';
  });
  actions.append(copy);

  const mobile = gmailMobileApp();
  if (mobile) {
    const launch = inboxAction('a', 'Abrir app Gmail', '📲');
    launch.href = mobile.href;
    launch.addEventListener('click', () => {
      const store = inboxControl('a', mobile.storeName, '');
      store.href = mobile.store;
      status.replaceChildren('Si Gmail no se abrió, toca Abrir en ', store, '.');
    });
    actions.append(launch);
  }
  const original = inboxOriginalLink(item, 'Ir al correo');
  if (original) actions.append(original);
  actions.append(status);
}

function inboxFetch(path, options) {
  const connection = window.univalleConnection;
  return connection ? connection.request(path, options) : fetch(path, options);
}

async function downloadInboxAttachment(item, attachment, index, button) {
  button.disabled = true;
  try {
    const response = await inboxFetch('/api/inbox/file/' + encodeURIComponent(item.messageId) + '/' + index);
    if (!response.ok) throw new Error('Adjunto no disponible');
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    inboxToast('El adjunto no se pudo descargar. Puedes reintentar.');
  } finally {
    button.disabled = false;
  }
}

function inboxEmailBody(text) {
  const body = document.createElement('div');
  body.className = 'inbox-email-body';
  let end = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    const url = match[0].replace(/[.,;!?]+$/, '');
    body.append(text.slice(end, match.index));
    const link = document.createElement('a');
    link.href = url;
    link.textContent = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    body.append(link);
    end = match.index + url.length;
  }
  body.append(text.slice(end));
  return body;
}

async function openInboxEmail(item) {
  const dialog = document.getElementById('inbox-email-dialog');
  const title = document.getElementById('inbox-email-title');
  const content = document.getElementById('inbox-email-content');
  inboxEmailRequest?.abort();
  const request = new AbortController();
  inboxEmailRequest = request;
  title.textContent = 'Correo';
  dialog.querySelector('.inbox-email-footer')?.remove();
  const footer = document.createElement('footer');
  footer.className = 'inbox-email-footer';
  inboxGmailActions(item, footer);
  dialog.append(footer);
  content.textContent = 'Cargando correo…';
  content.scrollTop = 0;
  if (!dialog.open) dialog.showModal();

  try {
    const response = await inboxFetch('/api/inbox/email/' + encodeURIComponent(item.messageId), { signal: request.signal });
    if (response.status === 404) {
      content.textContent = 'Este correo está pendiente de sincronizar.';
      return;
    }
    if (!response.ok) throw new Error('Correo no disponible');
    const email = await response.json();
    if (request.signal.aborted) return;

    title.textContent = email.subject || 'Correo sin asunto';
    if (item.emailSubject !== email.subject) {
      footer.replaceChildren();
      inboxGmailActions({ ...item, emailSubject: email.subject }, footer);
    }
    const received = new Date(item.sourceAt);
    const meta = inboxControl('p', [email.sender, inboxDateAndTime.format(received)].filter(Boolean).join(' · '), 'inbox-email-meta');
    content.replaceChildren(meta);
    if (email.body) content.append(inboxEmailBody(email.body));
    if (email.truncated) content.append(inboxControl('p', 'Vista parcial del correo.', 'inbox-email-meta'));
    if (email.attachments.length) {
      const attachments = document.createElement('section');
      attachments.className = 'inbox-email-attachments';
      attachments.append(inboxControl('h3', 'Adjuntos', 'inbox-email-subheading'));
      const list = document.createElement('ul');
      for (const [index, attachment] of email.attachments.entries()) {
        const entry = document.createElement('li');
        if (attachment.text) {
          const details = document.createElement('details');
          const name = inboxControl('summary', attachment.name, 'inbox-email-attachment');
          details.append(name, inboxEmailBody(attachment.text));
          entry.append(details);
        } else {
          entry.textContent = attachment.name;
        }
        if (attachment.downloadable) {
          const download = inboxAction('button', 'Descargar archivo', '↓', 'inbox-attachment-download');
          download.setAttribute('aria-label', 'Descargar ' + attachment.name);
          download.addEventListener('click', () => downloadInboxAttachment(item, attachment, index, download));
          entry.append(download);
        }
        list.append(entry);
      }
      attachments.append(list);
      content.append(attachments);
    }
    if (!email.body && !email.attachments.length) {
      content.append(inboxControl('p', 'Correo sin texto.', 'inbox-email-meta'));
    }
  } catch {
    if (!request.signal.aborted) content.textContent = 'Hubo un problema al cargar el correo. Puedes reintentar.';
  }
}

function inboxMailActions(item, actions) {
  const read = inboxAction('button', 'Leer correo', '✉️');
  read.addEventListener('click', () => openInboxEmail(item));
  actions.append(read);
  if (item.rfcMessageId && !window.univalleConnection) {
    const copy = inboxAction('button', 'Copiar búsqueda', '🔍');
    copy.addEventListener('click', () => copyGmailSearch(item, copy));
    actions.append(copy);
  }
  inboxGmailActions(item, actions);
}

function renderAcademicInbox(animate = false) {
  const list = document.getElementById('inbox-list');
  const stat = document.getElementById('inbox-status');
  const count = academicInbox.items.filter((item) => !item.cancelled && item.userState === 'open').length;
  document.getElementById('count-inbox').textContent = count;
  stat.textContent = academicInbox.error || (academicInbox.checkedAt
    ? 'Última revisión de Gmail · ' + new Intl.DateTimeFormat('es-CO', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota'
    }).format(new Date(academicInbox.checkedAt))
    : 'Pendiente de la primera revisión del correo institucional.');

  const rows = academicInbox.items.filter((item) => {
    const archived = item.cancelled || item.userState === 'done';
    return academicInbox.showArchived ? archived : !archived;
  });
  const focused = list.contains(document.activeElement)
    ? document.activeElement.closest('.inbox-item')?.id
    : null;
  list.replaceChildren();
  if (window.univalleConnection && !window.univalleConnection.connected()) return;
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'inbox-empty';
    empty.textContent = academicInbox.showArchived ? 'Sin tareas archivadas.' : 'Estás al día.';
    list.append(empty);
    return;
  }

  const now = new Date();
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(now);

  for (const [index, item] of rows.entries()) {
    const subject = academicSubject(item.subject);
    const card = document.createElement('article');
    card.className = 'inbox-item';
    card.id = 'inbox-item-' + item.id;
    card.tabIndex = -1;
    card.style.setProperty('--subject-accent', subject.accent);
    if (academicInbox.selected === item.id) card.classList.add('inbox-item-selected');
    if (animate) {
      card.classList.add('inbox-item-enter');
      card.style.setProperty('--entry-delay', Math.min(index, 4) * 32 + 'ms');
    }

    const labels = document.createElement('div');
    labels.className = 'inbox-labels';
    labels.append(inboxControl('span', subject.label, 'inbox-subject'));
    const deadline = item.due?.includes('T') ? item.due + ':00-05:00' : item.due;
    const state = inboxStatus(item, today, now, deadline);
    if (state) labels.append(inboxControl('span', state[0], 'inbox-badge inbox-badge-' + state[1]));

    const letter = document.createElement('div');
    letter.className = 'inbox-letter';
    const seal = document.createElement('span');
    seal.className = 'inbox-letter-seal';
    seal.setAttribute('aria-hidden', 'true');

    const title = inboxControl('h3', item.title, 'inbox-item-title');
    const dates = document.createElement('dl');
    dates.className = 'inbox-dates';
    dates.append(
      inboxDateField('Fecha del correo', new Date(item.sourceAt).toISOString()),
      inboxDateField('Fecha límite', deadline)
    );
    letter.append(seal, labels, title, dates);
    if (item.note) letter.append(inboxControl('p', item.note, 'inbox-note'));

    const actions = document.createElement('div');
    actions.className = 'inbox-actions';
    if (!item.cancelled) {
      const done = inboxAction('button', item.userState === 'done' ? 'Volver a pendientes' : 'Completar',
        item.userState === 'done' ? '↩' : '✓', 'inbox-complete');
      done.disabled = academicInbox.saving.has(item.id);
      done.addEventListener('click', () => updateAcademicItem(item, item.userState === 'done' ? 'open' : 'done', done));
      actions.append(done);
    }
    inboxMailActions(item, actions);
    card.append(letter, actions);
    list.append(card);
  }

  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

function refreshAcademicInbox() {
  if (academicInbox.load) return academicInbox.load;
  academicInbox.load = (async () => {
    const refresh = document.getElementById('refresh-inbox');
    refresh.disabled = true;
    refresh.setAttribute('aria-busy', 'true');
    try {
      if (window.univalleConnection) {
        await window.univalleConnection.ready;
        if (!window.univalleConnection.connected()) {
          document.getElementById('inbox-status').textContent = 'Conecta tu cuenta para consultar la Bandeja.';
          return;
        }
      }
      const response = await inboxFetch('/api/inbox', { cache: 'no-store' });
      if (!response.ok) throw new Error('Error al cargar la Bandeja.');
      const data = await response.json();
      if (!Array.isArray(data.items)) throw new Error('Bandeja no disponible.');

      const firstLoad = !academicInbox.checkedAt && academicInbox.items.length === 0;
      const changed = JSON.stringify(academicInbox.items) !== JSON.stringify(data.items);
      const repaint = changed || academicInbox.checkedAt !== data.checkedAt || Boolean(academicInbox.error);
      academicInbox.items = data.items;
      academicInbox.checkedAt = data.checkedAt;
      academicInbox.error = '';
      if (changed) renderCalendar();
      if (repaint) renderAcademicInbox(firstLoad && !document.getElementById('academic-inbox').hidden);
    } catch {
      academicInbox.error = 'La Bandeja no se pudo actualizar. Puedes reintentar.';
      renderAcademicInbox();
    } finally {
      refresh.disabled = false;
      refresh.removeAttribute('aria-busy');
      academicInbox.load = null;
    }
  })();
  return academicInbox.load;
}

async function updateAcademicItem(item, state, button) {
  if (academicInbox.saving.has(item.id)) return;
  academicInbox.saving.add(item.id);
  button.disabled = true;
  try {
    await academicInbox.load;
    const response = await inboxFetch('/api/inbox/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, state })
    });
    if (!response.ok) throw new Error('Error al guardar.');
    const current = academicInbox.items.find(({ id }) => id === item.id);
    if (current) current.userState = state;
    const card = document.getElementById('inbox-item-' + item.id);
    if (card && !motionPreference.matches) {
      await card.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(6px)' }],
        { duration: 150, fill: 'forwards' }).finished.catch(() => {});
    }
    academicInbox.error = '';
    renderCalendar();
    if (state === 'done') {
      if (typeof window.confetti === 'function') {
        window.confetti({ particleCount: 44, spread: 66, origin: { y: 0.8 }, disableForReducedMotion: true });
      }
      inboxToast('Tarea completada', {
        celebrate: true, undo: (event) => updateAcademicItem(item, 'open', event.currentTarget)
      });
    } else {
      inboxToast('Tarea devuelta a pendientes');
    }
  } catch {
    inboxToast('No se pudo guardar el cambio. Inténtalo otra vez.');
  } finally {
    academicInbox.saving.delete(item.id);
    button.disabled = false;
    renderAcademicInbox();
  }
}

function closeAcademicInbox() {
  document.getElementById('academic-inbox').hidden = true;
  document.getElementById('study-plan-table').hidden = false;
  document.getElementById('btn-table-fit').hidden = false;
  document.getElementById('tab-inbox').classList.remove('active');
  document.getElementById('tab-inbox').setAttribute('aria-expanded', 'false');
  document.querySelectorAll('#table-controls > .filter-item').forEach((element) => { element.hidden = false; });
}

function openAcademicInbox(id = null) {
  academicInbox.selected = id;
  if (id) {
    academicInbox.showArchived = false;
    document.getElementById('inbox-view').value = 'pending';
  }
  document.getElementById('study-plan-table').hidden = true;
  document.getElementById('btn-table-fit').hidden = true;
  document.getElementById('academic-inbox').hidden = false;
  document.getElementById('tab-pending').classList.remove('active');
  document.getElementById('tab-archived').classList.remove('active');
  document.getElementById('tab-inbox').classList.add('active');
  document.getElementById('tab-inbox').setAttribute('aria-expanded', 'true');
  document.getElementById('study-plan-title').textContent = '📥 Bandeja del correo';
  document.querySelectorAll('#table-controls > .filter-item').forEach((element) => { element.hidden = true; });

  renderAcademicInbox(true);
  const selected = id ? document.getElementById('inbox-item-' + id) : null;
  if (selected) {
    selected.scrollIntoView({ block: 'nearest', behavior: motionPreference.matches ? 'instant' : 'smooth' });
    selected.focus({ preventScroll: true });
  }
  refreshAcademicInbox();
}

document.addEventListener('DOMContentLoaded', () => {
  window.addEventListener('univalle-disconnected', () => {
    academicInbox.items = [];
    academicInbox.checkedAt = null;
    academicInbox.error = '';
    document.getElementById('inbox-email-dialog').close();
    renderCalendar();
    renderAcademicInbox();
  });
  const emailDialog = document.getElementById('inbox-email-dialog');
  emailDialog.addEventListener('close', () => {
    inboxEmailRequest?.abort();
    document.getElementById('inbox-email-content').replaceChildren();
  });
  document.getElementById('tab-inbox').addEventListener('click', () => openAcademicInbox());
  document.getElementById('refresh-inbox').addEventListener('click', refreshAcademicInbox);
  document.getElementById('inbox-view').addEventListener('change', (event) => {
    academicInbox.showArchived = event.target.value === 'archived';
    renderAcademicInbox(true);
  });
  document.getElementById('calendar-months').addEventListener('click', (event) => {
    const dot = event.target.closest('[data-inbox-id]');
    if (dot) openAcademicInbox(dot.dataset.inboxId);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshAcademicInbox();
  });
  setInterval(() => {
    if (!document.hidden) refreshAcademicInbox();
  }, 5 * 60 * 1000);
  if (window.univalleConnection || location.pathname === '/bandeja' || location.hash === '#bandeja' || location.hash === '#gmail-app') {
    requestAnimationFrame(() => {
      openAcademicInbox();
      document.getElementById('study-plan-panel').scrollIntoView({ block: 'start' });
    });
  } else {
    refreshAcademicInbox();
  }
});

async function importStudyBackup(input) {
  const status = document.getElementById('import-status');
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 2000000) throw new Error();
    const backup = JSON.parse(await file.text());
    if (backup?.version !== 1 ||
        (backup.studyPlanFull !== null && !Array.isArray(backup.studyPlanFull)) ||
        !Array.isArray(backup.customTasks) || !Array.isArray(backup.completedTasks)) throw new Error();

    const plans = backup.studyPlanFull ?? [...defaultStudyPlan, ...backup.customTasks];
    const dateOk = (value) => value === '' || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
    const incoming = plans.map((plan) => {
      if (!plan || typeof plan.activity !== 'string' || !plan.activity.trim() || plan.activity.length > 500 ||
          !Object.hasOwn(subjects, plan.subject) || !['evento', 'desarrollo', 'repaso'].includes(plan.type) ||
          ![plan.deliveryDate, plan.reviewDate, plan.reviewEnd].every(dateOk)) throw new Error();

      const { activity, subject, type, deliveryDate, reviewDate, reviewEnd } = plan;
      return { activity, subject, type, deliveryDate, reviewDate, reviewEnd };
    });

    const done = new Set(backup.completedTasks.filter(Number.isInteger));
    const signature = ({ activity, subject, type, deliveryDate, reviewDate, reviewEnd }) =>
      JSON.stringify([activity, subject, type, deliveryDate, reviewDate, reviewEnd]);

    if (!localStorage.getItem('studyPlanFull') && !localStorage.getItem('customTasks') && !completedTasks.length) {
      studyPlan = incoming;
      completedTasks = incoming.flatMap((_, index) => done.has(index) ? [index] : []);
    } else {
      const existing = new Map(studyPlan.map((plan, index) => [signature(plan), index]));
      const completed = new Set(completedTasks);
      for (const [index, plan] of incoming.entries()) {
        const key = signature(plan);
        if (!existing.has(key)) {
          existing.set(key, studyPlan.length);
          studyPlan.push(plan);
        }
        if (done.has(index)) completed.add(existing.get(key));
      }
      completedTasks = [...completed];
    }

    localStorage.setItem('studyPlanFull', JSON.stringify(studyPlan));
    localStorage.setItem('completedTasks', JSON.stringify(completedTasks));
    refreshAllViews();
    status.textContent = 'Tus tareas manuales y su estado se importaron en este navegador.';
  } catch {
    status.textContent = 'No se pudo leer la copia. Selecciona el archivo descargado desde la página original.';
  } finally {
    input.value = '';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const picker = document.getElementById('study-backup-file');
  document.getElementById('import-study-backup').addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => importStudyBackup(picker));
});
