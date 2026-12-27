// Draws public/og/chiplore.png and one course-<slug>.png per course, the pictures that show when somebody shares a link.
// Needs the built site running: npm run build && npm run preview, then node scripts/og.mjs [url of the site] [course ...]
import { chromium } from '@playwright/test';
import { courses } from '../src/data/courses.js';

const [site = 'http://localhost:4321/Chiplore/', ...only] = process.argv.slice(2);
const out = (name) => new URL(`../public/og/${name}.png`, import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function card(path, name, css, ready) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await page.goto(site + path);
  await page.addStyleTag({ content: `
    .site-header .wrap > :not(.brand), .scan, .site-footer, .netstate { display: none !important; }
    .site-header { border: 0 !important; background: none !important; } .site-header .wrap { padding: 44px 72px 0 !important; } .brand { transform: scale(1.5); transform-origin: left; }
    ${css}` });
  if (ready) await page.waitForSelector(ready, { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ready ? 8000 : 500);
  await page.screenshot({ path: out(name) });
  await page.close();
}

if (!only.length) await card('?dive=on', 'chiplore', `
  .hero { padding: 20px 72px 60px !important; max-width: none !important; } .hero-text .kicker, .hero-ctas, .tagline, .dive-hint, .dive-bar, .dive-tags { display: none !important; }
  .hero-text .display { font-size: 74px !important; } .hero-text .lead { font-size: 27px !important; line-height: 1.45; }`, '.dive-view.ready');
await Promise.all(courses.filter((c) => !only.length || only.includes(c.slug)).map((c) => card(`courses/${c.slug}/`, `course-${c.slug}`, `
  .course-body, main .wrap > a, .course-head .kicker { display: none !important; }
  main > .wrap { padding: 90px 72px 0 !important; max-width: none !important; }
  .course-head { border: 0 !important; gap: 64px !important; margin: 0 !important; }
  .course-head .art { width: 300px !important; height: 300px !important; }
  .course-head .title { font-size: 72px !important; } .course-head .lead { font-size: 30px !important; line-height: 1.45; max-width: 690px !important; }`)));
await browser.close();
