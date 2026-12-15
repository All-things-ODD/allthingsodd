import { test, expect } from '../base';
import type { Page } from '@playwright/test';

// The Meta Pixel must not exist until the visitor accepts the `marketing`
// category — no fbq, no fbevents.js, no request to facebook.com. Asserted on
// the network (tests/base.ts aborts Meta's origins, and an aborted request
// still fires page.on('request')), same as consent.spec.ts does for Google.
// Statistics consent, including one stored before marketing existed, must not
// count as marketing consent.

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
  await page.goto('/');
  await expect(page.locator('#consentBanner')).toBeVisible();
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);

  await page.locator('#consentReject').click();
  await page.goto('/about');
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');
});

test('statistics consent alone, new or stored before marketing existed, loads no pixel', async ({
  page,
  context,
}) => {
  const requests = trackRequests(page);
  // A v2 choice saved before the marketing category had a toggle.
  await context.addInitScript(() => {
    localStorage.setItem(
      'odd_consent_v2',
      JSON.stringify({ necessary: true, statistics: true, preferences: false, v: 2 }),
    );
  });
  await page.goto('/');
  await settle(page);
  await expect(page.locator('#consentBanner')).not.toBeVisible();
  expect(requests.filter((url) => META.test(url))).toEqual([]);
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');

  // Opening the settings clears the old choice; ticking statistics only and
  // saving must still not start the pixel.
  await page.locator('#consentSettingsLink').click();
  await page.locator('.consent-check[data-category="statistics"]').check();
  await page.locator('#consentSave').click();
  await settle(page);
  expect(requests.filter((url) => META.test(url))).toEqual([]);
});

test('accepting marketing loads the pixel and queues init + PageView', async ({ page }) => {
  const requests = trackRequests(page);
  await page.goto('/');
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
});
