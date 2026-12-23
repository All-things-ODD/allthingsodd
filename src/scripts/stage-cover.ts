/**
 * The cover's script (StageCover.astro): the light that goes from name to
 * name, and the window that opens.
 *
 * Opening is one movement: the stage itself, as small as the chosen name's
 * window and cut to the mark, grows until the mark is as wide as the screen,
 * and from there the mark opens past the corners. Only `transform` and
 * `clip-path` change, both on the stage's one sticky box.
 *
 * Reduce Motion: no light, no opening by itself, and a chosen name is a cut.
 */
import { MARK_H, MARK_W, markClip } from './stage-mark';

const HOP_MS = 800; // the light's turn on a name
const IDLE_MS = 5200; // left alone this long, the first name opens
const OPEN_MS = 1150;

export function stageCover() {
  const root = document.documentElement;
  const cover = document.querySelector<HTMLElement>('[data-stage-cover]');
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  const sticky = stage?.querySelector<HTMLElement>('.stage-sticky');
  if (!root.classList.contains('stage-covered')) return;
  if (!cover || !stage || !sticky) return root.classList.remove('stage-covered');

  const rows = [...cover.querySelectorAll<HTMLAnchorElement>('[data-cover-go]')];
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lit = -1;
  let hop = 0;
  let idle = 0;
  let over = false; // a pointer is on a name
  let opening = false;

  const light = (i: number) => {
    lit = i;
    rows.forEach((r, k) => r.classList.toggle('is-lit', k === i));
  };
  const busy = () => document.hidden || document.body.classList.contains('menu-open');
  const rest = () => {
    window.clearTimeout(idle);
    if (!REDUCED) idle = window.setTimeout(() => (busy() ? rest() : open(0)), IDLE_MS);
  };

  const done = () => {
    window.clearInterval(hop);
    window.clearTimeout(idle);
    sticky.style.transform = sticky.style.clipPath = sticky.style.opacity = '';
    stage.style.zIndex = '';
    root.classList.remove('stage-covered');
    cover.classList.remove('is-opening');
    removeEventListener('keydown', keys, true);
    dispatchEvent(new Event('stage:uncovered'));
    // The wheel goes back to the stage once it has been still for a moment:
    // what a trackpad still sends after the push is not a step to the next scene.
    opened = performance.now();
    quiet();
  };
  let opened = 0;
  let still = 0;
  const quiet = () => {
    window.clearTimeout(still);
    if (performance.now() - opened > 2500)
      return removeEventListener('wheel', wheel, { capture: true });
    still = window.setTimeout(() => removeEventListener('wheel', wheel, { capture: true }), 220);
  };

  const open = (i: number) => {
    if (opening) return;
    opening = true;
    window.clearInterval(hop);
    window.clearTimeout(idle);
    light(i);
    dispatchEvent(new CustomEvent('stage:place', { detail: i }));
    const win = rows[i]?.querySelector<HTMLElement>('[data-cover-window]')?.getBoundingClientRect();
    if (REDUCED || !win || !win.width) return done();

    const box = sticky.getBoundingClientRect();
    const w = box.width;
    const h = box.height;
    // The mark as tall as it is in the name, and as tall as it must be to
    // have passed the corners (markClip's own measure).
    const small = win.height;
    const wide = (w * MARK_H) / MARK_W; // as wide as the screen
    const full = Math.hypot(w, h) * 1.18;
    const power = w < h ? 3.5 : 2.7;
    const clipAt = (tall: number) => markClip(w, h, (tall / full) ** (1 / power));
    const dx = win.left + win.width / 2 - (box.left + w / 2);
    const dy = win.top + win.height / 2 - (box.top + h / 2);

    cover.classList.add('is-opening');
    // Over the cover for as long as it opens. The stage and not its sticky box:
    // under a finger the stage is a layer of its own (ScrollStage.astro).
    stage.style.zIndex = '6';
    let t0 = 0;
    const frame = (now: number) => {
      t0 ||= now;
      const k = Math.min(1, (now - t0) / OPEN_MS);
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      // The mark's height on screen grows by the same ratio all the way.
      const tall = small * (full / small) ** e;
      if (tall < wide) {
        const s = tall / wide;
        const m = 1 - (s - small / wide) / (1 - small / wide);
        sticky.style.transform = `translate3d(${(dx * m).toFixed(1)}px,${(dy * m).toFixed(1)}px,0) scale(${s.toFixed(4)})`;
        sticky.style.clipPath = clipAt(wide);
      } else {
        sticky.style.transform = '';
        sticky.style.clipPath = clipAt(tall);
      }
      sticky.style.opacity = String(Math.min(1, (now - t0) / 140));
      if (k < 1) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  };

  rows.forEach((row, i) => {
    row.addEventListener('click', (e) => {
      e.preventDefault();
      open(i);
    });
    row.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || opening) return;
      over = true;
      light(i);
      rest();
    });
    row.addEventListener('pointerleave', () => (over = false));
    row.addEventListener('focus', () => !opening && light(i));
  });
  // Scrolling on, a swipe up or a key that means "on": the first name opens.
  // The wheel is taken before the stage hears it, until a moment after the
  // opening: what a trackpad still sends after the push would otherwise carry
  // the stage straight past its first scene.
  const wheel = (e: WheelEvent) => {
    if (document.body.classList.contains('menu-open')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (opened) return quiet();
    if (!opening && e.deltaY > 8) open(0);
  };
  addEventListener('wheel', wheel, { capture: true, passive: false });
  let touchY = 0;
  cover.addEventListener('touchstart', (e) => (touchY = e.touches[0].clientY), { passive: true });
  cover.addEventListener('touchend', (e) => touchY - e.changedTouches[0].clientY > 40 && open(0), {
    passive: true,
  });
  const keys = (e: KeyboardEvent) => {
    if (document.body.classList.contains('menu-open')) return;
    if (!['ArrowDown', 'PageDown', ' ', 'End'].includes(e.key)) return;
    if (e.key === ' ' && (e.target as Element).closest('a, button')) return;
    e.preventDefault();
    e.stopPropagation();
    open(lit > 0 && over ? lit : 0);
  };
  addEventListener('keydown', keys, true);
  addEventListener('pointermove', () => !opening && rest(), { passive: true });

  if (!REDUCED) {
    light(0);
    hop = window.setInterval(() => !over && !busy() && light((lit + 1) % rows.length), HOP_MS);
  }
  rest();
}
