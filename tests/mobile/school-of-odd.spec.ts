import { test, expect } from '@playwright/test';
import { suppressInterruptions } from './helpers';
import { page as content } from '../content';

/*
  /school-of-odd/ on a phone, with motion allowed: it has to actually move.
  The owner's iPhone once showed a page that did not move at all, and nothing
  said why. So this checks the page is in the moving mode, that nothing threw
  on the way (<html data-sod-error>), that the film plays or its poster stays,
  and that the wordmark did not stick halfway. Elements are found by data hooks.
*/

test.describe('/school-of-odd/ moves', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await suppressInterruptions(page);
  });

  async function settle(page: import('@playwright/test').Page) {
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    const html = page.locator('html');
    await expect(html).toHaveClass(/\bsod-js\b/);
    await expect(html).toHaveAttribute('data-sod-ready', '');
    return html;
  }

  test('moving: scripts up, nothing threw, mark settled, film plays or poster stays', async ({
    page,
  }) => {
    const html = await settle(page);
    await expect(html).not.toHaveAttribute('data-sod-error', /.*/);
    await expect(html).not.toHaveAttribute('data-sod-still', /.*/);
    // Drawn, or fallen back to the heading: never left without a state.
    await expect(page.locator('.sod')).toHaveAttribute('data-mark-state', /^(ready|fallback)$/, {
      timeout: 10_000,
    });
    // Something real is on screen: the film is playing, or the poster is the layer.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const stage = document.querySelector<HTMLElement>('[data-video-stage]');
            const video = stage?.querySelector('video');
            const poster = stage?.querySelector<HTMLElement>('[data-video-poster]');
            if (stage?.dataset.videoState === 'playing') return !!video && !video.paused;
            return !!poster && parseFloat(getComputedStyle(poster).opacity) > 0.5;
          }),
        { timeout: 10_000 },
      )
      .toBe(true);
  });

  test('the name and the scroll do not wait for the 3D code', async ({ page }) => {
    // A line on which the 3D library never comes.
    await page.route(/three\.module/, () => {});
    await settle(page);
    const name = page.locator('.sod-title');
    await expect(name).toHaveCSS('opacity', '1');
    // Each letter has risen into its window.
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll('.sod-title .sod-ch')].every((ch) => {
            const m = new DOMMatrixReadOnly(getComputedStyle(ch).transform);
            return Math.abs(m.m42) < 1;
          }),
        ),
      )
      .toBe(true);
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.querySelector<HTMLElement>('[data-scrub]')?.style.getPropertyValue('--p'),
        ),
      )
      .not.toBe('0.0000');
  });

  test('left and opened again without a new document, the page starts once', async ({ page }) => {
    const starts: string[] = [];
    page.on('request', (r) => {
      if (/school-of-odd\.astro_astro_type_script/.test(r.url())) starts.push(r.url());
    });
    await page.goto('/oddfest/');
    await page.waitForLoadState('load');
    await page.evaluate(() => {
      const a = document.createElement('a');
      a.href = '/school-of-odd/';
      document.querySelector('main')?.append(a);
      a.click();
    });
    await expect(page.locator('.sod')).toHaveAttribute('data-mark-state', /^(ready|fallback)$/, {
      timeout: 15_000,
    });
    // A 3D file that imports the page's own script loads it under a second
    // address, and everything on the page then runs twice.
    const files = new Set(starts.map((url) => url.replace(/\?.*/, '')));
    expect(files.size).toBeGreaterThan(0);
    expect(new Set(starts).size).toBe(files.size);
  });

  test('moving: scrolling writes progress to the pinned screen', async ({ page }) => {
    await settle(page);
    const progress = () =>
      page.evaluate(
        () =>
          document.querySelector<HTMLElement>('[data-scrub]')?.style.getPropertyValue('--p') ?? '',
      );
    const before = await progress();
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(progress, { message: 'scroll did not move the scrub' }).not.toBe(before);
  });

  test('a short portrait phone (Display Zoom, big toolbars) still moves', async ({ page }) => {
    const size = page.viewportSize() ?? { width: 390, height: 664 };
    await page.setViewportSize({ width: size.width, height: 500 });
    const html = await settle(page);
    await expect(html).not.toHaveAttribute('data-sod-still', /.*/);
    // Shrinking after load must not reload it into the plain page either.
    // A reload would wipe this marker.
    await page.evaluate(() => {
      (window as unknown as { __noReload?: number }).__noReload = 1;
    });
    await page.setViewportSize({ width: size.width, height: 460 });
    await page.waitForTimeout(800);
    await expect(html).toHaveClass(/\bsod-js\b/);
    expect(
      await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload),
    ).toBe(1);
  });

  test('on its side it holds still and says why', async ({ page }) => {
    const size = page.viewportSize() ?? { width: 390, height: 664 };
    await page.setViewportSize({ width: 844, height: Math.min(size.width, 390) });
    await page.goto('/school-of-odd/?why');
    await page.waitForLoadState('load');
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/\bsod-js\b/);
    await expect(html).toHaveAttribute('data-sod-still', /.+/);
    // The reason is a choice, not a failure: no panel unless asked for (?why is).
    await expect(page.locator('[data-sod-why]')).toHaveAttribute('data-mode', 'still');
  });

  test('on its side with no ?why there is no panel, and turning upright moves it', async ({
    page,
  }) => {
    const size = page.viewportSize() ?? { width: 390, height: 664 };
    await page.setViewportSize({ width: 844, height: Math.min(size.width, 390) });
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/\bsod-js\b/);
    await expect(page.locator('[data-sod-why]')).toHaveCount(0);
    await page.setViewportSize({ width: size.width, height: size.height });
    await expect(html).toHaveClass(/\bsod-js\b/);
    await expect(html).toHaveAttribute('data-sod-ready', '');
    await expect(html).not.toHaveAttribute('data-sod-still', /.*/);
  });

  test('a step that throws is recorded and the page keeps moving', async ({ page }) => {
    await page.addInitScript(() => {
      // The clock's Intl formatter is one of the optional steps.
      Intl.DateTimeFormat = function () {
        throw new Error('no formatter');
      } as unknown as typeof Intl.DateTimeFormat;
    });
    const html = await settle(page);
    await expect(html).toHaveAttribute('data-sod-error', /clock/);
    await expect(html).toHaveClass(/\bsod-js\b/);
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.querySelector<HTMLElement>('[data-scrub]')?.style.getPropertyValue('--p'),
        ),
      )
      .not.toBe('0.0000');
  });

  test('a face with a story opens its card, and Escape and the dark page close it', async ({
    page,
  }) => {
    await settle(page);
    if (content('school-of-odd').backers.people.visible === false) {
      await expect(page.locator('.sod-people')).toHaveCount(0);
      return;
    }
    const face = page.locator('[data-person]').first();
    const card = page.locator(`dialog#${await face.getAttribute('data-person')}`);
    await face.scrollIntoViewIfNeeded();
    await face.click();
    await expect(card).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await expect(card).not.toHaveAttribute('open', /.*/);
    await face.click();
    await expect(card).toHaveAttribute('open', '');
    await page.mouse.click(2, 2);
    await expect(card).not.toHaveAttribute('open', /.*/);
  });

  // A browser with its bars showing leaves a short screen. The film has a dark
  // border of its own (92 of the frame's 720 rows), and the two lines over it
  // once sat across that border's edge there.
  for (const height of [560, 664, 844]) {
    test(`hero lines stay above the film's edge at ${height}px tall`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height });
      await settle(page);
      const gap = await page.evaluate(() => {
        const lines = document.querySelector('.sod-hero-top')!.getBoundingClientRect();
        const film = document.querySelector('.sod-hero > img')!.getBoundingClientRect();
        return film.top + (film.height * 92) / 720 - lines.bottom;
      });
      expect(gap).toBeGreaterThanOrEqual(4);
    });
  }
});
