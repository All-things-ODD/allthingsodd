import { test, expect } from '../base';
import { SCENES, stands } from '../home';

/*
  Every scene fits its screen, and nothing in it stands on anything else
  (2026-12-29).

  The closing scene holds the most, and on a low screen its mark went up under
  the controls in the top corners: over the count at 320x568, behind the pause
  button at 375x561, 33px off the top at 1366x560. It is laid out by the height
  it has now (ScrollStage.astro, "the closing scene, laid out by the room it
  has"). This is the check that it stays so, for every scene: its parts are on
  the screen, apart from each other, and apart from the fixed controls (pause,
  sound, the count, Menu, the index). Boxes are compared, not screenshots.
*/
const VIEWS = [
  [320, 568],
  [360, 640],
  [375, 561],
  [375, 667],
  [390, 844],
  [412, 915],
  [844, 390],
  [768, 1024],
  [1280, 620],
  [1366, 560],
  [1366, 768],
  [1440, 900],
  [1512, 823],
  [1920, 1080],
] as const;

for (const [w, h] of VIEWS) {
  test.describe(`${w}x${h}`, () => {
    // A phone or a tablet is touched: the stage is the one a finger flicks.
    test.use({ viewport: { width: w, height: h }, hasTouch: w < 900 });

    test('every scene is whole on the screen and clear of the controls', async ({ page }) => {
      test.setTimeout(120_000);
      await page.addInitScript(() => {
        localStorage.setItem('oddNewsletterPopupSeen', '1');
        localStorage.setItem('odd_analytics_consent_v1', 'denied');
      });
      for (const [id] of SCENES) {
        await page.goto(`/?fit=${id}#${id}`);
        const cap = page.locator(`#stage-${id}:not([inert])`);
        await expect(cap).toHaveCount(1);
        await page.evaluate(() => document.fonts.ready);
        await expect(cap.locator('[data-stage-logo]')).toHaveCSS('opacity', '1');
        await stands(cap.locator('.stage-cta'));
        const wrong = () =>
          cap.evaluate((el) => {
            const shown = (e: Element | null): e is HTMLElement => {
              if (!e || !e.getClientRects().length) return false;
              const css = getComputedStyle(e);
              const r = e.getBoundingClientRect();
              // Read out but not drawn (a 1px clipped box) is not on the screen.
              return css.visibility !== 'hidden' && r.width > 2 && r.height > 2;
            };
            const box = (e: Element) => e.getBoundingClientRect();
            const name = (e: Element) => (e.getAttribute('class') ?? e.tagName).split(' ')[0];
            const parts = [
              '[data-stage-logo]',
              '.stage-statement',
              '.stage-eyebrow',
              '.stage-figures',
              '.stage-cta',
              '.stage-also',
              '.stage-ways',
            ]
              .flatMap((sel) => [...el.querySelectorAll(sel)])
              .filter(shown);
            const fixed = (
              [
                ['the pause button', '[data-stage-still]'],
                ['the sound button', '[data-stage-sound]:not([data-stage-still])'],
                ['the count', '[data-count]'],
                ['Menu', '#menuToggle'],
                ['the index', '.stage-index'],
              ] as const
            )
              .map(([what, sel]) => [what, document.querySelector(sel)] as const)
              .filter((pair): pair is readonly [(typeof pair)[0], HTMLElement] => shown(pair[1]));
            const meet = (a: DOMRect, b: DOMRect) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
            const out: string[] = [];
            for (const part of parts) {
              const r = box(part);
              if (
                r.top < -1 ||
                r.left < -1 ||
                r.bottom > innerHeight + 1 ||
                r.right > innerWidth + 1
              )
                out.push(
                  `${name(part)} leaves the screen (${Math.round(r.top)} to ${Math.round(r.bottom)})`,
                );
              for (const [what, control] of fixed)
                if (meet(r, box(control)))
                  out.push(
                    `${name(part)} stands on ${what}; the scene: ${parts
                      .map(
                        (p) => `${name(p)} ${Math.round(box(p).top)}-${Math.round(box(p).bottom)}`,
                      )
                      .join(', ')}`,
                  );
            }
            parts.forEach((a, i) =>
              parts.slice(i + 1).forEach((b) => {
                if (!a.contains(b) && !b.contains(a) && meet(box(a), box(b)))
                  out.push(`${name(a)} stands on ${name(b)}`);
              }),
            );
            return out;
          });
        // Asked until it holds: a scene that has only just come to a stop is
        // measured again. Parts that really stand on each other go on doing so.
        await expect.poll(wrong, { message: `/#${id} at ${w}x${h}`, timeout: 6_000 }).toEqual([]);
      }
    });
  });
}
