// The roadmaps page and its board. CI has no GPU: ?3d=on draws it in software. (docs/figures3d.md)
import { test, expect } from './helpers.js';

test.use({ serviceWorkers: 'block' });

test('a trace on the board opens its role, and unit links go to the course that teaches them', async ({ page }) => {
  await page.goto('roadmaps/');
  await expect(page.locator('[data-roads] canvas')).toBeHidden();
  await page.locator('[data-road="fw"] .chip').click();
  await expect(page.locator('[data-role="fw"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-road="fw"]')).toHaveClass(/\bon\b/);
  await expect(page.locator('#panel-fw a.unit', { hasText: 'Interrupts' })).toHaveAttribute('href', /\/courses\/firmware\/$/);
  await expect(page.locator('#panel-fw .btn.go')).toHaveAttribute('href', /\/courses\/firmware\/$/);
});

test('progress lights the board: lamps for units, copper for finished stages', async ({ page }) => {
  await page.addInitScript(() => {
    const at = Date.now();
    localStorage.setItem('chiplore:progress:v1', JSON.stringify({ 'logic-gates': { level: 3, at }, 'the-d-flip-flop': { level: 3, at }, counters: { level: 1, at } }));
  });
  await page.goto('roadmaps/');
  // Verification's first stage is exactly those two units. RTL's needs more.
  await expect(page.locator('[data-road="dv"] .run.is-done')).toHaveCount(2); // the trace and its via
  await expect(page.locator('[data-road="rtl"] .run.is-done')).toHaveCount(0);
  await expect(page.locator('[data-road="rtl"] [data-lamp="1.1"]')).toHaveAttribute('style', /fill/);
});

test('the board stands up in 3D and follows the tabs', async ({ page }) => {
  test.slow();
  await page.goto('roadmaps/?3d=on#pd');
  await expect(page.locator('[data-roads] [data-s3]')).toHaveClass(/live/, { timeout: 60_000 });
  await expect(page.locator('.s3-tag.on', { hasText: 'Sign-off' })).toBeAttached();
  await page.locator('[data-role="hw"]').click();
  await expect(page.locator('.s3-tag.on', { hasText: 'Schematics' })).toBeAttached();
});
