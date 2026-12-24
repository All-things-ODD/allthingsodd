import { test, expect } from '../base';
import { pastTheHero } from '../home';

/*
  How long the homepage's hero takes, measured in the page itself
  (concept/scroll-home, 2026-12-24).

  On CI's WebKit the mark took more than half a minute to come together in the
  tests that intercept requests and leave the cookie question unanswered, and
  nothing could say why: the only Firefox and WebKit this branch is tested in
  are CI's. So each test here asserts what a visitor would notice (the mark is
  whole within ten seconds and leaves when it is sent on) and prints the rest
  to the log as one line: what draws WebGL in that browser, whether the stage
  kept its WebGL drawing or gave the pictures back to the page's own layers
  (scroll-stage.ts), and the frames drawn in each second.

  The first readings (CI, 2026-12-24) showed WebKit drawing no frame at all
  from the second second to the fifteenth, every time the stage's WebGL was
  on. To say what holds the page there, the line also carries the longest
  wait between two frames and between two timers and when each began (a
  timer that kept coming means the page was free and only its frames were
  not), the time spent inside frame callbacks, and the drawing calls that
  took the longest in all.
*/
type Call = { ms: number; worst: number; n: number };
declare global {
  interface Window {
    __hero?: {
      at: Record<string, number>;
      frames: number[];
      gap: { frame: number[]; timer: number[] };
      inFrames: number;
      calls: Record<string, Call>;
    };
  }
}

const measure = () => {
  const hero = (window.__hero = {
    at: {} as Record<string, number>,
    frames: [] as number[],
    gap: { frame: [0, 0], timer: [0, 0] },
    inFrames: 0,
    calls: {} as Record<string, Call>,
  });
  // Every call of these, timed: what the page's drawing costs it.
  const timed = (proto: object | undefined, kind: string, names?: string[]) => {
    if (!proto) return;
    for (const name of names ?? Object.getOwnPropertyNames(proto)) {
      const d = Object.getOwnPropertyDescriptor(proto, name);
      if (!d || typeof d.value !== 'function' || name === 'constructor') continue;
      const real = d.value as (...a: unknown[]) => unknown;
      Object.defineProperty(proto, name, {
        ...d,
        value(this: unknown, ...a: unknown[]) {
          const t = performance.now();
          try {
            return real.apply(this, a);
          } finally {
            const ms = performance.now() - t;
            const c = (hero.calls[`${kind}.${name}`] ??= { ms: 0, worst: 0, n: 0 });
            c.ms += ms;
            c.n++;
            if (ms > c.worst) c.worst = ms;
          }
        },
      });
    }
  };
  timed(window.WebGL2RenderingContext?.prototype, 'gl');
  timed(window.CanvasRenderingContext2D?.prototype, '2d', [
    'fill',
    'stroke',
    'drawImage',
    'fillRect',
    'clearRect',
  ]);
  timed(window.HTMLCanvasElement?.prototype, 'canvas', ['getContext']);
  const realFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (run) =>
    realFrame((now) => {
      const t = performance.now();
      run(now);
      hero.inFrames += performance.now() - t;
    });
  let timerAt = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (now - timerAt > hero.gap.timer[0]) hero.gap.timer = [now - timerAt, timerAt];
    timerAt = now;
  }, 50);
  let frameAt = 0;
  const start = () => {
    const root = document.documentElement;
    const note = () => {
      const now = Math.round(performance.now());
      for (const name of ['stage-js', 'cover-drawn', 'stage-gl', 'cover-seen']) {
        const on = root.classList.contains(name);
        if (on) hero.at[name] ??= now;
        else if (name in hero.at) hero.at[`${name} off`] ??= now;
      }
      if ('cover-drawn' in hero.at && !root.classList.contains('stage-covered'))
        hero.at.left ??= now;
    };
    new MutationObserver(note).observe(root, { attributes: true, attributeFilter: ['class'] });
    const frame = (now: number) => {
      const second = Math.floor(now / 1000);
      hero.frames[second] = (hero.frames[second] ?? 0) + 1;
      if (frameAt && now - frameAt > hero.gap.frame[0]) hero.gap.frame = [now - frameAt, frameAt];
      frameAt = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  if (document.documentElement) return start();
  new MutationObserver((_, self) => {
    if (!document.documentElement) return;
    self.disconnect();
    start();
  }).observe(document, { childList: true });
};

const report = () => {
  const strict = !!document
    .createElement('canvas')
    .getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  const gl = document.createElement('canvas').getContext('webgl2');
  const names = gl?.getExtension('WEBGL_debug_renderer_info');
  const hero = window.__hero;
  const whole = (n: number) => Math.round(n);
  return {
    at: hero?.at,
    frames: [...(hero?.frames ?? [])].map((n) => n ?? 0).join(' '),
    longestWait: hero && {
      frame: `${whole(hero.gap.frame[0])} from ${whole(hero.gap.frame[1])}`,
      timer: `${whole(hero.gap.timer[0])} from ${whole(hero.gap.timer[1])}`,
    },
    inFrames: hero && whole(hero.inFrames),
    calls: Object.entries(hero?.calls ?? {})
      .filter(([, c]) => c.ms > 20)
      .sort(([, a], [, b]) => b.ms - a.ms)
      .slice(0, 8)
      .map(([name, c]) => `${name} ${whole(c.ms)} (${c.n}, worst ${whole(c.worst)})`)
      .join(', '),
    canvases: [...document.querySelectorAll('canvas')]
      .map((c) => `${c.width}x${c.height}`)
      .join(' '),
    webgl: gl ? String(gl.getParameter(gl.RENDERER)) : 'none',
    drawnBy: gl && names ? String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) : 'not told',
    strict,
    films: [...document.querySelectorAll('video')]
      .map((v) => `${v.readyState}${v.paused ? 'p' : ''}`)
      .join(' '),
  };
};

for (const intercepted of [false, true])
  for (const asked of [false, true]) {
    const how = [
      intercepted ? 'requests intercepted' : 'requests left alone',
      asked ? 'the cookie question waiting' : 'the cookie question answered',
    ].join(', ');
    test(`the hero's mark is whole within ten seconds and leaves when sent on (${how})`, async ({
      page,
      context,
      browserName,
    }) => {
      test.setTimeout(90_000);
      if (intercepted)
        await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
      await context.addInitScript((answered) => {
        localStorage.setItem('oddNewsletterPopupSeen', '1');
        if (answered) localStorage.setItem('odd_analytics_consent_v1', 'denied');
      }, !asked);
      await page.addInitScript(measure);
      await page.goto('/');
      await expect(page.locator('html'))
        .toHaveClass(/cover-seen/, { timeout: 25_000 })
        .catch(() => {});
      const left = await pastTheHero(page).then(
        () => true,
        () => false,
      );
      const measured = await page.evaluate(report);
      console.log(`[hero-timing] ${browserName}, ${how}: ${JSON.stringify(measured)}`);
      expect(measured.at?.['cover-seen'], JSON.stringify(measured)).toBeLessThan(10_000);
      expect(left, JSON.stringify(measured)).toBe(true);
    });
  }
