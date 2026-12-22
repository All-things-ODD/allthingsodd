/**
 * concept/scroll-home (2026-12-23, Aki: the last polish, without the big
 * picture moving): small things around the stage. Each stands on its own and
 * the stage runs the same without any of them.
 *
 *   - left alone, the round plays itself once, like a trailer; any touch, key
 *     or click and it is the visitor's again
 *   - 1 to 6 go straight to a scene, Home and End to the first and last,
 *     Enter into the one on screen
 *   - the tab says which scene is on
 *   - the closing numbers count up when their scene arrives
 *   - a phone ticks, where it can, when a swiped scene lands
 */
import { heroState, leaveHero } from './stage-hero';

const done = new WeakSet<HTMLElement>();
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const saveData =
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

const FIRST_MS = 10000; // before the trailer starts
const EACH_MS = 6500; // a scene's turn in it

export function stageExtras(stage: HTMLElement) {
  if (done.has(stage)) return;
  done.add(stage);
  const ids = (stage.dataset.ids ?? '').split(' ');
  const jumps = [...stage.querySelectorAll<HTMLButtonElement>('[data-jump]')].slice(0, ids.length);
  const names = jumps.map((j) => j.textContent?.trim() ?? '');
  const home = document.title;
  const here = () => stage.isConnected;
  let at = Math.max(0, ids.indexOf(location.hash.slice(1)));

  // ---- the trailer
  let timer = 0;
  let played = 0;
  let own = false; // the visitor has taken over
  const stop = () => {
    own = true;
    window.clearTimeout(timer);
  };
  const next = () => {
    if (own || !here()) return;
    const busy =
      document.hidden ||
      document.body.classList.contains('menu-open') ||
      document.documentElement.classList.contains('is-leaving');
    // The hero's lines are said first; then the round begins by leaving it.
    const hero = heroState();
    if (hero === 'playing' || hero === 'leaving') {
      timer = window.setTimeout(next, 1500);
      return;
    }
    if (!busy && hero === 'held') leaveHero();
    else if (!busy) {
      if (++played > ids.length) return stop();
      jumps[(at + 1) % ids.length]?.click();
    }
    timer = window.setTimeout(next, EACH_MS);
  };
  // Not for someone sent straight to a scene, and not before the page is
  // whole: on a slow line the wait starts when the first picture is there.
  // A moving mouse is somebody reading, so the wait starts over.
  if (!REDUCED.matches && !saveData && jumps.length > 1 && !location.hash) {
    const wait = () => {
      if (own) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(next, FIRST_MS);
    };
    if (document.readyState === 'complete') wait();
    else addEventListener('load', wait, { once: true });
    (['pointerdown', 'touchstart', 'wheel', 'keydown'] as const).forEach((t) =>
      addEventListener(t, (e) => e.isTrusted && stop(), { passive: true, capture: true }),
    );
    addEventListener('pointermove', (e) => e.isTrusted && !played && wait(), { passive: true });
  }

  // ---- 1 to 6
  addEventListener('keydown', (e) => {
    if (!here() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.body.classList.contains('menu-open')) return;
    if ((e.target as Element).closest?.('input, textarea, select, [role="dialog"]')) return;
    // Home and End: the first scene and the last. Enter: into the one on screen.
    if (e.key === 'Home') return jumps[0]?.click();
    if (e.key === 'End') return jumps.at(-1)?.click();
    if (e.key === 'Enter' && e.target === document.body)
      return stage
        .querySelector<HTMLAnchorElement>('[data-cap]:not([inert]) [data-stage-link]')
        ?.click();
    const i = Number(e.key) - 1;
    if (Number.isInteger(i) && jumps[i]) jumps[i].click();
  });

  // ---- a tick when a swipe lands
  let touched = 0;
  addEventListener('touchend', (e) => (touched = e.timeStamp), { passive: true });

  // ---- the closing numbers
  const count = (cap: HTMLElement) => {
    if (REDUCED.matches || cap.dataset.counted) return;
    cap.dataset.counted = '1';
    cap.querySelectorAll<HTMLElement>('.stage-figures strong').forEach((el) => {
      const said = el.textContent ?? '';
      const m = /^(\D*)([\d,.]+)(.*)$/.exec(said);
      const to = m ? Number(m[2].replace(/,/g, '')) : NaN;
      if (!m || !Number.isFinite(to)) return;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 1400);
        const e = 1 - (1 - k) ** 3;
        el.textContent =
          k >= 1 ? said : `${m[1]}${Math.round(to * e).toLocaleString('en-GB')}${m[3]}`;
        if (k < 1 && here()) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  };

  stage.addEventListener('stage:scene', (e) => {
    const i = ids.indexOf((e as CustomEvent<string>).detail);
    if (i < 0 || i === at) return;
    at = i;
    document.title = i && ids[i] !== 'odd' ? `${names[i]} | All Things ODD` : home;
    if (performance.now() - touched < 1500) navigator.vibrate?.(8);
    const cap = stage.querySelector<HTMLElement>(`#stage-${ids[i]}`);
    if (cap?.querySelector('.stage-figures')) count(cap);
  });
  // Opened straight on the scene with the numbers; under the hero they wait
  // until it has left (stage-hero.ts says when).
  const first = stage.querySelector<HTMLElement>(`#stage-${ids[at]}`);
  const counted = () => first?.querySelector('.stage-figures') && count(first);
  if (document.documentElement.classList.contains('stage-hero-on'))
    stage.addEventListener('stage:hero-left', counted, { once: true });
  else counted();
}
