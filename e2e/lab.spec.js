// The Lab's open bench. (docs/open-bench.md) CI has no GPU, so the page draws it flat by itself; ?3d=on makes it draw
// in software, which is slow, so only one test does. The hands, the circuit and the page are the same in both.
import { test, expect, setCode, getCode } from './helpers.js';

const open = async (page, path = 'lab/') => { await page.goto(path); await expect(page.locator('.ob.ready')).toBeVisible({ timeout: 60_000 }); };
/** Where a pin or the middle of a part is on the screen. */
const pin = (page, key, side) => page.evaluate(([k, s]) => { const { circuit, view } = document.querySelector('[data-bench]').bench, q = circuit.pins().find((p) => p.key === k && p.side === s); return view.screen(q.x + 0.5, q.y + 0.5); }, [key, side]);
const mid = (page, id) => page.evaluate((i) => { const { circuit, view } = document.querySelector('[data-bench]').bench, p = circuit.part(i), [w, h] = circuit.def(p).size; return view.screen(p.x + w / 2, p.y + h / 2, 0.9); }, id);
const board = (page) => page.evaluate(() => JSON.parse(JSON.stringify(document.querySelector('[data-bench]').bench.circuit.board)));
const input = (page, id, name) => page.evaluate(([i, n]) => document.querySelector('[data-bench]').bench.circuit.state.get(i)?.i[n], [id, name]);
const drag = async (page, a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(...b, { steps: 4 }); await page.mouse.up(); };
const example = (page, name) => page.getByRole('group', { name: 'Other boards' }).getByRole('button', { name }).click();

test('the traffic light runs without fetching a compiler, and the button gets you across', async ({ page }) => {
  const big = []; page.on('request', (r) => { if (/engines\/yosys/.test(r.url())) big.push(r.url()); });
  await open(page);
  await expect(page.locator('h1')).toHaveText('Traffic light');
  await expect.poll(() => input(page, 'g', 'a')).toBe(1);
  await page.mouse.click(...await mid(page, 'b'));
  await expect.poll(() => input(page, 'a', 'a')).toBe(1);
  await expect.poll(() => input(page, 'r', 'a')).toBe(1);
  expect(big).toEqual([]);
});

test('switches flip, wires join, move and come off, and Undo brings them back', async ({ page }) => {
  await open(page); await example(page, 'Two-bit adder');
  expect(await input(page, 's', 'a')).toBe(1);
  await page.mouse.click(...await mid(page, 'b'));
  await expect.poll(() => input(page, 't', 'a')).toBe(1); // 1 + 1 = 2
  const from = await mid(page, 's'); await drag(page, from, [from[0] - 40, from[1] - 30]);
  const moved = await board(page); expect(moved.p.find((p) => p.id === 's').x).toBeLessThan(40); expect(moved.w.length).toBe(6);
  await drag(page, await pin(page, 'x.y', 'out'), await pin(page, 't.a', 'in')); // an input listens to one thing
  let w = (await board(page)).w; expect(w).toContain('x.y>t.a'); expect(w).not.toContain('n.y>t.a');
  await page.getByRole('button', { name: 'Undo' }).click();
  w = (await board(page)).w; expect(w).toContain('n.y>t.a'); expect(w).not.toContain('x.y>t.a');
  await page.mouse.click(...await mid(page, 'n')); await page.keyboard.press('Delete');
  expect((await board(page)).w.length).toBe(3);
});

test('a part dragged from the tray lands where you drop it, and pins that don’t fit say why', async ({ page }) => {
  await open(page); await example(page, 'Empty board');
  const at = (x, y) => page.evaluate(([a, b]) => document.querySelector('[data-bench]').bench.view.screen(a, b), [x, y]);
  const tray = async (t) => { const r = await page.locator(`[data-part="${t}"]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  await drag(page, await tray('dial'), await at(10, 12)); await drag(page, await tray('led'), await at(30, 12)); await drag(page, await tray('digit'), await at(42, 12));
  let b = await board(page); expect(b.p.map((p) => p.t)).toEqual(['dial', 'led', 'digit']); expect(Math.abs(b.p[0].x + 3.5 - 10)).toBeLessThanOrEqual(1);
  await drag(page, await pin(page, 'p1.q', 'out'), await pin(page, 'p2.a', 'in'));
  await expect(page.locator('[data-say]')).toContainText('One of those carries 4 bits and the other 1');
  await drag(page, await pin(page, 'p1.q', 'out'), await pin(page, 'p3.d', 'in'));
  const [x, y] = await mid(page, 'p1'); await drag(page, [x, y], [x, y - 63]);
  await expect.poll(() => input(page, 'p3', 'd')).toBe(7);
  await drag(page, await tray('speaker'), [640, 20]); // dropped off the board
  expect((await board(page)).p.length).toBe(3);
});

test('rewrite the chip: errors land on their line, the old chip keeps running, the new one gets its pins', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const code = page.locator('[data-code]'), status = page.locator('[data-status]'), start = await getCode(code);
  await setCode(code, start.replace('assign green = (light == GO);', 'assign green = (light == GO)'));
  await expect(status).toHaveText('Edited. Run puts it on the chip.');
  await code.locator('[data-run]').click();
  await expect(status).toContainText('Line 14', { timeout: 120_000 });
  expect(await input(page, 'g', 'a')).toBe(1);
  await setCode(code, start.replace('output red,', 'output red,\n  output wait_here,').replace('assign green =', 'assign wait_here = !green;\n  assign green ='));
  await code.locator('[data-run]').click();
  await expect(status).toHaveText('On the chip and running.');
  await drag(page, await pin(page, 'v.wait_here', 'out'), await pin(page, 'g.a', 'in'));
  expect((await board(page)).w).toContain('v.wait_here>g.a');
  await expect.poll(() => input(page, 'g', 'a')).toBe(0);
  // It's still there tomorrow, already built.
  await page.waitForTimeout(600); await page.reload(); await expect(page.locator('.ob.ready')).toBeVisible();
  expect(await getCode(code)).toContain('wait_here'); await expect.poll(() => input(page, 'r', 'a')).toBe(0);
  expect(await page.evaluate(() => document.querySelector('[data-bench]').bench.circuit.state.get('v').o.wait_here)).toBe(0);
});

test('a board goes into a link and comes out in somebody else’s browser', async ({ page, browser }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page); await example(page, 'Stop the counter');
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByLabel('Board name').fill('Beat me <b>');
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.locator('[data-copied]')).toContainText('Copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await (await browser.newContext()).newPage();
  await other.goto(link); await expect(other.locator('.ob.ready')).toBeVisible();
  await expect(other.locator('h1')).toHaveText('Beat me <b>'); expect((await board(other)).w.length).toBe(5);
  await other.goto(`${link.split('#')[0]}?x#board=broken`); await expect(other.locator('[data-say]')).toContainText('That link is damaged');
  await other.context().close();
});

test('your board waits for you while you look at others', async ({ page }) => {
  await open(page); await example(page, 'Empty board');
  await page.locator('[data-part="switch"]').click(); await page.waitForTimeout(600);
  await example(page, 'Tiny synth'); await page.locator('[data-last]').click();
  expect((await board(page)).p.map((p) => p.t)).toEqual(['switch']);
  await page.reload(); await expect(page.locator('.ob.ready')).toBeVisible(); expect((await board(page)).p.length).toBe(1);
});

test('keyboard only: put parts down, move one, wire them, flip the switch', async ({ page }) => {
  await open(page); await example(page, 'Empty board');
  await page.locator('[data-part="switch"]').focus(); await page.keyboard.press('Enter');
  await page.locator('[data-part="led"]').focus(); await page.keyboard.press('Enter');
  await page.locator('[data-board]').focus();
  const before = (await board(page)).p[1].x; await page.keyboard.press('Shift+ArrowRight'); expect((await board(page)).p[1].x).toBe(before + 1);
  const tell = page.locator('[data-tell]');
  await page.keyboard.press('w'); await expect(tell).toContainText('a, input on LED'); await page.keyboard.press('Enter');
  await expect(tell).toContainText('y, output on Switch'); await page.keyboard.press('Enter'); await expect(tell).toHaveText('Joined y to a.');
  const [s, l] = (await board(page)).p, dx = s.x - l.x, dy = s.y - l.y;
  await page.keyboard.press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowDown' : 'ArrowUp');
  await expect(tell).toContainText('Switch, off'); await page.keyboard.press('Enter');
  await expect.poll(() => input(page, 'p2', 'a')).toBe(1);
  await page.keyboard.press('Control+z'); expect((await board(page)).w.length).toBe(0);
});

test('Pause holds the clocks and Step moves them one tick', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.evaluate(() => { const c = document.querySelector('[data-bench]').bench.circuit; c.run(c.part('b')).mem.down = true; });
  await page.waitForTimeout(700); expect(await input(page, 'g', 'a')).toBe(1);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Step' }).click();
  await expect.poll(() => input(page, 'g', 'a')).toBe(0);
});

test('a loop with no flip-flop in it is explained', async ({ page }) => {
  await open(page); await example(page, 'Empty board'); await page.locator('[data-part="not"]').click();
  await drag(page, await pin(page, 'p1.y', 'out'), await pin(page, 'p1.a', 'in'));
  await expect(page.locator('[data-say]')).toContainText('feeds straight back into itself');
});

test('in 3D: it draws, the same hands work, and losing the GPU falls back without stopping', async ({ page }) => {
  await open(page, 'lab/?3d=on');
  await expect(page.locator('[data-view="3d"]')).toBeVisible();
  await page.mouse.click(...await mid(page, 'b')); await expect.poll(() => input(page, 'a', 'a')).toBe(1);
  await example(page, 'Two-bit adder');
  await drag(page, await pin(page, 'x.y', 'out'), await pin(page, 't.a', 'in')); expect((await board(page)).w).toContain('x.y>t.a');
  await page.evaluate(() => document.querySelector('[data-canvas]').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await expect(page.locator('[data-view="flat"]')).toBeVisible();
  await page.mouse.click(...await mid(page, 'a')); await expect.poll(() => input(page, 's', 'a')).toBe(0);
});

test('on a computer that draws slowly, a quick press still gets you across', async ({ page }) => {
  await page.addInitScript(() => { window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 400); });
  await open(page);
  await page.mouse.click(...await mid(page, 'b'));
  await expect.poll(() => input(page, 'a', 'a'), { timeout: 10_000 }).toBe(1);
});
