/**
 * The figures fall into place the first time they come into view (2026-12-26):
 * down by gravity, one small bounce, and there they stand. A figure falls whole
 * and as it is written. It never counts up and never comes a digit at a time,
 * because on the way each of those says a number that is not true.
 *
 * One animation of transform and opacity each, handed to the browser once and
 * played by its compositor: nothing here runs per frame, and nothing is laid
 * out again. A figure that is on screen before this arrives stays as it is, and
 * so does every figure when this never comes.
 */
import { spare } from './spare';
import { num } from './tuning';

const HIGH = num('--tune-extras-figures', 0.5); // of its own height: more, and it falls through the words over it
const FALL = 300; // ms from there down
const AFTER = 90; // ms from one figure to the next in a row
const BOUNCE = 0.3; // the speed it comes back up with

const SEL = '.proof-value, .roll-figure dd, .ir-score-value';

/** A body falling: y goes with the square of the time, and back up the same way. */
const DOWN = 'cubic-bezier(0.333, 0, 0.667, 0.333)';
const UP = 'cubic-bezier(0.333, 0.667, 0.667, 1)';

/** The fall, held at its top until it is played. */
function hold(el: HTMLElement) {
  if (getComputedStyle(el).display === 'inline') return null;
  const up = `translate3d(0, ${(-HIGH).toFixed(2)}em, 0)`;
  const back = `translate3d(0, ${(-HIGH * BOUNCE ** 2).toFixed(3)}em, 0)`;
  const all = 1 + 2 * BOUNCE;
  const fall = el.animate(
    [
      { transform: up, easing: DOWN },
      { transform: 'none', offset: 1 / all, easing: UP },
      { transform: back, offset: (1 + BOUNCE) / all, easing: DOWN },
      { transform: 'none' },
    ],
    { duration: FALL * all, fill: 'backwards' },
  );
  const seen = el.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: FALL * 0.9,
    fill: 'backwards',
  });
  fall.pause();
  seen.pause();
  return [fall, seen];
}
type Held = NonNullable<ReturnType<typeof hold>>;
const play = (held: Held, delay = 0) =>
  held.forEach((a) => {
    a.effect?.updateTiming({ delay });
    a.play();
  });

export function figuresDrop() {
  if (!HIGH || !spare()) return;
  const held = new Map<Element, Held>();
  const watch = new IntersectionObserver(
    (entries) => {
      let row = 0;
      for (const { target, isIntersecting } of entries) {
        const mine = held.get(target);
        if (isIntersecting) {
          watch.unobserve(target);
          held.delete(target);
          if (mine) play(mine, 60 + AFTER * row++);
        } else if (!mine && spare()) {
          const top = hold(target as HTMLElement);
          if (top) held.set(target, top);
          else watch.unobserve(target);
        }
      }
    },
    // The line `.reveal` goes by (reveal.ts), and without an end upwards for the
    // same reason: a figure that is flicked past is not left waiting above.
    { rootMargin: '999999px 0px -10% 0px' },
  );
  document.querySelectorAll(SEL).forEach((el) => watch.observe(el));

  // The homepage's closing scene comes by itself, not by a scroll.
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  stage?.addEventListener('stage:scene', (e) => {
    const cap = stage.querySelector<HTMLElement>(`#stage-${(e as CustomEvent<string>).detail}`);
    const row = cap?.querySelectorAll<HTMLElement>('.stage-figures strong');
    if (!cap || !row?.length || cap.dataset.fell || !spare()) return;
    cap.dataset.fell = '';
    row.forEach((el, i) => {
      const top = hold(el);
      if (top) play(top, 160 + AFTER * i);
    });
  });

  // Asked to stand still, or put on paper: every figure is where it belongs.
  const all = () => {
    watch.disconnect();
    held.forEach((mine) => mine.forEach((a) => a.cancel()));
    held.clear();
  };
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', all);
  addEventListener('beforeprint', all);
}
