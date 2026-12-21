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
  // With data-loop the last layer is a copy of the first; the index and the
  // counter only know the real panels.
  const loop = stage.hasAttribute('data-loop');
  const real = loop ? n - 1 : n;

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
    stage.style.setProperty('--step', `${step()}px`);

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
      const a = Math.abs(d) < 1 ? 1 : 0;
      cap.style.setProperty('--d', reduced ? '0' : String(d));
      cap.style.setProperty('--a', String(reduced ? (Math.abs(d) < 0.5 ? 1 : 0) : a));
      cap.style.setProperty('--v', a > 0.01 ? 'visible' : 'hidden');
      cap.style.setProperty('--pe', Math.abs(d) < 0.5 ? 'auto' : 'none');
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
      if (count)
        count.textContent = `${String(shownActive + 1).padStart(2, '0')} / ${String(real).padStart(2, '0')}`;
      if (filmsAllowed()) load(active + 1);
    }

    const playing = new Set([Math.floor(p), Math.ceil(p)]);
    setPlaying(playing);

    if (loop) wrap();
  };

  // ---- the loop. Arriving on the copy of the first panel is the top of the
  // page again: the copy and the first layer show the same film at the same
  // moment, so the jump is invisible. Whatever the scroll overshot past the
  // copy carries on from the top, so a flick keeps its momentum.
  const wrap = () => {
    const r = stage.getBoundingClientRect();
    const end = r.top + scrollY - navH() + (n - 1) * step();
    if (scrollY < end - 0.5) return;
    const first = videos[0];
    const copy = videos[n - 1];
    if (first && copy && copy.src) {
      if (!first.src) load(0);
      try {
        first.currentTime = copy.currentTime;
      } catch {
        /* not seekable yet: the poster covers it */
      }
    }
    stopGlide();
    const start = r.top + scrollY - navH();
    // A wheel glide in flight moves with the page, so the flick carries on.
    wheelPos += start - end;
    wheelGoal += start - end;
    scrollTo({ top: start + (scrollY - end), behavior: 'instant' });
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
  // A scrollable box inside the page (the nav's menus) keeps its own wheel.
  const inner = (target: EventTarget | null, dy: number) => {
    for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) {
        if (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1)
          return true;
      }
    }
    return false;
  };
  if (loop && window.matchMedia('(pointer: fine)').matches)
    addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || REDUCED.matches || inner(e.target, e.deltaY)) return;
        if (!(e.target as Element).closest?.('[data-stage]')) return;
        e.preventDefault();
        stopGlide();
        if (!wheeling) wheelPos = wheelGoal = scrollY;
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
        const max = document.documentElement.scrollHeight - innerHeight;
        wheelGoal = Math.min(max, Math.max(0, wheelGoal + e.deltaY * unit));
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
  addEventListener('resize', request);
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
    const top = stage.getBoundingClientRect().top + scrollY - navH() + clamp(i, 0, n - 1) * step();
    glide(top);
  };
  jumps.forEach((b, i) => b.addEventListener('click', () => go(i)));

  // ---- carry the film into the page it opens (cross-document view
  // transition; the receiving hero has the same name, see
  // FullbleedVideoHero.astro). Only the clicked layer carries the name.
  //
  // The film does not restart either: the frame on screen and its time are
  // handed to the next page (sessionStorage 'odd-stage-handoff'), whose hero
  // paints that frame as its poster and seeks its film to the same moment
  // (FullbleedVideoHero.astro, autoplay-video.ts). The wordmark and the line
  // under it fly into the hero's own (hero-logo, hero-title).
  const NAMED: [string, string][] = [
    ['[data-media]', 'hero-media'],
    ['[data-stage-logo]', 'hero-logo'],
    ['[data-stage-title]', 'hero-title'],
  ];
  const handOff = (i: number) => {
    const v = videos[i];
    if (!v || !v.src || v.readyState < 2) return;
    try {
      const w = Math.min(1600, v.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = Math.round((v.videoHeight / v.videoWidth) * w);
      canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
      sessionStorage.setItem(
        'odd-stage-handoff',
        JSON.stringify({
          src: v.dataset.src,
          t: v.currentTime,
          at: Date.now(),
          frame: canvas.toDataURL('image/jpeg', 0.82),
        }),
      );
    } catch {
      /* storage full or blocked: the next page simply starts from its poster */
    }
  };
  stage.addEventListener('click', (e) => {
    const link = (e.target as Element).closest('[data-stage-link]');
    if (!link) return;
    const i = caps.findIndex((c) => c.contains(link));
    if (i < 0) return;
    // The copy at the end of the loop hands off as the first panel.
    const layer = layers[i];
    const cap = caps[i];
    for (const [sel, name] of NAMED) {
      const el = (sel === '[data-media]' ? layer : cap).querySelector<HTMLElement>(sel);
      if (el) el.style.viewTransitionName = name;
    }
    handOff(i);
  });
  addEventListener('pageshow', () => {
    stage
      .querySelectorAll<HTMLElement>('[style*="view-transition-name"]')
      .forEach((el) => (el.style.viewTransitionName = ''));
    request();
  });

  render();
}
