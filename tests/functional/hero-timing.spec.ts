import { test, expect } from '../base';
import type { BrowserContext, Page } from '@playwright/test';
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

  The second readings: no timer came either, from under a second to the
  fifteenth, and none of that time was in a frame callback or a drawing call.
  The page itself stands still, in something the browser does. So the line
  now also says what the page did just before and just after (every call to
  a film and every event from one, and any callback that took long), and
  WebKit runs it twice more, once with the stage drawn by the page's own
  layers and once without the films, to see which of the two it takes.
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
      trace: [at: number, what: string, ms?: number][];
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
    trace: [] as [number, string, number?][],
  });
  const say = (at: number, what: string, ms?: number) => {
    if (hero.trace.length < 4000) hero.trace.push([at, what, ms]);
  };
  // What the page does with its films, and what they answer.
  const film = (v: unknown) => `#${[...document.querySelectorAll('video')].indexOf(v as never)}`;
  const media = window.HTMLMediaElement?.prototype;
  for (const name of ['play', 'pause', 'load'] as const) {
    const real = media?.[name] as ((...a: unknown[]) => unknown) | undefined;
    if (!real) continue;
    media[name] = function (this: HTMLMediaElement, ...a: unknown[]) {
      const t = performance.now();
      try {
        return real.apply(this, a);
      } finally {
        say(t, `${name}()${film(this)}`, performance.now() - t);
      }
    } as never;
  }
  for (const name of ['src', 'currentTime', 'preload', 'muted']) {
    const d = media && Object.getOwnPropertyDescriptor(media, name);
    if (!d?.set) continue;
    const set = d.set;
    Object.defineProperty(media, name, {
      ...d,
      set(this: HTMLMediaElement, value: unknown) {
        const t = performance.now();
        try {
          set.call(this, value);
        } finally {
          say(t, `${name}=${film(this)}`, performance.now() - t);
        }
      },
    });
  }
  for (const type of [
    'loadstart',
    'loadedmetadata',
    'loadeddata',
    'canplay',
    'playing',
    'pause',
    'waiting',
    'stalled',
    'suspend',
    'seeking',
    'seeked',
    'emptied',
    'abort',
    'error',
  ])
    document.addEventListener(
      type,
      (e) =>
        e.target instanceof HTMLMediaElement && say(performance.now(), `${type}${film(e.target)}`),
      true,
    );
  // A drawing context taken away, which is how a browser ends a wait of its own.
  for (const type of ['webglcontextlost', 'webglcontextrestored', 'contextlost', 'contextrestored'])
    document.addEventListener(type, () => say(performance.now(), type), true);
  // Any of the page's own callbacks that took long, by what called it.
  const long = <F extends (...a: never[]) => unknown>(kind: string, run: F): F =>
    function (this: unknown, ...a: never[]) {
      const t = performance.now();
      try {
        return run.apply(this, a);
      } finally {
        const ms = performance.now() - t;
        if (ms > 150) say(t, `${kind} took`, ms);
      }
    } as F;
  const wrapped = new WeakMap<object, Map<string, EventListener>>();
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (typeof listener !== 'function') return add.call(this, type, listener, options);
    const byType = wrapped.get(listener) ?? new Map<string, EventListener>();
    wrapped.set(listener, byType);
    if (!byType.has(type)) byType.set(type, long(`on ${type}`, listener));
    return add.call(this, type, byType.get(type)!, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    const w = typeof listener === 'function' ? wrapped.get(listener)?.get(type) : undefined;
    return remove.call(this, type, w ?? listener, options);
  };
  for (const name of ['setTimeout', 'setInterval'] as const) {
    const real = window[name] as (run: TimerHandler, ...a: unknown[]) => number;
    window[name] = ((run: TimerHandler, ...a: unknown[]) =>
      real(typeof run === 'function' ? long(name, run as () => unknown) : run, ...a)) as never;
  }
  for (const name of ['ResizeObserver', 'IntersectionObserver', 'MutationObserver'] as const) {
    const Real = window[name] as unknown as new (run: () => unknown, ...a: unknown[]) => object;
    if (!Real) continue;
    (window as unknown as Record<string, unknown>)[name] = class extends Real {
      constructor(run: () => unknown, ...a: unknown[]) {
        super(long(name, run), ...a);
      }
    };
  }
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
      const ms = performance.now() - t;
      hero.inFrames += ms;
      if (ms > 150) say(t, 'a frame took', ms);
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
  // What was said within half a second before the longest stand and just
  // after it, and everything that took long, whenever it was.
  const [stood, from] = hero?.gap.timer ?? [0, 0];
  const told = (hero?.trace ?? [])
    .filter(
      ([at, , ms]) =>
        (ms ?? 0) > 150 ||
        (at > from - 600 && at < from + 100) ||
        (at > from + stood - 100 && at < from + stood + 400),
    )
    .sort((a, b) => a[0] - b[0])
    .slice(0, 70)
    .map(([at, what, ms]) => `${whole(at)} ${what}${ms === undefined ? '' : ` ${whole(ms)}ms`}`);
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
      .map((v) => `${v.readyState}${v.paused ? 'p' : ''}@${v.currentTime.toFixed(1)}`)
      .join(' '),
    platform: navigator.platform,
    told: told.join('; '),
  };
};

type How = { intercepted?: boolean; asked?: boolean; url?: string; films?: boolean };

/** Opens the homepage, lets the hero come together, sends it on and reads what was measured. */
async function timing(page: Page, context: BrowserContext, how: How) {
  if (how.intercepted)
    await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
  if (how.films === false) await page.route(/\.(mp4|webm)(\?|$)/, (route) => route.abort());
  await context.addInitScript((answered) => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    if (answered) localStorage.setItem('odd_analytics_consent_v1', 'denied');
  }, !how.asked);
  await page.addInitScript(measure);
  await page.goto(how.url ?? '/');
  await expect(page.locator('html'))
    .toHaveClass(/cover-seen/, { timeout: 25_000 })
    .catch(() => {});
  const left = await pastTheHero(page).then(
    () => true,
    () => false,
  );
  return { left, measured: await page.evaluate(report) };
}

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
      const { left, measured } = await timing(page, context, { intercepted, asked });
      console.log(`[hero-timing] ${browserName}, ${how}: ${JSON.stringify(measured)}`);
      expect(measured.at?.['cover-seen'], JSON.stringify(measured)).toBeLessThan(10_000);
      expect(left, JSON.stringify(measured)).toBe(true);
    });
  }

// Readings only, for the log: they assert nothing, and are taken twice because
// the first tests of a run have not stood still where the later ones did.
for (const round of [1, 2])
  for (const [how, with_] of [
    ['as it is', {}],
    ['drawn by the page’s own layers', { url: '/?tune=stage-gl:0' }],
    ['without the films', { films: false }],
  ] as const)
    test(`where the hero's time goes in WebKit, ${how} (reading ${round})`, async ({
      page,
      context,
      browserName,
    }) => {
      test.skip(browserName !== 'webkit', 'only CI’s WebKit stands still');
      test.setTimeout(90_000);
      const { measured } = await timing(page, context, with_);
      console.log(`[hero-timing] ${browserName}, ${how}: ${JSON.stringify(measured)}`);
    });
