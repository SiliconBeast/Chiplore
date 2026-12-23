// Shared by the still pictures: starts Vite, opens the scene in Chromium, and hands back a page to photograph.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { toGates } from '../../src/lib/electron/synth.js';
import { place } from '../../src/lib/electron/place.js';
import { pack } from '../../src/lib/electron/pack.js';
import { referenceFiles } from './files.mjs';

const root = new URL('../../', import.meta.url).pathname;
export async function open(width, height, scale = 1, [a, b] = [25, 17]) {
  const g = await toGates(referenceFiles()), packed = pack(g, place(g));
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0 } });
  await server.listen();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => { console.error(e.message); process.exitCode = 1; });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.error(m.text().slice(0, 600)); });
  await page.goto(`${server.resolvedUrls.local[0]}scripts/electron/stills.html`);
  await page.waitForFunction(() => window.start);
  await page.evaluate(([p, x, y]) => window.start(p, x, y), [packed, a, b]);
  return { page, close: async () => { await browser.close(); await server.close(); } };
}
