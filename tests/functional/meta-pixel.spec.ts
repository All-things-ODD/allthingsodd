import { test, expect } from '../base';
import type { Page } from '@playwright/test';
import { PLAIN_PAGE, openHome, pressStill } from '../home';

// The Meta Pixel must not exist until the visitor accepts the `marketing`
// category — no fbq, no fbevents.js, no request to facebook.com. Asserted on
// the network (tests/base.ts aborts Meta's origins, and an aborted request
// still fires page.on('request')), same as consent.spec.ts does for Google.
// Statistics consent, and any choice stored before the pixel existed, must not
// count as marketing consent.
//
// concept/scroll-home: on the homepage the banner waits under the hero, so
// openHome() sends the hero on; requests are recorded from the first byte, so
// that time is inside the "no request" assertions. The tests that use the
// footer's Cookie settings start from a page with a footer (PLAIN_PAGE);
// consent.spec.ts covers the homepage's own, in the menu.

const META = /connect\.facebook\.net|facebook\.com/;

function trackRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
  });
});

async function settle(page: Page) {
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

test('no Meta request before the visitor answers, or after rejecting', async ({ page }) => {
  const requests = trackRequests(page);
  await openHome(page);
  await expect(page.locator('#consentBanner')).toBeVisible();
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);

  await page.locator('#consentReject').click();
  await page.goto('/about');
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');
});

test('an "Accept all" saved before the pixel existed is asked again, and loads nothing', async ({
  page,
  context,
}) => {
  // The real v2 shape. From 2026-09-03 its "Accept all" stored marketing: true,
  // when the banner said marketing was unused, so it cannot count as consent.
  await context.addInitScript(() => {
    localStorage.setItem(
      'odd_consent_v2',
      JSON.stringify({
        necessary: true,
        preferences: true,
        statistics: true,
        marketing: true,
        decidedAt: '2026-10-01T09:30:00.000Z',
        v: 2,
      }),
    );
  });
  const requests = trackRequests(page);
  await openHome(page);
  await expect(page.locator('#consentBanner')).toBeVisible();
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(requests.filter((url) => /googletagmanager\.com/.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');
  expect(await page.evaluate(() => localStorage.getItem('odd_consent_v2'))).toBeNull();
});

test('statistics consent alone loads no pixel', async ({ page, context }) => {
  const requests = trackRequests(page);
  await context.addInitScript(() => {
    localStorage.setItem(
      'odd_consent_v3',
      JSON.stringify({
        necessary: true,
        preferences: false,
        statistics: true,
        marketing: false,
        decidedAt: '2026-12-15T09:30:00.000Z',
        v: 3,
      }),
    );
  });
  await page.goto(PLAIN_PAGE);
  await settle(page);
  await expect(page.locator('#consentBanner')).not.toBeVisible();
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');

  // Opening the settings clears the choice; ticking statistics only and
  // saving must still not start the pixel.
  // Pressed once the long page has stopped scrolling to it (WebKit on CI,
  // 2026-12-25: the press came while it moved, and nothing opened).
  await pressStill(page.locator('#consentSettingsLink'));
  await expect(page.locator('#consentBanner')).toHaveClass(/is-visible/);
  await page.locator('.consent-check[data-category="statistics"]').check();
  await page.locator('#consentSave').click();
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
});

test('after "Cookie settings" and a reload nothing goes to Meta', async ({ page }) => {
  await page.goto(PLAIN_PAGE);
  await page.locator('#consentAccept').click();
  await expect.poll(() => page.evaluate(() => typeof window.fbq)).toBe('function');

  await page.locator('#consentSettingsLink').click();
  await expect(page.locator('#consentBanner')).toBeVisible();
  // The listener is attached after the first load's requests are done, so
  // only what the reloaded page asks for is counted.
  const requests = trackRequests(page);
  await page.reload();
  await settle(page);
  await expect(page.locator('#consentBanner')).toBeVisible();
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');
});

test('withdrawing marketing consent deletes the pixel cookies', async ({ page }) => {
  await page.goto(PLAIN_PAGE);
  await page.locator('#consentAccept').click();
  await expect.poll(() => page.evaluate(() => typeof window.fbq)).toBe('function');
  // fbevents.js is aborted in tests, so stand in for the cookie it would set.
  const hasFbp = () => page.evaluate(() => document.cookie.includes('_fbp='));
  await page.evaluate(() => (document.cookie = '_fbp=fb.1.1765800000000.1234567890; path=/'));
  expect(await hasFbp()).toBe(true);

  await page.locator('#consentSettingsLink').click();
  await page.locator('.consent-check[data-category="marketing"]').uncheck();
  await page.locator('#consentSave').click();
  await expect.poll(hasFbp).toBe(false);
});

test('a page whose address carries an order token gets no pixel, even with consent', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem(
      'odd_consent_v3',
      JSON.stringify({
        necessary: true,
        preferences: true,
        statistics: true,
        marketing: true,
        decidedAt: '2026-12-15T09:30:00.000Z',
        v: 3,
      }),
    );
  });
  // The confirmation page polls the Worker; nothing here needs a real order.
  await page.route(/\/api\/tickets\//, (route) => route.abort());
  const requests = trackRequests(page);
  await page.goto('/tickets/confirmation/?session_id=cs_test_123&order_token=secret-token');
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');

  // The same consent still loads it on a page without those parameters.
  await page.goto('/about');
  await expect.poll(() => page.evaluate(() => typeof window.fbq)).toBe('function');
});

test('a page reached from an order-token address gets no pixel, even with consent', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem(
      'odd_consent_v3',
      JSON.stringify({
        necessary: true,
        preferences: true,
        statistics: true,
        marketing: true,
        decidedAt: '2026-12-15T09:30:00.000Z',
        v: 3,
      }),
    );
  });
  const requests = trackRequests(page);
  await page.goto('/about', {
    referer: `${baseURL}/tickets/confirmation/?order_token=secret-token`,
  });
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');
});

test('a School of ODD resume link and the private application page never load Meta Pixel', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem(
      'odd_consent_v3',
      JSON.stringify({
        necessary: true,
        preferences: false,
        statistics: true,
        marketing: true,
        decidedAt: '2026-12-15T09:30:00.000Z',
        v: 3,
      }),
    );
  });
  const requests = trackRequests(page);
  await page.goto('/contact/#resume=synthetic-draft.synthetic-token');
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');

  // Never create a draft or send an application in this regression test.
  await page.route(/\/api\/school-of-odd\//, (route) => route.abort());
  await page.goto('/school-of-odd/apply/');
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');

  await page.goto('/about/');
  await expect.poll(() => page.evaluate(() => typeof window.fbq)).toBe('function');
});

test('accepting marketing loads the pixel and queues init + PageView', async ({ page }) => {
  const requests = trackRequests(page);
  await openHome(page);
  await page.locator('#consentAccept').click();
  await expect
    .poll(() => requests.filter((url) => /connect\.facebook\.net\/.*fbevents\.js/.test(url)).length)
    .toBeGreaterThan(0);

  const queue = () =>
    page.evaluate(() =>
      ((window.fbq?.queue ?? []) as IArguments[]).map((call) => Array.from(call)),
    );
  expect(await queue()).toEqual(
    expect.arrayContaining([
      ['init', '4054801224792163'],
      ['track', 'PageView'],
    ]),
  );
  // Read by Meta's script: without it every history.pushState (the enquiry
  // dialogs push a hash) would send another PageView.
  expect(
    await page.evaluate(
      () => (window.fbq as unknown as { disablePushState?: boolean }).disablePushState,
    ),
  ).toBe(true);
});
