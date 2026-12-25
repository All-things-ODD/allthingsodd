import { test, expect } from '../base';
import type { Page } from '@playwright/test';

/*
  A change of page without a new document (src/scripts/soft-nav.ts) has to be
  measured as the full load it stands in for (2026-12-25): one page view, with
  that page's title, address and referrer, and only with consent.

  gtag.js is a stand-in here, never Google's: like the real one it lays its ear
  to the history (GA4's "Page changes based on browser history events"), holds
  events back on a clock to send them together, and listens for clicks.
*/
const TAG = `(() => {
  const seen = (window.seen = { auto: [], sent: [], clicks: 0 });
  const queue = [];
  const take = (a) => {
    if (a[0] !== 'event') return;
    queue.push([a[1], a[2] || {}]);
    setTimeout(() => seen.sent.push(...queue.splice(0)), 1500);
  };
  dataLayer.forEach(take);
  const push = dataLayer.push;
  dataLayer.push = function (a) { take(a); return push.apply(this, arguments); };
  for (const how of ['pushState', 'replaceState']) {
    const was = history[how];
    history[how] = function () { seen.auto.push(how); return was.apply(this, arguments); };
  }
  for (const how of ['popstate', 'hashchange']) addEventListener(how, () => seen.auto.push(how));
  document.addEventListener('click', () => seen.clicks++);
})();`;

interface Seen {
  auto: string[];
  sent: [string, Record<string, string>][];
  clicks: number;
}
type W = Window & { seen?: Seen; same?: boolean };
const seen = (page: Page) => page.evaluate(() => (window as W).seen!);
const queued = (page: Page, name: string) =>
  page.evaluate(
    (n) =>
      (window.dataLayer ?? [])
        .map((e) => [...(e as IArguments)] as [string, string, Record<string, string>])
        .filter((e) => e[0] === 'event' && e[1] === n)
        .map((e) => e[2]),
    name,
  );
const same = (page: Page) => page.evaluate(() => (window as W).same === true);

/** Opens a page, answers the question and marks the document. */
async function start(page: Page, path: string, answer: '#consentAccept' | '#consentReject') {
  await page.addInitScript(() => localStorage.setItem('oddNewsletterPopupSeen', '1'));
  const asked: string[] = [];
  page.on('request', (r) => /google|facebook/.test(r.url()) && asked.push(r.url()));
  await page.route(/googletagmanager\.com\/gtag\/js/, (r) =>
    r.fulfill({ contentType: 'text/javascript', body: TAG }),
  );
  await page.goto(path);
  await page.waitForLoadState('load');
  await page.locator(answer).click();
  await page.evaluate(() => ((window as W).same = true));
  return asked;
}
async function follow(page: Page, path: string) {
  await page.evaluate((p) => {
    [...document.querySelectorAll<HTMLAnchorElement>('footer a[href]')]
      .find((a) => a.pathname === p)!
      .click();
  }, path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.locator('body')).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    new RegExp(`${path}$`),
  );
}

test('a soft change is one page view, and the tag goes on working', async ({ page }) => {
  await start(page, '/oddspace/', '#consentAccept');
  await page.waitForFunction(() => !!(window as W).seen);
  const { origin } = new URL(page.url());
  await follow(page, '/work-with-odd/');
  test.skip(!(await same(page)), 'the page opened as a new document');
  const title = await page.title();
  await expect
    .poll(() => queued(page, 'page_view'))
    .toEqual([
      {
        page_title: title,
        page_location: `${origin}/work-with-odd/`,
        page_referrer: `${origin}/oddspace/`,
      },
    ]);
  // What GA4 reports by itself from here on carries this page's address.
  const set = await page.evaluate(() =>
    (window.dataLayer ?? [])
      .map((e) => [...(e as IArguments)])
      .filter((e) => e[0] === 'set')
      .at(-1),
  );
  expect(set![1]).toMatchObject({ page_location: `${origin}/work-with-odd/` });

  await page.goBack();
  await expect.poll(async () => (await queued(page, 'page_view')).length).toBe(2);
  expect((await queued(page, 'page_view'))[1]).toMatchObject({
    page_location: `${origin}/oddspace/`,
  });
  expect(await same(page)).toBe(true);
  const heard = await seen(page);
  expect(heard.auto, 'changes the tag would have counted itself').toEqual([]);
  // The events it was holding back when the page went are sent, and it still
  // hears a press.
  await expect
    .poll(async () => (await seen(page)).sent.filter(([n]) => n === 'page_view').length)
    .toBe(2);
  await page.evaluate(() => document.body.click());
  expect((await seen(page)).clicks).toBeGreaterThan(heard.clicks);
});

test('an event sent on the way out is not lost with the page', async ({ page }) => {
  await start(page, '/oddspace/', '#consentAccept');
  await page.waitForFunction(() => !!(window as W).seen);
  await page.evaluate(() => window.gtag!('event', 'on_the_way_out'));
  await follow(page, '/work-with-odd/');
  test.skip(!(await same(page)), 'the page opened as a new document');
  await expect
    .poll(async () => (await seen(page)).sent.map(([n]) => n))
    .toContain('on_the_way_out');
});

test('without consent a soft change asks nothing of anybody', async ({ page }) => {
  const asked = await start(page, '/oddspace/', '#consentReject');
  await follow(page, '/work-with-odd/');
  expect(await page.evaluate(() => typeof window.gtag)).toBe('undefined');
  expect(await page.evaluate(() => typeof window.fbq)).toBe('undefined');
  expect(asked).toEqual([]);
});

test('consent taken back: the next page starts without the tags', async ({ page }) => {
  const asked = await start(page, '/oddspace/', '#consentAccept');
  await page.waitForFunction(() => !!(window as W).seen);
  await page.locator('#consentSettingsLink').click();
  await page.locator('#consentReject').click();
  asked.length = 0;
  await follow(page, '/work-with-odd/');
  await page.waitForLoadState('load');
  expect(await same(page), 'a document of its own').toBe(false);
  expect(await page.evaluate(() => typeof window.gtag)).toBe('undefined');
  expect(asked).toEqual([]);
});

test('Meta is told of a soft change once', async ({ page }) => {
  await start(page, '/oddspace/', '#consentAccept');
  await follow(page, '/work-with-odd/');
  test.skip(!(await same(page)), 'the page opened as a new document');
  await page.waitForTimeout(1500);
  const told = await page.evaluate(() =>
    (window.fbq?.queue ?? []).map((c) => [...(c as IArguments)].slice(0, 2).join(' ')),
  );
  expect(told.filter((c) => c === 'track PageView')).toHaveLength(2);
});

test('a scene of the homepage is not a page view', async ({ page }) => {
  await start(page, '/#odd', '#consentAccept');
  await page.waitForFunction(() => !!(window as W).seen);
  await page.evaluate(() => (location.hash = '#oddspace'));
  await expect.poll(() => page.title()).toMatch(/^ODDspace/);
  expect(await queued(page, 'page_view')).toEqual([]);
  const set = await page.evaluate(() =>
    (window.dataLayer ?? []).map((e) => [...(e as IArguments)]).find((e) => e[0] === 'set'),
  );
  const own = await page.locator('meta[property="og:title"]').getAttribute('content');
  expect(set![1]).toMatchObject({ page_title: own });
});

test('a form after a soft change says where the page was opened from', async ({ page }) => {
  let body: Record<string, unknown> = {};
  await page.route('**/api/newsletter', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true, message: 'Thanks!' } });
  });
  await start(page, '/oddspace/?utm_source=news', '#consentReject');
  await follow(page, '/work-with-odd/');
  await expect(page.locator('#workEnquiryForm[data-ready]')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('#newsletterForm').evaluate((f: HTMLFormElement) => {
    f.querySelector<HTMLInputElement>('input[name="email"]')!.value = 'a@example.com';
    f.requestSubmit();
  });
  // As document.referrer has it after a full load.
  await expect
    .poll(() => JSON.stringify(body))
    .toContain(`"referrer":"${new URL(page.url()).origin}/oddspace/?utm_source=news"`);
});

test('/#newsletter still leads to the newsletter on the homepage', async ({ page }) => {
  await page.goto('/#newsletter');
  await expect(page.locator('[role="dialog"] input[name="email"]').first()).toBeVisible();
});

// The page that comes in is parsed without scripting, so what it holds in
// <noscript> once applied to it: Menu was gone after every change (2026-12-25).
test('Menu is there, and opens, after every change of page', async ({ page }) => {
  await start(page, '/oddfest/', '#consentReject');
  await page.evaluate(() => ((window as W).same = true));
  for (const to of ['/about/', '/oddspace/']) {
    await page.locator('#menuToggle').click();
    // By its words: a world's own box is the whole screen, cut to a strip.
    const link = page.locator(`#menuOverlay a[href="${to}"]:visible`).first();
    const words = link.locator('.world-words');
    await ((await words.count()) ? words : link).click();
    await expect(page).toHaveURL(new RegExp(`${to}$`));
    // The page itself, not only its address: the menu it was chosen in is gone.
    await expect(page.locator('body')).not.toHaveClass(/menu-open/);
    await page.waitForTimeout(800);
    await expect(page.locator('#menuToggle')).toBeVisible();
  }
  expect(await same(page)).toBe(true);
});
