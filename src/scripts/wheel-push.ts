/**
 * concept/scroll-home: tells one push of a wheel or a trackpad from the next.
 *
 * 2026-12-22 (Aki: "a quick scroll with a mouse goes a third of the way down
 * the site"): one push is one scene, however hard or long the wheel is spun.
 * A trackpad goes on sending events for a second and more after the fingers
 * have left it; a mouse wheel sends one per notch, forty of them in a spin.
 * All of that is the push that has been taken already. A new one is:
 *
 *   - the first event after the wheel has been properly quiet (PAUSE), or
 *   - a turn the other way, or
 *   - once the scene has landed and been looked at: a clear pick-up in pace
 *     (a second flick on top of the first one's tail), or the next stroke of
 *     a finger that keeps stroking the wheel (strokes come a quarter of a
 *     second apart; that is one hand scrolling on, not a fresh decision).
 *     Both wait until the scene has stood for SEEN: a mouse on a Mac speeds
 *     up inside every stroke, so pace alone cannot tell the two apart.
 *
 * And a new one is only taken when the stage can take it (`when`): not in the
 * first part of a change. One that is still running when the scene has landed
 * is taken then.
 */
const STROKE = 110; // ms without an event: the finger left the wheel
const PAUSE = 380; // ms without an event: the hand stopped, the next is meant
const SEEN = 800; // ms a scene stands before a hand that keeps stroking moves on
const ENOUGH = 24; // px before a push counts, so that a brush does not

/** free: take it now. late: take it, the stage keeps it for the landing. busy: not yet. */
export type Taking = 'free' | 'late' | 'busy';

export function wheelPush(
  when: () => Taking = () => 'free',
  /** ms since the scene on screen landed. */
  stood: () => number = () => Infinity,
) {
  let last = -Infinity;
  let sum = 0;
  let armed = true;
  let way = 0;
  let sizes: number[] = [];
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

  /** 1 onwards, -1 back, 0 nothing new. */
  return (e: WheelEvent) => {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const d = e.deltaY * unit;
    if (!d) return 0;
    const now = performance.now();
    const can = when();
    const gap = now - last;
    if (gap > PAUSE || (way && Math.sign(d) !== way)) {
      armed = true;
      sum = 0;
      sizes = [];
    } else if (gap > STROKE) {
      sizes = [];
      if (!armed && can === 'free' && stood() > SEEN) {
        armed = true;
        sum = 0;
      }
    }
    last = now;
    way = Math.sign(d);
    sizes.push(Math.abs(d));
    if (sizes.length > 6) sizes.shift();
    if (!armed && can === 'free' && stood() > SEEN && sizes.length === 6) {
      const before = mean(sizes.slice(0, 3));
      const after = mean(sizes.slice(3));
      if (after > before * 1.8 && after > 15) {
        armed = true;
        sum = 0;
        sizes = [];
      }
    }
    if (!armed) return 0;
    sum += d;
    if (can === 'busy' || Math.abs(sum) < ENOUGH) return 0;
    armed = false;
    return Math.sign(sum);
  };
}
