import { test, expect } from '../base';
import { extrasAreIn, record, withExtras } from '../extras';

// The mark draws out with the speed of the scroll (src/scripts/mark-stretch.ts).
// At rest it is the logo, to the pixel; it never goes further than its knob.
const MARK = 'body > nav .mark svg';
const both = (t: string) => (t.match(/scale\(([\d.]+), ([\d.]+)\)/) ?? []).slice(1).map(Number);

test('the bar’s mark draws out with a scroll, keeps its size and comes to rest exactly', async ({
  page,
}) => {
  await withExtras(page, '/about/');
  const mark = page.locator(MARK);
  const before = await mark.boundingBox();
  const seen = await record(page, MARK);
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) {
      scrollBy({ top: 60, behavior: 'instant' });
      await new Promise(requestAnimationFrame);
    }
  });
  await expect.poll(async () => (await seen()).length).toBeGreaterThan(3);
  await expect(mark).not.toHaveAttribute('style', /scale/);
  const sizes = (await seen()).map(both);
  expect(Math.max(...sizes.map(([, tall]) => tall))).toBeGreaterThan(1.02);
  for (const [wide, tall] of sizes) {
    expect(Math.abs(tall - 1)).toBeLessThanOrEqual(0.1201);
    expect(wide * tall).toBeCloseTo(1, 2);
  }
  expect(await mark.boundingBox()).toEqual(before);
});

test('a jump to another place on the page is not a movement', async ({ page }) => {
  await withExtras(page, '/about/');
  const seen = await record(page, MARK);
  await page.evaluate(() => scrollTo({ top: 4000, behavior: 'instant' }));
  await page.waitForTimeout(400);
  expect(await seen()).toEqual([]);
});

test('Reduce Motion: the mark stands still', async ({ page }) => {
  await withExtras(page, '/about/');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const seen = await record(page, MARK);
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) {
      scrollBy({ top: 60, behavior: 'instant' });
      await new Promise(requestAnimationFrame);
    }
  });
  await page.waitForTimeout(500);
  expect(await seen()).toEqual([]);
});

test('it works on a page put in place of another one too', async ({ page }) => {
  await withExtras(page, '/about/');
  await page.evaluate(() =>
    document
      .querySelector<HTMLAnchorElement>('.stage-index a[href="/oddfest/"], a[href="/oddfest/"]')!
      .click(),
  );
  await expect(page).toHaveURL(/\/oddfest\//);
  await page.waitForLoadState('load');
  await extrasAreIn(page);
  await page.waitForTimeout(1500);
  const seen = await record(page, MARK);
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) {
      scrollBy({ top: 60, behavior: 'instant' });
      await new Promise(requestAnimationFrame);
    }
  });
  await expect.poll(async () => (await seen()).length).toBeGreaterThan(3);
});

test('the homepage’s mark gives with a swipe, and is the logo again after it', async ({ page }) => {
  await withExtras(page, '/');
  const host = page.locator('.stage-cover > canvas').first();
  await expect(host).toBeVisible();
  // The mark has drawn itself in by now, and the hand is let in.
  await page.waitForTimeout(4500);
  const seen = await record(page, '.stage-cover > canvas');
  // Shorter than what sends the hero on (stage-cover.ts).
  await page.evaluate(async () => {
    const at = document.querySelector('[data-stage-cover]')!;
    const touch = (type: string, y: number) =>
      at.dispatchEvent(
        Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
          touches: [{ clientX: 180, clientY: y, identifier: 1 }],
          changedTouches: [{ clientX: 180, clientY: y, identifier: 1 }],
        }),
      );
    touch('touchstart', 500);
    for (let y = 500; y > 380; y -= 20) {
      touch('touchmove', y);
      await new Promise(requestAnimationFrame);
    }
    for (let y = 380; y <= 500; y += 20) {
      touch('touchmove', y);
      await new Promise(requestAnimationFrame);
    }
  });
  await page.waitForTimeout(900);
  expect((await seen()).length).toBeGreaterThan(2);
  for (const t of await seen()) for (const k of both(t)) expect(Math.abs(k - 1)).toBeLessThan(0.14);
  await expect(host).not.toHaveAttribute('style', /scale/);
});
