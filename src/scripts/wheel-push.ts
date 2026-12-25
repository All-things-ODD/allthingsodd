/**
 * concept/scroll-home (2026-12-22): tells one push of a wheel or a trackpad from
 * the next. A trackpad goes on sending events for a second after the fingers
 * have left it, each smaller than the one before; a mouse wheel sends one per
 * notch, all alike. So a new push is a pause, a turn, a clear pick-up in pace,
 * or a pace that has held for as long as it takes to see where you landed.
 */
import { ms, num } from './tuning';

const PAUSE = ms('--tune-wheel-pause', 160); // without an event this long: the hand was lifted
const SEEN = ms('--tune-wheel-seen', 1250); // between worlds while the wheel keeps turning
const ENOUGH = num('--tune-wheel-enough', 24); // px before a push counts, so that a brush does not

/** `lean`: told how much of a push there has been so far (-1 to 1) while it is
 *  not one yet, so that the picture can answer the first pixel of it. */
export function wheelPush(lean?: (share: number) => void) {
  let last = 0;
  let taken = -Infinity;
  let sum = 0;
  let done = false;
  let sizes: number[] = [];
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

  /** 1 onwards, -1 back, 0 nothing new. */
  return (e: WheelEvent) => {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const d = e.deltaY * unit;
    if (!d) return 0;
    // When the step was made, not when it is heard. A page busy drawing hears
    // a run of steps late and in clumps, and the wait between two clumps read
    // as the hand being lifted: one push, two scenes.
    const now = e.timeStamp || performance.now();
    if (now - last > PAUSE || (sum && Math.sign(d) !== Math.sign(sum))) {
      sum = 0;
      done = false;
      sizes = [];
    }
    last = now;
    sizes.push(Math.abs(d));
    if (sizes.length > 8) sizes.shift();
    if (done && sizes.length === 8) {
      const before = mean(sizes.slice(0, 4));
      const after = mean(sizes.slice(4));
      const quicker = after > before * 1.5 && after > 12 && now - taken > 350;
      const steady = after >= before * 0.98 && after > 12 && now - taken > SEEN;
      if (quicker || steady) {
        done = false;
        sum = 0;
        sizes = [];
      }
    }
    sum += d;
    if (!done && Math.abs(sum) < ENOUGH) lean?.(sum / ENOUGH);
    if (done || Math.abs(sum) < ENOUGH) return 0;
    done = true;
    taken = now;
    return Math.sign(sum);
  };
}
