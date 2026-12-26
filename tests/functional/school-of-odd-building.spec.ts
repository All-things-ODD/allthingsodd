import type { Page } from '@playwright/test';
import { test, expect } from '../base';
import { suppressInterruptions } from '../mobile/helpers';

// What the 3D building may cost: nothing while nobody sees it, its memory back
// when the page is left, and the still again on a machine that cannot keep up.

/** Opens the page with these knobs (tuning.css) and goes to the building once it is drawn. */
async function atBuilding(page: Page, tune = '') {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await suppressInterruptions(page);
  await page.addInitScript(() => {
    const w = window as unknown as { drawn: number; cards: WebGL2RenderingContext[] };
    w.drawn = 0;
    w.cards = [];
    const own = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: never[]) {
      const card = (own as (...b: never[]) => unknown).apply(this, a);
      if (card instanceof WebGL2RenderingContext && this.isConnected && !w.cards.includes(card))
        w.cards.push(card);
      return card;
    } as typeof own;
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...a) {
      if ((this.canvas as HTMLCanvasElement).closest?.('.sod-scene')) w.drawn++;
      draw.apply(this, a);
    };
  });
  await page.goto(`/school-of-odd/${tune && `?tune=${tune}`}`);
  const draws = await page.evaluate(
    () =>
      !!document
        .createElement('canvas')
        .getContext('webgl2', { failIfMajorPerformanceCaveat: true }),
  );
  test.skip(!draws, 'this browser has no WebGL here: the photograph stands');
  await page.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-sod-scene]')!;
    window.scrollTo(0, scene.offsetTop + (scene.offsetHeight - window.innerHeight) * 0.3);
  });
}
const scene = (page: Page) => page.locator('[data-sod-scene]');
const drawn = (page: Page) => page.evaluate(() => (window as unknown as { drawn: number }).drawn);

test('a machine that cannot keep up gets the still back, and its memory', async ({ page }) => {
  // Every pace is too slow for these two.
  await atBuilding(page, 'sod-late:0,sod-give-up:1');
  await expect(scene(page)).toHaveAttribute('data-scene-state', 'ready', { timeout: 60_000 });
  await expect(scene(page)).toHaveAttribute('data-scene-state', 'poster', { timeout: 30_000 });
  const canvas = page.locator('.sod-scene canvas');
  await expect(canvas).toHaveCSS('visibility', 'hidden');
  await expect(page.locator('.sod-scene img')).toBeVisible();
  await expect
    .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')?.isContextLost()))
    .toBe(true);
  const was = await drawn(page);
  await page.waitForTimeout(500);
  expect(await drawn(page)).toBe(was);
});

test('the building is not drawn out of sight, and both pictures are let go of on leaving', async ({
  page,
}) => {
  await atBuilding(page, 'sod-give-up:0');
  await expect(scene(page)).toHaveAttribute('data-scene-state', 'ready', { timeout: 60_000 });
  const first = await drawn(page);
  await expect.poll(() => drawn(page)).toBeGreaterThan(first);
  await page.evaluate(() => window.scrollTo(0, 0));
  // It ends, and stays ended: the observer's word takes a slow machine a few frames.
  await expect
    .poll(
      async () => {
        const was = await drawn(page);
        await page.waitForTimeout(1000);
        return (await drawn(page)) - was;
      },
      { timeout: 10_000 },
    )
    .toBe(0);
  const was = await drawn(page);
  await page.waitForTimeout(1500);
  expect(await drawn(page)).toBe(was);

  await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = '/about/';
    document.querySelector('main')?.append(a);
    a.click();
  });
  await expect(scene(page)).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { cards: WebGL2RenderingContext[] }).cards.map((c) =>
          c.isContextLost(),
        ),
      ),
    )
    .toEqual([true, true]);
});

test('left far behind, the building gives back its photographs, and has them again on return', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { held: Set<unknown> };
    w.held = new Set();
    // Told apart by their size: a photograph has two thousand points a side.
    let bound: unknown;
    const bind = WebGL2RenderingContext.prototype.bindTexture;
    WebGL2RenderingContext.prototype.bindTexture = function (kind, one) {
      bound = one;
      bind.call(this, kind, one);
    };
    const place = WebGL2RenderingContext.prototype.texStorage2D;
    WebGL2RenderingContext.prototype.texStorage2D = function (...a) {
      if (a[3] >= 2048) w.held.add(bound);
      place.apply(this, a);
    };
    const drop = WebGL2RenderingContext.prototype.deleteTexture;
    WebGL2RenderingContext.prototype.deleteTexture = function (one) {
      w.held.delete(one);
      drop.call(this, one);
    };
  });
  const held = () => page.evaluate(() => (window as unknown as { held: Set<unknown> }).held.size);
  await atBuilding(page, 'sod-give-up:0,sod-keep:500ms');
  await expect(scene(page)).toHaveAttribute('data-scene-state', 'ready', { timeout: 60_000 });
  const all = await held();
  expect(all).toBeGreaterThan(0);

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(held, { timeout: 15_000 }).toBe(0);

  await page.evaluate(() => {
    const s = document.querySelector<HTMLElement>('[data-sod-scene]')!;
    window.scrollTo(0, s.offsetTop + (s.offsetHeight - window.innerHeight) * 0.3);
  });
  await expect(scene(page)).toHaveAttribute('data-scene-state', 'ready', { timeout: 60_000 });
  expect(await held()).toBe(all);
  const was = await drawn(page);
  await expect.poll(() => drawn(page)).toBeGreaterThan(was);
});
