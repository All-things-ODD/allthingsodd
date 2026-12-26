import type { Page } from '@playwright/test';
import { test, expect } from '../base';

// Pages that change places without a new document (src/scripts/soft-nav.ts),
// pressed quicker than they come in (2026-12-26). Every one of these happened.

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
});

const follow = (page: Page, path: string) =>
  page.evaluate((p) => {
    [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
      .find((a) => a.pathname === p)!
      .click();
  }, path);
/** The page is in, whatever the address says. */
const isIn = (page: Page, path: string) =>
  expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`co${path}$`), {
    timeout: 15_000,
  });
/** Holds back the files that match until it is let go. */
async function holdBack(page: Page, files: RegExp) {
  let free = () => {};
  const freed = new Promise<void>((go) => (free = go));
  let on = false;
  await page.route(files, async (r) => {
    if (on) await freed;
    await r.continue().catch(() => {});
  });
  return { on: () => (on = true), free };
}

test('back before the new page’s scripts have come: a form is still sent once', async ({
  page,
}) => {
  let sent = 0;
  await page.route('**/api/newsletter', (r) => {
    sent++;
    return r.fulfill({ json: { ok: true, message: 'Thanks!' } });
  });
  const late = await holdBack(page, /\/_astro\/.*\.js/);
  await page.goto('/oddspace/');
  await page.waitForLoadState('load');
  late.on();
  await follow(page, '/about/');
  // Its scripts are asked for, and not here yet.
  const asked = page.locator('script[src*="NewsletterForm"][src*="#"]');
  await expect(asked).toHaveCount(1, { timeout: 15_000 });
  await isIn(page, '/about/');
  await page.evaluate(() => history.back());
  await page.waitForTimeout(500);
  late.free();
  await isIn(page, '/oddspace/');
  await page.waitForTimeout(1500);
  await page.locator('#newsletterForm').evaluate((f: HTMLFormElement) => {
    f.querySelector<HTMLInputElement>('input[name="email"]')!.value = 'a@example.com';
    f.requestSubmit();
  });
  await page.waitForTimeout(1000);
  expect(sent).toBe(1);
});

test('back while the page pressed is still on its way calls it off', async ({ page }) => {
  const late = await holdBack(page, /\/oddspace\/$/);
  await page.goto('/oddfest/');
  await page.waitForLoadState('load');
  await follow(page, '/about/');
  await isIn(page, '/about/');
  await page.waitForTimeout(800);
  late.on();
  await follow(page, '/oddspace/');
  await page.waitForTimeout(200);
  await page.evaluate(() => history.back());
  await isIn(page, '/oddfest/');
  late.free();
  await page.waitForTimeout(1000);
  await isIn(page, '/oddfest/');
  await expect(page).toHaveURL(/\/oddfest\/$/);
});

test('the homepage left before its stage has come leaves the keys alone', async ({ page }) => {
  const late = await holdBack(page, /(scroll-stage|stage-touch)\..*\.js/);
  await page.goto('/about/');
  await page.waitForLoadState('load');
  late.on();
  await follow(page, '/');
  await isIn(page, '/');
  await page.waitForTimeout(800);
  await page.evaluate(() => history.back());
  await isIn(page, '/about/');
  late.free();
  await page.waitForTimeout(1500);
  await expect(page.locator('html')).not.toHaveClass(/stage-js/);
});

test('the sound pressed off while it loads stays off', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'this WebKit plays no sound files');
  const late = await holdBack(page, /\/audio\//);
  late.on();
  await page.goto('/#oddfest');
  await expect(page.locator('html')).toHaveClass(/stage-js/, { timeout: 20_000 });
  const button = page.locator('[data-stage-sound]');
  await button.click();
  await expect(button).toHaveAttribute('data-state', 'loading');
  await button.click();
  late.free();
  await page.waitForTimeout(2000);
  expect(await page.locator('[data-stage] audio').evaluate((a: HTMLAudioElement) => a.paused)).toBe(
    true,
  );
  await expect(button).toHaveAttribute('data-state', 'off');
});

test('back on a phone is where the page was left, past words too tall to pin', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto('/oddference/');
  // Its first words scroll by instead of being pinned, which makes the page shorter.
  await expect(page.locator('.roll-statement.is-tall')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('footer').evaluate((el: HTMLElement) => scrollTo(0, el.offsetTop - 1200));
  // The page glides there, and Firefox takes its time over it.
  let was = -1;
  await expect
    .poll(async () => was === (was = await page.evaluate(() => scrollY)), { intervals: [400] })
    .toBe(true);
  const left = await page.evaluate(() => scrollY);
  await follow(page, '/about/');
  await isIn(page, '/about/');
  await page.waitForTimeout(1000);
  await page.evaluate(() => history.back());
  await isIn(page, '/oddference/');
  await page.waitForTimeout(2000);
  expect(Math.abs((await page.evaluate(() => scrollY)) - left)).toBeLessThan(5);
});

test('without a line, back still goes to the page that is here', async ({ page, context }) => {
  await page.goto('/oddfest/');
  await page.waitForLoadState('load');
  await follow(page, '/about/');
  await isIn(page, '/about/');
  // The page just left is fetched again a moment later.
  await page.waitForTimeout(3000);
  await context.setOffline(true);
  await follow(page, '/oddspace/');
  await expect(page.locator('.line-note')).toHaveCount(1);
  await page.evaluate(() => history.back());
  await isIn(page, '/oddfest/');
});

test('a finger that lands on a link and scrolls does not open its page up', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'touch over CDP');
  await page.goto('/work-with-odd/');
  await page.waitForLoadState('load');
  await page.evaluate(() => {
    const own = DOMImplementation.prototype.createHTMLDocument;
    (window as unknown as { parsed: number }).parsed = 0;
    DOMImplementation.prototype.createHTMLDocument = function (...a) {
      (window as unknown as { parsed: number }).parsed++;
      return own.apply(this, a);
    };
  });
  const parsed = () => page.evaluate(() => (window as unknown as { parsed: number }).parsed);
  const card = page.locator('main a[href^="/oddference/"]').first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const box = (await card.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at === undefined ? [] : [{ x, y: at }],
    });
  await touch('touchStart', y);
  for (let i = 1; i <= 8; i++) await touch('touchMove', y - i * 25);
  await page.waitForTimeout(500);
  await touch('touchEnd');
  expect(await parsed()).toBe(0);
  // Held still it is a press on its way.
  await page.waitForTimeout(500);
  const now = (await card.boundingBox())!;
  await touch('touchStart', now.y + now.height / 2);
  await expect.poll(parsed).toBe(1);
  await touch('touchEnd');
});

test('all of a page is there once it has come in, piece by piece or not', async ({ page }) => {
  // Six pages, with a wait on each: a busy machine did not get to the last one.
  test.setTimeout(75_000);
  for (const [scene, path] of [
    ['oddfest', '/oddfest/'],
    ['oddference', '/oddference/'],
    ['work-with-odd', '/work-with-odd/'],
  ]) {
    // How tall it is opened by itself, once its rolling parts have their room.
    const tall = () => page.evaluate(() => document.querySelector('main')!.offsetHeight);
    await page.goto(path);
    await page.waitForTimeout(2500);
    const own = await tall();
    await page.goto(`/#${scene}`);
    await page.waitForTimeout(1500);
    await page.locator(`#stage-${scene} a[data-stage-link]`).first().waitFor();
    const { width, height } = page.viewportSize()!;
    await page.mouse.click(width * 0.4, height * 0.3);
    await page.waitForURL(`**${path}`);
    await expect
      .poll(async () => Math.abs((await tall()) - own), { timeout: 15_000 })
      .toBeLessThan(own * 0.02);
    await expect(page.locator('[data-later]')).toHaveCount(0);
  }
});
