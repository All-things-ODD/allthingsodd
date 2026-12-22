/**
 * concept/scroll-home (2026-12-22, Ronny: "it never says what ODD is"): the
 * hero before the first scene. ODD is this, we do this, we work with these,
 * and then it lands on ODDfest.
 *
 * It is not a scene. It lies over the first one (ODDfest, already running
 * underneath) and belongs to neither engine: the wheel, the keys and the
 * finger are taken here until it has left, so the index, the counter and the
 * loop never hear of it.
 *
 *   - picture: fast cuts through the other scenes' own posters, the same
 *     files the scenes use (their <picture> is copied, so the browser takes
 *     them from its cache). One of the shots is the live ODDfest scene itself.
 *     No film is fetched for it.
 *   - words: three lines, one at a time; the third stays, with "Scroll".
 *   - leaving: the shot on screen fades into ODDfest, the words go up and the
 *     scene's own come in. No cut.
 *   - Reduce Motion: no cuts, the still underneath and the third line.
 *   - /#oddference and the like never see it (the inline script in
 *     ScrollStage.astro decides before the first paint).
 */
const CUT_MS = 1000; // a shot
const LINE_MS = 2700; // a line's turn
const STAY_MS = 3500; // the third line, before the round may play itself
const LEAVE_MS = 900;

type State = 'off' | 'playing' | 'held' | 'leaving';
let state: State = 'off';
let leaveNow: (() => void) | null = null;

/** Still on the lines, staying on the third, or not there. */
export const heroState = () => state;
/** On screen: the address and the round wait for it. */
export const heroOn = () => state !== 'off';
/** On to the first scene, as a scroll would. */
export const leaveHero = () => leaveNow?.();

export function stageHero(stage: HTMLElement, ids: string[]) {
  const root = document.documentElement;
  const hero = stage.querySelector<HTMLElement>('[data-stage-hero]');
  const quit = () => {
    root.classList.remove('stage-hero-on', 'stage-hero-leaving');
    root.classList.add('stage-hero-off');
    state = 'off';
    hero?.remove();
  };
  // Sent to a scene, back on one, or a page that was left scrolled.
  if (!hero || !root.classList.contains('stage-hero-on') || location.hash) return quit();
  if (scrollY > innerHeight * 0.5) return quit();

  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  const saveData =
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ===
    true;
  const lines = [...hero.querySelectorAll<HTMLElement>('[data-hero-line]')];
  const film = hero.querySelector<HTMLElement>('[data-hero-film]');
  state = 'playing';

  // ---- the picture
  const shots: { el: HTMLElement; img: HTMLImageElement }[] = [];
  let cutting = 0;
  let shot = -1; // -1: the live scene underneath
  const cut = () => {
    if (document.hidden) return;
    shots[shot]?.el.classList.remove('is-on');
    // The next one that is ready; none, and it is the scene itself.
    let next = shot;
    do next = next + 1 >= shots.length ? -1 : next + 1;
    while (next >= 0 && !(shots[next].img.complete && shots[next].img.naturalWidth));
    shot = next;
    shots[shot]?.el.classList.add('is-on');
  };
  const build = () => {
    if (!film || REDUCED.matches || saveData) return;
    const posters = [...stage.querySelectorAll<HTMLImageElement>('[data-layer] .stage-poster')];
    posters.slice(1, ids.length).forEach((poster) => {
      const copy = (poster.closest('picture') ?? poster).cloneNode(true) as HTMLElement;
      const img = copy instanceof HTMLImageElement ? copy : copy.querySelector('img');
      if (!img) return;
      img.className = 'stage-hero-photo';
      img.loading = 'eager';
      img.removeAttribute('fetchpriority');
      const el = document.createElement('div');
      el.className = 'stage-hero-shot';
      const scrim = document.createElement('div');
      scrim.className = 'stage-hero-scrim';
      el.append(copy, scrim);
      film.append(el);
      img.decode?.().catch(() => {});
      shots.push({ el, img });
    });
  };

  // ---- the words
  let line = -1;
  let turning = 0;
  const say = (i: number) => {
    lines.forEach((l, k) => {
      l.classList.toggle('was-on', k === line && k !== i);
      l.classList.toggle('is-on', k === i);
    });
    line = i;
    if (i < lines.length - 1) turning = window.setTimeout(() => say(i + 1), LINE_MS);
    else {
      root.classList.add('stage-hero-last');
      turning = window.setTimeout(() => state === 'playing' && (state = 'held'), STAY_MS);
    }
  };

  // ---- it begins when the opening through the mark is over
  let waiting = 0;
  const begin = () => {
    if (state !== 'playing') return;
    if (root.classList.contains('stage-intro') || root.classList.contains('stage-opening')) {
      waiting = requestAnimationFrame(begin);
      return;
    }
    root.classList.add('stage-hero-said');
    if (REDUCED.matches) return say(lines.length - 1);
    say(0);
    cutting = window.setInterval(cut, CUT_MS);
  };
  build();
  begin();

  // ---- leaving
  const leave = (at = LEAVE_MS) => {
    if (state === 'off' || state === 'leaving') return;
    state = 'leaving';
    cancelAnimationFrame(waiting);
    window.clearTimeout(turning);
    window.clearInterval(cutting);
    const ms = REDUCED.matches ? 0 : at;
    root.classList.add('stage-hero-leaving');
    root.classList.remove('stage-hero-on');
    // The scene's name arrives now, not while it was out of sight.
    const name = stage.querySelector<HTMLElement>('[data-cap] [data-stage-logo]');
    if (name?.classList.contains('is-said')) {
      name.classList.remove('is-said');
      void name.offsetWidth;
      name.classList.add('is-said');
    }
    window.setTimeout(() => {
      quit();
      leaveNow = null;
      // At rest the address is the scene's, as after any other landing.
      if (ids[0] && !location.hash && Math.abs(scrollY - y0) < innerHeight * 0.5)
        history.replaceState(history.state, '', `#${ids[0]}`);
    }, ms);
  };
  leaveNow = () => leave();

  // ---- the hand. Everything that would move the stage is taken here first.
  const y0 = scrollY;
  const on = () => state === 'playing' || state === 'held';
  const busy = () => state !== 'off';
  const swallow = (e: Event) => {
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
  };
  // What a trackpad sends after the push is still the same push.
  let wheeled = 0;
  addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) return;
      const tail = e.timeStamp - wheeled < 220;
      if (!busy() && !tail) return;
      if (!(e.target as Element).closest?.('[data-stage]')) return;
      swallow(e);
      wheeled = e.timeStamp;
      if (on() && e.deltaY > 3) leave();
    },
    { passive: false, capture: true },
  );
  addEventListener(
    'keydown',
    (e) => {
      if (!busy() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.body.classList.contains('menu-open')) return;
      if ((e.target as Element).closest?.('input, textarea, select, [role="dialog"]')) return;
      if (['ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) {
        if (e.key === 'Enter' && e.target !== document.body) return;
        swallow(e);
        leave();
      } else if (['ArrowUp', 'PageUp'].includes(e.key)) swallow(e);
      // 1 to 6, Home, End: straight to that scene, without the walk out.
      else if (/^[1-9]$/.test(e.key) || e.key === 'Home' || e.key === 'End') leave(300);
    },
    { capture: true },
  );
  // A finger: any swipe or tap is the way in, and that touch moves nothing else.
  let mine = false;
  addEventListener(
    'touchstart',
    (e) => {
      if (!busy() || !(e.target as Element).closest?.('[data-stage]')) return;
      // The menu and the cookie question are not the stage.
      mine = true;
      e.stopImmediatePropagation();
    },
    { passive: true, capture: true },
  );
  addEventListener(
    'touchmove',
    (e) => {
      if (!mine) return;
      swallow(e);
      if (on()) leave();
    },
    { passive: false, capture: true },
  );
  (['touchend', 'touchcancel'] as const).forEach((t) =>
    addEventListener(
      t,
      (e) => {
        if (!mine) return;
        e.stopImmediatePropagation();
        if (e.touches.length) return;
        mine = false;
        if (on()) leave();
      },
      { passive: true, capture: true },
    ),
  );
  // A press on it is not a hold on the film underneath; a click is the way in.
  hero.addEventListener('pointerdown', (e) => e.stopPropagation());
  hero.addEventListener('click', () => on() && leave());
  // The index: that scene, at once. A keyboard coming in by Tab the same.
  stage
    .querySelectorAll('[data-jump]')
    .forEach((j) => j.addEventListener('click', () => on() && leave(300), { capture: true }));
  stage.addEventListener('focusin', (e) => {
    if (on() && (e.target as Element).closest?.('[data-cap]')) leave(300);
  });
  // A scrollbar, or a wheel this did not take (Reduce Motion scrolls plainly).
  addEventListener(
    'scroll',
    () => on() && Math.abs(scrollY - y0) > 4 && leave(REDUCED.matches ? 0 : 300),
    { passive: true },
  );
  addEventListener('hashchange', () => on() && leave(300));
}
