/*
  School of ODD: the page's motion (v6, 2026-12-16).

  One loop measures every [data-scrub] section and writes its scroll progress
  to `--p` (0..1, damped) on that element. Every transform on the page is CSS
  reading that number (see the <style> in src/pages/school-of-odd.astro), so
  there is no per-effect JavaScript here. `--sod-page` (0..1) and `--sod-v`
  (scroll speed, -1..1) are for the same reason, written on the few elements
  that read them.

    data-scrub="pin"   progress through a tall wrapper whose child is pinned
                       under the bar: 0 when the pin starts, 1 when it ends
    data-scrub="view"  progress across the viewport: 0 as the element's top
                       reaches the bottom edge, 1 as its bottom leaves the top

  All of it runs only under `html.sod-js`, which public/school-of-odd/boot.js
  adds when motion is allowed. That script removes the class again if this
  module has not set `data-sod-ready` by DOMContentLoaded plus a short grace
  (window load or 4 seconds, whichever is first), so a failed bundle leaves a
  plain, readable page (design-system rule 5).
*/

import './school-of-odd-door';
import { say } from './say';
import { askTilt, canAskTilt, dropLean, lean, startLean, touch } from './school-of-odd-lean';

const root = document.documentElement;

/*
  What the two 3D files need from here (`turn`, `lean`, `touch`) is handed to
  them, never imported by them. This script runs under a new address on each
  visit (soft-nav.ts); a file that imported it back would fetch the plain
  address and start the whole page a second time, with two wordmarks fighting
  over one canvas.
*/

/** Waits until the browser is idle, a tenth of a second at most. */
const turn = () =>
  new Promise<void>((done) =>
    setTimeout(() => {
      if ('requestIdleCallback' in window) requestIdleCallback(() => done(), { timeout: 100 });
      else done();
    }),
  );

/**
  The same, and not while the page is being scrolled, for a fifth of a second at
  most: what is built far below stays out of the way, and still gets done under
  somebody who never stops.
*/
let scrolled = -Infinity;
addEventListener('scroll', () => (scrolled = performance.now()), { passive: true });
const lull = async () => {
  const asked = performance.now();
  while (performance.now() - scrolled < 100 && performance.now() - asked < 200)
    await new Promise((done) => setTimeout(done, 50));
  await turn();
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

interface Scrub {
  el: HTMLElement;
  pin: boolean;
  cur: number;
  target: number;
}

/**
  One step throwing must not leave `sod-js` on over a dead page. The core (the
  scrub loop, the reveals, the wordmark's fallback timer) is set up first and
  every other step runs through here: a failure is written to
  <html data-sod-error="step: message"> (the ?why panel shows it) and the rest
  carries on.
*/
function guard(step: string, run: () => void) {
  try {
    run();
  } catch (e) {
    record(step, e);
  }
}

function record(step: string, e: unknown) {
  const msg = `${step}: ${e instanceof Error ? e.message : String(e)}`;
  const was = root.getAttribute('data-sod-error') ?? '';
  if (!was.includes(msg)) root.setAttribute('data-sod-error', was ? `${was} | ${msg}` : msg);
}

function start() {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
    }
  ).connection;
  const saveData = connection?.saveData === true;
  // On a 2G line the 3D code is half a minute and the building some minutes:
  // the heading and the photograph stay, as they do on Data Saver.
  const flat = saveData || /2g/.test(connection?.effectiveType ?? '');

  // The wordmark. The <h1> and the bar's text show instead if this has not
  // drawn within five seconds, fails, or the visitor is on Data Saver. The
  // timer starts before anything that could throw.
  const sod = document.querySelector<HTMLElement>('.sod');
  const plain = () => {
    if (sod && !sod.hasAttribute('data-mark-state'))
      sod.setAttribute('data-mark-state', 'fallback');
  };
  if (sod) window.setTimeout(plain, 5000);

  const bar = document.querySelector<HTMLElement>('.sod-bar');
  const scrubs: Scrub[] = [...document.querySelectorAll<HTMLElement>('[data-scrub]')].map((el) => ({
    el,
    pin: el.dataset.scrub === 'pin',
    cur: -1,
    target: 0,
  }));
  const readout = document.querySelector<HTMLElement>('[data-sod-scroll]');
  // The page's two own numbers go on the elements that read them, and only
  // when they change. On <html> every frame made the browser restyle the
  // whole document every frame.
  const progress = document.querySelector<HTMLElement>('.sod-progress');
  const leaners = document.querySelectorAll<HTMLElement>('.sod-run-line, .sod-ghost');
  let pageWas = '';
  let pitchWas = '';
  let raf = 0;
  // Scroll speed in screens per frame, damped: `--sod-v`, -1..1.
  let lastY = window.scrollY;
  let speed = 0;

  // A mouse wheel moves the page in steps; here each step sets a goal and the
  // page glides to it, the way the reference pages scroll. Touch scrolls natively.
  // A box inside the page that can still scroll the way the wheel turned (the
  // cookie panel, a dialog) keeps the wheel for itself.
  const inner = (from: EventTarget | null, dy: number) => {
    for (let n = from instanceof Element ? from : null; n && n !== root; n = n.parentElement) {
      if (n.matches('dialog, [role="dialog"], [data-consent-banner]')) return true;
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) {
        if (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1)
          return true;
      }
    }
    return false;
  };
  const fine = window.matchMedia('(pointer: fine)').matches;
  // Each frame closes a fifth of the gap at 60 Hz, and the same share per
  // second at any other rate.
  let prev = 0;
  let pos = window.scrollY;
  let goal = pos;
  let gliding = 0;
  let quiet = 0;
  const benefits = document.querySelector<HTMLElement>('.sod-steps');
  const benefitButtons = [
    ...(benefits?.querySelectorAll<HTMLButtonElement>('[data-benefit-index]') ?? []),
  ];
  let activeBenefit = 0;
  guard('benefits', () => {
    if (!benefits || benefitButtons.length < 2) return;
    benefitButtons.forEach((button, i) => {
      button.addEventListener('click', () => {
        cancelAnimationFrame(gliding);
        gliding = 0;
        const r = benefits.getBoundingClientRect();
        const barH = bar?.offsetHeight ?? 0;
        const fraction = i / ((benefitButtons.length - 1) * 1.1);
        const travel = Math.max(1, r.height - (window.innerHeight - barH));
        pos = goal = window.scrollY + r.top - barH + travel * fraction;
        window.scrollTo({ top: pos, behavior: 'instant' });
      });
    });
    benefits.dataset.benefitsReady = '';
  });
  const glide = () => {
    pos += (goal - pos) * 0.11;
    const done = Math.abs(goal - pos) < 0.5;
    if (done) pos = goal;
    gliding = done ? 0 : requestAnimationFrame(glide);
    window.scrollTo(0, pos);
  };
  if (fine)
    guard('wheel', () =>
      window.addEventListener(
        'wheel',
        (e) => {
          if (e.ctrlKey || inner(e.target, e.deltaY)) return;
          e.preventDefault();
          if (performance.now() < quiet) return;
          if (!gliding) pos = goal = window.scrollY;
          const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
          const max = root.scrollHeight - window.innerHeight;
          goal = Math.min(max, Math.max(0, goal + e.deltaY * unit));
          gliding ||= requestAnimationFrame(glide);
        },
        { passive: false },
      ),
    );

  // The loop: through the door at the end of the page is the top of the page.
  // By then the film in the doorway fills the frame, and the top of the page
  // is that same film, so the jump is a cut on one picture: the top starts at
  // the doorway's size and pulls back (`sod-arriving` in the page's CSS) while
  // the name flies from its seat in the bar back to the middle (`hold`).
  // Wheel input rests a moment so a flick's tail does not carry into the new
  // round.
  // ponytail: touch scrolling cannot be rested the same way; a hard flick at
  // the end carries a little into the new round.
  const ending = scrubs.find((s) => s.el.hasAttribute('data-sod-scene'));
  const LANDING = 1800;
  let hold = 0;
  let seated = 0.24;
  const again = () => {
    cancelAnimationFrame(gliding);
    gliding = 0;
    pos = goal = 0;
    quiet = performance.now() + 900;
    window.scrollTo({ top: 0, behavior: 'instant' });
    for (const s of scrubs) s.cur = -1;
    lastY = 0;
    speed = 0;
    root.classList.add('sod-arriving');
    const t0 = performance.now();
    const land = (t: number) => {
      const k = clamp01((t - t0) / LANDING);
      hold = seated * (1 - k);
      if (k < 1) requestAnimationFrame(land);
      else window.setTimeout(() => root.classList.remove('sod-arriving'), 500);
    };
    hold = seated;
    requestAnimationFrame(land);
  };

  const frame = (now = performance.now()) => {
    raf = 0;
    // A direct call (after again()) or a restart after a pause has no real
    // frame time to measure.
    let dt = now - prev;
    prev = now;
    if (dt < 4 || dt > 50) dt = 16.67;
    // A mouse keeps its per-frame 0.2; a finger's is the same pull at any refresh rate.
    const ease = fine ? 0.2 : 1 - Math.pow(1 - 0.2, dt / 16.67);
    // Measure everything, then write everything. A write between two
    // measurements makes the browser lay the page out again for the second.
    const vh = window.innerHeight;
    const barH = bar?.offsetHeight ?? 0;
    const y = window.scrollY;
    const max = root.scrollHeight - vh;
    for (const s of scrubs) {
      const r = s.el.getBoundingClientRect();
      s.target = clamp01(
        s.pin
          ? (barH - r.top) / Math.max(1, r.height - (vh - barH))
          : (vh - r.top) / (vh + r.height),
      );
    }
    let moving = false;
    for (const s of scrubs) {
      // First frame lands on the value (a reload mid-page must not animate in).
      const next = s.cur < 0 ? s.target : s.cur + (s.target - s.cur) * ease;
      const settled = Math.abs(s.target - next) < 0.0004;
      const value = settled ? s.target : next;
      if (value !== s.cur) {
        s.cur = value;
        s.el.style.setProperty('--p', value.toFixed(4));
      }
      if (s.el === benefits && benefitButtons.length) {
        const index = Math.min(
          benefitButtons.length - 1,
          Math.floor(value * (benefitButtons.length - 1) * 1.1 + 0.3),
        );
        if (index !== activeBenefit) {
          activeBenefit = index;
          benefitButtons.forEach((button, i) =>
            button.setAttribute('aria-current', i === index ? 'true' : 'false'),
          );
        }
      }
      if (!settled) moving = true;
    }
    if (ending && ending.cur >= 0.97) {
      // Measure again at the top in this same frame, so no frame is painted
      // there with the end's values.
      again();
      frame();
      return;
    }

    const page = (max > 0 ? clamp01(y / max) : 0).toFixed(4);
    if (page !== pageWas) {
      pageWas = page;
      progress?.style.setProperty('--sod-page', page);
      if (readout) say(readout, String(Math.round(Number(page) * 100)).padStart(3, '0'));
    }
    speed += (((y - lastY) / vh) * 9 - speed) * 0.14;
    lastY = y;
    // The loop runs on until this is back at 0, so the pitch it feeds the
    // scenes does not stay stuck after the scrolling stops.
    const pitch = Math.abs(speed) < 0.002 ? 0 : Math.max(-1, Math.min(1, speed));
    lean.v = pitch;
    const lean3 = pitch.toFixed(3);
    if (lean3 !== pitchWas) {
      pitchWas = lean3;
      for (const el of leaners) el.style.setProperty('--sod-v', lean3);
    }
    if (pitch !== 0) moving = true;
    if (moving) raf = requestAnimationFrame(tick);
  };
  // A throw in one frame is recorded and the loop starts again on the next scroll.
  const tick = (now: number) => guard('scroll', () => frame(now));
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  window.addEventListener(
    'scroll',
    () => {
      // Something else moved the page (keys, the scrollbar): let go of the glide.
      if (gliding && Math.abs(window.scrollY - pos) > 4) {
        cancelAnimationFrame(gliding);
        gliding = 0;
      }
      kick();
    },
    { passive: true },
  );
  window.addEventListener('resize', kick);
  kick();

  // Things that rise once as they enter.
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  );
  document.querySelectorAll('[data-sod-in]').forEach((el) => io.observe(el));

  // The core is up. Had it thrown above, this is never set and boot.js drops
  // back to the plain page instead of leaving a dead one.
  root.setAttribute('data-sod-ready', '');

  // From here on, nothing is needed for the page to work.
  guard('lean', startLean);

  // iOS keeps the tilt sensor behind a tap: the pill asks, then goes, whatever
  // the answer. Android and desktop never see it.
  guard('tilt', () => {
    const tiltPill = document.querySelector<HTMLButtonElement>('[data-sod-tilt]');
    // Off since 2026-12-23: on Aki's phone the pill did nothing anyone could see.
    // Back when a tilt visibly moves the mark (BACKLOG, sprint 2).
    const TILT_PILL = false;
    if (!TILT_PILL || !tiltPill || !canAskTilt()) return;
    tiltPill.hidden = false;
    const done = () => {
      tiltPill.hidden = true;
    };
    tiltPill.addEventListener('click', () => void askTilt().then(done, done));
  });

  // Loader counter, in step with the CSS that lifts the loader.
  guard('loader', () => {
    const count = document.querySelector<HTMLElement>('[data-sod-count]');
    if (!count) return;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = clamp01((t - t0) / 600);
      say(count, String(Math.round(k * k * (3 - 2 * k) * 100)).padStart(3, '0'));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  // What nobody waits for comes after the page's first frame, each on a turn of
  // its own: a clock of another time zone alone takes a phone a frame or three.
  const later = (step: string, run: () => void) =>
    void turn().then(() => {
      if (sod?.isConnected) guard(step, run);
    });

  // Helsinki time in the bar.
  later('clock', () => {
    const clock = document.querySelector<HTMLElement>('[data-sod-clock]');
    if (!clock) return;
    const asked = new Worker(new URL('./school-of-odd-clock.ts', import.meta.url));
    asked.onerror = () => record('clock', 'no time zone');
    asked.onmessage = ({ data }: MessageEvent<number>) => {
      asked.terminate();
      const show = () => {
        if (!document.hidden) say(clock, new Date(Date.now() + data).toISOString().slice(11, 19));
      };
      show();
      window.setInterval(show, 1000);
    };
  });

  guard('mark', () => {
    if (!sod) return;
    if (flat) return plain();
    const open = scrubs.find((s) => s.el.classList.contains('sod-open'));
    const mount = async () => {
      // Reuse the same context in Three. Skip its bundle when only software
      // rendering is available, leaving the animated type and film in place.
      const canvas = sod.querySelector<HTMLCanvasElement>('canvas[data-sod-mark]');
      const context = canvas?.getContext('webgl2', {
        alpha: true,
        antialias: true,
        failIfMajorPerformanceCaveat: true,
      });
      if (!context) return plain();
      canvas!.dataset.gl = ''; // let go of in soft-nav.ts
      // three.js starts with the letters' outlines, the rest on a turn of its own.
      await import('./school-of-odd-type');
      await turn();
      const m = await import('./school-of-odd-mark');
      await turn();
      // Left for another page meanwhile (soft-nav.ts).
      if (!sod.isConnected) return;
      seated = m.DOCK_TO;
      await m.mountMark(sod, context, () => Math.max(open?.cur ?? 0, hold), {
        lean,
        touch,
        turn,
        left: dropLean,
      });
    };
    // The page's own words, picture and scroll first: the 3D library is as big
    // as the rest of the page together, and its turn comes once everything the
    // page opens with is here and the browser has nothing better to do. The
    // heading stands in its place meanwhile.
    const begin = () =>
      void turn()
        .then(mount)
        .catch((e) => {
          if (!sod.isConnected) return;
          record('mark', e);
          plain();
        });
    if (document.readyState === 'complete') begin();
    else window.addEventListener('load', begin, { once: true });
  });

  later('scene', () => {
    const scene = document.querySelector<HTMLElement>('[data-sod-scene]');
    const sceneScrub = scrubs.find((s) => s.el === scene);
    if (!scene || !sceneScrub || flat) return;
    let asked = false;
    const mount = () => {
      if (asked) return;
      asked = true;
      near.disconnect();
      import('./school-of-odd-scene')
        .then(async (m) => {
          await turn();
          if (!scene.isConnected) return;
          const light = lead < 6 || (connection?.downlink ?? 10) < 5;
          await m.mountScene(scene, () => Math.max(0, sceneScrub.cur), {
            lean,
            touch,
            // Somebody who is there already waits for it: no more holding back.
            turn: () => (sceneScrub.cur > 0 ? turn() : lull()),
            light,
            lead,
          });
        })
        .catch(() => scene.setAttribute('data-scene-state', 'poster'));
    };
    // Start several viewports before the final scene. A visitor who only
    // reads the introduction shouldn't fetch or decode both city models.
    const lead = /2g|3g/.test(connection?.effectiveType ?? '') ? 3 : 6;
    const near = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) mount();
      },
      { rootMargin: `${Math.ceil(window.innerHeight * lead)}px 0px` },
    );
    near.observe(scene);
  });
}

// Days to the deadline, counted in the visitor's browser so a cached page
// never shows yesterday's number. Hidden once the day has passed.
const left = document.querySelector<HTMLElement>('[data-sod-left]');
if (left) {
  const days = Math.ceil(
    (Date.parse(`${left.dataset.sodLeft}T23:59:59+02:00`) - Date.now()) / 86_400_000,
  );
  const text = days === 1 ? left.dataset.one : left.dataset.many;
  if (days > 0 && text) {
    left.textContent = text.replace('{n}', String(days));
    left.hidden = false;
  }
}

if (root.classList.contains('sod-js')) start();

export {};
