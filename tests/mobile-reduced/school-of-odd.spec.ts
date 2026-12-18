import { test, expect } from '@playwright/test';
import { suppressInterruptions } from '../mobile/helpers';

/*
  /school-of-odd/ under Reduce Motion. The page holds still, says so, and
  offers one tap to move it (?motion). Nothing is stored: boot.js reads the
  parameter once and removes it, so a shared link never forces motion and a
  reload holds still again.
*/

test.describe('/school-of-odd/ under reduced motion', () => {
  test.beforeEach(async ({ page }) => {
    // See reduced-motion.spec.ts: the project setting does not reach the browser.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await suppressInterruptions(page);
  });

  test('holds still, says why, and offers to move', async ({ page }) => {
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/\bsod-js\b/);
    await expect(html).toHaveClass(/\bsod-calm\b/);
    await expect(html).not.toHaveClass(/\bsod-moved\b/);
    await expect(html).toHaveAttribute('data-sod-still', /.+/);
    const move = page.locator('[data-sod-move]');
    await expect(move).toBeVisible();
    await expect(move).toHaveAttribute('href', '?motion');
    await expect(page.locator('[data-sod-hold]')).toBeHidden();
    // Reduce Motion is a choice, not a failure: no panel unless asked for.
    await expect(page.locator('[data-sod-why]')).toHaveCount(0);
  });

  test('"?motion" moves it, strips the parameter, and "hold" goes back', async ({ page }) => {
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    await page.locator('[data-sod-move]').click();
    const html = page.locator('html');
    await expect(html).toHaveClass(/\bsod-moved\b/);
    await expect(html).toHaveClass(/\bsod-js\b/);
    await expect(html).toHaveAttribute('data-sod-ready', '');
    await expect(html).not.toHaveClass(/\bsod-calm\b/);
    await expect(html).not.toHaveAttribute('data-sod-error', /.*/);
    expect(new URL(page.url()).search, 'the parameter is removed once read').toBe('');
    await expect(page.locator('[data-sod-calm]')).toBeHidden();

    // Moving under Reduce Motion: scrolling drives the pinned screen again.
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.querySelector<HTMLElement>('[data-scrub]')?.style.getPropertyValue('--p'),
        ),
      )
      .not.toBe('0.0000');

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('[data-sod-hold]').click();
    await expect(html).toHaveClass(/\bsod-calm\b/);
    await expect(html).not.toHaveClass(/\bsod-js\b/);
    expect(new URL(page.url()).search).toBe('');
  });

  test('a link with ?motion moves for that load, is cleaned, and a reload holds still', async ({
    page,
  }) => {
    await page.goto('/school-of-odd/?why&motion');
    await page.waitForLoadState('load');
    expect(new URL(page.url()).search, 'only the other parameter is left').toBe('?why');
    await expect(page.locator('html')).toHaveClass(/\bsod-moved\b/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/\bsod-calm\b/);
  });
});
