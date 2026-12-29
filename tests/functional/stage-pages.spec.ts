import { test, expect, type Page } from '@playwright/test';
import { SCENES } from '../home';
import { suppressInterruptions } from '../mobile/helpers';

/*
  The stage pages (concept/scroll-home, 2026-12): ODDfest, ODDference, ODDspace,
  Work with ODD and About each open on their own film or picture. The film holds while the
  page's first words roll over it, and the page is a loop: its end opens the
  hero again (roll.ts). School of ODD is one film of its own, with neither.
*/
const PAGES = SCENES.map(([, href]) => href).filter((href) => href !== '/school-of-odd/');

async function open(page: Page, route: string, reducedMotion: 'reduce' | 'no-preference') {
  await suppressInterruptions(page);
  await page.emulateMedia({ reducedMotion });
  await page.goto(route);
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
}

/**
 * Moves the page to a point of the hold and lets the roll draw it (its frame
 * follows the scroll). The hero is held for as long as the page's first words
 * take to pass, which differs by page: 1 is where it is let go.
 */
const toHold = (page: Page, part: number) =>
  page.evaluate(
    (k) =>
      new Promise<void>((done) => {
        const words = document.querySelector<HTMLElement>('[data-roll-over]')!;
        window.scrollTo(0, Math.round(words.offsetHeight * k));
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
    part,
  );

/** Every link and button that would take a press somewhere on screen, and cannot be seen. */
const unseenControls = (page: Page) =>
  page.evaluate(() => {
    const seen = (el: Element) => {
      let opacity = 1;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.visibility === 'hidden') return 0;
        opacity *= parseFloat(cs.opacity);
      }
      return opacity;
    };
    const found = new Set<string>();
    const STEPS = 24;
    for (let i = 1; i < STEPS; i++)
      for (let j = 1; j < STEPS; j++) {
        const at = document.elementFromPoint((innerWidth * i) / STEPS, (innerHeight * j) / STEPS);
        const control = at?.closest('a[href], button, summary, input, select, textarea');
        if (control && seen(control) < 0.15)
          found.add(
            `${control.tagName.toLowerCase()}.${control.className} at opacity ${seen(control).toFixed(2)}`,
          );
      }
    return [...found];
  });

/** What stands over the film's pause button, by name; empty when a press reaches it. */
const overPause = (page: Page) =>
  page.evaluate(() => {
    const pause = document.querySelector<HTMLElement>('[data-video-stage] .video-toggle')!;
    const r = pause.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (at && pause.contains(at)) return '';
    return at ? `${at.tagName.toLowerCase()}.${at.className}` : 'off the screen';
  });

/** The hero fills the screen: it is held, however far the page has moved. */
const heroFillsScreen = (page: Page) =>
  page.locator('.roll-hold').evaluate((hold) => {
    const r = hold.getBoundingClientRect();
    return r.top <= 1 && r.bottom >= window.innerHeight - 1;
  });

for (const route of PAGES) {
  test(`${route}: while the hero holds, nothing takes a press that cannot be seen`, async ({
    page,
  }) => {
    // The hero's own buttons fade as the page's first words come over them,
    // and the words' layer lets a press through to the film's pause button
    // (global.css). A faded button under it must not take that press: someone
    // pressing empty film would submit an idea or open a form.
    await open(page, route, 'no-preference');
    await expect(page.locator('html')).toHaveClass(/roll-js/);
    // The hero's words arrive first; from then on every step is looked at once.
    await expect.poll(() => unseenControls(page)).toEqual([]);
    // Where a film plays, its pause button is there (not in every engine).
    const pause = page.locator('[data-video-stage] .video-toggle').first();
    for (const part of [0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.95]) {
      await toHold(page, part);
      expect(await heroFillsScreen(page), `the hero is held at ${part} of the hold`).toBe(true);
      expect(await unseenControls(page), `at ${part} of the hold`).toEqual([]);
      // The words pass over the button, and a press goes through them to it.
      if (await pause.isVisible())
        expect(await overPause(page), `over the pause button at ${part} of the hold`).toBe('');
    }
    // Let go, the hero leaves with its faded buttons still on screen.
    await toHold(page, 1.2);
    expect(await unseenControls(page), 'as the hero leaves').toEqual([]);
  });

  // 2026-12-29: two and a half screens of Ink stood after every footer, where
  // the page's own hero opened again. A page ends where its words end.
  test(`${route}: the page ends at its footer, with nothing after it`, async ({ page }) => {
    await open(page, route, 'no-preference');
    await expect(page.locator('html')).toHaveClass(/roll-js/);
    await expect(page.locator('html')).toHaveAttribute('data-roll-ready', 'whole');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.scrollY > window.innerHeight)).toBe(true);
    const after = await page.evaluate(() => {
      const foot =
        document.querySelector('body > footer')!.getBoundingClientRect().bottom + scrollY;
      return document.documentElement.scrollHeight - foot;
    });
    expect(after, 'px of page after the footer').toBeLessThan(4);
  });

  test(`${route}: with Reduce Motion the page is a plain column that ends at its footer`, async ({
    page,
  }) => {
    await open(page, route, 'reduce');
    await expect(page.locator('html')).not.toHaveClass(/roll-js/);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY > window.innerHeight)).toBe(true);
    await expect(page.locator('.roll-hold')).not.toBeInViewport();
  });
}

// 2026-12-29 (Aki): a display headline carries no full stop, and the little
// animated one that hopped at its end is gone with its script. The built pages
// are scanned whole by scripts/check-headline-stops.mjs; this is the same rule
// on what the browser shows, after roll.ts has had its hands on the headlines.
test('no headline ends in a full stop, hopping or otherwise', async ({ page }) => {
  let checked = 0;
  for (const route of PAGES) {
    await open(page, route, 'no-preference');
    await expect(page.locator('html')).toHaveClass(/roll-js/);
    await expect(page.locator('.full-stop')).toHaveCount(0);
    // Those on the page, not the ones waiting in a closed dialog.
    const heads = page.locator('main :is(h1, h2)').filter({ visible: true });
    for (const head of await heads.all()) {
      const text = ((await head.textContent()) ?? '').trim();
      expect(text, `“${text}” on ${route}`).not.toMatch(/[^.]\.$/);
      checked++;
    }
  }
  expect(checked, 'no headline was found').toBeGreaterThan(0);
});

// public/page-scope.js: a page whose own script file is gone (a new version
// was published while the page was open) fetches a fresh copy of itself.
test.describe("a page's own script that does not arrive", () => {
  const ROUTE = PAGES[0];

  /** Opens the page with its scripts failing until it asks for itself again. */
  async function openBroken(page: Page, fail: 'gone' | 'cut off') {
    let documents = 0;
    // The fresh copy names files of its own, as a new version does. Under the
    // old names WebKit would answer from memory that they are gone.
    await page.route(`**${ROUTE}`, async (route) => {
      documents++;
      if (documents === 1) return route.continue();
      const response = await route.fetch();
      const body = (await response.text()).replace(/( src="\/_astro\/[^"?]+\.js)"/g, '$1?v=2"');
      return route.fulfill({ response, body });
    });
    // The page's own scripts. What they share with other pages is still there.
    await page.route(/\/_astro\/[^/]*_script_[^/]*\.js(\?.*)?$/, (route) => {
      if (documents > 1) return route.continue();
      return fail === 'gone' ? route.fulfill({ status: 404, body: 'gone' }) : route.abort();
    });
    await suppressInterruptions(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(ROUTE);
    return () => documents;
  }

  test('gone from the server: the page fetches a fresh copy, once', async ({ page }) => {
    const documents = await openBroken(page, 'gone');
    await expect.poll(documents).toBe(2);
    // The fresh copy's scripts arrive and the page works.
    await expect(page.locator('html')).toHaveClass(/roll-js/);
    expect(documents()).toBe(2);
  });

  test('cut off on the way: the page stays as it is', async ({ page }) => {
    // What a browser reports when it cancels a load because the visitor is
    // leaving. A reload then would take them back to the page they left.
    const documents = await openBroken(page, 'cut off');
    await expect(page.locator('h1').first()).toBeVisible();
    // Long enough for the question about the file and a reload to have happened.
    await page.waitForTimeout(1500);
    expect(documents()).toBe(1);
  });
});

test('a plain link to a main page opens its picture through the mark', async ({ page }) => {
  await page.goto('/about/');
  await page.waitForLoadState('load');
  // The site's own link, in the footer: words, no picture of its own.
  const link = page.locator('footer a[href="/oddfest/"]').first();
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page.locator('.stage-jump')).toBeAttached();
  await page.waitForURL('**/oddfest/');
  await expect(page.locator('h1')).toBeAttached();
  await expect(page.locator('.stage-jump')).toHaveCount(0);
  // Back is one step, and the page left has nothing lying over it.
  await page.goBack();
  await page.waitForURL('**/about/');
  await expect(page.locator('.stage-jump')).toHaveCount(0);
});
