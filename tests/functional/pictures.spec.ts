import { test, expect, type Page } from '@playwright/test';
import { page as content } from '../content';

/*
  The field of pictures (/pictures/, 2026-12-25): thrown about, gathered into
  its groups, one picture opened and put away again. Every other project here
  runs under Reduce Motion, so the thrown half asks for motion itself.
*/
const copy = content('pictures');
const credits = content('../../components/sections/photo-credits');
const NAME = (image: string) => image.split('/').pop()!.split('.')[0];
const creditOf = (image: string) =>
  credits[NAME(image)] ? `Photo: ${credits[NAME(image)]}` : copy.uncredited;

async function load(page: Page, motion: 'reduce' | 'no-preference', hash = '') {
  await page.emulateMedia({ reducedMotion: motion });
  await page.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
  await page.goto(`/pictures/${hash}`);
  await expect(page.locator('[data-pictures]')).toHaveAttribute('data-ready', '');
}
const tiles = '[data-field] img';
/** Every picture's name and place, once the field lies still. */
const lie = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((done) => {
        const read = () =>
          [...document.querySelectorAll<HTMLElement>('[data-field] img')]
            .map((i) => i.style.transform + i.getAttribute('src'))
            .sort()
            .join();
        let was = read();
        const look = setInterval(() => {
          const is = read();
          if (is && is === was) {
            clearInterval(look);
            done(is);
          }
          was = is;
        }, 300);
      }),
  );
/** The large picture nearest the middle of the screen. */
const middle = (page: Page) =>
  page.evaluate(() => {
    const at = [...document.querySelectorAll<HTMLElement>('[data-field] img')]
      .filter((i) => i.style.zIndex === '2')
      .map((i) => i.getBoundingClientRect())
      .map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))
      .sort(
        (a, b) =>
          Math.hypot(a.x - innerWidth / 2, a.y - innerHeight / 2) -
          Math.hypot(b.x - innerWidth / 2, b.y - innerHeight / 2),
      );
    return at[0];
  });
const throwIt = async (page: Page) => {
  await page.mouse.move(700, 450);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(700 - i * 60, 450 - i * 30);
    await page.waitForTimeout(12);
  }
  await page.mouse.up();
};

test('thrown, the field glides on, never ends and holds forty pictures at most', async ({
  page,
}) => {
  await load(page, 'no-preference');
  await lie(page);
  for (let i = 0; i < 6; i++) {
    await throwIt(page);
    // The hand is off it, and it still goes.
    const place = () => page.locator(tiles).first().getAttribute('style');
    const left = await place();
    await expect.poll(place).not.toBe(left);
    expect(await page.locator(tiles).count()).toBeLessThanOrEqual(40);
  }
  await lie(page);
  expect(await page.locator(tiles).count()).toBeGreaterThan(12);
});

for (const motion of ['no-preference', 'reduce'] as const)
  test(`a picture opens with its credit, turns to the next and closes (${motion})`, async ({
    page,
  }) => {
    await load(page, motion);
    await lie(page);
    const at = await middle(page);
    await page.mouse.click(at.x, at.y);
    const view = page.locator('[data-view]');
    await expect(view).toHaveClass(/is-open/);
    const open = async () => {
      const id = decodeURIComponent(new URL(page.url()).hash.slice(1));
      const n = copy.pictures.findIndex((p: { image: string }) => NAME(p.image) === id);
      expect(n, id).toBeGreaterThanOrEqual(0);
      const picture = copy.pictures[n];
      await expect(view.locator('[data-view-where]')).toHaveText(picture.where);
      await expect(view.locator('[data-view-who]')).toHaveText(creditOf(picture.image));
      await expect(view.getByRole('img', { name: picture.alt })).toHaveCount(1);
      return n;
    };
    const n = await open();
    await page.keyboard.press('ArrowRight');
    await expect(view.locator('.view-picture')).toHaveCount(1);
    expect(await open()).toBe((n + 1) % copy.pictures.length);
    // The browser's own back puts it away, and the page is still here.
    await page.goBack();
    await expect(view).not.toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/pictures/');
    expect(new URL(page.url()).hash).toBe('');
  });

test('back while a picture is still opening puts it away again', async ({ page }) => {
  await load(page, 'no-preference');
  await lie(page);
  const at = await middle(page);
  await page.mouse.click(at.x, at.y);
  await expect(page).toHaveURL(/#./);
  await page.evaluate(() => history.back());
  await expect(page.locator('[data-view]')).not.toHaveAttribute('open', '', { timeout: 10_000 });
  await expect(page).toHaveURL(/\/pictures\/$/);
});

test('gathered into the groups there are, and one of them opened alone', async ({ page }) => {
  await load(page, 'no-preference');
  await lie(page);
  await page.getByRole('button', { name: copy.gather, exact: true }).click();
  for (const g of copy.groups)
    await expect(page.getByRole('button', { name: g.name, exact: true })).toBeVisible();
  await lie(page);
  const group = copy.groups[0];
  await page.getByRole('button', { name: group.name, exact: true }).click();
  await expect(page.locator('[data-group]')).toHaveText(group.name);
  await lie(page);
  const mine = copy.pictures
    .filter((p: { group: string }) => p.group === group.id)
    .map((p: { image: string }) => NAME(p.image));
  const shown = await page
    .locator(tiles)
    .evaluateAll((all) =>
      (all as HTMLImageElement[]).map((i) => i.src.split('/').pop()!.split('.')[0]),
    );
  expect(shown.length).toBeGreaterThan(5);
  expect(shown.filter((s) => !mine.includes(s))).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-group]')).not.toHaveClass(/is-here/);
});

test('by keyboard: the list leads the field, Enter opens, Escape gives the place back', async ({
  page,
}) => {
  await load(page, 'reduce');
  const links = page.locator('[data-list] a');
  await expect(links).toHaveCount(copy.pictures.length);
  await expect(links.first()).toHaveAccessibleName(
    [copy.pictures[0].alt, copy.pictures[0].where, creditOf(copy.pictures[0].image)].join(' '),
  );
  await page.keyboard.press('ArrowRight');
  await links.nth(3).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator(`${tiles}.is-chosen`)).toHaveCount(1);
  // The one with the ring is the link's own, and it lies in the middle.
  const chosen = page.locator(`${tiles}.is-chosen`);
  await expect(chosen).toHaveAttribute('src', new RegExp(`/${NAME(copy.pictures[3].image)}\\.`));
  await expect(chosen).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-view]')).toHaveClass(/is-open/);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-view]')).not.toBeVisible();
  await expect(links.nth(3)).toBeFocused();
});

test('an address with a picture in it opens on that picture', async ({ page }) => {
  const picture = copy.pictures[20];
  await load(page, 'reduce', `#${NAME(picture.image)}`);
  await expect(page.locator('[data-view]')).toHaveClass(/is-open/);
  await expect(page.locator('[data-view-where]')).toHaveText(picture.where);
  await page.locator('[data-view-close]').click();
  await expect(page.locator('[data-view]')).not.toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
});

test('without JavaScript it is a plain gallery', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto('/pictures/');
  const links = page.locator('[data-list] a');
  await expect(links.locator('img')).toHaveCount(copy.pictures.length);
  const box = await links.first().boundingBox();
  expect(box!.width).toBeGreaterThan(120);
  await expect(links.first().locator('.list-who')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(copy.groups[0].name);
  await context.close();
});

test('About and ODDfest 2026 lead to it, and no other page asks for its files', async ({
  page,
}) => {
  for (const from of ['/about/', '/oddfest-2026/']) {
    const asked: string[] = [];
    page.on('request', (r) => asked.push(r.url()));
    await page.goto(from);
    const link = page.locator('main a[href="/pictures/"]');
    await expect(link).toHaveCount(1);
    await expect(link).toContainText(copy.entrance);
    expect(asked.filter((u) => /pictures[.-]/.test(u))).toEqual([]);
    page.removeAllListeners('request');
  }
});
