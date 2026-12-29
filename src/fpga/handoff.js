// Hands a design from wherever it was written (the Lab, a problem, a capstone)
// to the board page. Stored in localStorage, so it survives the page change and
// the one-time reload the board page may need for USB access.
//
//   import { sendToBoard } from '../fpga/handoff.js';
//   sendToBoard({ files: { 'edge_detect.v': code }, top: 'edge_detect', title: 'Rising-edge detector', from: location.pathname, clock: 'hz10' });
//
// clock is an id from clockModes() in boards.js; the board page picks 2 ticks a second if it's left out.
// about is a line or two on what to expect from the board, shown above the code.
const KEY = 'chiplore:board-design';

export function sendToBoard({ files, top, title, from, clock, about }, { go = true } = {}) {
  const design = { files, top: top ?? null, title: title ?? top ?? 'Your design', from: from ?? null, clock: clock ?? null, about: about ?? null, at: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(design)); } catch { /* private mode: the page falls back to its example */ }
  if (go) location.href = boardURL();
  return design;
}

/** The same handover, for the page that turns a design into a chip layout (/silicon/). */
export function sendToLayout(design) {
  sendToBoard(design, { go: false });
  location.href = `${(import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/')}silicon/#yours`;
}

export function takeDesign() {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}

export function saveDesign(design) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...design, at: Date.now() })); } catch {}
}

export function boardURL() {
  return `${(import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/')}board/`;
}

// ---- the built bitstream, from the build page to the loader page.
// IndexedDB, because a Gowin bitstream (2 MB of text) is too big to trust to
// localStorage, and the loader page can't be reached by postMessage: it is
// cross-origin isolated, which cuts it off from the tab that opened it.
const DB = 'chiplore-board';
function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('built');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function stashBuild(build) {
  const d = await db();
  await new Promise((resolve, reject) => {
    const tx = d.transaction('built', 'readwrite');
    tx.objectStore('built').put({ ...build, at: Date.now() }, 'last');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  d.close();
}
export async function takeBuild() {
  const d = await db();
  const v = await new Promise((resolve, reject) => {
    const req = d.transaction('built').objectStore('built').get('last');
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
  d.close();
  return v;
}
export function loaderURL() {
  return `${boardURL()}load/`;
}
