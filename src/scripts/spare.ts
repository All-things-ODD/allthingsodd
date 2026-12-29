/**
 * Whether this visitor's machine has movement to spare (extras.ts), and the one
 * kind of loop the small movements run in: it exists only while something
 * moves, it writes and never reads the layout, and it counts its own late
 * frames. A phone that falls behind while one runs has none of them for the
 * rest of the visit, as the stage gives up its own window (stage-touch.ts).
 */
import { num } from './tuning';

const EXTRAS = num('--tune-extras', 1);
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const KEY = 'odd-no-extras';
const LATE = 34; // ms between two frames: under thirty a second
const JUDGED = 40; // frames, and more than two in five of them late is behind

let behind = false;
try {
  // The stage has found it too slow already, or a movement here has.
  behind = !!sessionStorage.getItem(KEY) || sessionStorage.getItem('odd-slide') === '1';
} catch {
  /* no storage: it is found out again on every page */
}
export const spare = () => !!EXTRAS && !REDUCED.matches && (EXTRAS > 1 || !behind);

let frames = 0;
let late = 0;
const judge = (gap: number) => {
  if (gap > LATE) late++;
  if (++frames < JUDGED) return;
  if (late > JUDGED * 0.4) {
    behind = true;
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* as above */
    }
  }
  frames = late = 0;
};

/**
 * `step` moves things by `dt` seconds and says whether they still move; `home`
 * puts everything back exactly as the stylesheet has it.
 */
export function loop(step: (dt: number) => boolean, home: () => void) {
  let id = 0;
  let last = 0;
  const stop = () => {
    cancelAnimationFrame(id);
    id = 0;
    home();
  };
  const run = (now: number) => {
    if (last) judge(now - last);
    const dt = last ? Math.min(LATE, Math.max(1, now - last)) / 1000 : 1 / 60;
    last = now;
    if (!spare() || !step(dt)) return stop();
    id = requestAnimationFrame(run);
  };
  return {
    wake() {
      if (id || !spare()) return;
      last = 0;
      id = requestAnimationFrame(run);
    },
    stop,
  };
}
