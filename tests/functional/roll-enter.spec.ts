import { test, expect, type Page } from '@playwright/test';
import { suppressInterruptions } from '../mobile/helpers';

/*
  ODDspace's way in (roll.ts, 2026-12-28): its hero is eight photographs, and
  as the page starts to roll they close in on the first until that one room is
  the whole screen. The scroll is the only clock, so rolled back it is the
  eight again.
*/
async function open(page: Page, route: string, reducedMotion: 'reduce' | 'no-preference') {
  await suppressInterruptions(page);
  await page.emulateMedia({ reducedMotion });
  await page.goto(route);
  await expect(page.locator('html')).toHaveAttribute('data-roll-ready', /.*/);
  await page.waitForLoadState('load');
}
const rollTo = (page: Page, screens: number) =>
  page.evaluate(
    (k) =>
      new Promise<void>((done) => {
        scrollTo({ top: Math.round(innerHeight * k), behavior: 'instant' });
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
    screens,
  );
/** How much of the screen the hero's first photograph leaves uncovered, in px, the worst side. */
const uncovered = (page: Page) =>
  page.evaluate(() => {
    const hero = document.querySelector('.roll-hold')!.getBoundingClientRect();
    const r = document.querySelector('.space-hero-cell')!.getBoundingClientRect();
    return Math.round(
      Math.max(r.left - hero.left, hero.right - r.right, r.top - hero.top, hero.bottom - r.bottom),
    );
  });
const grid = (page: Page) => page.locator('[data-roll-enter]');

test('the photographs close in on the first as the page rolls, and open again', async ({
  page,
}) => {
  await open(page, '/oddspace/', 'no-preference');
  await expect(grid(page)).toHaveCSS('transform', 'none');
  expect(await uncovered(page), 'at the top they are eight').toBeGreaterThan(100);
  await rollTo(page, 0.5);
  await expect(grid(page)).not.toHaveCSS('transform', 'none');
  await rollTo(page, 1);
  expect(await uncovered(page), 'a screen on, the first one is all there is').toBeLessThanOrEqual(
    0,
  );
  await rollTo(page, 0);
  await expect(grid(page)).toHaveCSS('transform', 'none');
});

test('with Reduce Motion, and with the knob at 0, the photographs stand', async ({ page }) => {
  await open(page, '/oddspace/', 'reduce');
  await rollTo(page, 1);
  await expect(grid(page)).toHaveCSS('transform', 'none');
  await open(page, '/oddspace/?tune=roll-enter:0', 'no-preference');
  await rollTo(page, 1);
  await expect(grid(page)).toHaveCSS('transform', 'none');
});
