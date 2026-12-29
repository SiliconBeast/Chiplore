# Offline

Chiplore works without a connection. A student who opened the site once can read every lesson on a plane; one who ran Yosys once can keep running it. Nothing here uses a third-party service: one hand-written service worker, the browser's Cache API, and a manifest generated at build time.

## What a student sees

- **First visit:** the worker installs and saves the *shell* (every page plus the small assets they use, about 5 MB). A small notice says *Saved. Every lesson now opens offline* once, then never again.
- **First run of an engine:** the files it loads are saved as they arrive. The second run, online or not, reads them from the cache.
- **`/offline/`** (*Use it offline* in the footer): one row per part with its size and state (*Saved*, *Saves on first run*, *40% saved*), a *Save now* / *Remove* button per engine, and *Save every simulator*. The row's bottom hairline fills as files arrive. Saving asks the browser to make storage persistent, so 120 MB of engines isn't evicted under storage pressure.
- **Offline:** the notice shows a dropped amber signal: *You're offline. Lessons and saved engines still run*, with a link to what's saved. It goes away when the connection returns.
- **A new deploy:** the new worker installs beside the old one and waits. The notice says *A newer version is ready* with *Reload now* and *Later*. Nothing swaps under a student halfway through an exercise.
  - **It comes in by itself on the next page.** Clicking a link to another page lets the waiting version in on the way, behind the page transition. So most deploys need no decision at all.
  - **Not with several tabs open.** Swapping deletes the old version's files, which another open lesson may still need. The waiting worker counts tabs first; if there are others, it stays put and the notice only offers *Reload now*.
  - **Later** hides the notice in that tab until the waiting version has come in, not just until the next page.

The notice is one hairline panel in the corner (`.netstate`). A small drawn signal carries the kind of news: a wire that rises (saved), a wire that drops in amber (offline), or a flip-flop's D and Q (update). The new version is already at D; Q, the page being read, holds the old one until it is clocked in, and pressing *Reload now* draws that edge. Red stays reserved for errors.

## How it works

```
astro build
  └─ scripts/offline.mjs (astro:build:done)
       walks dist/, hashes every file, sorts it into a group
       ├─ dist/offline-manifest.json   read by /offline/
       └─ dist/sw.js                   src/offline/sw.js with the manifest inlined
src/offline/client.js                  registers the worker, drives the notice
src/pages/offline.astro                the /offline/ page
public/manifest.webmanifest, icons/    installable app (standalone, site colours)
```

### Groups

| group | files | when it's saved | size (Dec 2026) |
|---|---|---|---|
| `shell` | every `.html`, CSS and JS under `_astro/`, `.woff2` fonts, firmware, icons, the manifest | when the worker installs | 4.7 MB |
| `yosys` | `engines/yosys/` | first Verilog run, or *Save now* | 86 MB |
| `cocotb` | `pyodide/` | first cocotb run | 14 MB |
| `ngspice` | `_astro/spice.worker-*.js` | first SPICE run | 20 MB |
| `kicanvas` | `vendor/kicanvas/`, `boards/` | first board viewer | 0.9 MB |
| `verilator` | `engines/verilator/` | first SV lab run | 7.4 MB |
| `silicon` | `silicon/cpu.json` | opening the CPU in the layout viewer | 4.4 MB |
| `surfer` | `engines/surfer/` (only when fetched, see sim-runtime.md) | first Surfer tab | |

Never cached up front: source maps, `VERSION` stamps and `NOTICE` files, and the `.ttf`/`.woff` KaTeX fallbacks (a browser that can read `.woff2` never asks for them; if one does, the worker keeps it in a small `runtime` cache).

The groups are defined in `ENGINES` at the top of `scripts/offline.mjs`. Anything not matched goes into the shell. **The build fails** if a file over 2.5 MB would land in the shell, with a message naming it: a new engine has to get its own group rather than silently making every first visit heavier. Site search (Pagefind, `dist/pagefind/`, about 1 MB of content-hashed files) needs no group: it falls into the shell and is precached, so search works offline too.

### Versions

Each group's cache is named `chiplore-<group>-<hash>`, where the hash covers that group's file names and contents. So:

- A typo fix in a lesson changes only the shell hash. Yosys, Pyodide and ngspice stay cached; students don't download 120 MB again.
- A Yosys upgrade changes only `chiplore-yosys-*`; the old one is deleted when the new worker activates, and the new one is saved on the next run.
- The manifest is inlined into `sw.js`, so any change to any file changes the worker's bytes. That is how the browser notices a deploy (it rechecks `sw.js` on navigation, bypassing the HTTP cache, and once an hour for a tab left open).
- When a new shell installs, every `_astro/` file whose hashed name is already in some Chiplore cache is copied across instead of downloaded. Pages are fetched with `cache: 'no-cache'` so a page from the HTTP cache can't get pinned to the wrong version.
- Rebuilding the same source gives the same hashes: no spurious *newer version* notice.

### Requests

| request | answer |
|---|---|
| any file in the manifest | its group's cache; on a miss, the network, then saved (200 responses only) |
| a page without its trailing slash | a 301 to the slashed URL (`trailingSlash: 'always'`), also offline |
| any other page | the network; offline, the cached 404 page |
| anything else under `/Chiplore/` | the network, kept in `runtime` as a fallback |
| other origins, non-GET | not touched |

Workers (Yosys, Pyodide, ngspice) are dedicated workers created by a controlled page, so their `import()` and `fetch()` calls go through the service worker too. That's why no engine needed changes.

## Working on it

- Only the built site has a worker: `npm run build && npm run preview`. `npm run dev` registers nothing, so it never serves you a stale lesson while you write.
- To start fresh in Chrome: DevTools → Application → Storage → *Clear site data*.
- Tests: `tests/offline/manifest.test.js` (grouping and hashing, Node) and `e2e/offline.spec.js` (the real worker in Chromium). See [testing.md](testing.md).
- Adding an engine: add an entry to `ENGINES` with an `id`, a `label`, what it `runs` (shown on `/offline/`) and a `match` on its paths in `dist/`. Then add its run to the *Save every simulator* test.
- Changing the worker: edit `src/offline/sw.js`. Keep the `self.__CHIPLORE_MANIFEST__` placeholder; the build fails without it.

## Limits

- Browsers may still evict storage if the device is nearly full and persistence was refused. The lessons come back on the next online visit; engines on their next run.
- Safari can clear a site's saved data after a few weeks without a visit (sites added to the home screen are kept longer). The `/offline/` page shows what is actually there.
- The worker never caches other sites. External links (datasheets, papers) still need a connection.
