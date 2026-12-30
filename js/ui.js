export const byId = (id) => document.getElementById(id);

export function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  );
}

const paths = {
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  left: 'M20 12H4m7-7-7 7 7 7',
  right: 'M4 12h16m-7-7 7 7-7 7',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  external: 'M6 18 18 6M7 6h11v11',
  upload: 'M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  download: 'M12 3v13m-5-5 5 5 5-5M3 16v3q0 2 2 2h14q2 0 2-2v-3',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  github:
    'M9 22v-3c-3 .8-4-.5-5-2l-1-1m12 6v-3q0-1.6-1-2.5 6-.6 6-6 0-2-1.6-4 .7-2 0-4-2 0-4 1-2.5-.6-5 0-2-1-4-1-.7 2 0 4Q4 8 4 10.5q0 5.4 6 6Q9 17.3 9 19',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  sort: 'M3 5h11M3 11h8M3 17h5M18 4v16m-4-4 4 4 4-4',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  paste: 'M8 5H4v16h16V5h-4M8 3h8v4H8zm1 9h6m-6 4h5',
  delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  edit: 'M4 16 17 3l4 4-13 13-5 1zM14 6l4 4',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  badge: 'M3 3h10l9 9-10 10-9-9zM9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  eye: 'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  reset: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  check: 'M21 12a9 9 0 1 1-9-9q2 0 4 1M8 12l4 4 9-10',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
};

export function icon(name) {
  return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
}

export function setStatus(id, message, tone = '') {
  const element = byId(id);
  element.textContent = message;
  element.className = tone;
}

let toastTimer;
export function notify(message, tone = 'good') {
  const toast = byId('toast');
  setStatus('toast', message, tone);
  if (toast.showPopover) toast.showPopover();
  else toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (toast.hidePopover) toast.hidePopover();
    else toast.hidden = true;
  }, 3600);
}

export function confirmAction(title, text, action = 'Delete') {
  const dialog = byId('confirm');
  byId('confirmTitle').textContent = title;
  byId('confirmText').textContent = text;
  byId('confirmAction').textContent = action;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}

export function setupUI() {
  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  });
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.insertAdjacentHTML(
      'beforeend',
      `<button class="plain icon-btn close" data-close aria-label="Close">${icon('close')}</button>`,
    );
    dialog.addEventListener('click', (event) => {
      if (event.target.closest('[data-close]')) dialog.close();
      if (event.target !== dialog) return;
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      if (x < left || x > right || y < top || y > bottom) dialog.close();
    });
  });
  document.querySelectorAll('[data-open]').forEach((btn) => {
    btn.onclick = () => byId(btn.dataset.open).showModal();
  });
  document.addEventListener(
    'error',
    (event) => {
      const image = event.target;
      if (image instanceof HTMLImageElement) {
        const badge = image.closest('.nBadge');
        if (badge) badge.textContent = image.alt;
      }
    },
    true,
  );
}
