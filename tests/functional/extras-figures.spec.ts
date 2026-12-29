import { test, expect } from '../base';
import { withExtras } from '../extras';

// The figures fall into place (src/scripts/figures-drop.ts). They are facts:
// what each one says is the same in every frame, from before it is seen.
const FIGURES = '.proof-value';

test('About’s figures fall once, say the same all the way, and move nothing', async ({ page }) => {
  await withExtras(page, '/about/');
  const result = await page.evaluate(async (sel) => {
    const els = [...document.querySelectorAll<HTMLElement>(sel)];
    const grid = els[0].closest('.proof-grid')!.parentElement!;
    let shift = 0;
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => (shift += (e as unknown as { value: number }).value)),
    ).observe({ type: 'layout-shift' });
    const said = els.map((el) => new Set([el.textContent]));
    const high = els.map(() => 0);
    const size = [grid.offsetHeight];
    scrollTo({
      top: scrollY + els[0].getBoundingClientRect().top - innerHeight / 2,
      behavior: 'instant',
    });
    const until = performance.now() + 2500;
    while (performance.now() < until) {
      els.forEach((el, i) => {
        said[i].add(el.textContent);
        high[i] = Math.min(high[i], new DOMMatrix(getComputedStyle(el).transform).f);
      });
      size.push(grid.offsetHeight);
      await new Promise((r) => setTimeout(r, 12));
    }
    return {
      said: said.map((s) => s.size),
      high,
      sizes: new Set(size).size,
      shift,
      end: els.map((el) => [getComputedStyle(el).transform, getComputedStyle(el).opacity]),
      left: els.flatMap((el) => el.getAnimations()).length,
    };
  }, FIGURES);
  expect(result.said).toEqual(result.said.map(() => 1));
  for (const y of result.high) expect(y).toBeLessThan(-3);
  expect(result.sizes).toBe(1);
  expect(result.shift).toBeLessThan(0.01);
  expect(result.end).toEqual(result.end.map(() => ['none', '1']));
  expect(result.left).toBe(0);
});

test('Reduce Motion after the fact: a figure still waiting to fall is simply there', async ({
  page,
}) => {
  await withExtras(page, '/about/');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() =>
      page
        .locator(FIGURES)
        .evaluateAll((els) =>
          els.map((el) => getComputedStyle(el).opacity + el.getAnimations().length),
        ),
    )
    .toEqual(['10', '10', '10', '10']);
});

test('the homepage’s closing figures never show another number', async ({ page }) => {
  await withExtras(page, '/');
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('#stage-odd .stage-figures strong')];
    const said = new Set<string>();
    Object.assign(window, { said });
    const look = () => {
      said.add(els.map((e) => e.textContent).join(' '));
      setTimeout(look, 10);
    };
    look();
  });
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveClass(/stage-covered/, { timeout: 5000 });
  }).toPass();
  await page.locator('.stage-index button').last().click();
  await expect(page).toHaveURL(/#odd$/);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { said: Set<string> }).said.size)).toBe(1);
});
