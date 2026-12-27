// The roadmaps page and its climb. CI has no GPU: ?3d=on draws it in software. (docs/figures3d.md)
import { test, expect } from './helpers.js';
import { courses, roadmaps } from '../src/data/courses.js';
import { hasPages } from '../src/lib/written.js';

test.use({ serviceWorkers: 'block' });

test('tabs change the climb, a step opens its stage, and unit links go to the course that teaches them', async ({ page }) => {
  await page.goto('roadmaps/');
  await expect(page.locator('[data-climb] canvas')).toBeHidden();
  await page.locator('[data-role="fw"]').click();
  await expect(page.locator('[data-flight="rtl"]')).toBeHidden();
  await page.locator('[data-flight="fw"] [data-step="2"] button').click();
  const drivers = page.locator('#panel-fw [data-stage]', { hasText: 'Drivers' });
  await expect(drivers).toBeFocused();
  await expect(drivers).toBeInViewport();
  await expect(page.locator('#panel-fw a.unit', { hasText: 'Memory-mapped I/O' })).toHaveAttribute('href', /\/courses\/firmware\/$/);
  const taught = new Set(courses.flatMap((c) => c.units).filter(hasPages).flatMap((un) => un.skills));
  await expect(page.locator('#panel-fw a.unit')).toHaveText(roadmaps.find((r) => r.id === 'fw').stages.flatMap((s) => s.units).filter((n) => taught.has(n)));
  await expect(page.locator('#panel-fw .btn.go')).toHaveAttribute('href', /\/courses\/firmware\/$/);
});

test('progress shows on the steps: lamps for units, green for finished stages, gold for the next one', async ({ page }) => {
  await page.addInitScript(() => {
    const at = Date.now();
    localStorage.setItem('chiplore:progress:v1', JSON.stringify({ 'logic-gates': { level: 3, at }, 'the-d-flip-flop': { level: 3, at }, counters: { level: 1, at } }));
  });
  await page.goto('roadmaps/');
  // Verification's first stage is exactly those two units. RTL's needs more.
  await expect(page.locator('[data-flight="dv"] .is-done')).toHaveCount(1);
  await expect(page.locator('[data-flight="dv"] [data-step="1"]')).toHaveClass(/is-next/);
  await expect(page.locator('[data-flight="rtl"] .is-done')).toHaveCount(0);
  await expect(page.locator('[data-flight="rtl"] [data-step="1"] [data-lamp="1"]')).toHaveAttribute('style', /background/);
});

test('the climb stands up in 3D, follows the tabs, and a step opens its stage', async ({ page }) => {
  test.slow();
  await page.goto('roadmaps/?3d=on#pd');
  await expect(page.locator('[data-climb] [data-s3]')).toHaveClass(/live/, { timeout: 60_000 });
  await expect(page.locator('.s3-tag.on', { hasText: 'Sign-off' })).toBeAttached({ timeout: 30_000 });
  await page.locator('[data-role="hw"]').click();
  const tag = page.locator('.s3-tag.on', { hasText: 'Schematics' });
  await expect(tag).toBeAttached({ timeout: 30_000 });
  const box = await tag.boundingBox();
  await page.mouse.click(box.x + 40, box.y - 30); // the step just above its name
  await expect(page.locator('#panel-hw [data-stage]', { hasText: 'Schematics' })).toBeFocused();
});

test('projects open the build they describe, and interview prep opens those problems', async ({ page }) => {
  await page.goto('roadmaps/');
  const panel = page.locator('#panel-rtl');
  await expect(panel.locator('.unit.planned')).toHaveText(/Low power/);
  await expect(panel.locator('.projects a').first()).toHaveAttribute('href', /\/capstones\/serial-console\/$/);
  await panel.getByRole('link', { name: /interview problems/ }).click();
  await expect(page).toHaveURL(/practice\/#interview$/);
  await expect(page.getByRole('button', { name: 'Interview prep' })).toHaveAttribute('aria-pressed', 'true');
});
