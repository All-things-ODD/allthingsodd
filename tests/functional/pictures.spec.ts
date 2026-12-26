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
/** Every picture's name and place, once the field lies still. It drifts by
 *  itself when a visit begins, until the first touch. */
const lie = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((done) => {
        document
          .querySelector('[data-pictures]')!
          .dispatchEvent(new WheelEvent('wheel', { deltaY: 1, bubbles: true, cancelable: true }));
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

for (const size of [
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
])
  test(`a small group hangs as one set, each once and none on another (${size.width})`, async ({
    page,
  }) => {
    const few = copy.groups.filter(
      (g: { id: string }) =>
        copy.pictures.filter((p: { group: string }) => p.group === g.id).length <= 12,
    );
    expect(few.length).toBeGreaterThan(1);
    await page.setViewportSize(size);
    await load(page, 'no-preference');
    for (const g of few) {
      await page.getByRole('button', { name: copy.gather, exact: true }).click();
      await page.getByRole('button', { name: g.name, exact: true }).click();
      await expect(page.locator('[data-group]')).toHaveText(g.name);
      const hung = () =>
        page.evaluate(() => {
          const label = document.querySelector('[data-group]')!.getBoundingClientRect();
          return [...document.querySelectorAll<HTMLImageElement>('[data-field] img')].map((i) => {
            const r = i.getBoundingClientRect();
            return {
              id: i.src.split('/').pop()!.split('.')[0],
              x: r.left,
              y: r.top,
              r: r.right,
              b: r.bottom,
              label: r.bottom > label.top && r.left < label.right,
            };
          });
        });
      await lie(page);
      const all = await hung();
      const mine = copy.pictures.filter((p: { group: string }) => p.group === g.id);
      expect(all.map((t) => t.id).sort()).toEqual(
        mine.map((p: { image: string }) => NAME(p.image)).sort(),
      );
      for (const t of all) {
        expect(t.x, t.id).toBeGreaterThanOrEqual(0);
        expect(t.r, t.id).toBeLessThanOrEqual(size.width);
        expect(t.y, t.id).toBeGreaterThan(50);
        expect(t.label, `${t.id} lies on the name at ${size.width}`).toBe(false);
        for (const o of all)
          if (o !== t)
            expect(t.x < o.r && o.x < t.r && t.y < o.b && o.y < t.b, `${t.id} ${o.id}`).toBe(false);
      }
      // Pulled, it comes back to where it hung.
      if (size.width > 700) {
        await throwIt(page);
        await lie(page);
        expect(await hung()).toEqual(all);
      }
    }
  });

test('no picture is blown up past its file on a large screen', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await load(page, 'reduce');
  for (const n of [0, 2, 40, 90, 150]) {
    await page
      .locator('[data-list] a')
      .nth(n)
      .evaluate((a: HTMLElement) => a.click());
    const img = page.locator('.view-picture img').last();
    await expect(page.locator('[data-view]')).toHaveClass(/is-open/);
    const [drawn, own] = await img.evaluate(async (i: HTMLImageElement) => {
      await i.decode();
      return [i.getBoundingClientRect().width, i.naturalWidth];
    });
    expect(drawn).toBeLessThanOrEqual(own + 1);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-view]')).not.toBeVisible();
  }
});

test('it moves by itself at first, stops at a touch and is still under Reduce Motion', async ({
  page,
}) => {
  const place = () => page.locator(tiles).first().getAttribute('style');
  const moved = async () => {
    const was = await place();
    await page.waitForTimeout(500);
    return (await place()) !== was;
  };
  await load(page, 'no-preference');
  await page.waitForTimeout(2800);
  expect(await moved()).toBe(true);
  await page.mouse.move(640, 300);
  await page.mouse.down();
  await page.waitForTimeout(400);
  expect(await moved()).toBe(false);
  await page.mouse.up();
  await load(page, 'reduce');
  await page.waitForTimeout(800);
  expect(await moved()).toBe(false);
});

test('in from About without a new document, and back to the same place on both', async ({
  page,
}) => {
  let documents = 0;
  page.on(
    'request',
    (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && documents++,
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
  /** The large ones on the screen: what the visitor would know again. */
  const near = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLImageElement>('[data-field] img')]
        .filter((i) => i.style.zIndex === '2')
        .map((i) => ({ r: i.getBoundingClientRect(), id: i.src.split('/').pop()!.split('.')[0] }))
        .map(({ r, id }) => ({ id, x: r.x + r.width / 2, y: r.y + r.height / 2 }))
        .filter((t) => t.x > 0 && t.y > 0 && t.x < innerWidth && t.y < innerHeight),
    );
  for (const from of ['/about/', '/oddfest-2026/']) {
    documents = 0;
    await page.goto(from);
    const link = page.locator('main a[href="/pictures/"]');
    await link.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    const y = await page.evaluate(() => scrollY);
    await link.click();
    await expect(page.locator('[data-pictures]')).toHaveAttribute('data-ready', '');
    await expect(page.locator('#menuToggle')).toBeVisible();
    await expect(page.locator('.pictures .list')).toHaveCSS('width', '1px');
    await throwIt(page);
    await lie(page);
    const lay = await near();
    expect(lay.length).toBeGreaterThan(1);
    await page.goBack();
    await expect(link).toBeInViewport();
    expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(3);
    await page.goForward();
    await expect(page.locator('[data-pictures]')).toHaveAttribute('data-ready', '');
    await lie(page);
    const again = await near();
    for (const t of lay) {
      const same = again.find((o) => o.id === t.id);
      expect(same, t.id).toBeTruthy();
      expect(Math.hypot(same!.x - t.x, same!.y - t.y), t.id).toBeLessThan(4);
    }
    // The second time round a picture opens and closes as the first.
    const at = await middle(page);
    await page.mouse.click(at.x, at.y);
    await expect(page.locator('[data-view]')).toHaveClass(/is-open/);
    await page.goBack();
    await expect(page.locator('[data-view]')).not.toBeVisible();
    expect(documents).toBe(1);
  }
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
    await link.hover();
    await page.waitForTimeout(400);
    expect(asked.filter((u) => /pictures[./-]/.test(u))).toEqual([]);
    page.removeAllListeners('request');
  }
});
