import { test, expect } from '../base';
import type { Page } from '@playwright/test';
import { PLAIN_PAGE, SCENES, openHome, openMenu, pressStill } from '../home';

// The consent gate is the one part of this site whose failure mode is
// silent, legal, and invisible in a screenshot: if a future change loads
// gtag.js before the visitor accepts, nothing looks wrong and nothing
// throws. These tests assert on the *network*, not
// on the banner's appearance, because the request is the thing that would
// actually breach ePrivacy Article 5(3).
//
// See src/scripts/consent.ts for the store these exercise and
// src/scripts/consent-config.ts for what each category gates.
//
// concept/scroll-home: the homepage opens under its hero, and the banner waits
// until the hero has been sent on (StageCover.astro). openHome() sends it on.
// Requests are recorded from the first byte, so the time under the hero is
// inside every "nothing was requested" assertion below, not outside it. The
// homepage has no footer either: its Cookie settings is in the menu, and the
// tests of the footer's start from a page that has one (PLAIN_PAGE).

const GOOGLE_ANALYTICS = /googletagmanager\.com|google-analytics\.com/;

/** Records every request the page attempts, so a test can assert on what was
 *  requested rather than on what happened to succeed — a blocked or failed
 *  request still means the site tried, which is the breach. */
function trackRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

// Never let a test hit Google for real. Every assertion in this file is
// about whether the *request was attempted*, and page.on('request') fires
// for an aborted request just the same — so blocking costs these tests
// nothing and stops them writing into the live GA4 property.
//
// This is not hypothetical. Before it was added, the suite's own newsletter
// submission fired real newsletter_signup events on every run across every
// browser project: property 555204778 recorded 18 of them on 2026-09-21,
// its first day, against 7 in the previous 30 days of genuine traffic.
test.beforeEach(async ({ page }) => {
  await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
});

/** Waits long enough for a gated request to have happened if it were going
 *  to. Deliberately not `waitForLoadState('networkidle')`: webkit never
 *  reaches idle on /about or /oddspace (confirmed — it times out at 30s on
 *  every run, while chromium and firefox settle), and every assertion these
 *  tests make about "nothing was requested" is a negative, which no load
 *  state can prove anyway. A bounded settle after `load` is both honest
 *  about that and stable across all three engines. */
async function settle(page: Page) {
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

test.beforeEach(async ({ context }) => {
  // Same rationale as interactions.spec.ts: keep the unrelated 15s newsletter
  // popup out of tests that click things.
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
  });
});

test('no analytics request before the visitor answers the banner', async ({ page }) => {
  const requests = trackRequests(page);
  await openHome(page);
  await expect(page.locator('#consentBanner')).toBeVisible();
  await settle(page);
  expect(requests.filter((url) => GOOGLE_ANALYTICS.test(url))).toEqual([]);
});

// The question is on screen at every moment of a change of page. The new
// page's own was down until its script had come back, so it went out and rose
// in again at every change (soft-nav.ts, 2026-12-24).
test('the banner stays up through a change of page', async ({ page }) => {
  const [id, href] = SCENES[1];
  await page.goto(`/#${id}`);
  await expect(page.locator(`#stage-${id}:not([inert])`)).toHaveCount(1);
  const banner = page.locator('#consentBanner');
  await expect(banner).toBeVisible();
  // Frame by frame from here on, across the change: is the question up?
  await page.evaluate(() => {
    const w = window as Window & { downFrames?: number };
    w.downFrames = 0;
    const look = () => {
      if (!document.querySelector('#consentBanner.is-visible')) w.downFrames!++;
      requestAnimationFrame(look);
    };
    look();
  });
  await pressStill(page.locator(`#stage-${id} a[data-stage-link]`));
  test.setTimeout(60_000);
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe(href);
  await expect(page.locator('h1').first()).toBeVisible();
  await page.waitForTimeout(500);
  const down = await page.evaluate(() => (window as Window & { downFrames?: number }).downFrames);
  // Opened the long way, as a new document, the count went with the old one.
  test.skip(down === undefined, 'the page opened as a new document');
  expect(down, 'frames with the question down').toBe(0);
  await expect(banner).toBeVisible();
});

test('rejecting keeps analytics off, and is remembered on the next page', async ({ page }) => {
  const requests = trackRequests(page);
  await openHome(page);
  await page.locator('#consentReject').click();
  await expect(page.locator('#consentBanner')).not.toBeVisible();

  await page.goto('/about');
  await settle(page);
  // The banner must not reappear — re-asking someone who already said no is
  // its own dark pattern, quite apart from being annoying.
  await expect(page.locator('#consentBanner')).not.toBeVisible();
  expect(requests.filter((url) => GOOGLE_ANALYTICS.test(url))).toEqual([]);
});

test('accepting loads gtag.js with the configured measurement ID', async ({ page }) => {
  const requests = trackRequests(page);
  await openHome(page);
  await page.locator('#consentAccept').click();

  await expect
    .poll(() => requests.filter((url) => GOOGLE_ANALYTICS.test(url)).length)
    .toBeGreaterThan(0);
  // The commands queued for gtag.js must be `arguments` objects, not arrays.
  // This is the exact defect that made GA4 collect nothing from 2026-08-28
  // to 2026-09-03: gtag.js skips Array entries in dataLayer without error,
  // so the ID was right, the script loaded, consent worked, and zero hits
  // were sent. Asserting on the shape rather than on a live /g/collect
  // request keeps this test offline-safe while still catching the bug.
  const queue = await page.evaluate(() =>
    (window.dataLayer ?? []).map((entry) => ({
      isArray: Array.isArray(entry),
      command: String((entry as IArguments)[0] ?? ''),
    })),
  );
  expect(queue.length).toBeGreaterThan(0);
  expect(queue.map((e) => e.command)).toContain('config');
  expect(queue.filter((e) => e.isArray)).toEqual([]);
});

test('a newsletter signup cannot rewrite the session traffic source', async ({ page }) => {
  // GA4 reads source/medium/campaign on any event as traffic-source
  // attribution, so a form that labels itself with `source` retags the whole
  // session and every later event in it inherits the label. The newsletter
  // form did exactly that, and on 2026-09-20 22 of the 24 ticket-funnel
  // events in the property were attributed to a source called
  // "footer_newsletter" rather than to wherever those visitors came from.
  await page.route('**/api/newsletter', (route) =>
    route.fulfill({ json: { ok: true, message: 'Thanks!' } }),
  );
  await page.goto(PLAIN_PAGE);
  await page.locator('#consentAccept').click();
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');

  const form = page.locator('#newsletterForm');
  await form.locator('input[name="email"]').fill('nobody@example.com');
  await form.locator('button[type="submit"]').click();

  const params = await expect
    .poll(async () =>
      page.evaluate(() =>
        (window.dataLayer ?? [])
          .filter((e) => String((e as IArguments)[1] ?? '') === 'newsletter_signup')
          .map((e) => ({ ...((e as IArguments)[2] as object) })),
      ),
    )
    .toHaveLength(1)
    .then(() =>
      page.evaluate(() =>
        (window.dataLayer ?? [])
          .filter((e) => String((e as IArguments)[1] ?? '') === 'newsletter_signup')
          .map((e) => ({ ...((e as IArguments)[2] as object) })),
      ),
    );

  expect(params[0]).not.toHaveProperty('source');
  expect(params[0]).toHaveProperty('signup_source', 'footer_newsletter');
});

test('a staff browser marks its own visits as internal, and can stop', async ({ page }) => {
  const config = () =>
    page.evaluate(() => {
      const entry = (window.dataLayer ?? []).find(
        (e) => String((e as IArguments)[0] ?? '') === 'config',
      );
      return { ...((entry as IArguments | undefined)?.[2] as object) } as Record<string, unknown>;
    });

  // An ordinary visitor carries no mark at all. Not the homepage here: on
  // concept/scroll-home its hero stands before the cookie question.
  await page.goto(PLAIN_PAGE);
  await page.locator('#consentAccept').click();
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');
  expect(await config()).not.toHaveProperty('traffic_type');

  // Once switched on it holds on later pages without the parameter.
  await page.goto('/?odd-internal=1');
  await page.goto('/about/');
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');
  expect(await config()).toHaveProperty('traffic_type', 'internal');

  await page.goto('/?odd-internal=0');
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');
  expect(await config()).not.toHaveProperty('traffic_type');
});

/** The params of every queued gtag('event', name, …) call. */
function eventsNamed(page: Page, name: string) {
  return page.evaluate(
    (n) =>
      (window.dataLayer ?? [])
        .filter((e) => String((e as IArguments)[1] ?? '') === n)
        .map((e) => ({ ...((e as IArguments)[2] as object) }) as Record<string, unknown>),
    name,
  );
}

test('scroll depth, film opens and ticket buttons are measured', async ({ page }) => {
  await page.goto(PLAIN_PAGE);
  await page.locator('#consentAccept').click();
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect
    .poll(async () => (await eventsNamed(page, 'scroll')).map((p) => p.percent_scrolled))
    .toEqual([25, 50, 75]);

  // A page with a film to open: ODDfest's aftermovie.
  await page.goto('/oddfest');
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');
  await page.locator('a[data-film]').first().click();
  await expect.poll(async () => (await eventsNamed(page, 'video_start')).length).toBe(1);
  const [start] = await eventsNamed(page, 'video_start');
  expect(start.video_title).toBeTruthy();
  expect(start.video_url).toMatch(/\.mp4$/);

  await page.goto('/oddference');
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');
  // Keep the click on this page, so its dataLayer can still be read.
  await page.evaluate(() => document.addEventListener('click', (e) => e.preventDefault()));
  // /oddference no longer carries ticket buttons (2028 page), so add one:
  // the listener is delegated, and any link to /tickets must be measured.
  // Fixed to the screen: the page is a loop on concept/scroll-home, and a
  // link added after its end is scrolled to for ever.
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = '/tickets';
    a.textContent = 'Tickets';
    a.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647';
    document.body.append(a);
  });
  await page.locator('a[href^="/tickets"]').first().click();
  await expect
    .poll(async () => (await eventsNamed(page, 'cta_click')).map((p) => p.cta_id))
    .toContain('tickets');
});

// Replaces the two Google Calendar tests this file carried until 2026-09-11,
// when /oddspace's consent-gated embed was replaced by a hand-kept list of
// events. The embed was the `preferences` category's only entry, so what is
// worth asserting now is the state the removal left behind: /oddspace must
// make no third-party embed request at all, and the banner must not keep
// asking about a category that no longer gates anything (consent-config.ts's
// togglableCategories() drops an empty category — this is the test that the
// mechanism actually fired, rather than leaving a dead toggle in a legal
// notice).
test('ODDspace embeds no third-party content, and the banner asks about none', async ({ page }) => {
  const requests = trackRequests(page);
  await page.goto('/oddspace');
  await settle(page);

  expect(
    requests.filter((url) => /calendar\.google\.com|\.google\.com\/calendar/.test(url)),
  ).toEqual([]);
  await expect(page.locator('[data-calendar-embed]')).toHaveCount(0);
  // Broader than the calendar on purpose: this page now embeds nothing at
  // all, and an iframe appearing here is exactly how a gated third party
  // would come back without anyone re-reading the declaration.
  await expect(page.locator('iframe')).toHaveCount(0);

  await openHome(page);
  await expect(page.locator('#consentBanner')).toBeVisible();
  await page.locator('#consentCustomise').click();
  await expect(page.locator('#consentDetail')).toBeVisible();
  await expect(page.locator('#consent-preferences')).toHaveCount(0);
});

test('cookie settings in the footer reopens the banner and clears the stored choice', async ({
  page,
}) => {
  await page.goto(PLAIN_PAGE);
  await page.locator('#consentAccept').click();
  await expect(page.locator('#consentBanner')).not.toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('odd_consent_v3'))).not.toBeNull();

  await page.locator('#consentSettingsLink').click();
  await expect(page.locator('#consentBanner')).toBeVisible();
  // GDPR Article 7(3): withdrawal has to be as easy as consent. Clearing on
  // open is what makes "open it and walk away" fail closed rather than
  // leaving the previous acceptance in place.
  expect(await page.evaluate(() => localStorage.getItem('odd_consent_v3'))).toBeNull();
});

test('cookie settings in the menu does the same on the homepage, which has no footer', async ({
  page,
}) => {
  const requests = trackRequests(page);
  await openHome(page);
  await page.locator('#consentAccept').click();
  await expect(page.locator('#consentBanner')).not.toBeVisible();
  await expect
    .poll(() => requests.filter((url) => GOOGLE_ANALYTICS.test(url)).length)
    .toBeGreaterThan(0);

  await openMenu(page);
  await page.locator('#menuOverlay [data-consent-settings]').click();
  await expect(page.locator('#consentBanner')).toBeVisible();
  await expect(page.locator('#consentDetail')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('odd_consent_v3'))).toBeNull();

  // Walked away from: the next page asks again and requests nothing.
  await page.goto(PLAIN_PAGE);
  const after = trackRequests(page);
  await page.reload();
  await settle(page);
  await expect(page.locator('#consentBanner')).toBeVisible();
  expect(after.filter((url) => GOOGLE_ANALYTICS.test(url))).toEqual([]);
});

test('cookie settings asked for under the hero shows the banner at once', async ({
  page,
  context,
}) => {
  // The banner waits for the hero to go when it comes by itself. Asked for, it
  // must not: a visitor who presses Cookie settings and sees nothing happen
  // has been refused the withdrawal Article 7(3) promises.
  await context.addInitScript(() => {
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/stage-covered/);
  await expect(page.locator('#consentBanner')).not.toBeVisible();

  await openMenu(page);
  await page.locator('#menuOverlay [data-consent-settings]').click();
  await expect(page.locator('#consentBanner')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/stage-covered/);
  // Its choices are its own: Space ticks one and does not send the hero on.
  const first = page.locator('.consent-check').first();
  await expect(first).toBeFocused();
  const before = await first.isChecked();
  await page.keyboard.press('Space');
  expect(await first.isChecked()).toBe(!before);
  await expect(page.locator('html')).toHaveClass(/stage-covered/);
});

test('per-category choices are stored independently', async ({ page }) => {
  await openHome(page);
  await page.locator('#consentCustomise').click();
  await page.locator('.consent-check[data-category="statistics"]').check();
  await page.locator('#consentSave').click();

  const stored = await page.evaluate(() => localStorage.getItem('odd_consent_v3'));
  expect(stored).not.toBeNull();
  const parsed = JSON.parse(stored!);
  expect(parsed.statistics).toBe(true);
  expect(parsed.preferences).toBe(false);
});

test('a pre-2026-09-03 acceptance is discarded and the banner asks again', async ({
  page,
  context,
}) => {
  // The old single flag never covered marketing, and the banner now explains
  // the Meta Pixel, so an acceptance given before that is asked for again.
  await context.addInitScript(() => {
    localStorage.setItem('odd_analytics_consent_v1', 'granted');
  });
  const requests = trackRequests(page);
  await openHome(page);

  await expect(page.locator('#consentBanner')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(requests.filter((url) => GOOGLE_ANALYTICS.test(url))).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('odd_analytics_consent_v1'))).toBeNull();
});

test('a pre-2026-09-03 refusal is kept, not re-asked', async ({ page, context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
  await openHome(page);

  await expect(page.locator('#consentBanner')).not.toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem('odd_consent_v3'));
  expect(JSON.parse(stored!)).toMatchObject({ statistics: false, marketing: false, v: 3 });
});

test('the privacy page lists every gated cookie and can reopen the banner', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.locator('h1')).toHaveText(/Privacy/);

  // The table is generated from consent-config.ts — asserting on a real
  // cookie name is what catches a category being silently dropped from the
  // declaration while still being set by the site.
  await expect(page.locator('#cookies')).toContainText('_ga');
  await expect(page.locator('#cookies')).toContainText('__stripe_mid');

  await page.locator('#privacyConsentSettings').click();
  await expect(page.locator('#consentBanner')).toBeVisible();
});
