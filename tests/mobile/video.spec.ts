import { test, expect, type Page } from '@playwright/test';
import { pastTheHero } from '../home';
import { suppressInterruptions } from './helpers';

/*
  Video lifecycle — the real component behaviour, not "a <video> element
  exists", which proves nothing about what a visitor actually sees.

  The invariant every assertion here defends is the one src/scripts/
  autoplay-video.ts was written to guarantee: **something real is always on
  screen**. Either the poster is the visible layer, or the video is genuinely
  playing. Never neither, and never a video shown on the strength of an
  intention rather than a decoded frame.

  This matters cross-engine and not just in principle: WebKit's autoplay
  policy refuses more often than Chromium's, so the poster-retention path is
  the *normal* path there rather than an edge case.
*/

// concept/scroll-home: the homepage's film previews (VideoAndPictures) are on
// no page while the homepage is the stage, so '/' is no longer in this list.
// The stage's own film has its tests at the end of this file.
const STAGES = [
  { route: '/oddfest', name: 'ODDfest hero' },
  { route: '/oddference', name: 'ODDference hero' },
];

// A looping film by its file: the wide preview, or the upright cut a phone
// gets since concept/scroll-home (with an HEVC twin where the browser plays
// that, film-file.ts). Not the full film, which only the film dialog opens.
const LOOPING_FILM = /-(aftermovie-preview|2026-mobile(-hevc)?)\.mp4$/;
const ODDFEST_LOOP = /\/oddfest-2026-(aftermovie-preview|mobile(-hevc)?)\.mp4$/;

interface StageState {
  state: string | null;
  posterVisible: boolean;
  videoVisible: boolean;
  playing: boolean;
  readyState: number;
  currentTime: number;
  errorCode: number | null;
  muted: boolean;
  playsInline: boolean;
}

async function readStage(page: Page): Promise<StageState[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-video-stage]')].map((stage) => {
      const video = stage.querySelector('video') as HTMLVideoElement | null;
      const poster = stage.querySelector<HTMLElement>('[data-video-poster]');
      const vcs = video ? getComputedStyle(video) : null;
      return {
        state: stage.getAttribute('data-video-state'),
        posterVisible: !!poster && parseFloat(getComputedStyle(poster).opacity) > 0.5,
        videoVisible: !!vcs && vcs.visibility !== 'hidden' && parseFloat(vcs.opacity) > 0.5,
        playing: !!video && !video.paused && video.readyState >= 2 && video.currentTime > 0,
        readyState: video?.readyState ?? -1,
        currentTime: video?.currentTime ?? -1,
        errorCode: video?.error?.code ?? null,
        muted: !!video?.muted,
        playsInline: !!video?.playsInline,
      };
    }),
  );
}

async function bringStageIntoView(page: Page) {
  await page.evaluate(() =>
    document.querySelector('[data-video-stage]')?.scrollIntoView({ block: 'center' }),
  );
}

/*
  Playwright's WebKit refuses a muted preview's play() until the page has had
  some input (measured 2026-10-04: the /oddfest hero never played there
  without it, even held back a second), although WebKit's published policy
  lets muted video autoplay. So a test that needs real playback presses a key
  first — Shift does nothing on this site — and holds every preview back
  until it has, and WebKit plays instead of skipping.
*/
async function gotoAfterInput(page: Page, route: string) {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(LOOPING_FILM, async (r) => {
    await held;
    await r.continue();
  });
  // Not 'load': a <video> still fetching may hold the load event back.
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await page.keyboard.press('Shift');
  release();
}

for (const { route, name } of STAGES) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      await suppressInterruptions(page);
    });

    test('poster is the initial state, before any playback', async ({ page }) => {
      await page.goto(route);
      // Read as early as possible: the poster must already be the rendering,
      // not something restored after a failure.
      const stages = await readStage(page);
      expect(stages.length).toBeGreaterThan(0);
      for (const s of stages) {
        expect(s.state, 'stage should start in the poster state').toBe('poster');
        expect(s.posterVisible, 'poster must be visible at load').toBe(true);
      }
    });

    test('never shows an empty frame — poster or real playback, always', async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState('load');
      await bringStageIntoView(page);
      await page.waitForTimeout(5000);

      for (const s of await readStage(page)) {
        expect(
          s.posterVisible || s.playing,
          `nothing trustworthy on screen: state=${s.state} posterVisible=${s.posterVisible} ` +
            `playing=${s.playing} readyState=${s.readyState} t=${s.currentTime} err=${s.errorCode}`,
        ).toBe(true);

        // The specific regression: the video layer promoted over a poster
        // that is gone, while nothing is actually playing.
        if (s.videoVisible && !s.posterVisible) {
          expect(
            s.playing,
            `video is the only visible layer but is not playing (readyState=${s.readyState}, t=${s.currentTime})`,
          ).toBe(true);
        }
      }
    });

    test('a video only becomes visible once it is really playing', async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState('load');
      await bringStageIntoView(page);
      await page.waitForTimeout(5000);

      for (const s of await readStage(page)) {
        if (s.state === 'playing') {
          expect(s.playing, 'state=playing must mean decoded and advancing').toBe(true);
          expect(s.readyState).toBeGreaterThanOrEqual(2);
          expect(s.errorCode).toBeNull();
        } else {
          expect(s.videoVisible, 'a non-playing stage must not show its video layer').toBe(false);
        }
      }
    });

    test('inline autoplay attributes survive to runtime', async ({ page }) => {
      // Without both of these iOS refuses inline playback outright and
      // Chromium refuses unmuted autoplay — the two settings the whole
      // approach depends on.
      await page.goto(route);
      await page.waitForLoadState('load');
      for (const s of await readStage(page)) {
        expect(s.muted, 'video must stay muted').toBe(true);
        expect(s.playsInline, 'video must stay playsinline').toBe(true);
      }
    });

    test('playback pauses when the stage leaves the viewport', async ({ page }) => {
      await gotoAfterInput(page, route);
      await page.waitForLoadState('load');
      await bringStageIntoView(page);
      await page.waitForTimeout(5000);

      const before = (await readStage(page))[0];
      test.skip(!before.playing, 'playback never started in this engine — nothing to pause');

      await page.evaluate(() => {
        const stage = document.querySelector('[data-video-stage]') as HTMLElement;
        // Far enough that the 200px load margin can't keep it active.
        window.scrollTo(0, stage.offsetTop + stage.offsetHeight + window.innerHeight * 3);
      });
      await page.waitForTimeout(1500);
      const away = await page.evaluate(
        () => (document.querySelector('[data-video-stage] video') as HTMLVideoElement).paused,
      );
      expect(away, 'offscreen video should be paused').toBe(true);
    });

    test('play() rejection is handled, not thrown', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      // Force every play() attempt to reject, the way a strict autoplay
      // policy does.
      await page.addInitScript(() => {
        const proto = HTMLMediaElement.prototype;
        proto.play = function play() {
          return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
        };
      });
      await page.goto(route);
      await page.waitForLoadState('load');
      await bringStageIntoView(page);
      await page.waitForTimeout(4000);

      expect(errors, `uncaught error from a rejected play(): ${errors.join('; ')}`).toEqual([]);
      for (const s of await readStage(page)) {
        expect(s.state, 'a refused autoplay must keep the poster').toBe('poster');
        expect(s.posterVisible).toBe(true);
        expect(s.videoVisible).toBe(false);
      }
      // Only play() was refused and the file is fine, so where the browser can
      // decode it the film is drawn over the poster instead (film-frames.ts,
      // concept/scroll-home): then something moves, and it can be paused.
      // Where it cannot, nothing moves and there is nothing to pause. Never a
      // pause button over a still picture.
      await expect
        .poll(() =>
          page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('[data-video-stage]')].map(
              (stage) =>
                !!stage.querySelector('canvas[data-frames]') ===
                !stage.querySelector<HTMLElement>('.video-toggle')?.hidden,
            ),
          ),
        )
        .not.toContain(false);
    });

    test('a film drawn under a refused autoplay stops at its pause button', async ({ page }) => {
      await page.addInitScript(() => {
        HTMLMediaElement.prototype.play = function play() {
          return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
        };
      });
      await page.goto(route);
      await page.waitForLoadState('load');
      await bringStageIntoView(page);
      const toggle = page.locator('[data-video-stage] .video-toggle').first();
      const drawn = await toggle
        .waitFor({ state: 'visible', timeout: 8000 })
        .then(() => true)
        .catch(() => false);
      test.skip(!drawn, 'this engine cannot draw the film itself, so nothing moves');

      // What is on the canvas, as a number that changes when the picture does.
      const picture = () =>
        page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>(
            '[data-video-stage] canvas[data-frames]',
          );
          const ctx = canvas?.getContext('2d');
          if (!canvas || !ctx) return -1;
          const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let sum = 0;
          for (let i = 0; i < data.length; i += 997) sum += data[i];
          return sum;
        });
      const first = await picture();
      await expect.poll(picture, 'the drawn film moves').not.toBe(first);

      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-label', /^Play /);
      await page.waitForTimeout(600); // a frame already on its way lands
      const stopped = await picture();
      await page.waitForTimeout(1500);
      expect(await picture(), 'paused, the drawn film stands still').toBe(stopped);

      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-label', /^Pause /);
      await expect.poll(picture, 'and goes on again').not.toBe(stopped);
    });

    test('an unloadable video keeps the poster', async ({ page }) => {
      await page.route('**/*.mp4', (r) => r.abort());
      await page.goto(route);
      await page.waitForLoadState('load');
      await bringStageIntoView(page);
      await page.waitForTimeout(4000);

      for (const s of await readStage(page)) {
        expect(s.posterVisible, 'poster must survive a failed video fetch').toBe(true);
        expect(s.videoVisible, 'a video that never loaded must not be shown').toBe(false);
      }
    });
  });
}

/*
  2026-10-04: loading and playing are separate decisions (autoplay-video.ts).
  Each test below failed against the previous single-observer version.
  A test that needs real playback still skips itself when the engine never
  started any (a Chromium without H.264, as on the Linux runners).
*/
test.describe('the lifecycle around playback', () => {
  test.beforeEach(async ({ page }) => {
    await suppressInterruptions(page);
  });

  const hero = (page: Page) =>
    page.evaluate(() => {
      const stage = document.querySelector('.oddfest-hero') as HTMLElement;
      const v = stage.querySelector('video') as HTMLVideoElement;
      return {
        state: stage.dataset.videoState,
        playing: !v.paused,
        reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    });

  // Whether the hero has asked for its preview is read off the network, not
  // the element: an engine that cannot decode the file drops the src again
  // (markFailed), so currentSrc can't tell a refused load from no load.
  test('a preview that finishes loading offscreen does not start playing', async ({ page }) => {
    // Hold the file until the visitor has scrolled past the hero. The old
    // code called play() the moment the load finished, wherever they were.
    // The key press is what lets WebKit play at all (gotoAfterInput), so a
    // wrongly timed play() fails there too rather than being refused.
    let release!: () => void;
    let asked = false;
    const held = new Promise<void>((r) => (release = r));
    await page.route(ODDFEST_LOOP, async (route) => {
      asked = true;
      await held;
      await route.continue();
    });
    await page.goto('/oddfest', { waitUntil: 'domcontentloaded' });
    await page.keyboard.press('Shift');
    // On screen until it has asked for the file (a slow CI page may not have
    // yet), then off screen before the file arrives.
    await expect.poll(() => asked, 'the hero starts loading while it is on screen').toBe(true);
    // Five screens down. Not the very end: since concept/scroll-home the page
    // is a loop, and its end is the hero again (roll.ts). And not just past
    // the hero's own height: the hero holds for two screens while the page's
    // first words roll over it.
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 5));
    await page.waitForTimeout(500);
    expect(
      await page.evaluate(
        () => document.querySelector('.oddfest-hero')!.getBoundingClientRect().bottom,
      ),
      'the hero is off screen when its film arrives',
    ).toBeLessThanOrEqual(0);
    release();
    await page.waitForTimeout(3000);
    expect((await hero(page)).playing, 'nothing plays while it is offscreen').toBe(false);
  });

  // 2026-10-06. Playwright's WebKit refuses a muted play() with no input yet,
  // the same refusal an iPhone in Low Power Mode gives. The old code dropped
  // the video on that refusal, so the visitor's first tap changed nothing.
  // The first outcome is read off the console, not polled with
  // page.evaluate(): WebKit counts an evaluate as user input, which would let
  // the first play() through and leave nothing refused to test.
  test('a refused autoplay starts on the first tap or key press', async ({ page }) => {
    await page.addInitScript(() => {
      const say = (m: string) => console.log(`video-outcome:${m}`);
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        const p = play.call(this);
        p.then(
          () => say('playing'),
          (e: DOMException) => e.name === 'NotAllowedError' && say('refused'),
        );
        return p;
      };
      document.addEventListener(
        'error',
        (e) => e.target instanceof HTMLVideoElement && say('failed'),
        true,
      );
    });
    const outcome = page.waitForEvent('console', {
      predicate: (m) => m.text().startsWith('video-outcome:'),
      timeout: 15000,
    });
    await page.goto('/oddfest', { waitUntil: 'domcontentloaded' });
    const first = (await outcome).text().split(':')[1];
    test.skip(first === 'playing', 'this engine autoplays without input; nothing was refused');
    test.skip(first === 'failed', 'this engine cannot play the file');

    await page.keyboard.press('Shift');
    await expect
      .poll(() => hero(page), { timeout: 8000 })
      .toMatchObject({ state: 'playing', playing: true });
  });

  test('a hidden tab pauses the preview and showing it again resumes it', async ({ page }) => {
    await gotoAfterInput(page, '/oddfest');
    await page.waitForTimeout(5000);
    test.skip(!(await hero(page)).playing, 'playback never started in this engine');

    const setHidden = (hidden: boolean) =>
      page.evaluate((h) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await setHidden(true);
    expect((await hero(page)).playing).toBe(false);
    await setHidden(false);
    await expect.poll(async () => (await hero(page)).playing).toBe(true);
  });

  test('reduced motion turned on shows the poster; turned off plays again', async ({ page }) => {
    await gotoAfterInput(page, '/oddfest');
    await page.waitForTimeout(5000);
    test.skip((await hero(page)).state !== 'playing', 'playback never started in this engine');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    // matchMedia itself, in the page: the guard that the change really landed.
    await expect.poll(async () => (await hero(page)).reduce).toBe(true);
    await expect.poll(() => hero(page)).toMatchObject({ state: 'poster', playing: false });

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(async () => (await hero(page)).reduce).toBe(false);
    // The old code left the poster for good here.
    await expect
      .poll(() => hero(page), { timeout: 8000 })
      .toMatchObject({ state: 'playing', playing: true });
  });

  test('a page opened under reduced motion loads its preview once that is switched off', async ({
    page,
  }) => {
    let asked = false;
    await page.route(ODDFEST_LOOP, (route) => {
      asked = true;
      return route.continue();
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/oddfest');
    await page.waitForLoadState('load');
    await page.waitForTimeout(1000);
    expect(asked, 'nothing is fetched under reduced motion').toBe(false);

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(() => asked, 'switched off, the preview loads').toBe(true);
  });

  test('the pause button stops a preview, and it stays stopped', async ({ page }) => {
    // The ODDfest hero's: the homepage's film cards, where this used to run,
    // are on no page while the homepage is the stage (concept/scroll-home).
    await gotoAfterInput(page, '/oddfest');
    await bringStageIntoView(page);
    await page.waitForTimeout(5000);
    const first = () =>
      page.evaluate(
        () => !(document.querySelector('[data-video-stage] video') as HTMLVideoElement).paused,
      );
    test.skip(!(await first()), 'playback never started in this engine');

    const toggle = page.locator('[data-video-stage] .video-toggle').first();
    await expect(toggle).toBeVisible();
    // What it pauses, after this word, is the component's own label.
    await expect(toggle).toHaveAttribute('aria-label', /^Pause /);
    await toggle.click();
    expect(await first()).toBe(false);
    await expect(toggle).toHaveAttribute('aria-label', /^Play /);
    // Pressing it must not also open the page's full film.
    await expect(page.locator('#film-dialog')).not.toHaveAttribute('open', '');

    // Off screen and back is not a reason to start again.
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 5));
    await page.waitForTimeout(800);
    await bringStageIntoView(page);
    await page.waitForTimeout(1500);
    expect(await first(), 'a paused preview stays paused').toBe(false);

    await toggle.click();
    await expect.poll(first).toBe(true);
  });
});

// concept/scroll-home: a page's first words roll over its hero while the film
// goes on behind them, for as long as the words take to pass (the longer the
// narrower the screen). What moves beside something being read has to be
// stoppable (WCAG 2.2.2), so the pause button is there through all of it, a
// press reaches it through the words that pass over it, and pressing it does
// not move the page. (Looked at one, one and a half and two screens down
// until 2026-12-24: on an iPhone the words stood on the button in between.)
for (const route of ['/oddfest', '/oddference']) {
  test(`${route}: the film's pause button stays within reach under the page's first words`, async ({
    page,
  }) => {
    await suppressInterruptions(page);
    await gotoAfterInput(page, route);
    await page.waitForLoadState('load');
    const toggle = page.locator('[data-video-stage] .video-toggle').first();
    const shown = await toggle
      .waitFor({ state: 'visible', timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    test.skip(!shown, 'no film moves in this engine, so there is nothing to pause');

    for (const part of [0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9]) {
      // At once: the page scrolls smoothly by its stylesheet, and a slow
      // engine was still on its way there when the place was noted below.
      await page.evaluate(
        (k) =>
          window.scrollTo({
            top: Math.round(
              document.querySelector<HTMLElement>('[data-roll-over]')!.offsetHeight * k,
            ),
            behavior: 'instant',
          }),
        part,
      );
      await page.waitForTimeout(400);
      const there = await page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>('[data-video-stage]')!;
        const t = stage.querySelector<HTMLElement>('.video-toggle')!;
        const r = t.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          filmOnScreen: stage.getBoundingClientRect().bottom > window.innerHeight / 2,
          seen: parseFloat(getComputedStyle(t).opacity) > 0.9 && r.height >= 44,
          pressable: !!hit && t.contains(hit),
        };
      });
      expect(there, `${part} of the way through the words`).toEqual({
        filmOnScreen: true,
        seen: true,
        pressable: true,
      });
    }

    const at = await page.evaluate(() => window.scrollY);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-label', /^Play /);
    expect(
      await page.evaluate(
        () => document.querySelector<HTMLVideoElement>('[data-video-stage] video')!.paused,
      ),
    ).toBe(true);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.scrollY), 'the page stays where it was').toBe(at);
  });
}

/*
  concept/scroll-home: the homepage is the stage (ScrollStage.astro), and on a
  phone stage-touch.ts runs its film. The same invariant as above, in the
  stage's own terms: each scene's still is always under its film, and the
  film is only shown (.is-playing) once its clock has moved.
*/
test.describe("the homepage stage's film", () => {
  test.beforeEach(async ({ page }) => {
    await suppressInterruptions(page);
  });

  const scene = (page: Page) =>
    page.evaluate(() => {
      const on = document.querySelector('[data-cap]:not([inert])');
      const at = [...document.querySelectorAll('[data-cap]')].indexOf(on as Element);
      const layer = document.querySelectorAll<HTMLElement>('.stage [data-layer]')[at];
      const still = layer?.querySelector<HTMLImageElement>('img.stage-poster');
      const films = [...document.querySelectorAll<HTMLVideoElement>('.stage video.stage-video')];
      return {
        stillThere:
          !!still &&
          still.complete &&
          still.naturalWidth > 0 &&
          parseFloat(getComputedStyle(still).opacity) > 0.5,
        // A film that is shown without having moved would be an empty frame.
        shownUnplayed: films.filter(
          (v) => v.classList.contains('is-playing') && !(v.currentTime > 0 && v.readyState >= 2),
        ).length,
        shown: films.filter((v) => v.classList.contains('is-playing')).length,
        muted: films.every((v) => v.muted && v.playsInline),
      };
    });

  test('a still is on screen from the start, and a film only shows once it has moved', async ({
    page,
  }) => {
    await page.goto('/');
    await pastTheHero(page);
    await page.waitForTimeout(4000);
    const s = await scene(page);
    expect(s.stillThere, "the scene's still is loaded and in place").toBe(true);
    expect(s.shownUnplayed, 'a film is shown that has not played').toBe(0);
    expect(s.muted, 'every film stays muted and inline').toBe(true);
  });

  test('a refused play() is handled, and the still stays', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function play() {
        return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      };
    });
    await page.goto('/');
    await pastTheHero(page);
    await page.waitForTimeout(4000);
    expect(errors, `uncaught error from a rejected play(): ${errors.join('; ')}`).toEqual([]);
    const s = await scene(page);
    expect(s.stillThere).toBe(true);
    expect(s.shown, 'no film layer is shown when none could play').toBe(0);
  });

  test("the stage's script never comes: the plain stack is there to scroll", async ({ page }) => {
    const errors: string[] = [];
    page.on(
      'pageerror',
      (e) => !/dynamically imported|module script/.test(e.message) && errors.push(e.message),
    );
    await page.route(/_astro\/stage-touch\.[^/]*\.js/, (r) => r.abort());
    await page.goto('/#oddspace');
    await expect(page.locator('html')).toHaveClass(/stage-touch/);
    await expect(page.locator('html')).not.toHaveClass(/stage-js/, { timeout: 15_000 });
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight / innerHeight),
    ).toBeGreaterThan(4);
    await expect(page.locator('#stage-oddference')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('an unloadable film keeps the still', async ({ page }) => {
    await page.route('**/*.mp4', (r) => r.abort());
    await page.goto('/');
    await pastTheHero(page);
    await page.waitForTimeout(4000);
    const s = await scene(page);
    expect(s.stillThere, 'the still must survive a failed film fetch').toBe(true);
    expect(s.shown, 'a film that never loaded must not be shown').toBe(0);
  });
});
