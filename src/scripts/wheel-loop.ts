/**
 * concept/scroll-home (2026-12-22): the wheel on a page without an end. A
 * trackpad's momentum (Safari especially) keeps scrolling from where it was
 * and fights the loop's jump, so a mouse or trackpad drives the page itself,
 * as on the homepage and /school-of-odd/: each frame closes a share of the gap
 * to where the wheel asked to be. Touch and keys stay native.
 */

/** A scrollable box inside the page (menus, dialogs) keeps its own wheel. */
export const scrollableInside = (target: EventTarget | null, dy: number) => {
  for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) {
      if (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1)
        return true;
    }
  }
  return false;
};

/** `span`: the scroll position that is the top of the page again. `round`: up
 *  from the top is the page's end, as it is where the end is the top again. */
export function wheelLoop(span: () => number, off: () => boolean, round = true) {
  let pos = scrollY;
  let goal = pos;
  let raf = 0;
  let last = 0;
  // Asked once a push and not for every event of it: the answer is a walk up the
  // page through the styles of everything over the pointer.
  let asked: { on: EventTarget | null; up: boolean } | null = null;
  const inside = (e: WheelEvent) => {
    const up = e.deltaY < 0;
    if (asked && asked.on === e.target && asked.up === up && performance.now() - last < 200)
      return false;
    asked = null;
    if (scrollableInside(e.target, e.deltaY)) return true;
    asked = { on: e.target, up };
    return false;
  };
  const step = () => {
    pos += (goal - pos) * 0.14;
    const done = Math.abs(goal - pos) < 0.5;
    if (done) pos = goal;
    raf = done ? 0 : requestAnimationFrame(step);
    scrollTo({ top: pos, behavior: 'instant' });
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  if (window.matchMedia('(pointer: fine)').matches)
    addEventListener(
      'wheel',
      (e) => {
        if (off() || e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))
          return;
        if (document.body.classList.contains('menu-open')) return;
        if ((e.target as Element).closest?.('dialog, [role="dialog"]')) return;
        if (getComputedStyle(document.body).overflowY === 'hidden') return;
        if (inside(e)) return;
        e.preventDefault();
        if (!raf) pos = goal = scrollY;
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
        const now = performance.now();
        const fresh = now - last > 200;
        last = now;
        goal += e.deltaY * unit;
        if (round && goal < 0 && scrollY < 1 && fresh) {
          // Up from the top is the end of the loop: same picture, other end.
          // Only for a new push; a flick up to the top stops there.
          goal += span();
          pos = Math.min(pos + span(), span() - 1);
        }
        goal = Math.max(0, goal);
        raf ||= requestAnimationFrame(step);
      },
      { passive: false },
    );
  ['touchstart', 'keydown', 'pointerdown'].forEach((t) =>
    addEventListener(t, stop, { passive: true }),
  );
  return {
    stop,
    moving: () => raf !== 0,
    /** The page jumped by `by`: a glide in flight goes with it. */
    shift: (by: number) => {
      pos += by;
      goal += by;
    },
  };
}
