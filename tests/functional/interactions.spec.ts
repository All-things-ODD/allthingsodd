import { test, expect } from '../base';
import { page as content, site } from '../content';
import { PLAIN_PAGE, menuOutside, openMenu, worldName } from '../home';

// concept/scroll-home: the homepage is the stage under its hero. It has no top
// navigation and no footer, only the menu, so the tests of those two start
// from a page that has them (PLAIN_PAGE). tests/functional/home-stage.spec.ts
// covers the homepage itself.

// Real interaction/navigation QA — distinct from tests/visual/pages.spec.ts,
// which only screenshots and checks for console errors. This file clicks
// things and asserts on what actually happens, across all three engines
// (chromium/firefox/webkit — see playwright.config.ts).

// Several tests here do multiple real page loads in sequence, which can run
// long enough in practice to cross the newsletter popup's real ~15s delay
// (src/scripts/newsletter-popup.ts) — an accessible modal popping up mid-test
// then correctly traps focus/blocks the background, which reads as a stuck
// click here even though the popup itself is working as designed. Pre-seed
// its "already seen this session" flag so this file's unrelated nav/interaction
// coverage doesn't depend on wall-clock timing; the popup's own behavior is
// covered by tests/functional/newsletter-popup.spec.ts.
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
  });
});

test('homepage loads with the right title and hero', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/ODD/);
  // The hero is the mark in one line; the page's one h1 says what ODD is.
  await expect(page.locator('[data-stage-cover] .arrive')).toBeVisible();
  // The same sentence the opening shows as a line of text, without its full
  // stop: a headline carries none (2026-12-29).
  await expect(page.locator('h1')).toHaveText(content('index').opening.headline.replace(/\.$/, ''));
});

test('logo link returns to home from a subpage', async ({ page }) => {
  // From a scene's own page the mark leads back to that scene, not to the
  // hero somebody has already been through.
  await page.goto('/oddfest');
  await page.locator('nav .mark').click();
  await expect(page).toHaveURL('/#oddfest');
  await expect(page.locator('html')).not.toHaveClass(/stage-covered/);

  await page.goto('/media');
  await page.locator('nav .mark').click();
  await expect(page).toHaveURL('/');
});

test('every flat internal nav link navigates to a real, matching page', async ({ page }) => {
  await page.goto(PLAIN_PAGE);
  const internalRoutes: [string, string][] = site.nav
    .filter((item: any) => !item.children && item.href.startsWith('/'))
    .map((item: any) => [item.label, item.href.replace(/\/$/, '')]);
  for (const [label, path] of internalRoutes) {
    await page.goto(PLAIN_PAGE);
    await page.locator('.nav-links > a', { hasText: label }).click();
    await expect(page).toHaveURL(new RegExp(`${path}/?$`));
    // The page we landed on should have exactly one real h1, not a broken/blank route.
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('"Info" nav dropdown reveals Work with ODD/About/Media/Contact and each navigates correctly', async ({
  page,
}) => {
  await page.goto(PLAIN_PAGE);
  const dropdown = page.locator('.nav-dropdown');
  const menu = dropdown.locator('.nav-dropdown-menu');
  await expect(menu).not.toBeVisible();

  // Real DOM text is mixed-case ("About") — it only *renders* uppercase via
  // the Forta display font's glyph design, not CSS text-transform or content.
  // The four come from the nav in global.json (Nav.astro's one item with
  // children). Work with ODD lives here, not in the primary nav (2026-09-22).
  // It was briefly promoted to a top-level item and moved back. It is the
  // commercial route, so of the four it is the one whose reachability
  // actually costs money if it breaks — which is why it is asserted here
  // rather than left to the two in-content CTA tests below.
  const infoItem = site.nav.find((item: any) => item.children);
  const children: [string, string][] = infoItem.children.map((c: any) => [
    c.label,
    c.href.replace(/\/$/, ''),
  ]);
  expect(children.map(([, path]) => path)).toEqual(
    expect.arrayContaining(['/work-with-odd', '/about', '/media', '/contact']),
  );
  for (const [label, path] of children) {
    await page.goto(PLAIN_PAGE);
    await page.locator('.nav-info-trigger').hover();
    await expect(menu).toBeVisible();
    await menu.locator('a', { hasText: label }).click();
    await expect(page).toHaveURL(new RegExp(`${path}/?$`));
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('"Info" nav dropdown is also reachable by keyboard (focus-within)', async ({ page }) => {
  await page.goto(PLAIN_PAGE);
  const menu = page.locator('.nav-dropdown-menu');
  await page.locator('.nav-info-trigger').focus();
  await expect(menu).toBeVisible();
});

test('"Info" trigger is a real button with no navigation destination of its own', async ({
  page,
}) => {
  // Requirement 7 — this used to be <a href="/about"> that happened to
  // also show a hover menu, so clicking "Info" navigated straight to About
  // instead of opening the panel. See Nav.astro's own comment.
  await page.goto(PLAIN_PAGE);
  const trigger = page.locator('.nav-info-trigger');
  await expect(trigger).toHaveJSProperty('tagName', 'BUTTON');
  await expect(trigger).not.toHaveAttribute('href');
  await trigger.click();
  await expect(page).toHaveURL(PLAIN_PAGE);
});

test('"Info" dropdown click-toggles, tracks aria-expanded, and closes on Escape/click-outside', async ({
  page,
}) => {
  await page.goto(PLAIN_PAGE);
  const dropdown = page.locator('.nav-dropdown');
  const trigger = page.locator('.nav-info-trigger');
  const menu = page.locator('.nav-dropdown-menu');

  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await expect(dropdown).toHaveClass(/is-open/);
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(menu).toBeVisible();

  // Click again toggles it back closed.
  await trigger.click();
  await expect(dropdown).not.toHaveClass(/is-open/);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  // Escape closes it from the open state.
  await trigger.click();
  await expect(dropdown).toHaveClass(/is-open/);
  await page.keyboard.press('Escape');
  await expect(dropdown).not.toHaveClass(/is-open/);

  // Clicking outside the dropdown closes it too.
  await trigger.click();
  await expect(dropdown).toHaveClass(/is-open/);
  await page.locator('main').click({ position: { x: 10, y: 10 } });
  await expect(dropdown).not.toHaveClass(/is-open/);
});

test('ODDspace is a real subpage, not an external link', async ({ page }) => {
  // ODDspace used to point at oddspace.co in a new tab — now a real page on
  // this site (see content.config.ts's oddspace template), same as
  // ODDfest/ODDference, so it gets the same same-tab, no-rel-noreferrer
  // treatment as any other internal nav link.
  await page.goto(PLAIN_PAGE);
  const oddspace = page.locator('.nav-links a', { hasText: 'ODDspace' });
  // Slashed since 2026-09-21, like every nav href: Surge answers the
  // un-slashed form with a 301 that drops the query string, so a nav link is
  // one character away from silently losing a ?utm_ tag the day anyone adds
  // one. What this test is actually about — an internal link, same tab, no
  // rel="noreferrer" — is unchanged.
  await expect(oddspace).toHaveAttribute('href', '/oddspace/');
  await expect(oddspace).not.toHaveAttribute('target', '_blank');
  await expect(oddspace).not.toHaveAttribute('rel', 'noreferrer');
});

test('mobile menu opens on click, closes on the close button', async ({ page }) => {
  await page.goto('/');
  const toggle = page.locator('#menuToggle');
  const overlay = page.locator('#menuOverlay');
  await expect(overlay).not.toHaveClass(/is-open/);

  // Correct from the very first paint, not just after the first toggle —
  // a screen reader shouldn't see an untagged control before any click.
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAttribute('aria-controls', 'menuOverlay');
  await expect(overlay).toHaveAttribute('role', 'dialog');
  await expect(overlay).toHaveAttribute('aria-modal', 'true');

  await toggle.click();
  await expect(overlay).toHaveClass(/is-open/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  await page.locator('#menuClose').click();
  await expect(overlay).not.toHaveClass(/is-open/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('mobile menu closes on Escape', async ({ page }) => {
  await page.goto('/');
  await page.locator('#menuToggle').click();
  await expect(page.locator('#menuOverlay')).toHaveClass(/is-open/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menuOverlay')).not.toHaveClass(/is-open/);
});

test('mobile menu closes after clicking a link inside it', async ({ page }) => {
  await page.goto('/');
  await openMenu(page);
  await worldName(page, '/oddfest/').click();
  await expect(page).toHaveURL(/\/oddfest\/?$/);
  await expect(page.locator('#menuOverlay')).not.toHaveClass(/is-open/);
});

test('mobile menu manages focus: moves in on open, traps Tab, returns to the trigger on close', async ({
  page,
}) => {
  await page.goto(PLAIN_PAGE);
  const toggle = page.locator('#menuToggle');
  const closeBtn = page.locator('#menuClose');
  await toggle.focus();
  await toggle.click();
  await expect(closeBtn).toBeFocused();

  // Background content becomes inert while the overlay is open — Tab can't
  // reach it, a screen reader can't read it. Nav is body's own first child.
  await expect(page.locator('body > nav')).toHaveAttribute('inert', '');

  await page.locator('#menuClose').click();
  await expect(toggle).toBeFocused();
  await expect(page.locator('body > nav')).not.toHaveAttribute('inert', '');
});

test('requirement 30: the fullscreen menu fits a normal laptop viewport with no scrolling', async ({
  page,
}) => {
  // 1440x800 is a common laptop browser-window size, not an extreme edge
  // case — this is exactly the height range that used to overflow (7 links
  // at the old flat 2.1-4.6rem/6.5vw sizing ran ~600-630px tall on their
  // own, before topbar/bottom chrome, on a viewport not much taller than
  // that).
  //
  // The menu is now every world as a window of the screen (2026-12-22), and
  // it cannot scroll at all: each window is a whole screen slid into place, so
  // the overlay's own scrollHeight says nothing. What the requirement means is
  // asked directly: everything that can be pressed lies on the screen. Also at
  // a low laptop window, where the windows have least room.
  for (const height of [800, 640]) {
    await page.setViewportSize({ width: 1440, height });
    await page.goto('/#oddspace');
    await openMenu(page);
    // Polled: the windows take most of a second to reach their places.
    await expect.poll(() => menuOutside(page), { message: `at 1440x${height}` }).toEqual([]);
    await page.locator('#menuClose').click();
  }
});

test('404 route returns real 404 status and its link goes home', async ({ page }) => {
  const response = await page.goto('/this-route-does-not-exist');
  expect(response?.status()).toBe(404);
  await page.locator('a', { hasText: 'Back to home' }).click();
  await expect(page).toHaveURL('/');
  // Coming home from one of the site's own pages lands on the stage, not
  // under the hero again (ScrollStage.astro's introScript).
  await expect(page.locator('html')).not.toHaveClass(/stage-covered/);
  await expect(page.locator('#stage-oddfest a[data-stage-link]')).toBeVisible();
});

test('footer social links are external with rel=noreferrer', async ({ page }) => {
  await page.goto(PLAIN_PAGE);
  const socialLinks = page.locator('.footer-social a');
  const count = await socialLinks.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const link = socialLinks.nth(i);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noreferrer');
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^https:\/\//);
  }
});

test('subpage side rail renders at desktop width', async ({ page }) => {
  // The <820px hidden state is already covered by the mobile/tablet visual
  // regression baselines — this just confirms the desktop-visible case on
  // real browser engines, since these functional projects all run desktop
  // viewports (see playwright.config.ts).
  await page.goto('/oddfest');
  await expect(page.locator('.oddf-rail.left')).toBeVisible();
});

// The rails are an infinite ticker, and until 2026-09-11 they were neither
// infinite nor seamless — they rendered two copies of the beat list and
// translated -50%, which only works if one copy already overfills the rail.
// One copy measured 373-572px against an 833px rail, so up to 460px of rail
// sat permanently empty, and `gap`+`padding` made even that -50% land 11.2px
// short of a true period, so it visibly jumped once per cycle. Both are pure
// geometry, so both are assertable rather than eyeballed. See SubpageRail.astro.
for (const slug of ['oddfest', 'oddference', 'oddspace', 'oddstudio']) {
  test(`subpage rails on /${slug} loop seamlessly and never run out`, async ({ page }) => {
    // Deliberately the tallest viewport this suite uses: an under-filled track
    // is invisible at 900px and obvious at 1440px, which is how the original
    // bug survived so long.
    await page.setViewportSize({ width: 1440, height: 1440 });
    await page.goto(`/${slug}`);

    const rails = page.locator('.oddf-rail');
    await expect(rails).toHaveCount(2);

    for (const side of ['left', 'right']) {
      const metrics = await page.locator(`.oddf-rail.${side}`).evaluate((rail) => {
        const track = rail.querySelector('.rail-track') as HTMLElement;
        const reps = Number(getComputedStyle(track).getPropertyValue('--reps'));
        const items = [...track.children];
        const trackH = track.getBoundingClientRect().height;
        // The distance the animation actually travels, versus one real
        // repetition of the beat list measured off the DOM. Equal => seamless.
        const travel = trackH / reps;
        const perCopy = items.length / reps;
        const truePeriod =
          items[perCopy].getBoundingClientRect().top - items[0].getBoundingClientRect().top;
        const logo = track.querySelector('.rail-logo');
        const railBox = rail.getBoundingClientRect();
        return {
          reps,
          itemCount: items.length,
          seamError: travel - truePeriod,
          // What still covers the rail once the track has travelled one period.
          coverage: trackH - travel,
          railHeight: railBox.height,
          logoWithinRail: logo
            ? logo.getBoundingClientRect().left >= railBox.left - 1 &&
              logo.getBoundingClientRect().right <= railBox.right + 1
            : null,
          logoThickness: logo ? logo.getBoundingClientRect().width : null,
        };
      });

      expect(metrics.reps).toBeGreaterThanOrEqual(6);
      expect(metrics.itemCount % metrics.reps).toBe(0);
      // Sub-pixel, not "close enough" — the translate is a percentage of a
      // track built from exactly `reps` identical copies, so this is exact.
      expect(Math.abs(metrics.seamError)).toBeLessThan(0.5);
      // The actual "runs out" regression.
      expect(metrics.coverage).toBeGreaterThan(metrics.railHeight);

      if (metrics.logoWithinRail !== null) {
        // Rotating the wordmark without giving it a correspondingly rotated
        // box once pushed it 48px outside the 68px rail, where overflow:hidden
        // ate it entirely; and at 26px wide a 5:1 wordmark rendered 5px thick.
        expect(metrics.logoWithinRail).toBe(true);
        expect(metrics.logoThickness).toBeGreaterThan(16);
      }
    }
  });
}

test('FAQ accordion opens and closes on click (native details/summary)', async ({ page }) => {
  await page.goto('/oddfest');
  const firstItem = page.locator('.faq-item').first();
  await expect(firstItem).not.toHaveAttribute('open', '');
  await firstItem.locator('summary').click();
  await expect(firstItem).toHaveAttribute('open', '');
  await firstItem.locator('summary').click();
  await expect(firstItem).not.toHaveAttribute('open', '');
});

test('Work with ODD loads with a real h1 and working nav', async ({ page }) => {
  for (const path of ['/work-with-odd']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('ODDagency, Media and Contact are reachable even though they left primary nav', async ({
  page,
}) => {
  // The top nav is four items (ODDfest/School of ODD/ODDspace/Info) —
  // these three pages are still real, live
  // routes, just reached via the Info dropdown or in-content CTAs instead of
  // a top-level nav link. Confirms they still resolve correctly.
  for (const path of ['/oddagency', '/media', '/contact']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('requirement 11: ODDfest "How it works" is one deliberate arrangement of equal, unclipped steps at desktop width', async ({
  page,
}) => {
  // Was a forced 01|02|03|04 row from 1200px, then a 2x2 block of cards
  // (2026-09-13, FeatureGrid.astro). On concept/scroll-home the four steps
  // are read one at a time, one under the other (RollSteps.astro,
  // 2026-12-22). The requirement this guards is unchanged in spirit: one
  // deliberate arrangement, never an accidental 3+1, never a squeezed or
  // clipped step.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/oddfest');
  const cards = page.locator('.roll-steps').first().locator('li[data-roll="step"]');
  await expect(cards).toHaveCount(4);

  const boxes = await cards.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const title = el.querySelector('h2, h3, h4');
      return {
        top: Math.round(r.top),
        width: Math.round(r.width),
        clipped: title ? title.scrollWidth > title.clientWidth + 1 : false,
      };
    }),
  );
  const rows = new Map<number, number>();
  for (const b of boxes) rows.set(b.top, (rows.get(b.top) ?? 0) + 1);
  expect(
    [...rows.values()],
    `steps per row: ${[...rows.entries()].map(([t, n]) => `${t}:${n}`).join(', ')}`,
  ).toEqual([1, 1, 1, 1]);

  const widths = boxes.map((b) => b.width);
  expect(
    Math.max(...widths) - Math.min(...widths),
    `card widths: ${widths.join(', ')}`,
  ).toBeLessThanOrEqual(1);
  for (const w of widths) {
    expect(w, `card width ${w}px fell below the established 240px floor`).toBeGreaterThanOrEqual(
      240,
    );
  }
  expect(
    boxes.filter((b) => b.clipped),
    'a step title is wider than its step',
  ).toEqual([]);
});

test.describe('ODDspace intent (?interest=oddspace&intent=...)', () => {
  for (const intent of ['membership', 'event']) {
    test(`${intent} deep link shows individual-friendly fields and sends intent to the Worker`, async ({
      page,
    }) => {
      let capturedBody: string | null = null;
      await page.route('**/api/business-enquiry', (route) => {
        capturedBody = route.request().postData();
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, message: 'ok' }),
        });
      });

      await page.goto(`/work-with-odd/?interest=oddspace&intent=${intent}#enquiry-form`);
      await expect(page.locator('#we-email-label')).toHaveText('Email');
      await expect(page.locator('#we-org')).not.toHaveAttribute('required', '');

      await page.locator('#we-name').fill('Test Person');
      await page.locator('#we-email').fill('test@example.com');
      await page.locator('#we-goal').fill('Testing intent payload');
      await page.locator('#workEnquiryForm button[type="submit"]').click();
      await expect
        .poll(() => capturedBody, { message: 'business-enquiry request never fired' })
        .not.toBeNull();

      const body = JSON.parse(capturedBody!);
      expect(body.interest).toBe('oddspace');
      expect(body.intent).toBe(intent);
    });
  }
});
