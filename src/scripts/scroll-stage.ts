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
*/

const stage = document.querySelector<HTMLElement>('[data-stage]');

if (stage) {
  const root = document.documentElement;
  root.classList.add('stage-js');

  const layers = [...stage.querySelectorAll<HTMLElement>('[data-layer]')];
  const media = layers.map((l) => l.querySelector<HTMLElement>('[data-media]'));
  const caps = [...stage.querySelectorAll<HTMLElement>('[data-cap]')];
  const jumps = [...stage.querySelectorAll<HTMLButtonElement>('[data-jump]')];
  const count = stage.querySelector<HTMLElement>('[data-count]');
  const videos = layers.map((l) => l.querySelector<HTMLVideoElement>('video'));
  const n = layers.length;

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
  const navH = () => parseFloat(getComputedStyle(sticky).top) || 0;
  const step = () => stage.getBoundingClientRect().height / n;
  const progress = () => clamp((navH() - stage.getBoundingClientRect().top) / step(), 0, n - 1);

  // ---- films
  const load = (i: number) => {
    const v = videos[i];
    if (!v || v.src || !filmsAllowed()) return;
    const src = (TALL.matches && v.dataset.srcMobile) || v.dataset.src;
    if (!src) return;
    v.src = src;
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
      layer.style.setProperty('--t', String(t));
      layer.style.setProperty('--o', String(o));
    });

    caps.forEach((cap, i) => {
      const d = p - i;
      const a = clamp(1 - Math.abs(d) * 2.4, 0, 1);
      cap.style.setProperty('--d', reduced ? '0' : String(d));
      cap.style.setProperty('--a', String(reduced ? (Math.abs(d) < 0.5 ? 1 : 0) : a));
      cap.style.setProperty('--v', a > 0.01 ? 'visible' : 'hidden');
      cap.style.setProperty('--pe', Math.abs(d) < 0.5 ? 'auto' : 'none');
    });

    const active = Math.round(p);
    if (active !== current) {
      current = active;
      jumps.forEach((b, i) => b.setAttribute('aria-current', String(i === active)));
      caps.forEach((c, i) => {
        if (i === active) c.removeAttribute('inert');
        else c.setAttribute('inert', '');
      });
      if (count)
        count.textContent = `${String(active + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
      if (filmsAllowed()) load(active + 1);
    }

    const playing = new Set([Math.floor(p), Math.ceil(p)]);
    setPlaying(playing);
  };

  const request = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(render);
    }
  };

  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  document.addEventListener('visibilitychange', request);
  REDUCED.addEventListener('change', request);

  // ---- our own eased scroll. The browser's `behavior: 'smooth'` is
  // unreliable here (html carries scroll-behavior: smooth, and a long smooth
  // scroll can stall or be cancelled), so a jump animates scrollY itself.
  // Any wheel, touch or key from the visitor cancels it.
  let gliding = 0;
  let lastGlideFrame = 0;
  const stopGlide = () => cancelAnimationFrame(gliding);
  ['wheel', 'touchstart', 'keydown'].forEach((t) =>
    addEventListener(t, stopGlide, { passive: true }),
  );
  const glide = (to: number) => {
    stopGlide();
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
      lastGlideFrame = now;
      scrollTo({ top: from + dist * ease(k), behavior: 'instant' });
      if (k < 1) gliding = requestAnimationFrame(frame);
    };
    gliding = requestAnimationFrame(frame);
  };

  // ---- jumping: the index, and the arrow / page keys while on the stage.
  const go = (i: number) => {
    const top = stage.getBoundingClientRect().top + scrollY - navH() + clamp(i, 0, n - 1) * step();
    glide(top);
  };
  jumps.forEach((b, i) => b.addEventListener('click', () => go(i)));

  // Settle on a whole panel after the wheel / swipe stops, so the visitor
  // always rests on one full picture rather than half of two.
  let settle = 0;
  addEventListener(
    'scroll',
    () => {
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        if (gliding && performance.now() - lastGlideFrame < 200) return;
        const r = stage.getBoundingClientRect();
        if (r.top > navH() + 1 || r.bottom < innerHeight - 1) return; // not on the stage
        const p = progress();
        if (Math.abs(p - Math.round(p)) > 0.004) go(Math.round(p));
      }, 140);
    },
    { passive: true },
  );

  // ---- carry the film into the page it opens (cross-document view
  // transition; the receiving hero has the same name, see
  // FullbleedVideoHero.astro). Only the clicked layer carries the name.
  stage.addEventListener('click', (e) => {
    const link = (e.target as Element).closest('[data-stage-link]');
    if (!link) return;
    const i = caps.findIndex((c) => c.contains(link));
    if (i >= 0 && media[i]) media[i].style.viewTransitionName = 'hero-media';
  });
  addEventListener('pageshow', () => {
    media.forEach((m) => m && (m.style.viewTransitionName = ''));
    request();
  });

  render();
}
