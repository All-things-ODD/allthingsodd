import { test, expect } from '../base';
import type { Page } from '@playwright/test';

// What a change of page without a new document (src/scripts/soft-nav.ts) must
// not cost a form or its measurement (2026-12-25).

async function start(page: Page, answer: '#consentAccept' | '#consentReject') {
  await page.addInitScript(() => localStorage.setItem('oddNewsletterPopupSeen', '1'));
  await page.route('**/api/newsletter', (r) =>
    r.fulfill({ json: { ok: true, message: 'Thanks!' } }),
  );
  await page.goto('/oddspace/');
  await expect(page.locator('#newsletterForm button')).toBeVisible();
  await page.waitForLoadState('load');
  await page.locator(answer).click();
  await page.evaluate(() => ((window as Window & { same?: boolean }).same = true));
}
const follow = (page: Page, path: string) =>
  page.evaluate((p) => {
    [...document.querySelectorAll<HTMLAnchorElement>('footer a[href]')]
      .find((a) => a.pathname === p)!
      .click();
  }, path);
const same = (page: Page) =>
  page.evaluate(() => (window as Window & { same?: boolean }).same === true);

test('a form somebody has started on is still filled in on the way back', async ({ page }) => {
  await start(page, '#consentReject');
  await page.locator('#newsletterForm input[name="email"]').fill('half@example.com');
  await follow(page, '/work-with-odd/');
  await expect(page).toHaveURL(/work-with-odd/);
  await page.waitForLoadState('load');
  expect(await same(page), 'opened as a document of its own').toBe(false);
  await page.goBack();
  await expect(page.locator('#newsletterForm input[name="email"]')).toHaveValue('half@example.com');
});

test('after a soft change an event names the page it happened on', async ({ page }) => {
  await start(page, '#consentAccept');
  await expect.poll(() => page.evaluate(() => typeof window.gtag)).toBe('function');
  await follow(page, '/work-with-odd/');
  await expect(page.locator('#workEnquiryForm[data-ready]')).toHaveCount(1, { timeout: 15_000 });
  test.skip(!(await same(page)), 'the page opened as a new document');
  await page.locator('#newsletterForm').evaluate((f: HTMLFormElement) => {
    f.querySelector<HTMLInputElement>('input[name="email"]')!.value = 'a@example.com';
    f.requestSubmit();
  });
  const sent = (name: string) =>
    page.evaluate(
      (n) =>
        (window.dataLayer ?? [])
          .map((e) => [...(e as IArguments)])
          .filter((e) => e[0] === 'event' && e[1] === n)
          .map((e) => (e[2] as { page_location?: string }).page_location ?? ''),
      name,
    );
  await expect
    .poll(() => sent('newsletter_signup'))
    .toEqual([expect.stringMatching(/\/work-with-odd\/$/)]);
  // The scroll marks start again on the page that was put in.
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight / 2 }));
  await expect
    .poll(async () => (await sent('scroll')).some((l) => l.includes('/work-with-odd/')))
    .toBe(true);
});

test('a page put in keeps its Menu', async ({ page }) => {
  await start(page, '#consentReject');
  await follow(page, '/oddfest/');
  await expect(page).toHaveURL(/oddfest\/$/);
  await expect(page.locator('#main-content[aria-label]')).toHaveCount(1);
  expect(await same(page), 'opened as a document of its own').toBe(true);
  // The rules for a browser without JavaScript were applied to everybody: no
  // Menu on any page opened from the homepage (2026-12-25).
  await expect(page.locator('#menuToggle')).toBeVisible();
  await expect(page.locator('noscript')).toHaveCount(0);
});
