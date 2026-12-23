// Draws the six pictures the page shows when it can't run in 3D, into public/electron/. Run `npm run electron:stills`
// after changing the scene, look at the result, and commit it.
import { mkdirSync, writeFileSync } from 'node:fs';
import { open } from './shoot.mjs';

const out = new URL('../../public/electron/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const { page, close } = await open(1200, 760);
await page.addStyleTag({ content: '.el-tag { left: 0; top: 0; margin-top: -40px; padding: 0 0 26px 7px; font: 500 14px "Geist Variable", sans-serif; line-height: 1; white-space: nowrap; text-shadow: 0 0 6px #0D131C, 0 0 2px #0D131C; } .el-tag:not(.flat):not(.left):not(.below)::before { content: ""; position: absolute; left: 0; bottom: 0; width: 1px; height: 26px; background: #A9B2C1; } .flat, .left { margin-top: -6px; padding: 0; } .below { margin-top: 12px; }' });
let total = 0;
for (let z = 0; z < 6; z++) {
  await page.evaluate((level) => {
    const e = window.electron, P = e.trace().period, from = 4 * P, last = e.trace().changes(e.nets.sum[4], from, from + P).at(-1);
    e.setAim({ x: 0.165, y: 0, span: 0.66, rise: 0.9 });
    return e.snap(level, level === 0 ? 2.5 * P : level < 3 ? from + 14 : last + 0.45);
  }, z);
  const png = await page.screenshot({ type: 'png' });
  const webp = await page.evaluate(async (b64) => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.8); }, png.toString('base64'));
  const buf = Buffer.from(webp.split(',')[1], 'base64');
  writeFileSync(`${out}${z}.webp`, buf); total += buf.length;
}
console.log(`${(total / 1024).toFixed(0)} KB`);
await close();
