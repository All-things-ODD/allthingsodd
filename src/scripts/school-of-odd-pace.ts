/*
  School of ODD: how the two 3D pictures (the wordmark, the building) share
  the visitor's device with everything else on the page.

  `watchPace` counts the frames as they come and, where the device cannot keep up, takes one step down after another
  (fewer pixels, then fewer things, then every second frame). It never steps
  back up: that would show, and the device would only fall behind again.

  Not for school-of-odd.ts: what that file shares with the 3D ones is handed
  to them (see there), or they would load it a second time.
*/

/** A machine that says itself it is a small one. Safari does not tell its memory. */
export const modest =
  ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2 ||
  (navigator.hardwareConcurrency || 8) <= 2;

// Frames counted before each verdict, and those let by after a step (the
// change itself costs one).
const COUNT = 40;
const SETTLE = 12;
// A mean of more than this between frames (ms) is falling behind 60 a second.
const LATE = 24;
// A longer wait is one stall (another tab, a picture decoded), not the pace.
const STALL = 250;

/** `steps`: what to give up, first the least. Call the result once per frame, with its time. */
export function watchPace(steps: (() => void)[]) {
  let next = 0;
  let last = 0;
  let sum = 0;
  let n = -SETTLE;
  if (modest) steps[next++]?.();
  return (time: number) => {
    const wait = time - last;
    last = time;
    if (next >= steps.length || wait <= 0 || wait > STALL) return;
    if (++n <= 0) return;
    sum += wait;
    if (n < COUNT) return;
    const late = sum / n > LATE;
    n = sum = 0;
    if (!late) return;
    n = -SETTLE;
    steps[next++]?.();
  };
}
