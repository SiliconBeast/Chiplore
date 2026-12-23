// Offline: the service worker (src/offline/sw.js) keeps every lesson and, once used
// or saved, every engine. These tests cut the network and do what a student does.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, setCode } from './helpers.js';

test.use({ serviceWorkers: 'allow' });

/** Open a page and wait until the service worker controls it (the shell is saved by then). */
async function install(page, path = '') {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-offline', 'ready', { timeout: 60_000 });
}

const strip = (page) => page.locator('[data-netstate]');

test('after one visit, lessons never opened before still load offline', async ({ page, context }) => {
  await install(page);
  await expect(page.locator('[data-netstate] [data-for="ready"]')).toBeVisible();

  await context.setOffline(true);
  // The network really is gone, for the worker too: anything not saved fails.
  expect(await page.evaluate(() => fetch('never-saved.txt').then(() => 'reached', () => 'failed'))).toBe('failed');
  for (const path of ['learn/timing/resets/', 'learn/verification/first-cocotb-test/', 'practice/', 'courses/']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
  }
  await expect(page.locator('[data-netstate] [data-for="offline"]')).toBeVisible();
  await expect(strip(page)).toContainText('Lessons and saved engines still run');

  // A lesson's built-in waves are part of the page: they draw with no engine at all.
  await page.goto('learn/digital-logic/d-flip-flop/');
  await expect(page.locator('[data-verilog] [data-waves] svg').first()).toBeVisible();

  // A link without its trailing slash still lands, and a wrong one gets the 404 page.
  await page.goto('courses');
  await expect(page).toHaveURL(/\/courses\/$/);
  await page.goto('learn/no-such-lesson/');
  await expect(page.locator('h1')).toBeVisible();

  await context.setOffline(false);
  await expect(strip(page)).toBeHidden();
});

test('Yosys is saved the first time it runs, then runs offline', async ({ page, context }) => {
  test.setTimeout(180_000);
  await install(page, 'learn/digital-logic/d-flip-flop/');
  const bench = page.locator('[data-verilog]').first();
  const run = async (body) => {
    await setCode(bench, `module dff (input wire clk, input wire d, output reg q);\n  always @(posedge clk) q <= ${body};\nendmodule`);
    await bench.locator('[data-run]').click();
    await expect(bench.locator('[data-status]')).toHaveText(/2 cells · \d+ ns · 0 errors/, { timeout: 90_000 });
  };
  await run('~d');

  await context.setOffline(true);
  await page.reload();
  await run('d ^ 1\'b1');
});

test('the offline page saves every simulator, and each one runs with no network', async ({ page, context }) => {
  test.setTimeout(300_000);
  await install(page, 'offline/');
  const rows = page.locator('[data-rows] li');
  await expect(rows.first()).toContainText('Lessons and site');
  await expect(page.locator('[data-group="shell"] [data-state]')).toHaveText('Saved');
  await expect(page.locator('[data-group="yosys"] [data-state]')).toHaveText('Saves on first run');

  await page.locator('[data-all]').click();
  await expect(page.locator('[data-all]')).toHaveText('Every simulator is saved', { timeout: 240_000 });
  for (const id of ['yosys', 'cocotb', 'ngspice', 'kicanvas', 'verilator']) {
    await expect(page.locator(`[data-group="${id}"] [data-state]`)).toHaveText('Saved');
  }

  await context.setOffline(true);

  await page.goto('learn/verification/first-cocotb-test/');
  const lab = page.locator('[data-coco]').first();
  await lab.locator('[data-run]').click();
  await expect(lab.locator('[data-summary]')).toHaveText(/^\d+ passed · \d+ ms$/, { timeout: 150_000 });

  await page.goto('learn/verification/constrained-random/');
  const sv = page.locator('.svlab').first();
  await sv.locator('[data-run]').click();
  await expect(sv.locator('[data-engine]')).toContainText('Checked by Verilator', { timeout: 60_000 });

  await page.goto('learn/chip-design/what-synthesis-does/');
  const synth = page.locator('[data-verilog]').first();
  await synth.locator('[data-run]').click();
  await expect(synth.locator('[data-status]')).toHaveText(/\d+ cells? · \d+ ns · 0 errors/, { timeout: 60_000 });

  await page.goto('learn/rf/reflections/');
  const line = page.locator('[data-line]');
  await line.locator('[data-sim]').click();
  await expect(line.locator('[data-status]')).toHaveText(/ngspice · \d+ points · \d+ ms/, { timeout: 60_000 });

  await page.goto('learn/firmware/registers-are-memory/');
  const avr = page.locator('[data-avr]');
  await avr.locator('[data-run]').click();
  await expect(avr.locator('[data-status]')).toHaveText(/t = \d+ ms · [\d,]+ cycles/, { timeout: 30_000 });

  await page.goto('learn/pcb/read-a-board/');
  const view = page.locator('[data-bview]').first();
  await view.scrollIntoViewIfNeeded();
  await expect(view.locator('kicanvas-embed')).toBeAttached();
  await page.waitForResponse((r) => r.url().includes('/vendor/kicanvas/fonts/') && r.ok(), { timeout: 30_000 });

  // Remove gives the space back.
  await context.setOffline(false);
  await page.goto('offline/');
  await page.locator('[data-group="ngspice"] button').click();
  await expect(page.locator('[data-group="ngspice"] [data-state]')).toHaveText('Saves on first run');
});

// A deploy, simulated: a tiny server for dist/ on its own port (so its own worker),
// whose sw.js can be given different bytes the way a real deploy would.
async function deployServer() {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
  let suffix = '';
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith('/Chiplore/')) { res.writeHead(404).end(); return; }
    let file = join(dist, path.slice('/Chiplore/'.length));
    if (path.endsWith('/')) file = join(file, 'index.html');
    try {
      let body = await readFile(file);
      if (path === '/Chiplore/sw.js') body = Buffer.concat([body, Buffer.from(suffix)]);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/html' }).end(await readFile(join(dist, '404.html')));
    }
  });
  await new Promise((r) => server.listen(0, 'localhost', r));
  return { url: `http://localhost:${server.address().port}/Chiplore/`, deploy: (n) => { suffix = `\n// deploy ${n}\n`; }, close: () => server.close() };
}

test('a new deploy waits for Reload, then swaps in and keeps what was saved', async ({ page }) => {
  const site = await deployServer();
  try {
    await install(page, `${site.url}offline/`);
    const before = await page.evaluate(() => caches.keys());
    await expect(page.locator('[data-netstate] [data-for="update"]')).toBeHidden();

    site.deploy(2);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await expect(page.locator('[data-netstate] [data-for="update"]')).toBeVisible({ timeout: 30_000 });
    await expect(strip(page)).toContainText('A newer version is ready');
    await expect(strip(page)).toContainText('It loads with the next page you open');

    await Promise.all([page.waitForEvent('load'), strip(page).getByRole('button', { name: 'Reload now' }).click()]);
    await expect(page.locator('html')).toHaveAttribute('data-offline', 'ready');
    await expect(page.locator('[data-netstate] [data-for="update"]')).toBeHidden();
    // Same files, same fingerprints: every cache is kept, nothing downloads twice.
    expect(await page.evaluate(() => caches.keys())).toEqual(before);
  } finally {
    site.close();
  }
});

const deploy = async (site, page, n) => {
  site.deploy(n);
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting?.state === 'installed', null, { timeout: 30_000 });
};
const isWaiting = (page) => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting);

for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`a new deploy comes in by itself on the next page (motion: ${reducedMotion})`, async ({ page }) => {
    const site = await deployServer();
    try {
      await page.emulateMedia({ reducedMotion });
      await install(page, `${site.url}offline/`);
      await deploy(site, page, 2);
      await expect(strip(page)).toContainText('A newer version is ready');
      await page.locator('.main-nav').getByRole('link', { name: 'Courses' }).click();
      await expect(page).toHaveURL(/\/courses\/$/);
      await expect(page.locator('html')).toHaveAttribute('data-offline', 'ready');
      expect(await isWaiting(page)).toBe(false);
      await expect(page.locator('[data-netstate] [data-for="update"]')).toBeHidden();
    } finally {
      site.close();
    }
  });
}

test('with two tabs open a new deploy waits, and Later stays quiet until Reload now', async ({ page, context }) => {
  const site = await deployServer();
  try {
    await install(page, `${site.url}offline/`);
    const other = await context.newPage();
    await install(other, `${site.url}courses/`);
    await deploy(site, page, 2);
    for (const p of [page, other]) await expect(strip(p)).toContainText('Reload when you reach a good stopping point');

    // Later, then another page: still waiting (the other tab needs its files), and no nagging.
    await strip(page).getByRole('button', { name: 'Later' }).focus();
    await page.keyboard.press('Enter');
    await expect(strip(page)).toBeHidden();
    await page.locator('.main-nav').getByRole('link', { name: 'Practice' }).click();
    await expect(page).toHaveURL(/\/practice\/$/);
    await expect(page.locator('html')).toHaveAttribute('data-offline', 'ready');
    expect(await isWaiting(page)).toBe(true);
    await expect(strip(page)).toBeHidden();

    await Promise.all([other.waitForEvent('load'), strip(other).getByRole('button', { name: 'Reload now' }).click()]);
    await expect(other.locator('html')).toHaveAttribute('data-offline', 'ready');
    expect(await isWaiting(other)).toBe(false);
  } finally {
    site.close();
  }
});
