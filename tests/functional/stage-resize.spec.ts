import type { Page } from '@playwright/test';
import { test, expect } from '../base';
import { SCENES, pressStill } from '../home';

/*
  The stage keeps its scene when the window changes size (2026-12-29).

  A scene is as tall as the window, so a window made taller or lower moves
  where every scene begins while the page stays scrolled to the pixel it was
  at. Found on the preview: /#odd at 390x685, made 800 high, showed ODDference
  under ODD's address, counted "05 / 06", and its button took no press, because
  the stage stood between two scenes. The scene is kept now, not the pixel
  (scroll-stage.ts, the ResizeObserver).

  What is held here, for every scene and both ways: the address, the words on
  screen, the index, the count, and a button that still opens its page.
*/
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
});

/** What the stage says it is on, four ways. */
const says = (page: Page) =>
  page.evaluate(() => ({
    address: location.hash.slice(1),
    words: [...document.querySelectorAll('[data-cap]:not([inert])')].map((c) =>
      c.id.replace('stage-', ''),
    ),
    index: document.querySelector('[data-jump][aria-current="true"]')?.getAttribute('data-world'),
    count: document.querySelector('[data-count]')?.textContent?.replace(/\s/g, ''),
  }));
async function holds(page: Page, id: string) {
  const at = SCENES.findIndex(([scene]) => scene === id);
  const count = `${String(at + 1).padStart(2, '0')}/${String(SCENES.length).padStart(2, '0')}`;
  await expect
    .poll(() => says(page), { timeout: 15_000 })
    .toEqual({ address: id, words: [id], index: id, count });
  // And it stays: nothing drifts on to a neighbour a moment later.
  await page.waitForTimeout(700);
  expect(await says(page)).toEqual({ address: id, words: [id], index: id, count });
}
/** The scene's button is on the screen and opens the page it names. */
async function opens(page: Page, id: string) {
  const link = page.locator(`#stage-${id} .stage-cta`);
  const href = (await link.locator('xpath=ancestor-or-self::a').getAttribute('href'))!;
  await pressStill(link);
  await expect
    .poll(() => new URL(page.url()).pathname, { timeout: 25_000 })
    .toBe(new URL(href, page.url()).pathname);
}

const SIZES = [
  // The case that was found, and its way back.
  { from: [390, 685], to: [390, 800] },
  { from: [390, 800], to: [390, 685] },
  // A laptop's window dragged taller and lower.
  { from: [1280, 620], to: [1280, 900] },
  { from: [1440, 900], to: [1024, 600] },
  // On its side and upright again.
  { from: [390, 844], to: [844, 390] },
  { from: [844, 390], to: [390, 844] },
] as const;

for (const { from, to } of SIZES) {
  test(`${from.join('x')} to ${to.join('x')}: every scene is still itself`, async ({ page }) => {
    test.setTimeout(120_000);
    for (const [id] of SCENES) {
      await page.setViewportSize({ width: from[0], height: from[1] });
      await page.goto(`/?size=${from.join('x')}-${id}#${id}`);
      await holds(page, id);
      await page.setViewportSize({ width: to[0], height: to[1] });
      await holds(page, id);
    }
  });
}

for (const [id] of SCENES) {
  test(`${id}: after the window has changed size its button still opens its page`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 685 });
    await page.goto(`/#${id}`);
    await holds(page, id);
    await page.setViewportSize({ width: 390, height: 800 });
    await holds(page, id);
    await opens(page, id);
  });
}

test('made smaller in the middle of a change, the stage lands on the scene it was going to', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });
  const [first, second] = [SCENES[0][0], SCENES[1][0]];
  await page.goto(`/#${first}`);
  await holds(page, first);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  await page.setViewportSize({ width: 1100, height: 640 });
  await holds(page, second);
});

test('after a change of size the keys, Back and Forward still go scene by scene', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 620 });
  const [third, fourth] = [SCENES[2][0], SCENES[3][0]];
  await page.goto(`/#${third}`);
  await holds(page, third);
  await page.setViewportSize({ width: 1280, height: 900 });
  await holds(page, third);
  await page.keyboard.press('ArrowDown');
  await holds(page, fourth);
  await page.keyboard.press('ArrowUp');
  await holds(page, third);
  // A named scene from the index is a step in the history; Back undoes it.
  await page.evaluate((id) => (location.hash = id), fourth);
  await holds(page, fourth);
  await page.goBack();
  await holds(page, third);
  await page.goForward();
  await holds(page, fourth);
});
