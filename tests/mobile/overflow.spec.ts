import { test, expect } from '@playwright/test';
import { SCENES, menuOutside, menuUnder, openMenu, stands } from '../home';
import { MOBILE_WIDTHS, ROUTES, suppressInterruptions } from './helpers';

/*
  Horizontal-overflow regression, per route and per mobile width.

  Two assertions, deliberately, because either alone is misleading:

  1. The document must not scroll horizontally.
  2. No element may escape the viewport box.

  (2) exists because `body { overflow-x: hidden }` has been in global.css for
  a long time, and it makes (1) pass whether or not the layout is actually
  correct — an element 200px past the right edge is simply clipped, silently.
  A failure here names the offending element, its box and the viewport, so
  the geometry can be fixed at the source instead of hidden again.

  Elements genuinely contained by an ancestor that clips them (the full-bleed
  marquees, the mosaic) are excluded: their overhang is intentional, bounded,
  and adds nothing to the document's scroll width.
*/

const scanForEscapes = () => {
  const vw = document.documentElement.clientWidth;
  const out: string[] = [];
  const seen = new Set<string>();
  document.querySelectorAll<HTMLElement>('body *').forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    if (!el.getClientRects().length) return;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const overRight = r.right - vw;
    const overLeft = -r.left;
    if (overRight <= 1 && overLeft <= 1) return;

    // Contained by an ancestor that clips horizontally and is itself inside
    // the viewport → intentional, bounded full-bleed, not a defect.
    let p = el.parentElement;
    while (p && p !== document.documentElement) {
      const pcs = getComputedStyle(p);
      if (pcs.overflowX === 'hidden' || pcs.overflowX === 'clip' || pcs.overflowX === 'auto') {
        const pr = p.getBoundingClientRect();
        if (pr.right <= vw + 1 && pr.left >= -1) return;
      }
      p = p.parentElement;
    }

    const key = `${el.tagName}.${el.getAttribute('class') || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(
      `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') || ''}"> ` +
        `[${cs.position}] left=${Math.round(r.left)} right=${Math.round(r.right)} ` +
        `width=${Math.round(r.width)} viewport=${vw}`,
    );
  });
  return out;
};

for (const width of MOBILE_WIDTHS) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height: 844 } });

    for (const route of ROUTES) {
      test(`${route} — no horizontal overflow`, async ({ page }) => {
        await suppressInterruptions(page);
        await page.goto(route);
        await page.waitForLoadState('load');
        // Geometry must not be measured while the page is still in fallback
        // fonts. Every width here is text-driven, and the fallback metrics
        // are wider than the real faces — enough to report overflow that
        // does not exist once the webfonts land. On a developer machine the
        // 1200ms settle below hides that; on a loaded CI runner it does not,
        // which is exactly how this suite first failed (chromium measured
        // 375px and webkit 333px at the same 320px viewport — two different
        // fallback stacks, neither of them the real design). Same reason
        // tests/visual/pages.spec.ts awaits this before every screenshot.
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1200);

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          scrollWidth,
          `document scrolls horizontally at ${width}px on ${route}: ${scrollWidth} > ${clientWidth}`,
        ).toBeLessThanOrEqual(clientWidth + 1);

        const escapes = await page.evaluate(scanForEscapes);
        expect(
          escapes,
          `elements escaping the viewport at ${width}px on ${route}:\n${escapes.join('\n')}`,
        ).toEqual([]);
      });
    }
  });
}

test.describe('landscape and short viewports', () => {
  for (const [w, h] of [
    [667, 375],
    [844, 390],
    [932, 430],
  ] as const) {
    test(`${w}x${h} — heroes fit the screen and no overflow`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await suppressInterruptions(page);
      for (const route of ['/oddfest', '/oddference', '/oddspace']) {
        await page.goto(route);
        await page.waitForLoadState('load');
        // Same reason as above: a hero's height is driven by the headline's
        // wrapped line count, so measuring in fallback fonts can report a
        // hero taller than the viewport purely because the text wrapped one
        // line further than it will for a real visitor.
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(800);

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth, `${route} overflows at ${w}x${h}`).toBeLessThanOrEqual(clientWidth + 1);

        // The hero's own CTA/heading stack has to be reachable without
        // scrolling a full-bleed hero — the fixed portrait min-height used to
        // force these heroes past the height of a landscape screen entirely.
        const heroHeight = await page
          .locator('header.oddfest-hero, header.space-hero')
          .first()
          .evaluate((el) => el.getBoundingClientRect().height);
        expect(
          heroHeight,
          `${route} hero is ${Math.round(heroHeight)}px tall on a ${h}px viewport — taller than the screen`,
        ).toBeLessThanOrEqual(h + 1);
      }
    });
  }
});

/*
  The homepage is the stage, with the menu as its only navigation, and both
  are laid out for the screen's height as well as its width. On a 320px phone
  and on a phone held on its side the words of a scene used to run off the top
  of the screen and under the hint, and the menu's windows covered each
  other's names (2026-12-24, a sweep of eleven screen sizes).
*/
test.describe('the homepage on a small or a low screen', () => {
  for (const [w, h] of [
    [320, 568],
    [360, 640],
    [844, 390],
  ] as const) {
    test(`${w}x${h}: every scene's words and the whole menu are on the screen`, async ({
      page,
    }) => {
      // Six scenes, each loaded afresh with its menu opened: more than the
      // usual half minute on CI's WebKit, where it ran out on the fourth.
      test.setTimeout(90_000);
      await page.setViewportSize({ width: w, height: h });
      await suppressInterruptions(page);
      for (const [id] of SCENES) {
        // Loaded at the scene, not brought to it from the one before: a
        // change of the hash alone is a change of scene, with its own motion.
        // The query is nothing to the page and makes the address a new one.
        await page.goto(`/?at=${id}#${id}`);
        const cap = page.locator(`#stage-${id}:not([inert])`);
        await expect(cap).toHaveCount(1);
        await page.evaluate(() => document.fonts.ready);
        // The words come in over a moment, the button last.
        await expect(cap.locator('[data-stage-logo]')).toHaveCSS('opacity', '1');
        await stands(cap.locator('.stage-cta'));
        const wrong = await cap.evaluate((el) => {
          // The hint shows itself once, some seconds in: here it is simply on.
          const hint = document.querySelector<HTMLElement>('[data-stage-hint]');
          hint?.classList.add('is-on');
          const shown = (e: Element | null): e is HTMLElement =>
            !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
          const box = (e: Element) => e.getBoundingClientRect();
          const out: string[] = [];
          const words = ['[data-stage-logo]', '.stage-statement', '.stage-cta']
            .map((sel) => el.querySelector(sel))
            .filter(shown);
          for (const part of words) {
            const r = box(part);
            if (r.top < -1 || r.left < -1 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1)
              out.push(`${part.className} leaves the screen at ${Math.round(r.top)}`);
          }
          const menu = document.querySelector('#menuToggle');
          const edges = [menu, hint].filter(shown);
          const meet = (a: DOMRect, b: DOMRect) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
          // The name is the first thing in a scene: nothing at the top stands on it.
          for (const edge of edges)
            if (words[0] && meet(box(words[0]), box(edge)))
              out.push(`the name stands under ${edge.id || edge.className}`);
          if (shown(hint) && shown(menu) && meet(box(hint), box(menu)))
            out.push('the hint runs into Menu');
          // A finger needs 44px both ways.
          const small = [menu, ...document.querySelectorAll('.stage-index button')]
            .filter(shown)
            .filter((e) => box(e).width > 2 && (box(e).width < 43.5 || box(e).height < 43.5))
            .map(
              (e) =>
                `${e.id || e.className} is ${Math.round(box(e).width)}x${Math.round(box(e).height)}`,
            );
          return [...out, ...small];
        });
        expect(wrong, `/#${id} at ${w}x${h}`).toEqual([]);
      }
      await openMenu(page);
      expect(await menuOutside(page), `the menu at ${w}x${h}`).toEqual([]);
      expect(await menuUnder(page), `the menu at ${w}x${h}`).toEqual([]);
    });
  }
});
