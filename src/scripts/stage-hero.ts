/**
 * concept/scroll-home (2026-12-22, Ronny: "it never says what ODD is"): the
 * hero before the first scene. ODD is this, we make these, scroll.
 *
 * It is not a scene. It lies over the first one (ODD itself, already running
 * underneath) and belongs to neither engine: the wheel, the keys and the
 * finger are taken here until it has left, so the index, the counter and the
 * loop never hear of it.
 *
 *   - picture: the ODD scene's own picture (its photographs taking turns),
 *     the one that is showing anyway, under a layer of Ink. Nothing is fetched for the hero.
 *   - words: three lines, one at a time, in the middle of the screen and as
 *     large as each fits in three rows; the third stays.
 *   - leaving: the words go up, the Ink lifts, and the same picture is the
 *     ODD scene as its line and numbers arrive. One picture all the way.
 *   - Reduce Motion: the still underneath and the first line.
 *   - /#oddference and the like never see it (the inline script in
 *     ScrollStage.astro decides before the first paint).
 */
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
  const lines = [...hero.querySelectorAll<HTMLElement>('[data-hero-line]')];
  state = 'playing';

  // ---- the size. Each line as large as it goes in three rows, never
  // larger than the hero step of the type ladder (the CSS has that).
  const ROWS = 3;
  const fit = () => {
    lines.forEach((l) => {
      l.style.fontSize = '';
      const top = parseFloat(getComputedStyle(l).fontSize);
      const fits = (px: number) => {
        l.style.fontSize = `${px}px`;
        const row = parseFloat(getComputedStyle(l).lineHeight) || px;
        return l.offsetHeight <= row * ROWS + 2 && l.scrollWidth <= l.clientWidth + 1;
      };
      if (fits(top)) return void (l.style.fontSize = '');
      let lo = 12;
      let hi = top;
      while (hi - lo > 0.5) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      l.style.fontSize = `${Math.floor(lo)}px`;
    });
  };
  fit();
  void document.fonts?.ready.then(() => state !== 'off' && fit());
  new ResizeObserver(() => state !== 'off' && fit()).observe(hero);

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
    else turning = window.setTimeout(() => state === 'playing' && (state = 'held'), STAY_MS);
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
    // Reduce Motion: what ODD is, and nothing takes turns.
    if (REDUCED.matches) {
      lines[0]?.classList.add('is-on');
      turning = window.setTimeout(() => state === 'playing' && (state = 'held'), STAY_MS);
      return;
    }
    say(0);
  };
  begin();

  // ---- leaving
  const leave = (at = LEAVE_MS) => {
    if (state === 'off' || state === 'leaving') return;
    state = 'leaving';
    cancelAnimationFrame(waiting);
    window.clearTimeout(turning);
    const ms = REDUCED.matches ? 0 : at;
    // The scene's numbers count up as they come into sight (stage-extras.ts).
    window.setTimeout(() => stage.dispatchEvent(new CustomEvent('stage:hero-left')), ms * 0.4);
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
