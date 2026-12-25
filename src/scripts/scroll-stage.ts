/*
  Drives ScrollStage.astro (concept/scroll-home, 2026-12-21).

  Scroll position inside the stage → p, from 0 (first panel) to n − 1 (last).
  Each layer i gets --t (how far it has wiped in over the one before) and --o
  (how far the next one has covered it); each caption gets its distance from
  p as --d and an opacity --a. Only the films on screen play: the panel you
  are on and, during a wipe, the one coming in. The next one is loaded ahead.

  Films follow autoplay-video.ts's rule: the poster is the truth until
  playback is proven, reduced motion never loads a film, Data Saver neither.
  Reduced motion also turns the wipe into a cut at the halfway point.

  2026-12-22: where WebGL2 runs, stage-gl.ts draws the pictures instead (the
  next film opens inside the ODD mark) and the layers are only its sources.
  The address follows the panel (/#oddference opens the homepage there), a
  scroll left halfway settles on the nearest panel, and the first visit in a
  tab opens from Ink through the mark.
*/
import { stageExtras } from './stage-extras';
import { stageCover } from './stage-cover';
import { stageHint, stageHintSeen } from './stage-hint';
import { stageHold } from './stage-hold';
import { sayName } from './stage-names';
import {
  handOffPicture,
  holdFilm,
  nameLeft,
  onButton,
  plainClick,
  takeHandOff,
  whenLeft,
} from './stage-leave';
import { ms, num } from './tuning';
import { openFilm } from './film-file';
import { go as goTo, warm } from './soft-nav';
import { scrollableInside } from './wheel-loop';
import { beat, enterOf, lightAt } from './stage-story';
import { wheelPush } from './wheel-push';
import { TOUCH, hardwareGL, pace, setVar } from './screen';
import { touchStage } from './stage-touch';
import { createStageGL, drawable, frameOf, type Shot } from './stage-gl';
import { scope } from './page-scope';

const stage = document.querySelector<HTMLElement>('[data-stage]');

// A finger has a stage of its own; this one is for a mouse, a trackpad and keys.
if (stage && TOUCH) touchStage(stage);
else if (stage) {
  const root = document.documentElement;
  root.classList.add('stage-js');

  const layers = [...stage.querySelectorAll<HTMLElement>('[data-layer]')];
  const caps = [...stage.querySelectorAll<HTMLElement>('[data-cap]')];
  const jumps = [...stage.querySelectorAll<HTMLButtonElement>('[data-jump]')];
  const count = stage.querySelector<HTMLElement>('[data-count]');
  const videos = layers.map((l) => l.querySelector<HTMLVideoElement>('video'));
  const n = layers.length;
  // With data-loop the last layer is a copy of the first; the index and the
  // counter only know the real panels.
  const loop = stage.hasAttribute('data-loop');
  const real = loop ? n - 1 : n;
  const ids = (stage.dataset.ids ?? '').split(' ');

  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  const TALL = window.matchMedia('(max-aspect-ratio: 4/5)');
  const saveData =
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ===
    true;
  const filmsAllowed = () => !REDUCED.matches && !saveData && !stage.hasAttribute('data-still');

  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  /** How much of a scene's words must be there before they take a press. */
  const PRESSABLE = 0.85;
  const TRAVEL = num('--tune-words-travel', 0.6); // how far the words come and go
  // Ease in-out so the wipe starts and lands softly rather than tracking the
  // wheel linearly.
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

  const sticky = stage.querySelector<HTMLElement>('.stage-sticky')!;
  // The stage sticks under the site nav, so "on the stage" starts at the
  // nav's bottom edge, not the viewport's top.
  // Measured when the page changes size, never while it scrolls.
  let nav = 0;
  let stageTop = 0;
  let stepPx = 1;
  const measure = () => {
    const r = stage.getBoundingClientRect();
    nav = parseFloat(getComputedStyle(sticky).top) || 0;
    stageTop = r.top + scrollY;
    stepPx = r.height / n || 1;
  };
  measure();
  const navH = () => nav;
  const step = () => stepPx;
  const progress = () => clamp((navH() + scrollY - stageTop) / step(), 0, n - 1);

  // ---- pictures drawn by WebGL. The copy at the end of the loop has no film
  // of its own there: it is the first panel's, so the join cannot show.
  // Where the machine draws with its own graphics hardware. In software every
  // film frame is the page's own time, and the layers do the same job with
  // the browser's: 0 never, 2 on any machine (tuning.css).
  const STAGE_GL = num('--tune-stage-gl', 1);
  const canvas = stage.querySelector<HTMLCanvasElement>('[data-stage-canvas]');
  let gl =
    canvas && !REDUCED.matches && STAGE_GL && (STAGE_GL >= 2 || hardwareGL())
      ? createStageGL(canvas)
      : null;
  const src = (i: number) => (gl && loop && i === n - 1 ? 0 : i);
  const posters = layers.map((l) => l.querySelector<HTMLImageElement>('.stage-poster')!);
  if (gl) posters.forEach((img) => (img.loading = 'eager'));

  // Panels without a film: their photographs take turns, each one slowly
  // coming closer, fetched when the panel is next.
  const HOLD = ms('--tune-photo-turn', 2600);
  const FADE = ms('--tune-photo-fade', 900);
  const reels = layers.map(
    (l) => JSON.parse(l.dataset.reelWide ?? l.dataset.reel ?? '[]') as string[],
  );
  const reelImages: HTMLImageElement[][] = reels.map(() => []);
  // When each panel's photographs began to take turns, on the reel's clock.
  const reelFrom: (number | undefined)[] = reels.map(() => undefined);
  const loadReel = (i: number) => {
    if (reelImages[i].length || !reels[i].length || saveData) return;
    reelImages[i] = reels[i].map((url) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      img.decode().catch(() => {});
      return img;
    });
  };
  /** The photograph on screen now, as its place in the reel. */
  const reelAt = (now: number, len: number) => {
    // Before the first turn: the first photograph, as if it had just come.
    if (now < 0) return { from: 0, to: 1 % len, mix: 0, age: now / HOLD };
    const k = now / HOLD;
    const mix = clamp((k % 1) * (HOLD / FADE) - (HOLD / FADE - 1), 0, 1);
    return { from: Math.floor(k) % len, to: (Math.floor(k) + 1) % len, mix, age: k % 1 };
  };
  // ---- pressed: the film holds its breath, the photographs stop taking turns
  // and the picture leans in (stage-hold.ts).
  const breath = stageHold(() => videos[src(Math.round(progress()) % real)]);
  const near = () => 1 + 0.05 * breath.k;
  let reelNow = performance.now();
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || leaving || !filmsAllowed()) return;
    // A press on a button is for the button, not for the picture.
    if (onButton(e.target, e.clientX, e.clientY)) return breath.pass();
    breath.down();
    // The next world's film is running by the time the window to it opens.
    if (!flying) {
      peeking = true;
      request();
    }
  });
  // Held, the mark opens under the hand: a window into the next world.
  let peeking = false;
  const window_ = { x: 0.5, y: 0.5 };
  ['pointerup', 'pointercancel', 'blur'].forEach((t) => addEventListener(t, () => breath.up()));
  ['pointerup', 'blur'].forEach((t) => addEventListener(t, () => stageHintSeen(breath.k > 0.5)));
  stage.addEventListener('dragstart', (e) => e.preventDefault());
  const shotOf = (panel: number, now: number): Shot | null => {
    const i = src(panel);
    const film = videos[i];
    if (film && film.currentTime > 0 && drawable(film))
      return { from: film, to: film, mix: 0, fromZoom: near(), toZoom: near() };
    const photos = reelImages[i];
    if (photos.length > 1 && photos.every(drawable)) {
      // The first of them is the poster the panel has stood on until now, and
      // it starts as close as the poster was: their arrival cannot be seen.
      reelFrom[i] ??= now + FADE;
      const at = reelAt(now - reelFrom[i]!, photos.length);
      const fade = FADE / HOLD;
      return {
        from: photos[at.from],
        to: photos[at.to],
        mix: at.mix,
        fromZoom: near() + 0.07 * (at.age + fade),
        toZoom: near() + 0.07 * Math.max(0, at.age - 1 + fade),
      };
    }
    const still = posters[i];
    return drawable(still) ? { from: still, to: still, mix: 0, fromZoom: 1, toZoom: 1 } : null;
  };

  // ---- films
  let held = false;
  const wired = new Set<number>();
  const load = (panel: number) => {
    if (panel >= n) return;
    const i = src(panel);
    loadReel(i);
    const v = videos[i];
    if (!v || wired.has(i) || !filmsAllowed()) return;
    const url = (TALL.matches && v.dataset.srcMobile) || v.dataset.src;
    if (!url) return;
    wired.add(i);
    if (!v.src) openFilm(v, url, v.dataset.src, v.dataset.from);
    v.preload = 'auto';
    v.addEventListener(
      'timeupdate',
      () => {
        if (!v.currentTime || v.classList.contains('is-playing')) return;
        v.classList.add('is-playing');
        loadNext();
      },
      { once: false },
    );
  };
  // One at a time (2026-12-24): the next scene's film and photographs wait
  // until the film on screen is running. Asked for together, two films of nine
  // megabytes shared the line and the one on screen started late. A scene
  // that is scrolled to before then is fetched as it comes (setPlaying).
  const loadNext = () => {
    const shown = videos[src(Math.max(0, current))];
    if (!shown || shown.classList.contains('is-playing')) load(current + 1);
  };
  const setPlaying = (wanted: Set<number>) => {
    // Held for the change of page (stage-leave.ts).
    if (held) return;
    videos.forEach((v, i) => {
      if (!v) return;
      if (wanted.has(i) && filmsAllowed() && document.visibilityState === 'visible') {
        load(i);
        if (v.paused) v.play().catch(() => {});
      } else if (!v.paused) {
        v.pause();
      }
    });
  };

  // ---- a jump. From one world straight to another, whichever it is: the one
  // that was chosen opens through the mark, and nothing between the two is
  // passed on the way. The page itself moves once it has landed.
  let leap: { from: number; to: number; k: number } | null = null;
  let wanted: HTMLAnchorElement | null = null; // pressed while its scene was landing
  const leapTo = (to: number) => {
    if (leaving || leap) return;
    const from = Math.round(progress()) % real;
    stopGlide();
    nextBy = 0;
    const land = () => {
      leap = null;
      flying = false;
      const top = stageTop - navH() + to * step();
      lastY = top;
      scrollTo({ top, behavior: 'instant' });
      render();
      landed();
      settle();
      const link = wanted;
      wanted = null;
      link?.click();
    };
    if (from === to) return go(to);
    // Reduce Motion, or nothing to draw it with: a plain cut.
    if (!gl || REDUCED.matches) return land();
    flying = true;
    leap = { from, to, k: 0 };
    breath.drop();
    render();
    const pace = beat(ids[to]).pace * 1.1;
    let t0 = 0;
    const frame = (now: number) => {
      if (!leap) return;
      // Not into the dark: its picture first, but never a long wait.
      if (!shotOf(to, now) && now - asked < 1500) return requestAnimationFrame(frame);
      t0 ||= now;
      leap.k = clamp((now - t0) / pace, 0, 1);
      if (leap.k >= 1) return land();
      render();
      requestAnimationFrame(frame);
    };
    const asked = performance.now();
    requestAnimationFrame(frame);
  };

  // ---- frame
  let current = -1;
  let ticking = false;
  // Put in place of a page (soft-nav.ts): the name on it has been read already.
  let there = !!scope?.soft;

  const render = () => {
    ticking = false;
    const p = progress();
    const reduced = REDUCED.matches;
    setVar(stage, '--step', `${step() * TRAVEL}px`);

    layers.forEach((layer, i) => {
      let t = i === 0 ? 1 : clamp(p - (i - 1), 0, 1);
      let o = i === n - 1 ? 0 : clamp(p - i, 0, 1);
      if (reduced) {
        t = t >= 0.5 ? 1 : 0;
        o = 0;
      } else {
        t = ease(t);
        o = ease(o);
      }
      setVar(layer, '--t', t);
      setVar(layer, '--o', o);
    });

    caps.forEach((cap, i) => {
      const d = leap
        ? i === leap.from
          ? ease(leap.k)
          : i === leap.to
            ? ease(leap.k) - 1
            : 1
        : clamp(p - i, -1, 1);
      const a = clamp(1 - (Math.abs(d) - 0.16) / 0.26, 0, 1);
      setVar(cap, '--d', reduced ? 0 : d);
      setVar(cap, '--sg', d < 0 ? -1 : 1);
      setVar(cap, '--a', reduced ? (Math.abs(d) < 0.5 ? 1 : 0) : a);
      setVar(cap, '--v', a > 0.01 ? 'visible' : 'hidden');
      // Only words that are all but whole can be pressed. Every scene's button
      // stands in the same place, so one that is still coming in must not take
      // a press meant for the one that is on screen.
      setVar(cap, '--pe', (reduced ? Math.abs(d) < 0.5 : a > PRESSABLE) ? 'auto' : 'none');
    });

    // The strike in the index slides off one name as it reaches the next.
    jumps.forEach((b, i) => {
      const d = leap
        ? i === leap.from
          ? leap.k
          : i === leap.to
            ? leap.k - 1
            : 1
        : i === 0 && loop && p > n - 2
          ? p - (n - 1)
          : p - i;
      setVar(b, '--on', reduced ? Number(Math.abs(d) < 0.5) : clamp(1 - Math.abs(d) * 1.6, 0, 1));
      setVar(b, '--from', d < 0 ? '0%' : '100%');
    });

    const active = leap ? (leap.k < 0.5 ? leap.from : leap.to) : Math.round(p);
    if (active !== current) {
      current = active;
      const shownActive = loop && active === n - 1 ? 0 : active;
      jumps.forEach((b, i) => b.setAttribute('aria-current', String(i === shownActive)));
      caps.forEach((c, i) => {
        if (i === active) c.removeAttribute('inert');
        else c.setAttribute('inert', '');
      });
      sayName(caps, (i) => (loop && i === n - 1 ? 0 : i) === shownActive, there);
      there = false;
      if (count)
        count.textContent = `${String(shownActive + 1).padStart(2, '0')} / ${String(real).padStart(2, '0')}`;
      if (filmsAllowed()) {
        load(active);
        loadNext();
      }
      stage.dispatchEvent(new CustomEvent('stage:scene', { detail: ids[shownActive] }));
    }

    const playing = leap
      ? new Set([leap.from, leap.to])
      : new Set([src(Math.floor(p)), src(Math.ceil(p))]);
    if (peeking) playing.add(src(Math.min(n - 1, Math.round(p) + 1)));
    setPlaying(playing);

    if (loop && !leap) wrap();
  };

  // ---- the loop. Arriving on the copy of the first panel is the top of the
  // page again: the copy and the first layer show the same film at the same
  // moment, so the jump is invisible. Whatever the scroll overshot past the
  // copy carries on from the top, so a flick keeps its momentum.
  const wrap = () => {
    const start = stageTop - navH();
    const end = start + (n - 1) * step();
    if (scrollY < end - 0.5) return;
    const first = videos[0];
    const copy = videos[n - 1];
    if (!gl && first && copy && copy.src) {
      if (!first.src) load(0);
      try {
        first.currentTime = copy.currentTime;
      } catch {
        /* not seekable yet: the poster covers it */
      }
    }
    stopGlide();
    lastY -= end - start;
    scrollTo({ top: start + Math.max(0, scrollY - end), behavior: 'instant' });
    request();
    landed();
  };

  // ---- the wheel. One push is one world, as one flick is on a phone: it
  // always lands with the picture whole and the words on it. What a trackpad
  // sends after the push (its momentum) is not a new one; a wheel that keeps
  // turning at the same pace is, once the world has been seen.
  // Whatever the machine says of its pointer: a finger has its own stage
  // (above), so a wheel event here is a wheel's or a trackpad's. One that
  // names no pointer at all (CI's WebKit, 2026-12-24) was left to the
  // browser's own scrolling, and one push went three scenes.
  const push = wheelPush();
  const enters = ids.map(enterOf);
  const WHEEL_QUEUE = num('--tune-wheel-queue', 0);
  if (loop)
    addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || REDUCED.matches || scrollableInside(e.target, e.deltaY)) return;
        if (!(e.target as Element).closest?.('[data-stage]')) return;
        e.preventDefault();
        const by = push(e);
        // A push made while a scene is still arriving is not kept for later
        // (2026-12-24, Aki: a long roll went on a few scenes past where the
        // hand had stopped). --tune-wheel-queue: 1 keeps one, as before.
        if (by && !leaving && (WHEEL_QUEUE || ready())) stepBy(by);
      },
      { passive: false },
    );

  const request = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(render);
    }
  };

  addEventListener('scroll', request, { passive: true });
  addEventListener('scroll', () => settle(), { passive: true });
  new ResizeObserver(() => {
    measure();
    request();
  }).observe(stage);
  document.addEventListener('visibilitychange', request);
  REDUCED.addEventListener('change', request);
  stage.addEventListener('stage:still', request);

  // ---- our own eased scroll. The browser's `behavior: 'smooth'` is
  // unreliable here (html carries scroll-behavior: smooth, and a long smooth
  // scroll can stall or be cancelled), so a jump animates scrollY itself.
  // Any wheel, touch or key from the visitor cancels it.
  let gliding = 0;
  let flying = false;
  let nextBy = 0;
  const DWELL = 320;
  let dwell = 0;
  const stopGlide = () => {
    cancelAnimationFrame(gliding);
    clearTimeout(dwell);
    flying = false;
  };
  addEventListener('touchstart', stopGlide, { passive: true });
  /** A push made on the way is taken when the panel it was made on has landed. */
  // A wheel spun fast queues the next world while this one is still arriving.
  // Without a beat on the landed picture the eye never gets it and the scene
  // reads as skipped, so the queued push waits DWELL before it is taken.
  const landed = () => {
    flying = false;
    const by = nextBy;
    nextBy = 0;
    clearTimeout(dwell);
    if (by && !leaving)
      dwell = window.setTimeout(() => {
        if (!flying && !leaving) stepBy(by);
      }, DWELL);
  };
  // Off at once and softly down: the hand is answered in the same frame.
  const easeOut = (k: number) => 1 - (1 - k) ** 3;
  const glide = (to: number, by = ease, pace = 950) => {
    stopGlide();
    const from = scrollY;
    const dist = to - from;
    if (Math.abs(dist) < 1) return;
    if (REDUCED.matches) {
      scrollTo({ top: to, behavior: 'instant' });
      return;
    }
    const dur = by === ease ? Math.min(1400, 500 + Math.abs(dist) * 0.25) : pace;
    const t0 = performance.now();
    flying = true;
    const frame = (now: number) => {
      const k = clamp((now - t0) / dur, 0, 1);
      scrollTo({ top: from + dist * by(k), behavior: 'instant' });
      if (k < 1) gliding = requestAnimationFrame(frame);
      else landed();
    };
    gliding = requestAnimationFrame(frame);
  };

  // ---- jumping: the index, and the arrow / page keys while on the stage.
  const go = (i: number, by = ease) => {
    bound = clamp(i, 0, n - 1);
    const top = stageTop - navH() + bound * step();
    glide(top, by, beat(ids[clamp(i, 0, n - 1) % real]).pace);
  };
  // The scene is all but in its place, its picture and its words whole: a new
  // push is a new push (2026-12-25). The glide's soft end is a third of its
  // time, and a push made in it did nothing.
  const READY = num('--tune-wheel-ready', 0.97);
  const ready = () => !flying || (!leap && Math.abs(progress() - bound) < 1 - READY);
  let bound = 0; // the scene the glide is on its way to
  const stepBy = (by: number) => {
    if (!ready()) {
      nextBy = by;
      return;
    }
    let at = Math.round(progress());
    if (loop && at === n - 1 && by > 0) {
      // Not quite at the end of the loop yet: on from the top, the same picture.
      at = 0;
      lastY -= (n - 1) * step();
      scrollTo({ top: stageTop - navH(), behavior: 'instant' });
    }
    if (loop && at === 0 && by < 0) {
      // Up from the top is the end of the loop: same picture, other end.
      at = n - 1;
      lastY += at * step();
      scrollTo({ top: stageTop - navH() + at * step() - 1, behavior: 'instant' });
    }
    go(at + by, easeOut);
  };
  jumps.forEach((b, i) => b.addEventListener('click', () => leapTo(i)));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.body.classList.contains('menu-open')) return;
    const by = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (!by || (e.target as Element).closest?.('input, textarea, select, [role="dialog"]')) return;
    e.preventDefault();
    stepBy(by);
  });

  // ---- coming to rest. The scroll is free, but the middle of a change has no
  // words on it, so a scroll left there drifts on to the nearest panel; at
  // rest the address is that panel's (/#oddference), ready to be shared.
  let resting = 0;
  let touching = false;
  const settle = () => {
    window.clearTimeout(resting);
    resting = window.setTimeout(() => {
      if (touching || leaving || flying) return settle();
      const p = progress();
      const at = Math.round(p);
      if (Math.abs(p - at) > 0.002) return go(at);
      address(at);
    }, 320);
  };
  const address = (at: number) => {
    const link = caps[at % real].querySelector<HTMLAnchorElement>('[data-stage-link]');
    if (link && !saveData) void warm(link.href)?.catch(() => {});
    const id = ids[at % real];
    if (id && location.hash !== `#${id}`) scope?.address('replace', history.state, `#${id}`);
  };
  addEventListener('touchstart', () => (touching = true), { passive: true });
  ['touchend', 'touchcancel'].forEach((t) =>
    addEventListener(t, () => (touching = false), { passive: true }),
  );
  const fromHash = () => ids.indexOf(location.hash.slice(1));
  addEventListener('hashchange', () => {
    if (fromHash() >= 0) leapTo(fromHash());
  });
  // The cover (stage-cover.ts) puts a scene in place before it opens on it.
  addEventListener('stage:place', (e) => {
    const top = stageTop - navH() + (e as CustomEvent<number>).detail * step();
    lastY = top;
    scrollTo({ top, behavior: 'instant' });
    render();
    settle();
  });

  // ---- into the page. The words step aside, the picture on screen and its
  // time go to the page's hero (stage-leave.ts, stage-handoff.ts), and where
  // the browser can, the wordmark flies into the hero's own (hero-logo).
  let leaving = false;
  stage.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('[data-stage-link]');
    // A page that is not one of the five opens the ordinary way.
    if (!link || !plainClick(e) || link.hasAttribute('data-plain')) return;
    const i = caps.findIndex((c) => c.contains(link));
    if (i < 0) return;
    e.preventDefault();
    // Letting go of a held film is not opening its page.
    if (leaving || breath.wasLong()) return;
    // Nor is a press that lands while the scene is changing: a page opens only
    // from the scene whose words are on screen (2026-12-23, Aki: a press at
    // ODDference opened ODDfest).
    if (leap) {
      // Its own scene, a moment from landing: the page opens as it lands.
      if (leap.to === i) wanted = link;
      // The scene a jump is only just leaving, its words still whole: the press
      // is for what is on screen, so the jump is off.
      if (leap.from !== i || ease(leap.k) > 0.2) return;
      leap = null;
      flying = false;
      render();
    } else if (Math.abs(clamp(progress() - i, -1, 1)) > 0.2) return;
    leaving = true;
    breath.drop();
    root.classList.add('is-leaving');
    nextBy = 0;
    go(i);
    const logo = caps[i].querySelector<HTMLElement>('[data-stage-logo]');
    if (logo) logo.style.viewTransitionName = 'hero-logo';
    const t0 = performance.now();
    const leave = () => {
      // Not before the change it was clicked in has finished. A scroll from
      // somewhere else since the click (a key, a script) is put back, or the
      // page would wait the whole time for a scene that never arrives.
      if (Math.abs(progress() - i) > 0.002 && performance.now() - t0 < 1600) {
        if (!flying) go(i);
        requestAnimationFrame(leave);
        return;
      }
      held = holdFilm(videos[src(i)]);
      const shot = gl && shotOf(i, reelNow);
      const film = videos[src(i)];
      if (shot) {
        const photo = shot.mix > 0.5 ? shot.to : shot.from;
        handOffPicture(
          photo,
          layers[src(i)].hasAttribute('data-joined')
            ? -1
            : reelImages[src(i)].indexOf(photo as HTMLImageElement),
          shot.mix > 0.5 ? shot.toZoom : shot.fromZoom,
        );
      } else if (film) {
        // A film that has not started yet: the poster it still stands on, and
        // with it the place the film starts from, so its page starts it there.
        const poster = layers[src(i)].querySelector<HTMLImageElement>('.stage-poster');
        if (film.classList.contains('is-playing') || !poster) handOffPicture(film);
        else handOffPicture(poster, -1, 1, film);
      }
      nameLeft(logo);
      void goTo(link.href);
    };
    void whenLeft(stage).then(leave);
  });
  // Back by the browser's own memory of the page, as it was left. Not the
  // first showing: a press made before everything had loaded was undone by it.
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    held = false;
    leaving = false;
    root.classList.remove('is-leaving');
    caps.forEach((c) => {
      const logo = c.querySelector<HTMLElement>('[data-stage-logo]');
      if (logo) logo.style.viewTransitionName = '';
    });
    request();
  });

  // ---- the WebGL frame: runs while the page is visible.
  let lastY = scrollY;
  let velocity = 0;
  const pointer = { x: 0.5, y: 0.5, force: 0 };
  let opened = !root.classList.contains('stage-intro');
  let openFrom = 0;
  if (gl) {
    if (window.matchMedia('(pointer: fine)').matches)
      addEventListener(
        'pointermove',
        (e) => {
          pointer.x = e.clientX / innerWidth;
          pointer.y = e.clientY / innerHeight;
          pointer.force = Math.min(1, pointer.force + Math.hypot(e.movementX, e.movementY) / 260);
        },
        { passive: true },
      );
    let before = performance.now();
    const OPEN = 1700;
    let drawn = '';
    let drawnAt = 0;
    // The machine keeps up, or the layers take the pictures back: they show
    // the same films at the screen's own pace where this cannot. What counts
    // is how long the frame after a drawing takes to come. Forty drawings are
    // judged, or two and a half seconds of them if those are over first, so
    // hardware that cannot keep up is found out in seconds; under twenty-four
    // frames a second it has not (a laptop saving its battery draws thirty,
    // and that is keeping up). Fewer than ten in that time are too few to go
    // by unless every one of them was slow, and one or two say nothing: a
    // tab that comes back, a laptop that wakes. Two in a row that each took
    // most of a second are not drawing at all, and are enough (WebKit on a
    // machine without graphics hardware says it has some, and drew one frame
    // a second: CI, 2026-12-24). Not in the first second and a half, while
    // the page itself is still arriving.
    const began = before;
    let drew = false;
    let judged = 0;
    let waited = 0;
    let since = 0;
    let slow = 0;
    let behind = false;
    // Under the hero the stage is not seen until the hero is sent on and its
    // mark becomes a window on it (stage-cover.ts). It is drawn there until
    // it is known that the machine keeps up, so that this is settled before
    // anyone looks; from then on its frames would only be taken from the
    // hero's own.
    let under = root.classList.contains('cover-hero');
    // Asked for on any machine (--tune-stage-gl: 2), there is nothing to prove.
    let proven = STAGE_GL > 1;
    if (proven) pace.keeps = true;
    addEventListener('stage:uncovering', () => (under = false), { once: true });
    const paint = (now: number) => {
      if (!gl) return;
      if (gl.lost || behind || REDUCED.matches) {
        // Back to the layers and the CSS wipe.
        if (behind) canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
        gl = null;
        root.classList.remove('stage-gl', 'stage-intro');
        current = -1;
        request();
        return;
      }
      requestAnimationFrame(paint);
      if (drew && STAGE_GL < 2 && now - began > 1500) {
        since ||= now;
        judged++;
        const wait = now - before;
        // One stall is one stall, not a slow machine.
        waited += Math.min(100, wait);
        slow = wait > 600 ? slow + 1 : 0;
        if (slow === 2 || judged === 40 || (judged > 2 && now - since > 2500)) {
          const mean = waited / judged;
          behind = slow === 2 || mean > (judged < 10 ? 90 : 42);
          // Before giving the picture up, or when frames are only a little
          // late: the same picture with fewer pixels, a step at a time
          // (2026-12-24, --tune-stage-lighter).
          if ((behind || mean > 24) && slow < 2 && gl.lighter()) behind = false;
          else pace.keeps = proven = !behind;
          judged = waited = since = 0;
        }
        // Fifteen that each came with the screen's next frame are proof enough
        // for what waits on it (the hero's solid mark); the judging goes on.
        else if (judged === 15 && waited / judged < 25) pace.keeps = proven = true;
      }
      drew = false;
      if (document.body.classList.contains('menu-open')) return;
      const dt = Math.min(0.1, (now - before) / 1000) || 0.016;
      before = now;
      const v = clamp((scrollY - lastY) / innerHeight / dt, -3, 3);
      lastY = scrollY;
      velocity += (v - velocity) * Math.min(1, dt * 9);
      pointer.force *= Math.exp(-dt * 2.6);

      // Between two that are not neighbours the change is the leap's own.
      const p = leap ? leap.from + leap.k : progress();
      const i = leap ? leap.from : Math.min(n - 1, Math.floor(p + 1e-4));
      const j = leap ? leap.to : i + 1;
      if (filmsAllowed()) reelNow += dt * 1000 * (1 - breath.k);
      const here = shotOf(i, reelNow);
      const next = j < n ? shotOf(j, reelNow) : here;
      if (!here || !next) return;
      if (!opened) {
        openFrom ||= now;
        const k = clamp((now - openFrom) / OPEN, 0, 1);
        gl.draw({ a: null, b: here, t: ease(k), velocity: 0, pointer });
        drew = true;
        setVar(stage, '--scrim', clamp(k * 2 - 1, 0, 1));
        if (k >= 1) {
          opened = true;
          root.classList.remove('stage-intro');
        }
      } else {
        // A little rest at each end, so a panel holds before it gives way.
        const k = clamp((p - i - 0.05) / 0.9, 0, 1);
        const t = k * k * (3 - 2 * k);
        // At rest a frame is drawn when the film has a new one, not sixty
        // times a second; the photographs' slow push gets thirty.
        const speed = Math.abs(velocity) < 0.004 ? 0 : velocity;
        const stir = pointer.force > 0.002;
        const held = t === 0 && !leap && i < n - 1 ? breath.k : 0;
        if (!held) {
          window_.x = pointer.x;
          window_.y = pointer.y;
          if (peeking && !breath.held && !breath.waiting) {
            peeking = false;
            request();
          }
        } else {
          window_.x += (pointer.x - window_.x) * (1 - Math.exp(-dt * 12));
          window_.y += (pointer.y - window_.y) * (1 - Math.exp(-dt * 12));
        }
        const peek = held > 0.01 ? { ...window_, tall: 0.36 * held } : undefined;
        const still = t === 0 && !speed && !stir && !peek;
        const shown = [
          gl.size,
          i,
          frameOf(here.from),
          here.mix.toFixed(3),
          here.fromZoom.toFixed(5),
        ];
        const key = shown.join();
        const unseen = under && proven && root.classList.contains('stage-covered');
        if (unseen || (still && (key === drawn || (here.fromZoom > 1 && now - drawnAt < 30)))) {
          // Nothing to draw: send the next photographs ahead instead.
          if (now - drawnAt > 8) reelImages[src(Math.min(n - 1, i + 1))].some((q) => gl!.warm(q));
          return;
        }
        drawn = still ? key : '';
        drawnAt = now;
        const color = beat(ids[j % real]).light;
        const light = color && { color, k: lightAt(t) };
        gl.draw({
          a: here,
          b: next,
          t,
          light,
          peek,
          kind: enters[j % real],
          velocity: speed,
          pointer,
        });
        drew = true;
        // The scrim is for the words; it lifts while there are none.
        setVar(stage, '--scrim', 1 - 0.7 * Math.sin(Math.PI * t));
      }
      root.classList.add('stage-gl');
    };
    requestAnimationFrame(paint);
    try {
      sessionStorage.setItem('odd-stage-seen', '1');
    } catch {
      /* private mode: the opening simply runs again */
    }
  } else root.classList.remove('stage-intro');

  // ---- /#oddference opens there, at once.
  if (fromHash() > 0) scrollTo({ top: fromHash() * step(), behavior: 'instant' });
  // Back from that thing's own page: its film goes on here from where it was.
  const back = takeHandOff();
  const film = videos[Math.max(0, fromHash())];
  if (back?.src && film?.dataset.src === back.src) {
    const still = posters[Math.max(0, fromHash())];
    still.removeAttribute('srcset');
    still.src = back.frame;
    film.addEventListener('loadedmetadata', () => (film.currentTime = back.t % film.duration), {
      once: true,
    });
  }
  lastY = scrollY;
  if (gl) stageHint(stage);

  render();
  stageExtras(stage);
  stageCover();
  // Nothing has been scrolled yet, so nothing has settled: the first scene's
  // page is fetched ahead here, or the first click would wait for it.
  window.setTimeout(() => {
    const first =
      caps[Math.round(progress()) % real]?.querySelector<HTMLAnchorElement>('[data-stage-link]');
    if (first && !saveData && !leaving) void warm(first.href)?.catch(() => {});
  }, 1200);
}
