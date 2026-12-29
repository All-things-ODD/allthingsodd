import { expect, type Locator, type Page } from '@playwright/test';
import { page as content } from './content';

/*
  The homepage opens under its hero (StageCover.astro): the ODD mark at the
  centre of one line, over the stage. It stays until it is sent on by a
  scroll, a swipe, a key or its own button, and never ends by itself. While it
  is up the stage under it is inert and the cookie question waits.

  A test that is not about the hero sends it on the way a visitor in a hurry
  does, with a key. Escape, because nothing else on the page listens to it at
  that point: the menu is closed and the cookie box is not up yet. Pressed
  again until it is heard: the page's scripts may not be listening yet at the
  first one, and the mark takes a few seconds to open once they are.
*/
export async function pastTheHero(page: Page) {
  const html = page.locator('html');
  await expect(async () => {
    if (/\bstage-covered\b/.test((await html.getAttribute('class')) ?? ''))
      await page.keyboard.press('Escape');
    await expect(html).not.toHaveClass(/stage-covered/, { timeout: 6_000 });
  }).toPass({ timeout: 30_000 });
}

/** Opens the homepage and lets its hero go. */
export async function openHome(page: Page) {
  await page.goto('/');
  await pastTheHero(page);
}

/**
 * The homepage's scenes and the page each one is about, in the order the
 * content gives them (index.json, `stage.order`): an editor who puts another
 * initiative first changes no test.
 */
const PAGES: Record<string, string> = {
  oddfest: '/oddfest/',
  oddference: '/oddference/',
  'school-of-odd': '/school-of-odd/',
  oddspace: '/oddspace/',
  'work-with-odd': '/work-with-odd/',
  odd: '/about/',
};
const ORDER: string[] = content('index').stage.order;
export const SCENES: (readonly [string, string])[] = [
  ...ORDER.filter((id) => id in PAGES),
  ...Object.keys(PAGES).filter((id) => !ORDER.includes(id)),
].map((id) => [id, PAGES[id]] as const);

/**
 * Resolves once the element has stood still for a moment, and nothing it is in
 * is still on its way: a slow machine draws no frame for a while in the middle
 * of a move, and that looked like standing (Firefox on CI, 2026-12-25: the
 * hero's words settling after the cookie question).
 */
export async function stands(el: Locator) {
  await el.evaluate(async (node) => {
    // A frame first: a change of class starts its transition in the next one.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const moves = document.getAnimations().filter((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target;
      const end = a.effect?.getComputedTiming().endTime;
      return target?.contains(node) && typeof end === 'number' && end < 10_000;
    });
    await Promise.all(moves.map((a) => a.finished.catch(() => undefined)));
  });
  let before = '';
  await expect(async () => {
    const now = JSON.stringify(await el.boundingBox());
    const still = now === before;
    before = now;
    expect(still).toBe(true);
  }).toPass({ intervals: [120], timeout: 15_000 });
}

/**
 * Presses a link once it stands still. Playwright's own click waits for that
 * too, but each time it has to try again it first scrolls the link to
 * another edge of the screen. On the stage a scroll is a change of scene:
 * the press then lands on a stage that is on its way somewhere else (CI,
 * 2026-12-24: the School's link was pressed and its page never opened). On a
 * scene's page the hero stays where it is while the page rolls over it, so
 * the scroll leaves its buttons under the words, out of reach (CI's Firefox,
 * the same day: the hero's button was still coming in when it was pressed).
 *
 * So the press is made where the link stands, as a hand makes it, and
 * Playwright's click is not asked at all: a hero's words come in one after
 * the other, and a link that had stood still for a moment moved again under
 * the click, which then scrolled (Firefox on CI, seven tests in one run).
 * A link further down the page is brought up first, once.
 */
export async function pressStill(link: Locator) {
  // At once: the site scrolls smoothly, WebKit reports the end of a long
  // scroll before it is there, and a press on the way stops it and misses.
  // Not a link in a scene of the homepage's stage, though. Its words are
  // still on their way in when the scene is first there, so the link can be
  // below the screen for a moment, and bringing it into view then scrolled the
  // stage itself on towards the next scene: the press opened the neighbour's
  // page (WebKit on CI, three times on 2026-12-29). A scene is always whole on
  // the screen once it stands, which is what is waited for below.
  await link.evaluate((el) => {
    if (el.closest('[data-cap]')) return;
    const { top, bottom } = el.getBoundingClientRect();
    if (top < 0 || bottom > innerHeight)
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await stands(link);
  const box = (await link.boundingBox())!;
  await link.page().mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * A page with the site's top navigation and its footer. The homepage has
 * neither: it is the stage, with the menu as its only navigation.
 */
export const PLAIN_PAGE = '/invoicing';

/**
 * Why a test of the old homepage is parked. The homepage used to be a column
 * of sections (the mosaic hero, the proof figures, the films, the ways to take
 * part). On this branch it is the stage, and those sections are on no page
 * until somebody decides where each of them goes. Their components and their
 * tests are kept for that day.
 */
export const OLD_HOME =
  'concept/scroll-home: this section of the old homepage is on no page while the homepage is the stage';

/**
 * Waits until the open menu's windows stand in their places. They take most
 * of a second to get there, and a press on the way goes to the window whose
 * place it is pressed in, not to the one passing (worlds.ts); a test that
 * presses a moving window's name would be testing that by accident.
 */
export async function menuSettled(page: Page) {
  const overlay = page.locator('#menuOverlay');
  await expect(overlay).toHaveClass(/is-set/);
  await expect
    .poll(() =>
      overlay.evaluate((el) => {
        const h = el.getBoundingClientRect().height;
        return [...el.querySelectorAll<HTMLElement>('.world')].every(
          (w) =>
            Math.abs(
              w.getBoundingClientRect().top - (Number(w.style.getPropertyValue('--at')) / 100) * h,
            ) < 1,
        );
      }),
    )
    .toBe(true);
}

/** Opens the menu and waits until its windows stand in their places. */
export async function openMenu(page: Page) {
  await page.locator('#menuToggle').click();
  await menuSettled(page);
}

/**
 * A world in the open menu, by the page it leads to: its name, which is what a
 * visitor presses. Each world's link is a whole screen laid under the next
 * one's (MobileMenu.astro), so the middle of its box belongs to another world;
 * its name stands in the part of it that shows.
 */
export const worldName = (page: Page, href: string): Locator =>
  page.locator(`#menuOverlay a.world[href="${href}"] .world-name`);

/**
 * The open menu's names, and the lines over them, that lie partly under
 * another window. On a low screen the windows used to be given less than
 * their words need, and the next one covered them (2026-12-24).
 */
export async function menuUnder(page: Page) {
  return page.locator('#menuOverlay').evaluate((overlay) =>
    [...overlay.querySelectorAll<HTMLElement>('a.world .world-name, a.world .eyebrow')]
      .filter((el) => el.getClientRects().length)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const own = el.closest('.world')!;
        return [
          [r.left + 2, r.top + 2],
          [r.right - 2, r.top + 2],
          [r.left + 2, r.bottom - 2],
          [r.right - 2, r.bottom - 2],
        ].some(([x, y]) => !own.contains(document.elementFromPoint(x, y)));
      })
      .map((el) => `${el.textContent?.trim()} (${el.className.split(' ')[0]})`),
  );
}

/** Everything in the open menu that can be pressed and lies outside the screen. */
export async function menuOutside(page: Page) {
  return page.locator('#menuOverlay').evaluate((overlay) => {
    const all = [
      ...overlay.querySelectorAll<HTMLElement>(
        '.world-name, .menu-topbar a, button, .world--rest a',
      ),
    ];
    return all
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(
        ({ r }) =>
          r.width < 1 ||
          r.top < -1 ||
          r.left < -1 ||
          r.bottom > innerHeight + 1 ||
          r.right > innerWidth + 1,
      )
      .map(
        ({ el, r }) =>
          `${el.textContent?.trim() || el.getAttribute('aria-label')} at ${Math.round(r.top)}-${Math.round(r.bottom)} of ${innerHeight}`,
      );
  });
}
