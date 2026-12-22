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
import { stageHold } from './stage-hold';
import { sayName } from './stage-names';
import { LEAVE_MS, handOffPicture, plainClick, takeHandOff } from './stage-leave';
import { filmFile } from './film-file';
import { go as goTo, warm } from './soft-nav';
import { scrollableInside } from './wheel-loop';
import { TOUCH, setVar } from './screen';
import { touchStage } from './stage-touch';
import { createStageGL, drawable, frameOf, type Shot } from './stage-gl';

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
  const filmsAllowed = () => !REDUCED.matches && !saveData;

  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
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
  const canvas = stage.querySelector<HTMLCanvasElement>('[data-stage-canvas]');
  let gl = canvas && !REDUCED.matches ? createStageGL(canvas) : null;
  const src = (i: number) => (gl && loop && i === n - 1 ? 0 : i);
  const posters = layers.map((l) => l.querySelector<HTMLImageElement>('.stage-poster')!);
  if (gl) posters.forEach((img) => (img.loading = 'eager'));

  // Panels without a film: their photographs take turns, each one slowly
  // coming closer, fetched when the panel is next.
  const HOLD = 2600;
  const FADE = 900;
  const reels = layers.map(
    (l) => JSON.parse(l.dataset.reelWide ?? l.dataset.reel ?? '[]') as string[],
  );
  const reelImages: HTMLImageElement[][] = reels.map(() => []);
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
    if (e.button === 0 && !leaving && filmsAllowed()) breath.down();
  });
  ['pointerup', 'pointercancel', 'blur'].forEach((t) => addEventListener(t, () => breath.up()));
  stage.addEventListener('dragstart', (e) => e.preventDefault());
  const shotOf = (panel: number, now: number): Shot | null => {
    const i = src(panel);
    const film = videos[i];
    if (film && film.currentTime > 0 && drawable(film))
      return { from: film, to: film, mix: 0, fromZoom: near(), toZoom: near() };
    const photos = reelImages[i];
    if (photos.length > 1 && photos.every(drawable)) {
      const at = reelAt(now, photos.length);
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
    if (!v.src) v.src = filmFile(url);
    v.preload = 'auto';
    v.addEventListener(
      'timeupdate',
      () => {
        if (v.currentTime > 0) v.classList.add('is-playing');
      },
      { once: false },
    );
  };
  const setPlaying = (wanted: Set<number>) => {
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

  // ---- frame
  let current = -1;
  let ticking = false;

  const render = () => {
    ticking = false;
    const p = progress();
    const reduced = REDUCED.matches;
    setVar(stage, '--step', `${step()}px`);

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
      const d = clamp(p - i, -1, 1);
      const a = clamp(1 - (Math.abs(d) - 0.06) / 0.3, 0, 1);
      setVar(cap, '--d', reduced ? 0 : d);
      setVar(cap, '--sg', d < 0 ? -1 : 1);
      setVar(cap, '--a', reduced ? (Math.abs(d) < 0.5 ? 1 : 0) : a);
      setVar(cap, '--v', a > 0.01 ? 'visible' : 'hidden');
      setVar(cap, '--pe', Math.abs(d) < 0.5 ? 'auto' : 'none');
    });

    // The strike in the index slides off one name as it reaches the next.
    jumps.forEach((b, i) => {
      const d = i === 0 && loop && p > n - 2 ? p - (n - 1) : p - i;
      setVar(b, '--on', reduced ? Number(Math.abs(d) < 0.5) : clamp(1 - Math.abs(d) * 1.6, 0, 1));
      setVar(b, '--from', d < 0 ? '0%' : '100%');
    });

    const active = Math.round(p);
    if (active !== current) {
      current = active;
      const shownActive = loop && active === n - 1 ? 0 : active;
      jumps.forEach((b, i) => b.setAttribute('aria-current', String(i === shownActive)));
      caps.forEach((c, i) => {
        if (i === active) c.removeAttribute('inert');
        else c.setAttribute('inert', '');
      });
      sayName(caps, (i) => (loop && i === n - 1 ? 0 : i) === shownActive);
      if (count)
        count.textContent = `${String(shownActive + 1).padStart(2, '0')} / ${String(real).padStart(2, '0')}`;
      if (filmsAllowed()) load(active + 1);
    }

    const playing = new Set([src(Math.floor(p)), src(Math.ceil(p))]);
    setPlaying(playing);

    if (loop) wrap();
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
    // A wheel glide in flight moves with the page, so the flick carries on.
    wheelPos += start - end;
    wheelGoal += start - end;
    scrollTo({ top: start + Math.max(0, scrollY - end), behavior: 'instant' });
    request();
  };

  // ---- the wheel, as on /school-of-odd/. A trackpad's momentum (Safari
  // especially) keeps scrolling from where it was and fights the loop's jump,
  // so with data-loop a mouse or trackpad drives the page itself: each frame
  // closes a share of the gap to where the wheel asked to be. Touch and keys
  // stay native; wrap() handles them.
  let wheelPos = scrollY;
  let wheelGoal = wheelPos;
  let wheeling = 0;
  const wheelFrame = () => {
    wheelPos += (wheelGoal - wheelPos) * 0.14;
    const done = Math.abs(wheelGoal - wheelPos) < 0.5;
    if (done) wheelPos = wheelGoal;
    wheeling = done ? 0 : requestAnimationFrame(wheelFrame);
    scrollTo({ top: wheelPos, behavior: 'instant' });
  };
  if (loop && window.matchMedia('(pointer: fine)').matches)
    addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || REDUCED.matches || scrollableInside(e.target, e.deltaY)) return;
        if (!(e.target as Element).closest?.('[data-stage]')) return;
        e.preventDefault();
        stopGlide();
        if (!wheeling) wheelPos = wheelGoal = scrollY;
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
        const max = document.documentElement.scrollHeight - innerHeight;
        wheelGoal += e.deltaY * unit;
        if (wheelGoal < 0 && e.deltaY < 0) {
          // Up from the top is the end of the loop: same picture, other end.
          const span = (n - 1) * step();
          wheelGoal += span;
          wheelPos = Math.min(wheelPos + span, span - 1);
          lastY += span;
        }
        wheelGoal = Math.min(max, Math.max(0, wheelGoal));
        wheeling ||= requestAnimationFrame(wheelFrame);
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

  // ---- our own eased scroll. The browser's `behavior: 'smooth'` is
  // unreliable here (html carries scroll-behavior: smooth, and a long smooth
  // scroll can stall or be cancelled), so a jump animates scrollY itself.
  // Any wheel, touch or key from the visitor cancels it.
  let gliding = 0;
  const stopGlide = () => cancelAnimationFrame(gliding);
  ['wheel', 'touchstart', 'keydown'].forEach((t) =>
    addEventListener(t, stopGlide, { passive: true }),
  );
  const glide = (to: number) => {
    stopGlide();
    cancelAnimationFrame(wheeling);
    wheeling = 0;
    const from = scrollY;
    const dist = to - from;
    if (Math.abs(dist) < 1) return;
    if (REDUCED.matches) {
      scrollTo({ top: to, behavior: 'instant' });
      return;
    }
    const dur = Math.min(1400, 500 + Math.abs(dist) * 0.25);
    const t0 = performance.now();
    const frame = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      scrollTo({ top: from + dist * ease(k), behavior: 'instant' });
      if (k < 1) gliding = requestAnimationFrame(frame);
    };
    gliding = requestAnimationFrame(frame);
  };

  // ---- jumping: the index, and the arrow / page keys while on the stage.
  const go = (i: number) => {
    const top = stageTop - navH() + clamp(i, 0, n - 1) * step();
    glide(top);
  };
  jumps.forEach((b, i) => b.addEventListener('click', () => go(i)));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.body.classList.contains('menu-open')) return;
    const by = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (!by || (e.target as Element).closest?.('input, textarea, select, [role="dialog"]')) return;
    e.preventDefault();
    let at = Math.round(progress());
    if (loop && at === 0 && by < 0) {
      // Up from the top is the end of the loop: same picture, other end.
      at = n - 1;
      stopGlide();
      lastY += at * step();
      scrollTo({ top: stageTop - navH() + at * step() - 1, behavior: 'instant' });
    }
    go(at + by);
  });

  // ---- coming to rest. The scroll is free, but the middle of a change has no
  // words on it, so a scroll left there drifts on to the nearest panel; at
  // rest the address is that panel's (/#oddference), ready to be shared.
  let resting = 0;
  let touching = false;
  const settle = () => {
    window.clearTimeout(resting);
    resting = window.setTimeout(() => {
      if (touching || leaving) return settle();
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
    if (id && location.hash !== `#${id}`) history.replaceState(history.state, '', `#${id}`);
  };
  addEventListener('touchstart', () => (touching = true), { passive: true });
  ['touchend', 'touchcancel'].forEach((t) =>
    addEventListener(t, () => (touching = false), { passive: true }),
  );
  const fromHash = () => ids.indexOf(location.hash.slice(1));
  addEventListener('hashchange', () => {
    if (fromHash() >= 0) go(fromHash());
  });

  // ---- into the page. The words step aside, the picture on screen and its
  // time go to the page's hero (stage-leave.ts, stage-handoff.ts), and where
  // the browser can, the wordmark flies into the hero's own (hero-logo).
  let leaving = false;
  stage.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('[data-stage-link]');
    if (!link || !plainClick(e)) return;
    const i = caps.findIndex((c) => c.contains(link));
    if (i < 0) return;
    e.preventDefault();
    // Letting go of a held film is not opening its page.
    if (leaving || breath.wasLong()) return;
    leaving = true;
    breath.drop();
    root.classList.add('is-leaving');
    cancelAnimationFrame(wheeling);
    wheeling = 0;
    go(i);
    const logo = caps[i].querySelector<HTMLElement>('[data-stage-logo]');
    if (logo) logo.style.viewTransitionName = 'hero-logo';
    const t0 = performance.now();
    const leave = () => {
      // Not before the change it was clicked in has finished.
      if (Math.abs(progress() - i) > 0.002 && performance.now() - t0 < 1600) {
        requestAnimationFrame(leave);
        return;
      }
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
      } else if (film) handOffPicture(film);
      void goTo(link.href);
    };
    window.setTimeout(leave, LEAVE_MS);
  });
  addEventListener('pageshow', () => {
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
    const paint = (now: number) => {
      if (!gl) return;
      if (gl.lost || REDUCED.matches) {
        // Back to the layers and the CSS wipe.
        gl = null;
        root.classList.remove('stage-gl', 'stage-intro');
        current = -1;
        request();
        return;
      }
      requestAnimationFrame(paint);
      const dt = Math.min(0.1, (now - before) / 1000) || 0.016;
      before = now;
      const v = clamp((scrollY - lastY) / innerHeight / dt, -3, 3);
      lastY = scrollY;
      velocity += (v - velocity) * Math.min(1, dt * 9);
      pointer.force *= Math.exp(-dt * 2.6);

      const p = progress();
      const i = Math.min(n - 1, Math.floor(p + 1e-4));
      reelNow += dt * 1000 * (1 - breath.k);
      const here = shotOf(i, reelNow);
      const next = i < n - 1 ? shotOf(i + 1, reelNow) : here;
      if (!here || !next) return;
      if (!opened) {
        openFrom ||= now;
        const k = clamp((now - openFrom) / OPEN, 0, 1);
        gl.draw({ a: null, b: here, t: ease(k), velocity: 0, pointer });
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
        const still = t === 0 && !speed && !stir;
        const shown = [i, frameOf(here.from), here.mix.toFixed(3), here.fromZoom.toFixed(5)];
        const key = shown.join();
        if (still && (key === drawn || (here.fromZoom > 1 && now - drawnAt < 30))) {
          // Nothing to draw: send the next photographs ahead instead.
          if (now - drawnAt > 8) reelImages[src(Math.min(n - 1, i + 1))].some((q) => gl!.warm(q));
          return;
        }
        drawn = still ? key : '';
        drawnAt = now;
        gl.draw({ a: here, b: next, t, velocity: speed, pointer });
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

  render();
}
