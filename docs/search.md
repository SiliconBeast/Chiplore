# Site search

Press `/` (or `Cmd-K` / `Ctrl-K`, which also works from inside a code editor) on any page with the header, or click **Search**. It searches every lesson, course, graded problem, capstone stage, the Lab, the waveform practice, the explorables, roadmaps and about page.

## How it works

- **Index: [Pagefind](https://pagefind.app) (MIT), built after `astro build`.** `scripts/search-index.mjs` is an Astro integration (registered in `astro.config.mjs`) that runs Pagefind's Node API on `dist/` in the `astro:build:done` hook and writes `dist/pagefind/`: a small WASM engine, the word index split into chunks, and one fragment per page. About 1 MB for the whole site, and a search only downloads the chunks it needs.
- **No third-party calls.** It is all static files on our own origin. The e2e `page` fixture would fail any test that left the site.
- **Loaded only when asked.** Nothing under `/pagefind/` is fetched until the student hovers or focuses the Search button, or opens search (`e2e/search.spec.js` checks this).
- **Offline.** Because the index is plain files under `/Chiplore/pagefind/`, a service worker can cache it like any other asset. For the PWA: precache `pagefind/pagefind.js`, `pagefind/pagefind-worker.js`, `pagefind/pagefind-entry.json`, `pagefind/wasm.*.pagefind` and the `pagefind/*.pf_meta` file, and cache `pagefind/index/*` and `pagefind/fragment/*` on first use (or precache them too; they are small). The file names carry content hashes, so a new build never serves a stale index.
- **The UI is ours** (`src/components/Search.astro`), on Pagefind's JS API. Pagefind's stock UI files are deleted after the build.

## What gets indexed

A page is in the index only if it passes `search` to `Base`:

```astro
<Base title={d.title} search={{ kind: 'Lesson', group: course.title }}>
```

`Base` then puts `data-pagefind-body` on `<main>` and adds hidden metadata: `title` (the page title), `kind` (shown in the result and used by the Lessons / Problems / Courses tabs, which filter on it) and `group` (the course or problem track). Pages without `search` (home, course list, practice list, 404) are left out, since they only repeat titles that have their own pages.

Inside an indexed page, mark anything that should not be searchable with `data-pagefind-ignore`. Today that is:

- **spoilers:** problem, gym, proof and capstone hints, the "after you've solved it" debrief and the reference solution;
- **chrome:** the lesson sidebar, kickers, the level / minutes line, "Suggest an edit", the editor and results pane;
- globally (in `scripts/search-index.mjs`): `svg`, `button`, `textarea` (starter code), `script`, `style` and KaTeX math, which reads as garbage in an excerpt.

`includeCharacters: '_$'` keeps Verilog names whole, so `always_ff` and `$display` are words.

A new kind of page needs only the `search` prop. If you add a new `kind`, add a tab for it in `Search.astro` only if there will be many of them; everything is under **All** anyway.

## Order

Pagefind ranks the results. We change one thing: a page whose title is exactly what the student typed comes first (ignoring case and punctuation), so "your chip" finds that page and not a capstone that mentions it.

## Keyboard

| key | does |
|---|---|
| `/` | open (not while typing in a field or editor) |
| `Cmd-K` / `Ctrl-K` | open, from anywhere |
| `↑` `↓` | move through results (headings inside a page are results too) |
| `Enter` | open the selected result |
| `Esc` | close and return focus to the Search button |

`?q=fifo` on any URL opens search with that query, for links from docs and issues.

## Dev server

The index only exists after a build, so in `npm run dev` the dialog says search needs the built site. Use `npm run build && npm run preview` to try it.

## Tests

`e2e/search.spec.js`: `/` and Enter land on a lesson; Cmd-K from inside an editor (and `/` there does not open it); arrows and Esc; the Problems and Courses tabs filter; a page typed by name comes first; `always_ff` is found; hints, solutions and editor text are not in the index; no-results message; nothing is fetched until search is used.

## Nonsense words

Pagefind shortens a word it doesn't know until something matches, down to a single letter, so "qqqqq" used to find every page that mentions `q`. `Search.astro` treats results where only single letters matched as nothing found, unless the learner typed a single letter.
