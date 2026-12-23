// Draws public/og/daily-bug.png, the picture that shows when somebody shares a link to the daily bug.
// Needs the built site running: npm run build && npm run preview, then node scripts/daily-og.mjs <url of the site>
import { chromium } from '@playwright/test';

const site = (process.argv[2] ?? 'http://localhost:4321/Chiplore/').replace(/\/?$/, '/');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.clock.install({ time: new Date('2027-01-27T12:00:00') });
await page.addInitScript(() => localStorage.setItem('chiplore:daily:v1', JSON.stringify({ games: Object.fromEntries(['cpfw', 'fw', 'cnfxw', 'cccccc', 'pfw', 'nfw'].map((marks, i) => [37 - i, { tries: [], marks, on: 37 - i }])) })));
await page.goto(`${site}daily/?3d=on`);
await page.addStyleTag({ content: `
  .site-header, .site-footer, .days, .game, .netstate, .s3-bar { display: none !important; }
  .daily { max-width: none !important; padding: 56px 0 0 !important; }
  .top { display: block !important; padding: 0 72px; } .top .title { font-size: 72px; } .top .lead { margin-top: 18px !important; font-size: 27px !important; line-height: 1.4; max-width: 30em; }
  .kicker { font-size: 26px !important; } .flat { height: 300px !important; } .reel { margin-top: 6px !important; }` });
await page.waitForSelector('[data-daily][data-ready="3d"]', { timeout: 60_000 });
await page.waitForTimeout(6000);
await page.screenshot({ path: new URL('../public/og/daily-bug.png', import.meta.url).pathname });
await browser.close();
