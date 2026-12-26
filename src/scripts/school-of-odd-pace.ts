/*
  School of ODD: how the two 3D pictures (the wordmark, the building) share
  the visitor's device with everything else on the page.

  `watchPace` counts the frames as they come and, where the device cannot keep up, takes one step down after another
  (fewer pixels, then fewer things, then every second frame). It never steps
  back up: that would show, and the device would only fall behind again.

  Not for school-of-odd.ts: what that file shares with the 3D ones is handed
  to them (see there), or they would load it a second time.
*/
import { num } from './tuning';

/** A machine that says itself it is a small one. Safari does not tell its memory. */
export const modest =
  ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2 ||
  (navigator.hardwareConcurrency || 8) <= 2;

// Frames counted before each verdict, and those let by after a step (the
// change itself costs one).
const COUNT = 40;
const SETTLE = 12;
// A mean of more than this between frames (ms) is falling behind 60 a second.
const LATE = num('--tune-sod-late', 24);
// Where they come so slowly that forty take too long to wait for: this long (ms),
// and no fewer than eight of them.
const LONG = 1200;
const FEW = 8;
// And where even eight are too long to wait for: this long, and no fewer than three.
const AGES = 4000;
// A longer wait is a stall (a picture decoded), not the pace: this many of them
// are let by before each verdict. More are the pace. A machine far behind has a
// long wait and a short one by turns, so it does not do to look for two in a row.
const STALL = 250;
const STALLS = 2;

/**
 * `steps`: what to give up, first the least; each is told the mean wait, and may
 * answer false: not yet, ask me again. Call the result once per frame, with its time.
 */
export function watchPace(steps: ((late: number) => unknown)[]) {
  let next = 0;
  let last = 0;
  let sum = 0;
  let n = -SETTLE;
  let stalls = 0;
  let gaps = 0;
  if (modest) steps[next++]?.(0);
  return (time: number) => {
    const wait = time - last;
    last = time;
    if (next >= steps.length || wait <= 0) return;
    // Longer than that and the page was not on screen. Twice in a row and it was:
    // a processor drawing this alone can take as long (2026-12-26).
    if (wait <= 3000) gaps = 0;
    else if (++gaps < 2) return;
    // Let by for as long as they would take at 60 a second, not one by one.
    if (n < 0) {
      n = Math.min(0, n + Math.max(1, Math.floor(wait / 60)));
      return;
    }
    if (wait > STALL && ++stalls <= STALLS) return;
    n++;
    sum += wait;
    if (n < COUNT && (sum < LONG || n < FEW) && (sum < AGES || n < 3)) return;
    const mean = sum / n;
    n = sum = stalls = 0;
    if (mean <= LATE || steps[next]?.(mean) === false) return;
    next++;
    n = mean > 100 ? -3 : -SETTLE;
  };
}
