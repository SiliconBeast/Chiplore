// Registers the service worker and runs the small status line at the foot of
// every page: offline, a new version ready, or "saved for offline" once.
// The worker only exists in the built site (see scripts/offline.mjs).
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const SEEN = 'chiplore:offline-ready';

function strip() {
  return document.querySelector('[data-netstate]');
}

/** kind: 'offline' | 'update' | 'ready' | null */
function show(kind) {
  const el = strip();
  if (!el) return;
  if (!kind) { el.hidden = true; el.dataset.kind = ''; return; }
  for (const part of el.querySelectorAll('[data-for]')) part.hidden = part.dataset.for !== kind;
  el.dataset.kind = kind;
  el.hidden = false;
}

let waiting = null;
let state = { offline: false, update: false, ready: false };
function paint() {
  // Offline matters most while it lasts; an update can wait until you're back.
  show(state.offline ? 'offline' : state.update ? 'update' : state.ready ? 'ready' : null);
}

export function startOffline() {
  const root = document.documentElement;
  state.offline = navigator.onLine === false;
  addEventListener('offline', () => { state.offline = true; paint(); });
  addEventListener('online', () => { state.offline = false; paint(); });
  strip()?.querySelector('[data-reload]')?.addEventListener('click', () => {
    if (!waiting) { location.reload(); return; }
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    waiting.postMessage({ type: 'skip-waiting' });
  });
  strip()?.querySelector('[data-dismiss]')?.addEventListener('click', () => { state.ready = false; state.update = false; paint(); });
  paint();

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;

  const watch = (w) => {
    if (!w) return;
    const settle = () => {
      if (w.state === 'installed' && sw.controller) { waiting = w; state.update = true; paint(); }
    };
    w.addEventListener('statechange', settle);
    settle();
  };

  sw.register(`${BASE}sw.js`, { scope: BASE }).then((reg) => {
    watch(reg.waiting);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    // A tab left open for days still hears about deploys.
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => { /* blocked (private mode, tests) or unsupported: the site still works online */ });

  sw.ready.then(async () => {
    if (!sw.controller) await new Promise((r) => sw.addEventListener('controllerchange', r, { once: true }));
    root.dataset.offline = 'ready';
    try {
      if (!localStorage.getItem(SEEN)) {
        localStorage.setItem(SEEN, '1');
        state.ready = true;
        paint();
        setTimeout(() => { state.ready = false; paint(); }, 8000);
      }
    } catch {}
  });
}
