import type { Page } from '@playwright/test';

/** Every public route, including the ticketing flow and the 404. */
export const ROUTES = [
  '/',
  '/oddfest',
  '/oddfest-2026',
  '/oddference',
  '/oddspace',
  '/oddspace/event-info-pack',
  '/oddspace/code-of-conduct',
  '/tickets/terms',
  '/invoicing',
  '/work-with-odd',
  '/oddagency',
  '/about',
  '/media',
  '/contact',
  '/brand-book',
  '/impact-report-2026',
  '/oddtheatre',
  '/school-of-odd',
  '/school-of-odd/companies',
  '/school-of-odd/welcome',
];

/** The phone/tablet widths this pass treats as first-class. */
export const MOBILE_WIDTHS = [320, 360, 375, 390, 393, 412, 430, 768, 820];

/**
 * Suppresses the two timed interruptions so they can't cover the thing under
 * test. Both are exercised on purpose by their own specs instead.
 */
export async function suppressInterruptions(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    // Matches src/scripts/analytics.ts's CONSENT_KEY / 'denied' value.
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
}

/**
 * Scrolls to the true end of the page at a realistic flick pace.
 *
 * Deliberately not the slow 150px/120ms crawl tests/visual/pages.spec.ts
 * uses: the point here is to behave like a real reader, so that anything
 * which only reveals under an unrealistically gentle scroll fails.
 *
 * The repeat-until-converged loop matters and is not defensive padding —
 * lazily-loaded images and the ODDspace calendar iframe keep growing the
 * document while this runs, so a single pass sized from an up-front
 * scrollHeight stops well short of the real end and reports sections that
 * were simply never visited as if they were broken.
 */
export async function scrollToEnd(page: Page) {
  await page.evaluate(async () => {
    const step = Math.round(window.innerHeight * 0.9);
    // A page's end is its footer: past it the next page opens (roll.ts), and
    // that is another page's reading.
    const last = () => {
      const all = document.documentElement.scrollHeight - window.innerHeight;
      const on = document.querySelector('[data-roll-end]')?.getBoundingClientRect();
      return on?.height
        ? Math.min(all, Math.round(on.top + window.scrollY - window.innerHeight))
        : all;
    };
    for (let pass = 0; pass < 6; pass++) {
      let y = window.scrollY;
      let guard = 0;
      while (guard++ < 500) {
        const max = last();
        if (y >= max) break;
        y = Math.min(y + step, max);
        window.scrollTo(0, y);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        await new Promise((r) => setTimeout(r, 50));
      }
      await new Promise((r) => setTimeout(r, 400));
      const max = last();
      if (window.scrollY >= max - 2) break;
      // A page that goes round (roll.ts) is back at its top once its end has
      // been reached: all of it has been walked, and not to be walked again.
      if (y >= max && window.scrollY < window.innerHeight) break;
    }
    await new Promise((r) => setTimeout(r, 500));
  });
}

export interface HiddenElement {
  cls: string;
  height: number;
  opacity: string;
}

/**
 * Elements whose transparency is the mechanism, not a fault — each one's
 * words or picture are on screen via something else. Kept as an explicit,
 * reasoned list rather than loosening the check, so a genuinely-hidden
 * section can never slip through as "probably one of those".
 */
const INVISIBLE_BY_DESIGN = [
  // WarpingText replaces the real heading with an SVG rendering of the same
  // words layered directly over it; the heading itself stays in the DOM as
  // the accessible/selectable copy and is faded out. The measuring node and
  // the displacement-map canvas are its off-screen working surfaces.
  '.warping-fallback--hidden',
  '.warping-measure',
  '.warping-canvas',
  // SpaceHero's mobile crossfade: cells 5-8 are the second photograph in
  // each of the four slots and spend most of their cycle at opacity 0 by
  // definition. Their slot always has a visible photo in it.
  '.space-hero-cell.cell-5',
  '.space-hero-cell.cell-6',
  '.space-hero-cell.cell-7',
  '.space-hero-cell.cell-8',
  // The video layer before playback is confirmed — the poster is what is on
  // screen (see src/scripts/autoplay-video.ts).
  '[data-video-stage] video',
  // The hand-drawn cursor (src/components/media/Cursor.astro): seven of its
  // eight stacked material frames and its ember are transparent by
  // definition, and the whole thing is a decoration that only exists once a
  // mouse or pen moves — never on the touch devices this suite emulates.
  '.cursor *',
  // School of ODD: the 3D mark is drawn on a canvas over the hero and stands in
  // for the h1, which stays in the DOM as the accessible name and is faded out.
  // A mark that cannot start sets data-mark-state="fallback": the h1 shows
  // again and this entry stops matching, so that failure is still caught. The
  // closing scene's lines are scrubbed in and out by scroll position, one on
  // screen at a time by design.
  'html.sod-js .sod:not([data-mark-state=fallback]) .sod-title',
  'html.sod-js .sod-beat',
  // School of ODD loops: reaching the end starts the page again at the top.
  // This check lands on one of two frames, depending on how fast the machine
  // gets there. Still on the last frame: the buttons and the foot have cleared
  // for the walk through the door. Already back at the top: the hero copy
  // fades in during the first second of the landing, and the brief's words
  // are lit by scrolling into them. The arriving class comes off when the
  // landing ends, so copy that stayed hidden after it is still caught.
  // reveal.spec.ts proves each of these excuses: lit when its turn comes.
  'html.sod-js .sod-space-top',
  'html.sod-js .sod-space-foot',
  'html.sod-arriving .sod-hero-in',
  'html.sod-js .sod-brief .sod-w',
  // A page's picture stack (RollStack.astro): every picture's words stand in
  // the same place, and roll.ts lights the ones whose picture is up, by scroll
  // position. A stack that has been scrolled past has let all of them go.
  // Without that script, or with Reduce Motion, the class is absent and each
  // picture simply has its own words under it.
  // reveal.spec.ts proves the excuse: each is lit when its picture is up.
  'html.roll-js .roll-cap',
  // The homepage stage (ScrollStage.astro). Its film layer before the film
  // plays: the still under it is what is on screen, as with
  // [data-video-stage] above. The light that passes over a change of scene is
  // a decoration with nothing in it.
  '.stage .stage-video',
  '.stage .stage-light',
  // One wash of colour for each world, crossfading at the foot of the stage
  // (world.css): only the one for the scene on screen shows, none has content.
  '.stage-world[aria-hidden] > i',
  // RollWindow: two flat grounds with nothing in them. One lightens the
  // photograph while it is seen through the words, the other opens the sheet
  // over it, so each is clear at one end of the scroll. The line itself and
  // the photograph never change opacity and are still checked.
  '.roll-window .lift[aria-hidden]',
  '.roll-window .open[aria-hidden]',
  // WhyOdd: the dark the photograph comes out of. A flat ground, nothing in it.
  '.why-dark',
];

/**
 * Elements that are laid out and take real space but are painted at opacity
 * 0 — i.e. content a visitor cannot see. Anything inside a `display: none`
 * ancestor is excluded: it isn't rendered at all, so it is hidden by design
 * (BuiltAround's outer grid columns are hidden below 1024px), not invisible
 * content.
 */
export async function invisibleContent(page: Page): Promise<HiddenElement[]> {
  return page.evaluate((allow: string[]) => {
    return [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => {
        if (!el.getClientRects().length) return false;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden') return false;
        if (parseFloat(cs.opacity) > 0.01) return false;
        const r = el.getBoundingClientRect();
        if (r.height <= 24 || r.width <= 24) return false;
        return !allow.some((sel) => el.matches(sel));
      })
      .map((el) => ({
        cls: `${el.tagName.toLowerCase()}.${el.getAttribute('class') || ''}`.slice(0, 90),
        height: Math.round(el.getBoundingClientRect().height),
        opacity: getComputedStyle(el).opacity,
      }));
  }, INVISIBLE_BY_DESIGN);
}
