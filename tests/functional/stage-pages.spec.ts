import { test, expect, type Page } from '@playwright/test';
import { SCENES } from '../home';
import { suppressInterruptions } from '../mobile/helpers';

/*
  The stage pages (concept/scroll-home, 2026-12): ODDfest, ODDference, ODDspace,
  Work with ODD and About each open on their own film or picture. The film holds while the
  page's first words roll over it, and after its footer the next page opens
  through the mark under the scroll (roll.ts). School of ODD is one film of its own, with neither.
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

  test(`${route}: after the footer the next page opens under the scroll, and closes with it`, async ({
    page,
  }) => {
    await open(page, route, 'no-preference');
    // Under a finger the page waits for the finger to rest, and a test's scroll
    // is no finger: a phone's end is filmed by hand (roll.ts, finish).
    test.skip(
      await page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches),
      'an engine that says it is a touch screen',
    );
    await expect(page.locator('html')).toHaveClass(/roll-js/);
    // Laid out to its end: until then the page is still growing (roll.ts, unfold).
    await expect(page.locator('html')).toHaveAttribute('data-roll-ready', 'whole');
    // The one after this page on the homepage's stage; after the last, the first.
    const listed = SCENES.filter(([id]) => id !== 'odd');
    const [, next] = listed[(listed.findIndex(([, href]) => href === route) + 1) % listed.length];
    /**
     * As a wheel or a finger goes: a step at a time, each one drawn. `to` is how
     * far open the picture is, 1 all the way. What is there is read at once:
     * left alone for a third of a second the page finishes the move by itself.
     */
    const roll = async (to: number) => {
      // Waited for out here: a change of page drops the page's own timers and frames.
      for (let i = 0; i < 80; i++) {
        const there = await page.evaluate(
          ([to, route]) => {
            const end = document.querySelector<HTMLElement>('[data-roll-end]');
            // The next page already: it is not this test's to roll.
            if (!end || location.pathname !== route) return true;
            const goal = end.getBoundingClientRect().top + scrollY + (to - 0.35) * innerHeight;
            if (Math.abs(goal - scrollY) <= 1) return true;
            const by = Math.max(-innerHeight / 2, Math.min(innerHeight / 2, goal - scrollY));
            scrollTo({ top: scrollY + by, behavior: 'instant' });
            return false;
          },
          [to, route] as const,
        );
        if (there || new URL(page.url()).pathname !== route) break;
        await page.waitForTimeout(40);
      }
      // Drawn a frame or two after the scroll: waited for, but not for long,
      // as left alone the page closes it again.
      await page
        .waitForFunction(() => !!document.querySelector('.stage-jump'), null, { timeout: 250 })
        .catch(() => {});
      return page.evaluate(() => {
        const box = document.querySelector<HTMLElement>('.stage-jump');
        const end = document.querySelector('[data-roll-end]')?.getBoundingClientRect();
        return {
          clip: box ? getComputedStyle(box).clipPath || box.style.clipPath : '',
          name: document.querySelector('.roll-next strong')?.textContent ?? '',
          path: location.pathname,
          seen: `box ${!!box}, inline "${box?.style.clipPath.slice(0, 24)}", y ${Math.round(scrollY)}, end ${Math.round(end?.top ?? -1)} of ${innerHeight}, ready ${document.documentElement.getAttribute('data-roll-ready')}`,
        };
      });
    };
    const picture = page.locator('.stage-jump');
    // A little open: the next page shows through the mark, and is named.
    const open20 = await roll(0.2);
    expect(open20.clip, `the picture shows through the mark (${open20.seen})`).toMatch(/^path\(/);
    expect(open20.name).not.toBe('');
    expect(open20.path, 'a little open, the page is still this one').toBe(route);
    // Let go there, it closes by itself: the footer, and no picture.
    await expect(picture).toHaveCount(0);
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    expect(new URL(page.url()).pathname).toBe(route);
    // All the way, it is the next page, at its top.
    await roll(1.05);
    await expect(page).toHaveURL(new RegExp(`${next}$`));
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    // Back is the foot of the page that was left, not its way on again.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${route}$`));
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    await page.waitForTimeout(600);
    expect(new URL(page.url()).pathname, 'and it stays there').toBe(route);
  });

  test(`${route}: a jump to the very end is the footer, and the page stays`, async ({ page }) => {
    await open(page, route, 'no-preference');
    await expect(page.locator('html')).toHaveAttribute('data-roll-ready', 'whole');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe(route);
    await expect(page.locator('.stage-jump')).toHaveCount(0);
  });

  test(`${route}: with the knob at 0 the page is a loop, and its end is its hero again`, async ({
    page,
  }) => {
    await open(page, `${route}?tune=end-next:0`, 'no-preference');
    await expect(page.locator('html')).toHaveClass(/roll-js/);
    await expect(page.locator('html')).toHaveAttribute('data-roll-ready', 'whole');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY < window.innerHeight)).toBe(true);
    await expect(page.locator('.roll-hold')).not.toHaveClass(/is-closing/);
    expect(await heroFillsScreen(page)).toBe(true);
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

test("a headline's hopping full stop is read with its word", async ({ page }) => {
  // The full stop is an element of its own so that it can hop (full-stop.ts).
  // As an inline-block it stood apart from its word in the accessibility tree
  // and every headline was read as "…in mind ." (found 2026-12-24).
  let checked = 0;
  for (const route of PAGES) {
    await open(page, route, 'no-preference');
    await expect(page.locator('html')).toHaveClass(/roll-js/);
    // Those on the page, not the ones waiting in a closed dialog.
    const heads = page.locator('main :is(h1, h2):has(.full-stop)').filter({ visible: true });
    for (const head of await heads.all()) {
      await expect(head).toHaveAccessibleName(/\S\.$/);
      checked++;
    }
  }
  expect(checked, 'no headline with a hopping full stop was found').toBeGreaterThan(0);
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
