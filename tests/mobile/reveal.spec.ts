import { test, expect, type Page } from '@playwright/test';
import { ROUTES, invisibleContent, scrollToEnd, suppressInterruptions } from './helpers';
import { pastTheHero } from '../home';

/*
  The reveal system, with motion actually enabled.

  This is the coverage gap that let the original defect ship: `.reveal`
  content is only ever invisible while the animation is running, and every
  pre-existing project forced `prefers-reduced-motion: reduce`, under which
  motion.css keeps everything visible unconditionally. The suite could not
  have caught it.

  See src/scripts/reveal.ts for the two failure modes these assert against.
*/

/**
  The lean starts listening in the same step that sets `data-sod-ready`
  (school-of-odd.ts), and that step can come after `load`: a reading sent
  before it reaches nobody (mobile-motion-chromium, run 51474786709). So wait
  until the page is ready, or has been given up on and gone plain, and say
  which.
*/
async function sodSettled(page: Page): Promise<boolean> {
  await page.waitForFunction(
    () =>
      document.documentElement.hasAttribute('data-sod-ready') ||
      !document.documentElement.classList.contains('sod-js'),
  );
  return page.evaluate(() => document.documentElement.classList.contains('sod-js'));
}

test.describe('reveal system (normal motion)', () => {
  test.beforeEach(async ({ page }) => {
    await suppressInterruptions(page);
  });

  test('motion really is enabled in this project', async ({ page }) => {
    // Without this guard the whole file could silently pass by testing
    // reduced motion, where motion.css keeps every `.reveal` visible
    // unconditionally and none of the assertions below mean anything — which
    // is exactly how the original defect went unnoticed.
    await page.goto('/');
    const reduced = await page.evaluate(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    expect(reduced, 'these projects must run with motion enabled').toBe(false);
    await expect(page.locator('html')).toHaveClass(/reveal-js/);
  });

  for (const route of ROUTES) {
    test(`${route} — nothing stays invisible after a real scroll`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto(route);
      await page.waitForLoadState('load');
      // The homepage's hero is a few seconds of its own; what it leaves
      // behind is what this checks.
      if (route === '/') await pastTheHero(page);
      await scrollToEnd(page);

      const stuck = await page.evaluate(() =>
        [...document.querySelectorAll('.reveal:not(.in)')]
          .filter((el) => el.getClientRects().length > 0)
          .map(
            (el) =>
              `${el.getAttribute('class')} (h=${Math.round(el.getBoundingClientRect().height)})`,
          ),
      );
      expect(stuck, `.reveal elements never revealed on ${route}:\n${stuck.join('\n')}`).toEqual(
        [],
      );

      // Polled: something that has just become ready is still at opacity 0
      // for the first frames of its fade (the School of ODD building scene's
      // canvas fades in over 1.2 s and failed a deploy on 2026-12-23).
      await expect
        .poll(async () => (await invisibleContent(page)).map((i) => `${i.cls} h=${i.height}`), {
          timeout: 6_000,
          message: `content left at opacity 0 on ${route}`,
        })
        .toEqual([]);
    });
  }

  test('/school-of-odd — what scroll position hides, it also shows', async ({ page }) => {
    // This page scrubs and loops, so INVISIBLE_BY_DESIGN excuses the heading
    // the 3D mark stands in for, the brief's words, the closing frame's
    // buttons, lines and foot, and the hero copy during a landing. An excuse
    // is only safe if the thing does show when its turn comes: that is
    // asserted here.
    test.setTimeout(90_000); // the walks below count frames, and a busy machine draws few
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    const scrubbed = await page.evaluate(() =>
      document.documentElement.classList.contains('sod-js'),
    );
    test.skip(!scrubbed, 'the plain page scrubs nothing');

    // The heading is hidden only while the 3D mark stands in for it: so the
    // mark is drawn, or the page has fallen back to the heading.
    const sod = page.locator('.sod');
    await expect(sod).toHaveAttribute('data-mark-state', /^(ready|fallback)$/, {
      timeout: 10_000,
    });
    if ((await sod.getAttribute('data-mark-state')) === 'ready') {
      const art = await page.locator('.sod-art').boundingBox();
      expect((art?.width ?? 0) * (art?.height ?? 0), 'the 3D mark has no box').toBeGreaterThan(0);
    }

    // The claim fits the row the page keeps for it.
    const spill = await page.evaluate(() => {
      const claim = document.querySelector<HTMLElement>('.sod-claim')!;
      return claim.scrollHeight - claim.closest<HTMLElement>('.sod-claim-fit')!.clientHeight;
    });
    expect(spill, 'the claim is taller than the row kept for it').toBeLessThanOrEqual(1);

    // Scrolls the pinned section holding `selector` to a share of its run and
    // reads the lowest opacity among the matches. Polled: the page eases its
    // scroll progress, so the first reading is always behind.
    const dimmest = (selector: string, share: number) =>
      page.evaluate(
        ([sel, at]) => {
          const els = [...document.querySelectorAll<HTMLElement>(sel)];
          const box = els[0].closest('[data-scrub]')!.getBoundingClientRect();
          window.scrollTo(0, window.scrollY + box.top + (box.height - window.innerHeight) * at);
          return Math.min(...els.map((el) => Number(getComputedStyle(el).opacity)));
        },
        [selector, share] as const,
      );

    // CI's WebKit draws WebGL in software, so the first frames after the mark
    // mounts can block the page for seconds: the polls get room for that.
    await expect
      .poll(() => dimmest('.sod-brief .sod-w', 0.9), {
        message: 'the brief stays dark in view',
        timeout: 30_000,
      })
      .toBeGreaterThan(0.99);
    await expect
      .poll(() => dimmest('.sod-space-top, .sod-space-foot, .sod-beat-h', 0.03), {
        message: 'the closing frame stays empty',
        timeout: 30_000,
      })
      .toBeGreaterThan(0.99);

    // Every line of the closing frame has its turn somewhere in the first part
    // of the scene, counted with whatever its parents let through. The page
    // eases its progress a share per frame, so a busy machine draws fewer
    // frames, not different ones. The walk counts frames, not seconds: it
    // moves the scroll a hundredth of the scene per frame and looks at every
    // frame, so the progress never skips a line's whole stretch (about a
    // tenth of the scene) unseen.
    const seen = await page.evaluate(async () => {
      const els = [...document.querySelectorAll<HTMLElement>('.sod-beat')];
      const pin = els[0].closest<HTMLElement>('[data-scrub]')!;
      const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
      const progress = () => getComputedStyle(pin).getPropertyValue('--p');
      const goTo = (at: number) => {
        const box = pin.getBoundingClientRect();
        window.scrollTo(0, window.scrollY + box.top + (box.height - window.innerHeight) * at);
      };
      const through = (el: Element) => {
        let o = 1;
        for (let n: Element | null = el; n && n !== pin; n = n.parentElement)
          o *= Number(getComputedStyle(n).opacity);
        return o;
      };
      // From the start of the scene, once the progress has stopped there.
      goTo(0);
      for (let still = 0, last = '', n = 0; still < 3 && n < 600; n++) {
        await frame();
        still = progress() === last ? still + 1 : 0;
        last = progress();
      }
      const most = els.map(() => 0);
      for (let at = 0, n = 0; n < 400 && Math.min(...most) <= 0.99; n++) {
        at = Math.min(at + 0.01, 0.6);
        goTo(at);
        await frame();
        els.forEach((el, i) => (most[i] = Math.max(most[i], through(el))));
      }
      return most;
    });
    expect(Math.min(...seen), 'a line of the closing frame never shows whole').toBeGreaterThan(
      0.99,
    );

    // The end of the page is its beginning, and the hero copy is back once
    // the landing is over.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(() => page.evaluate(() => window.scrollY), { timeout: 15_000 })
      .toBeLessThan(50);
    await expect(page.locator('html')).not.toHaveClass(/sod-arriving/, { timeout: 15_000 });
    await expect(page.locator('.sod-hero-in')).toHaveCSS('opacity', '1');

    // The apply line's longest word fits its card, down to the narrowest phone.
    const spare = () =>
      page.evaluate(() => {
        const line = document.querySelector<HTMLElement>('.sod-cta-line')!;
        const card = getComputedStyle(line.parentElement!);
        const room =
          line.parentElement!.clientWidth -
          parseFloat(card.paddingLeft) -
          parseFloat(card.paddingRight);
        return room - line.scrollWidth;
      });
    expect(await spare(), 'the apply line is wider than its card').toBeGreaterThanOrEqual(0);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await spare(), 'the apply line is wider than its card at 320px').toBeGreaterThanOrEqual(
      0,
    );
  });

  test('/school-of-odd — a tilt leans the page, and a flip does not throw it', async ({ page }) => {
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    const scrubbed = await sodSettled(page);
    test.skip(!scrubbed, 'the plain page has no lean');
    // Where tilt needs a tap (iOS), or the browser has no sensor, there is
    // nothing to dispatch to.
    const listens = await page.evaluate(
      () =>
        typeof DeviceOrientationEvent === 'function' &&
        typeof (DeviceOrientationEvent as unknown as { requestPermission?: unknown })
          .requestPermission !== 'function' &&
        matchMedia('(hover: none) and (pointer: coarse)').matches,
    );
    test.skip(!listens, 'no tilt sensor that answers without a tap');

    // WebKit will not construct a DeviceOrientationEvent from a script, so the
    // reading rides on a plain event: the page reads only beta and gamma.
    // Each reading moves both angles by the same amount, because which of
    // them is "sideways" depends on the screen's angle, and an emulated phone
    // in desktop WebKit can report its screen as turned.
    const tilt = (deg: number) =>
      page.evaluate(
        (d) =>
          window.dispatchEvent(
            Object.assign(new Event('deviceorientation'), { alpha: 0, beta: 45 + d, gamma: d }),
          ),
        deg,
      );
    // How far the page leans, whichever way.
    const leant = () =>
      page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('[data-sod-lean]')!;
        const read = (name: string) => Number(el.style.getPropertyValue(name)) || 0;
        return Math.hypot(read('--sod-lx'), read('--sod-ly'));
      });

    // The first reading is "level"; the second leans from it.
    await tilt(0);
    await tilt(15);
    await expect.poll(leant, { message: 'a tilt does not move the lean' }).toBeGreaterThan(0.1);
    const leaning = await leant();

    // A jump of seventy degrees is the phone flipping, not a lean: it is the
    // new "level", so the lean eases back and never past where it was.
    await tilt(85);
    await expect.poll(leant, { message: 'a flip threw the lean' }).toBeLessThanOrEqual(leaning);
  });

  test('/school-of-odd — a finger leans the page and lets go', async ({ page }) => {
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    const scrubbed = await sodSettled(page);
    test.skip(!scrubbed, 'the plain page has no lean');

    // Plain events, not TouchEvent: WebKit will not construct one from a
    // script. The page reads only touches and clientX/clientY.
    const touch = (type: string, at: [number, number][]) =>
      page.evaluate(
        ([kind, points]) => {
          const list = (points as [number, number][]).map(([x, y]) => ({
            clientX: x * innerWidth,
            clientY: y * innerHeight,
          }));
          const e = new Event(kind as string);
          Object.defineProperty(e, 'touches', { value: list });
          Object.defineProperty(e, 'changedTouches', { value: list });
          window.dispatchEvent(e);
        },
        [type, at] as const,
      );
    const lx = () =>
      page.evaluate(() =>
        Number(
          document
            .querySelector<HTMLElement>('[data-sod-lean]')!
            .style.getPropertyValue('--sod-lx'),
        ),
      );

    // Down in the middle, then across: only the move can pass.
    await touch('touchstart', [[0.5, 0.5]]);
    expect(Math.abs(await lx())).toBeLessThan(0.1);
    await touch('touchmove', [[0.95, 0.5]]);
    await expect.poll(lx, { message: 'a finger does not lean the page' }).toBeGreaterThan(0.5);
    await touch('touchend', []);
    await expect.poll(lx, { message: 'letting go did not let the lean go' }).toBe(0);
  });

  test('/school-of-odd — turned on its side, it starts again plain', async ({ page }) => {
    // A pinned screen needs height, so public/school-of-odd/boot.js loads the
    // page again as plain sections when a phone is turned. It has to land at
    // the top (a scroll position in the pinned page means nothing in the plain
    // one) and leave the browser's own scroll restoring as it was.
    await page.goto('/school-of-odd/');
    await page.waitForLoadState('load');
    const html = page.locator('html');
    // Ready, or given up on after four seconds: only a scrubbed page turns.
    await page.waitForFunction(
      () =>
        document.documentElement.hasAttribute('data-sod-ready') ||
        !document.documentElement.classList.contains('sod-js'),
    );
    const scrubbed = await html.evaluate((el) => el.classList.contains('sod-js'));
    test.skip(!scrubbed, 'the plain page has nothing to turn');

    await page.evaluate(() => window.scrollTo(0, 4000));
    const upright = page.viewportSize() ?? { width: 390, height: 844 };
    const again = page.waitForEvent('load');
    await page.setViewportSize({ width: upright.height, height: upright.width });
    await again;
    await page.waitForTimeout(500); // a restored scroll position would be back by now
    await expect(html).not.toHaveClass(/sod-js/);
    // The top, not where the pinned page was. Chromium has landed 7 px down
    // when the machine was busy, so a tenth of a screen counts as the top.
    const { y, h } = await page.evaluate(() => ({ y: window.scrollY, h: window.innerHeight }));
    expect(y, 'the plain page starts at the top').toBeLessThan(h / 10);
    expect(await page.evaluate(() => history.scrollRestoration)).toBe('auto');
  });

  test('a reveal element taller than the viewport still reveals', async ({ page }) => {
    // The exact shape of failure mode 1: IntersectionObserver's ratio is
    // measured against the *target*, so a target several screens tall can
    // never reach a percentage threshold. The ODDspace showcase is the real
    // instance on this site (over 2500px against a phone viewport). It was
    // on /oddspace until concept/scroll-home gave that page its picture
    // stack, and is on /oddspace/venue.
    // /oddference's speaker grid was one too until it was cut to ten speakers
    // on 2026-09-17; at about 1,400px it is now only a taller-than-viewport
    // check. Since 2026-12-02 that grid lives on /oddference/speakers (the
    // ODDference page shows the same ten as a rolling banner).
    for (const [route, selector] of [['/oddspace/venue', '.space-showcase']] as const) {
      await page.goto(route);
      await page.waitForLoadState('load');

      const target = page.locator(selector).first();
      const box = await target.boundingBox();
      const viewport = page.viewportSize();
      expect(box, `${selector} should exist on ${route}`).not.toBeNull();
      expect(
        box!.height,
        `${selector} is the tall-target regression case — if it is no longer taller than the viewport this test has stopped testing anything`,
      ).toBeGreaterThan(viewport!.height);

      await target.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1200);
      await expect(target).toHaveClass(/\bin\b/);
      await expect(target).toHaveCSS('opacity', '1');
    }
  });

  test('reveal content survives the script failing to run', async ({ page }) => {
    // The progressive-enhancement half: `.reveal`'s hidden state is scoped to
    // html.reveal-js, and Layout.astro's inline head script drops that scope
    // if src/scripts/reveal.ts never reports ready. Simulated here by
    // removing the readiness flag the module sets, which is the observable
    // signature of "the module didn't run".
    await page.addInitScript(() => {
      const strip = () => {
        document.documentElement.removeAttribute('data-reveal-ready');
      };
      document.addEventListener('DOMContentLoaded', strip);
      window.addEventListener('load', strip);
    });
    await page.goto('/oddference');
    await page.waitForLoadState('load');
    // The inline backstop fires at 4s.
    await page.waitForTimeout(5000);

    await expect(page.locator('html')).not.toHaveClass(/reveal-js/);
    const invisible = await invisibleContent(page);
    expect(
      invisible,
      `content still hidden with the reveal module absent:\n${invisible.map((i) => i.cls).join('\n')}`,
    ).toEqual([]);
  });

  test('above-the-fold hero content is never gated on an observer', async ({ page }) => {
    // A hero is the page's first paint and its LCP candidate; it must be
    // visible without waiting for any scroll or observer callback.
    for (const route of ['/', '/oddfest', '/oddference', '/oddspace']) {
      await page.goto(route);
      await page.waitForLoadState('load');
      await page.waitForTimeout(1500);
      const h1 = page.locator('h1').first();
      await expect(h1, `${route} h1 should be painted`).toBeVisible();
      const opacity = await h1.evaluate((el) => {
        let node: HTMLElement | null = el as HTMLElement;
        let min = 1;
        while (node && node !== document.body) {
          min = Math.min(min, parseFloat(getComputedStyle(node).opacity));
          node = node.parentElement;
        }
        return min;
      });
      expect(opacity, `${route} h1 is transparent through an ancestor`).toBeGreaterThan(0.9);
    }
  });
});
