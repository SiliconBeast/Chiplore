import { test as base, expect } from '@playwright/test';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Every page in the built site, as a path under the base ('', 'courses/', 'learn/timing/resets/', ...).
export function sitePages() {
  const dist = new URL('../dist/', import.meta.url).pathname;
  if (!existsSync(dist)) throw new Error('dist/ is missing: run `npm run build` before the browser tests.');
  const skip = new Set(['_astro', 'engines', 'pyodide', 'vendor', 'boards', 'firmware']);
  const out = [];
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && !(rel === '' && skip.has(e.name))) walk(join(dir, e.name), `${rel}${e.name}/`);
      else if (e.name === 'index.html') out.push(rel);
    }
  };
  walk(dist, '');
  return out.sort();
}

// The Surfer waveform viewer is fetched only in CI and deploy; without it the bench probes and gets a 404.
const EXPECTED = [/\/engines\/surfer\//];

/**
 * `page` that records anything a student would hit as broken: uncaught exceptions,
 * console errors, failed same-origin requests, and any request that leaves the site
 * (the brief promises no third-party calls). Checked after every test.
 */
export const test = base.extend({
  problems: async ({}, use) => { await use([]); },
  page: async ({ page, problems }, use) => {
    const expected = (url) => EXPECTED.some((r) => r.test(url));
    page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (/Failed to load resource/.test(m.text())) return; // the response handler reports these with their URL
      problems.push(`console: ${m.text()}`);
    });
    page.on('response', (r) => { if (r.status() >= 400 && !expected(r.url())) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
    page.on('request', (r) => {
      const u = r.url();
      if (/^(data|blob|about):/.test(u)) return;
      if (!u.startsWith('http://localhost:')) problems.push(`third-party request: ${u}`);
    });
    await use(page);
    expect(problems, 'the page should run without errors').toEqual([]);
  },
});

export { expect };

/** The editor inside `root` (or `root` itself), once its script has taken over from the textarea. */
const editorIn = (root) => root.locator('.editor.is-live').or(root.and(root.page().locator('.editor.is-live'))).first();

/** Replace the code in an editor, the way select-all and paste would. */
export async function setCode(root, code) {
  await editorIn(root).evaluate((el, text) => {
    const { view } = el.editor;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: 'input.paste' });
  }, code);
}
export const getCode = (root) => editorIn(root).evaluate((el) => el.editor.value);

/** Scroll through the whole page so scroll-triggered parts (reveals, lazy benches) start. */
export async function scrollThrough(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
    window.scrollTo(0, 0);
  });
}
