/**
 * concept/scroll-home (2026-12-22, Aki): the film holds its breath. A finger
 * (or the mouse) resting on the stage slows the film almost to a stop while
 * the picture comes a little closer; let go and it runs on.
 *
 * Only playbackRate and one number: `breath.k`, 0 running to 1 held, for
 * whoever draws the picture.
 */
import { ms, num } from './tuning';

const WAIT = ms('--tune-hold-wait', 110); // a flick is over by then
const LONG = ms('--tune-hold-long', 420); // after this, letting go is not a click
const SLOWEST = num('--tune-hold-slowest', 0.1);

export function stageHold(film: () => HTMLVideoElement | null | undefined, wait = WAIT) {
  let want = 0;
  let timer = 0;
  let since = 0;
  let last = 0;
  let running = 0;
  let mine: HTMLVideoElement | null = null;
  let long = false;

  const rate = (v: number) => {
    if (!mine) return;
    // In tenths: a new rate every frame would make some phones stutter.
    const r = Math.max(SLOWEST, Math.round(v * 10) / 10);
    if (mine.playbackRate !== r) mine.playbackRate = r;
  };
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    breath.k += (want - breath.k) * (1 - Math.exp(-dt * (want ? 7 : 11)));
    const done = Math.abs(want - breath.k) < 0.01;
    if (done) breath.k = want;
    rate(1 - (1 - SLOWEST) * breath.k);
    running = done ? 0 : requestAnimationFrame(step);
    if (done && !want) mine = null;
  };
  const go = (to: number) => {
    want = to;
    last = performance.now();
    running ||= requestAnimationFrame(step);
  };
  const breath = {
    k: 0,
    get held() {
      return want === 1;
    },
    /** Pressed, but not for long enough yet. */
    get waiting() {
      return since > 0;
    },
    down() {
      window.clearTimeout(timer);
      long = false;
      since = performance.now();
      timer = window.setTimeout(() => {
        const v = film() ?? null;
        if (mine && mine !== v) mine.playbackRate = 1;
        mine = v;
        go(1);
      }, wait);
    },
    up() {
      window.clearTimeout(timer);
      if (!since) return;
      long = performance.now() - since > LONG;
      since = 0;
      if (want || breath.k) go(0);
    },
    /** True once if the press that just ended was a hold and not a click. */
    wasLong() {
      const was = long;
      long = false;
      return was;
    },
    /** At once: the film goes on to a page of its own. */
    drop() {
      window.clearTimeout(timer);
      cancelAnimationFrame(running);
      running = want = breath.k = 0;
      if (mine) mine.playbackRate = 1;
      mine = null;
    },
  };
  return breath;
}
