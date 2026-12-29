// `test` comes from ../base, not from '@playwright/test': the consent test
// at the bottom of this file taps "Accept all", which loads the real gtag.js
// and wrote real page views into the live GA4 property on every run, on both
// mobile projects. See tests/base.ts.
import { test, expect } from '../base';
import type { Page } from '@playwright/test';
import {
  PLAIN_PAGE,
  SCENES,
  menuOutside,
  menuSettled,
  openHome,
  pastTheHero,
  stands,
  worldName,
} from '../home';
import { suppressInterruptions } from './helpers';

/*
  Touch interaction, navigation and the two interruptions, on a real phone
  viewport with motion enabled. The existing functional suite covers these on
  desktop engines at desktop widths; none of it runs where the mobile menu is
  the only navigation and a finger is the only pointer.

  concept/scroll-home: the homepage opens under its hero and is a stage of
  scenes after it. The menu is tested from both: over the hero, where a first
  visit starts, and on the stage.
*/

test.describe('mobile navigation', () => {
  test.beforeEach(async ({ page }) => {
    await suppressInterruptions(page);
    await page.goto('/');
    await page.waitForLoadState('load');
  });

  test('menu opens, navigates, and closes', async ({ page }) => {
    const toggle = page.locator('#menuToggle');
    const overlay = page.locator('#menuOverlay');

    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.tap();
    await expect(overlay).toHaveClass(/is-open/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // Body scroll is locked while the overlay owns the screen.
    await expect(page.locator('body')).toHaveClass(/menu-open/);

    // Every link is reachable without the overlay itself scrolling — the
    // whole menu is meant to fit one screen at phone heights. Its windows are
    // laid over each other and slid into place, so the overlay's own
    // scrollHeight says nothing: what counts is where each thing that can be
    // pressed stands once they have landed.
    await menuSettled(page);
    expect(
      await menuOutside(page),
      'everything in the mobile menu should stand inside the screen',
    ).toEqual([]);

    await page.locator('#menuClose').tap();
    await expect(overlay).not.toHaveClass(/is-open/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('body')).not.toHaveClass(/menu-open/);
  });

  test('Escape closes the menu and returns focus to the trigger', async ({ page }) => {
    await page.locator('#menuToggle').tap();
    await expect(page.locator('#menuOverlay')).toHaveClass(/is-open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#menuOverlay')).not.toHaveClass(/is-open/);
    await expect(page.locator('#menuToggle')).toBeFocused();
  });

  test('tapping a menu link navigates and closes the menu', async ({ page }) => {
    await page.locator('#menuToggle').tap();
    await menuSettled(page);
    // Its name, which is what a finger goes for: each world's link is a whole
    // screen laid under the next one's, so the middle of its box is another
    // world's (see worldName).
    await worldName(page, '/oddfest/').tap();
    // Trailing-slash-tolerant: whether a host serves /oddfest or /oddfest/ is
    // the server's choice (astro preview omits it, a plain static server
    // 301s to it), and this test is about the tap navigating — not about
    // which of the two forms the URL settles on.
    await page.waitForURL(/\/oddfest\/?$/);
    await expect(page.locator('#menuOverlay')).not.toHaveClass(/is-open/);
  });

  // 2026-12-23, Aki: a world in the menu opened another world's page. Every
  // one of them, from the stage and from under the hero.
  for (const [id, href] of SCENES.filter(([scene]) => scene !== 'odd')) {
    for (const from of ['the stage', 'under the hero'] as const) {
      test(`from ${from}, the menu's ${id} leads to its own page`, async ({ page }) => {
        if (from === 'the stage') await pastTheHero(page);
        await page.locator('#menuToggle').tap();
        await menuSettled(page);
        await worldName(page, href).tap();
        await page.waitForURL(new RegExp(`${href.replace(/\/$/, '')}/?$`));
      });
    }
  }
});

test.describe('touch targets and card taps', () => {
  test.beforeEach(async ({ page }) => {
    await suppressInterruptions(page);
  });

  test('a scene opens its page on the first tap', async ({ page }) => {
    // No hover-to-reveal-then-tap-to-follow two-step: one tap must go. The
    // homepage's programme cards are its scenes now, each one link.
    await openHome(page);
    const link = page.locator('[data-cap]:not([inert]) a[data-stage-link]');
    await expect(link).toBeVisible();
    const href = await link.getAttribute('href');
    // A scene with no href would make the rest of this test meaningless
    // rather than failing usefully, so assert it first.
    expect(href, 'a scene should be a real link').toBeTruthy();
    await link.tap();
    // Same trailing-slash tolerance as the menu-link test above.
    await page.waitForURL(new RegExp(`${href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?$`));
  });

  // A press is a tap or a hold, never both (stage-hold.ts). A finger that took
  // a third of a second over a scene used to open the window to the next one,
  // and the page that then opened cut it off: something flashed at every
  // unhurried press (2026-12-24, Aki). A test's own tap is over in no time, so
  // these put the finger down and lift it themselves. Plain events, not
  // TouchEvent: WebKit will not construct one from a script (reveal.spec.ts).
  const finger = (page: Page, type: 'touchstart' | 'touchend' | 'click', x: number, y: number) =>
    page.evaluate(
      ([kind, px, py]) => {
        const at = document.elementFromPoint(px, py) as HTMLElement;
        if (kind === 'click') at.click();
        else {
          const e = new Event(kind, { bubbles: true });
          const touches = kind === 'touchend' ? [] : [{ clientX: px, clientY: py }];
          Object.defineProperty(e, 'touches', { value: touches });
          at.dispatchEvent(e);
        }
        return !!at.closest('[data-stage-link]');
      },
      [type, x, y] as const,
    );
  /** The scene a phone's stage stands on, or a skip where the stage is the desktop's. */
  const phoneScene = async (page: Page) => {
    const [id, href] = SCENES[1];
    await page.goto(`/#${id}`);
    await expect(page.locator(`#stage-${id}:not([inert])`)).toHaveCount(1);
    const html = page.locator('html');
    test.skip(
      !(await html.evaluate((el) => el.classList.contains('stage-touch'))),
      'this engine takes the stage the way a desktop does',
    );
    const pill = page.locator(`#stage-${id} .stage-cta`);
    await stands(pill);
    return { html, href, pill };
  };

  test('an unhurried press on a scene’s button opens its page and holds nothing', async ({
    page,
  }) => {
    const { html, href, pill } = await phoneScene(page);
    const box = (await pill.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    expect(await finger(page, 'touchstart', x, y), 'the button is the scene’s link').toBe(true);
    // Well past the time a finger rests to hold the picture (--tune-hold-rest).
    await page.waitForTimeout(700);
    await expect(html).not.toHaveClass(/is-held/);
    await finger(page, 'touchend', x, y);
    await finger(page, 'click', x, y);
    await page.waitForURL(new RegExp(`${href.replace(/\/$/, '')}/?$`));
  });

  test('a finger resting on the picture holds it, and letting go opens no page', async ({
    page,
  }) => {
    const { html } = await phoneScene(page);
    const { width, height } = page.viewportSize()!;
    // The picture, clear of the words, the button and the menu.
    const [x, y] = [width / 2, height * 0.3];
    expect(await finger(page, 'touchstart', x, y), 'the picture is the scene’s link').toBe(true);
    await expect(html).toHaveClass(/is-held/);
    // Let go the moment the hold has begun: a third of a second in, which
    // used to count as a tap as well.
    await finger(page, 'touchend', x, y);
    await finger(page, 'click', x, y);
    await expect(html).not.toHaveClass(/is-held/);
    await page.waitForTimeout(1_500);
    await expect(html).not.toHaveClass(/is-leaving/);
    expect(new URL(page.url()).pathname, 'letting go of a held picture opened a page').toBe('/');
  });

  // A change that is running is not interrupted, and the scene the address
  // asked for meanwhile used to be dropped, with the address written over by
  // the scene that had arrived (2026-12-24).
  test('an address that names a scene while another is arriving brings it next', async ({
    page,
  }) => {
    await page.goto(`/#${SCENES[0][0]}`);
    await expect(page.locator(`#stage-${SCENES[0][0]}:not([inert])`)).toHaveCount(1);
    await page.goto(`/#${SCENES[1][0]}`);
    await page.goto(`/#${SCENES[2][0]}`);
    await expect(page.locator(`#stage-${SCENES[2][0]}:not([inert])`)).toHaveCount(1);
    await expect(page).toHaveURL(new RegExp(`#${SCENES[2][0]}$`));
  });

  // 2026-12-29: the round used to start again by itself after the last scene.
  // It ends there now, on ODD's own scene, which holds the ways on.
  test('the last scene is the end of the stage and holds the ways on', async ({ page }) => {
    const last = SCENES[SCENES.length - 1][0];
    await page.goto(`/#${last}`);
    await expect(page.locator(`#stage-${last}:not([inert])`)).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(1200);
    await expect(page.locator(`#stage-${last}:not([inert])`)).toHaveCount(1);
    const ways = page.locator(`#stage-${last} .stage-ways :is(a, button)`);
    expect(await ways.count()).toBeGreaterThan(2);
    for (const way of await ways.all()) {
      await expect(way).toBeVisible();
      const box = (await way.boundingBox())!;
      expect(box.height, 'a way on is a finger tall').toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
    const again = page.locator('[data-stage-again]');
    await stands(again);
    await again.tap();
    await expect(page.locator(`#stage-${SCENES[0][0]}:not([inert])`)).toHaveCount(1, {
      timeout: 20_000,
    });
  });

  // The count said "02" beside nothing and sat under a thumb. It reads
  // "02/06" and stands beside Menu, where it covers no button.
  test('the scene count says how many there are and covers nothing to press', async ({ page }) => {
    const { html } = await phoneScene(page);
    void html;
    const count = page.locator('[data-count]');
    await expect(count).toBeVisible();
    await expect(count).toHaveText(new RegExp(`^0?2\\s*/\\s*0?${SCENES.length}$`));
    const c = (await count.boundingBox())!;
    for (const el of await page
      .locator('[data-cap]:not([inert]) a, .menu-btn, [data-menu-open]')
      .filter({ visible: true })
      .all()) {
      const b = (await el.boundingBox())!;
      const apart =
        c.x + c.width <= b.x ||
        b.x + b.width <= c.x ||
        c.y + c.height <= b.y ||
        b.y + b.height <= c.y;
      expect(apart, 'the count overlaps something to press').toBe(true);
    }
  });

  // Every button of a scene, the second ones too, is a finger tall.
  test('every button of every scene is a touch target', async ({ page }) => {
    test.setTimeout(90_000);
    for (const [id] of SCENES) {
      await page.goto(`/#${id}`);
      await expect(page.locator(`#stage-${id}:not([inert])`)).toHaveCount(1);
      for (const el of await page
        .locator(`#stage-${id} :is(.stage-cta, .stage-also)`)
        .filter({ visible: true })
        .all()) {
        await stands(el);
        const box = (await el.boundingBox())!;
        expect(box.height, `${id}: ${await el.textContent()}`).toBeGreaterThanOrEqual(44);
      }
    }
  });

  test('primary buttons meet the 44px touch-target minimum', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('load');
    await page.waitForTimeout(600);
    const pills = page.locator('.pill');
    const count = await pills.count();
    expect(count).toBeGreaterThan(0);
    const small: string[] = [];
    for (let i = 0; i < count; i++) {
      const pill = pills.nth(i);
      if (!(await pill.isVisible())) continue;
      const box = await pill.boundingBox();
      if (box && box.height < 44) {
        small.push(`"${(await pill.innerText()).trim()}" is ${Math.round(box.height)}px tall`);
      }
    }
    expect(small, `buttons under the 44px touch minimum:\n${small.join('\n')}`).toEqual([]);
  });

  test('no information is hidden behind hover on a touch device', async ({ page }) => {
    // (hover: none) must be what the browser reports, so the hover-only
    // enhancements this pass gated are genuinely inert here.
    await page.goto('/');
    const hoverNone = await page.evaluate(() => window.matchMedia('(hover: none)').matches);
    expect(hoverNone, 'this project should emulate a touch device').toBe(true);
  });
});

test.describe('interruptions fit the screen', () => {
  test('newsletter popup fits the viewport and is dismissible', async ({ page }) => {
    // Not suppressed here — this is the spec that exercises it. On a page
    // where the timer runs: the homepage stage has none (the next test).
    await page.addInitScript(() => localStorage.setItem('odd_analytics_consent_v1', 'denied'));
    await page.goto(PLAIN_PAGE);
    await page.waitForLoadState('load');
    // Its own timer is 15s; open it the same way src/scripts/newsletter-popup.ts
    // does (clear the `hidden` attribute, then add `.is-open`) rather than
    // waiting it out.
    await page.evaluate(() => {
      for (const id of ['newsletterPopup', 'newsletterPopupBackdrop']) {
        const el = document.getElementById(id);
        if (!el) continue;
        el.hidden = false;
        el.classList.add('is-open');
      }
    });
    await page.waitForTimeout(500);

    const popup = page.locator('.nl-popup');
    const box = await popup.boundingBox();
    const viewport = page.viewportSize()!;
    expect(box).not.toBeNull();
    expect(box!.width, 'popup wider than the screen').toBeLessThanOrEqual(viewport.width);
    expect(box!.height, 'popup taller than the screen').toBeLessThanOrEqual(viewport.height);
    expect(box!.x, 'popup starts off the left edge').toBeGreaterThanOrEqual(-1);
    expect(box!.y, 'popup starts above the top edge').toBeGreaterThanOrEqual(-1);
  });

  test('asked for from the homepage menu, the popup fits the screen and closes', async ({
    page,
  }) => {
    // The homepage has no footer and no timed popup: its newsletter is the
    // menu's last row, and opens the same popup.
    await suppressInterruptions(page);
    await openHome(page);
    await page.locator('#menuToggle').tap();
    await menuSettled(page);
    await page.locator('#menuOverlay [data-newsletter-open]').tap();

    const popup = page.locator('.nl-popup');
    await expect(popup).toBeVisible();
    await expect(page.locator('#menuOverlay')).not.toHaveClass(/is-open/);
    await page.waitForTimeout(500);
    const box = await popup.boundingBox();
    const viewport = page.viewportSize()!;
    expect(box).not.toBeNull();
    expect(box!.width, 'popup wider than the screen').toBeLessThanOrEqual(viewport.width);
    expect(box!.height, 'popup taller than the screen').toBeLessThanOrEqual(viewport.height);
    expect(box!.x, 'popup starts off the left edge').toBeGreaterThanOrEqual(-1);
    expect(box!.y, 'popup starts above the top edge').toBeGreaterThanOrEqual(-1);

    await page.locator('#newsletterPopupClose').tap();
    await expect(popup).toBeHidden();
  });

  test('consent banner does not cover the page indefinitely', async ({ page }) => {
    // It waits under the homepage's hero and comes once the hero has gone.
    await openHome(page);
    const banner = page.locator('.consent-banner');
    await expect(banner).toBeVisible();
    const box = await banner.boundingBox();
    const viewport = page.viewportSize()!;
    expect(box!.width).toBeLessThanOrEqual(viewport.width);
    // Its actions must sit above the home-indicator area, not under it.
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    await page
      .locator('.consent-banner button', { hasText: /accept/i })
      .first()
      .tap();
    await expect(banner).not.toBeVisible();
  });
});
