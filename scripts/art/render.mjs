// Draws the course icons into public/art/: a still and a hover strip for each. Run `npm run art` after
// changing models.js or props.js in src/lib/figures3d/, look at the result, and commit it. Add names to draw only those.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { FRAMES, PROPS, SIZE } from '../../src/lib/art.js';

const root = new URL('../../', import.meta.url).pathname, out = `${root}public/art/`;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => { console.error(e.message); process.exitCode = 1; });
await page.goto(`${server.resolvedUrls.local[0]}scripts/art/index.html`);
await page.waitForFunction(() => window.ready);
const want = process.argv.slice(2);
let total = 0;
for (const name of await page.evaluate(() => window.names)) {
  if (want.length && !want.includes(name)) continue;
  const shot = await page.evaluate(([n, s, f]) => window.draw(n, s, f, 0.8), [name, SIZE, FRAMES]);
  for (const [kind, suffix] of PROPS.includes(name) ? [['still', '']] : [['still', ''], ['strip', '-strip']]) {
    const buf = Buffer.from(shot[kind].split(',')[1], 'base64');
    writeFileSync(`${out}${name}${suffix}.webp`, buf); total += buf.length;
  }
  console.log(name);
}
console.log(`${(total / 1024).toFixed(0)} KB`);
await browser.close(); await server.close();
