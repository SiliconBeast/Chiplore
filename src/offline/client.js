// Registers the service worker and runs the small status line at the foot of
// every page: offline, a new version ready, or "saved for offline" once.
// A waiting version also comes in by itself when the student opens another page
// (swapBeforeLeaving, called by pageTransitions in scripts/motion.js).
// The worker only exists in the built site (see scripts/offline.mjs).
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const SEEN = 'chiplore:offline-ready';
const LATER = 'chiplore:update-later';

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
/** Is a new worker installed and still waiting? Another tab may have let it in already. */
const isWaiting = () => waiting?.state === 'installed';

/** Ask the waiting worker something; false if it doesn't answer in time. */
function ask(type, ms = 500) {
  return new Promise((resolve) => {
    if (!isWaiting()) { resolve(false); return; }
    const { port1, port2 } = new MessageChannel();
    const done = (v) => { port1.close(); resolve(v); };
    port1.onmessage = (e) => done(e.data === true);
    setTimeout(done, ms, false);
    waiting.postMessage({ type }, [port2]);
  });
}

/** Resolves when the new worker is in charge, or after ms so nobody gets stuck. */
function takeover(ms = 3000) {
  return new Promise((resolve) => {
    navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
    setTimeout(resolve, ms);
  });
}

export const updateWaiting = () => isWaiting();

/** Let a waiting version in on the way to another page. With Chiplore open in
    other tabs it keeps waiting: swapping would delete files those pages may still need. */
export async function swapBeforeLeaving() {
  if (!isWaiting()) return;
  const swapped = takeover();
  if (await ask('swap-if-alone')) await swapped;
}

function later(set) {
  try {
    if (set === undefined) return sessionStorage.getItem(LATER) === '1';
    if (set) sessionStorage.setItem(LATER, '1'); else sessionStorage.removeItem(LATER);
  } catch {}
  return false;
}

async function reload(el) {
  if (el.classList.contains('is-loading')) return;
  el.classList.add('is-loading');
  el.querySelector('[data-update-title]').textContent = 'Loading the new version';
  if (isWaiting()) {
    const swapped = takeover();
    waiting.postMessage({ type: 'skip-waiting' });
    // Long enough to see Q take the new value.
    await Promise.all([swapped, new Promise((r) => setTimeout(r, 300))]);
  }
  location.reload();
}

function paint() {
  // Offline matters most while it lasts; an update can wait until you're back.
  show(state.offline ? 'offline' : state.update ? 'update' : state.ready ? 'ready' : null);
}

export function startOffline() {
  const root = document.documentElement;
  state.offline = navigator.onLine === false;
  addEventListener('offline', () => { state.offline = true; paint(); });
  addEventListener('online', () => { state.offline = false; paint(); });
  const el = strip();
  el?.querySelector('[data-reload]')?.addEventListener('click', () => reload(el));
  el?.querySelector('[data-dismiss]')?.addEventListener('click', () => { later(true); state.update = false; paint(); });
  paint();

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;

  const watch = (w) => {
    if (!w) return;
    const settle = async () => {
      if (w.state !== 'installed' || !sw.controller) return;
      waiting = w;
      if (later()) return;
      const alone = await ask('alone');
      const el = strip();
      if (el) {
        el.querySelector('[data-update-alone]').hidden = !alone;
        el.querySelector('[data-update-tabs]').hidden = alone;
      }
      state.update = true;
      paint();
    };
    w.addEventListener('statechange', settle);
    settle();
  };

  sw.register(`${BASE}sw.js`, { scope: BASE }).then((reg) => {
    // Nothing waiting: the last version came in, so "Later" has done its job.
    if (!reg.waiting) later(false);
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
