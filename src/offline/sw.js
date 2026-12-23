// Chiplore's service worker. Plain JavaScript, not bundled: scripts/offline.mjs
// copies it to dist/sw.js after the build and swaps the placeholder below for the
// manifest of every file on the site. See docs/offline.md.
//
// Caches, all named chiplore-<group>-<content hash>:
//   shell    every page and its small assets, saved when the worker installs
//   <engine> Yosys, Pyodide, ngspice, KiCanvas, Surfer: saved the first time a
//            page asks for one of their files (or from the /offline/ page)
//   runtime  anything else same-origin the site loads (fallback font formats)
// A new deploy installs a new worker next to the old one. It reuses every file
// whose hashed name it already has, then waits until the student presses Reload or
// opens another page, so a lesson never swaps under them halfway through.

const M = self.__CHIPLORE_MANIFEST__;
const ORIGIN = self.location.origin;
const RUNTIME = `chiplore-runtime-${M.version}`;
const KEEP = new Set([M.shell.cache, RUNTIME, ...M.engines.map((e) => e.cache)]);

/** pathname -> cache name, for every file the site ships. */
const ROUTE = new Map();
for (const g of [M.shell, ...M.engines]) for (const [url] of g.files) ROUTE.set(url, g.cache);

// Vite and Astro put a content hash in every file name under _astro/. If any
// chiplore cache already holds one, its bytes are the same: copy instead of downloading.
const HASHED = new RegExp(`^${M.base}_astro/`);

async function precache() {
  const cache = await caches.open(M.shell.cache);
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  const todo = M.shell.files.map(([url]) => url).filter((u) => !have.has(u));
  let i = 0;
  const one = async () => {
    while (i < todo.length) {
      const url = todo[i++];
      if (HASHED.test(url)) {
        const old = await caches.match(url);
        if (old) { await cache.put(url, old); continue; }
      }
      // no-cache: revalidate with the server, so a page fetched seconds before the
      // deploy doesn't come back from the HTTP cache and get pinned to this version.
      const res = await fetch(new Request(url, { cache: 'no-cache' }));
      if (!res.ok || res.redirected) throw new Error(`precache ${url}: HTTP ${res.status}`);
      await cache.put(url, res);
    }
  };
  await Promise.all(Array.from({ length: 6 }, one));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await precache();
    // First visit: nothing to swap out, start serving straight away.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('chiplore-') && !KEEP.has(name)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

/** Is Chiplore open in at most one tab? */
async function alone() {
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return tabs.filter((c) => new URL(c.url).pathname.startsWith(M.base)).length <= 1;
}

self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'alone' || type === 'swap-if-alone') {
    event.waitUntil((async () => {
      const yes = await alone();
      event.ports[0]?.postMessage(yes);
      if (yes && type === 'swap-if-alone') await self.skipWaiting();
    })());
  }
  if (event.data?.type === 'skip-waiting') self.skipWaiting();
  if (event.data?.type === 'version') event.source?.postMessage({ type: 'version', version: M.version });
});

async function fromCache(name, path, request) {
  const cache = await caches.open(name);
  const hit = await cache.match(path);
  if (hit) return hit;
  const res = await fetch(request);
  // Save complete answers only: a 206 range reply or an error page must not stand in for the file.
  if (res.status === 200 && !res.redirected) await cache.put(path, res.clone());
  return res;
}

async function notFound() {
  return (await caches.match(`${M.base}404.html`)) ?? new Response('Not found', { status: 404 });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== ORIGIN || !url.pathname.startsWith(M.base)) return;
  const path = url.pathname;

  const name = ROUTE.get(path);
  if (name) {
    event.respondWith(fromCache(name, path, req));
    return;
  }

  if (req.mode === 'navigate') {
    // trailingSlash is 'always': /learn/x means /learn/x/.
    if (!path.endsWith('/') && ROUTE.has(`${path}/`)) {
      event.respondWith(Response.redirect(`${path}/${url.search}${url.hash}`, 301));
      return;
    }
    event.respondWith(fetch(req).catch(notFound));
    return;
  }

  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.status === 200) { const c = await caches.open(RUNTIME); await c.put(path, res.clone()); }
      return res;
    } catch (err) {
      const hit = await caches.match(path, { cacheName: RUNTIME });
      if (hit) return hit;
      throw err;
    }
  })());
});
