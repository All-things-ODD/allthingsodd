import { test, expect } from '../base';
import { suppressInterruptions } from '../mobile/helpers';

test('programme overview reveals three weekly assignments per phase', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suppressInterruptions(page);
  await page.goto('/school-of-odd/');
  const phases = page.locator('#programme details.sod-module');
  await expect(phases).toHaveCount(4);
  await expect(page.locator('.sod-module-weeks:visible')).toHaveCount(0);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const phase of await phases.all()) {
      const summary = phase.locator('summary');
      await summary.click();
      await expect(phase).toHaveAttribute('open', '');
      await expect(phase.locator('article:visible')).toHaveCount(3);
      await summary.click();
      await expect(phase.locator('article:visible')).toHaveCount(0);
    }
    await expect(page.locator('.sod-invite a')).toHaveAttribute('href', '/school-of-odd/apply/');
  }
});

test('the official ODD mark is part of the hero and header lockup in still mode', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suppressInterruptions(page);
  await page.goto('/school-of-odd/');
  const hero = page.locator('.sod-title');
  const header = page.locator('.sod-mark');
  const path = hero.locator('svg path');
  await expect(hero).toBeVisible();
  await expect(path).toHaveCount(1);
  await expect(header.locator('svg path')).toHaveAttribute('d', (await path.getAttribute('d'))!);
  await expect(header).toHaveAttribute('aria-label', (await hero.getAttribute('aria-label'))!);
});

// Each new text node has every `:has()` rule on the page asked again, and the
// whole page styled with it: once a second, for as long as it is open.
test('the clock writes over its own words instead of changing the page', async ({ page }) => {
  await suppressInterruptions(page);
  await page.goto('/school-of-odd/');
  const clock = page.locator('[data-sod-clock]');
  await expect(clock).toHaveText(/^\d\d:\d\d:\d\d$/);
  const [first, node] = await clock.evaluate((el) => {
    (window as unknown as { was: ChildNode | null }).was = el.firstChild;
    return [el.textContent, el.childNodes.length];
  });
  expect(node).toBe(1);
  await expect(clock).not.toHaveText(first!);
  expect(
    await clock.evaluate((el) => (window as unknown as { was: ChildNode }).was === el.firstChild),
  ).toBe(true);
});

test('the clock in the bar tells the time in Helsinki', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/school-of-odd/');
  const clock = page.locator('[data-sod-clock]');
  await expect(clock).toHaveText(/^\d\d:\d\d:\d\d$/);
  const seconds = (text: string) =>
    text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  const shown = seconds((await clock.textContent()) ?? '');
  const there = seconds(
    new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/Helsinki', hour12: false }),
  );
  // Midnight may fall between the two readings.
  const off = (there - shown + 86_400) % 86_400;
  expect(Math.min(off, 86_400 - off)).toBeLessThan(10);
});
