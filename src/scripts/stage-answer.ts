/**
 * concept/scroll-home (2026-12-25, Aki: as hard to put down as TikTok, and a
 * piece of art): each scene's name answers the hand in its own way. The mouse
 * comes near it, or a finger is put down on the scene, and
 *
 *   ODDfest        the letters jump as the hand goes by, like a crowd
 *   ODDference     two sides of a scale: the one the hand is on gives way
 *   School of ODD  the storeys lean after the hand, the top one the furthest
 *   ODDspace       the letters make room where the hand is
 *   Work with ODD  the words come to meet it
 *   ODD            the numbers jump as it goes by, the mark comes to meet it
 *
 * Nothing to learn and nothing to find: it only makes what is there alive. The
 * parts are the ones the name arrives in (StageName.astro); each is moved whole.
 * It answers a movement, not a place: once the hand is still the name springs
 * back to the official lockup, so it is never left standing any other way. Only `transform`, and only while
 * something moves. `--tune-name-answers`: 0 is off, 1 as designed.
 */
import { num } from './tuning';

const MUCH = num('--tune-name-answers', 1);
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');

const STILL = 450; // ms after the last movement until the name goes home

interface Bit {
  el: HTMLElement | SVGElement;
  /** Its own middle on the screen, in px, when it is home. */
  cx: number;
  cy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}
const cut = (x: number, by = 1) => Math.max(-by, Math.min(by, x));

/** How far a part goes, in heights of the name: the part, its place in the
 *  row, how many there are, and the hand from its middle and from the name's. */
type Way = (dx: number, dy: number, i: number, n: number, side: number) => [number, number];
const jump: Way = (dx) => [0, -0.36 * Math.exp(-dx * dx * 1.6)];
const meet: Way = (dx, dy) => [cut(dx * 0.035, 0.09), cut(dy * 0.12, 0.14)];
const WAYS: Record<string, Way> = {
  oddfest: jump,
  oddference: (_x, _y, i, _n, side) => [0, (i ? 0.2 : -0.2) * side],
  'school-of-odd': (_x, _y, i, n, side) => [(0.3 * side * i) / (n - 1), 0],
  oddspace: (dx) => [-0.22 * cut(dx * 1.5), 0],
  'work-with-odd': meet,
  odd: (dx, dy, i, n, side) =>
    i ? [0, jump(dx, dy, i, n, side)[1] / 2] : meet(dx, dy, i, n, side),
};

export function stageAnswer(stage: HTMLElement) {
  if (!MUCH) return;
  const root = document.documentElement;
  const hand = { x: 0, y: 0, on: false, finger: false, at: 0 };
  let bits: Bit[] = [];
  let way: Way = jump;
  let box = { l: 0, r: 0, t: 0, b: 0, h: 1 };
  let measured = -Infinity;
  let running = 0;
  let last = 0;

  const measure = () => {
    const cap = stage.querySelector<HTMLElement>('[data-cap]:not([inert])');
    const name = cap?.querySelector<HTMLElement>('[data-stage-logo]');
    if (!cap || !name) return;
    const els = [
      ...cap.querySelectorAll<HTMLElement>('.say-bit, .say-storey, .say-word, .stage-figures li'),
    ];
    if (els[0] !== bits[0]?.el) {
      rest();
      bits = els.map((el) => ({ el, cx: 0, cy: 0, x: 0, y: 0, vx: 0, vy: 0 }));
      way = WAYS[cap.id.replace('stage-', '')] ?? jump;
    }
    box = { l: Infinity, r: 0, t: Infinity, b: 0, h: box.h };
    for (const b of bits) {
      // The first letter of a part drawn on the whole name's own canvas.
      const r = (b.el.querySelector('path') ?? b.el).getBoundingClientRect();
      b.cx = r.left + r.width / 2 - b.x;
      b.cy = r.top + r.height / 2 - b.y;
    }
    const lockup = name.getBoundingClientRect();
    const row = cap.querySelector('.stage-figures')?.getBoundingClientRect() ?? lockup;
    box = {
      l: lockup.left,
      r: Math.max(lockup.right, row.right),
      t: lockup.top,
      b: Math.max(lockup.bottom, row.bottom),
      h: Math.min(lockup.height, 88),
    };
  };
  const rest = () =>
    bits.forEach((b) => {
      b.x = b.y = b.vx = b.vy = 0;
      b.el.style.transform = b.el.style.willChange = '';
    });
  /** How near the hand is: 1 on the name, 0 at two of its heights away. */
  const near = () => {
    if (!hand.on) return 0;
    if (hand.finger) return 1;
    const off = Math.hypot(
      Math.max(box.l - hand.x, 0, hand.x - box.r),
      Math.max(box.t - hand.y, 0, hand.y - box.b),
    );
    const k = Math.max(0, 1 - off / (box.h * 2));
    return k * k * (3 - 2 * k);
  };
  const step = (now: number) => {
    const dt = Math.min(1 / 30, Math.max(0, now - last) / 1000);
    last = now;
    if (now - measured > 600) {
      measured = now;
      measure();
    }
    if (now - hand.at > STILL) hand.on = false;
    const k = near() * MUCH;
    const side = cut(((hand.x - (box.l + box.r) / 2) / (box.r - box.l || 1)) * 2);
    let moving = false;
    bits.forEach((b, i) => {
      // A finger is somewhere below the name; only across does it say where.
      const dy = hand.finger ? 0 : (hand.y - b.cy) / box.h;
      const [tx, ty] = k ? way((hand.x - b.cx) / box.h, dy, i, bits.length, side) : [0, 0];
      const ax = tx * k * box.h - b.x;
      const ay = ty * k * box.h - b.y;
      // A spring that goes a little past and comes back.
      b.vx += (ax * 300 - b.vx * 19) * dt;
      b.vy += (ay * 300 - b.vy * 19) * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (Math.abs(ax) + Math.abs(ay) > 0.15 || Math.abs(b.vx) + Math.abs(b.vy) > 4) moving = true;
      const to = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`;
      if ((k || b.x || b.y) && b.el.style.transform !== to) {
        b.el.style.willChange = 'transform';
        b.el.style.transform = to;
      }
    });
    // On until the hand has been still for long enough.
    running = moving || k ? requestAnimationFrame(step) : 0;
    if (!running) rest();
  };
  const wake = () => {
    if (running || REDUCED.matches) return;
    if (/stage-covered|is-leaving/.test(root.className)) return;
    last = performance.now();
    running = requestAnimationFrame(step);
  };
  const at = (e: PointerEvent, on: boolean) => {
    hand.x = e.clientX;
    hand.y = e.clientY;
    hand.on = on;
    hand.at = performance.now();
    hand.finger = e.pointerType !== 'mouse';
    wake();
  };
  // A swipe is for the change of scene, and every frame of it is the change's
  // own: the name waits until it is clear that the finger is not on its way,
  // and stands as it is from the moment it sets off.
  let from = 0; // where the finger came down
  let swiped = false;
  let soon = 0;
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse') return at(e, true);
      from = e.clientY;
      swiped = false;
      clearTimeout(soon);
      soon = window.setTimeout(() => !swiped && at(e, true), 70);
    },
    { passive: true },
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') return at(e, true);
      if (swiped || !e.buttons) return;
      if (Math.abs(e.clientY - from) > 6) {
        swiped = true;
        hand.on = false;
        clearTimeout(soon);
        cancelAnimationFrame(running);
        running = 0;
      } else if (hand.on) at(e, true);
    },
    { passive: true },
  );
  (['pointerup', 'pointercancel'] as const).forEach((t) =>
    addEventListener(
      t,
      (e) => {
        if (e.pointerType === 'mouse') return;
        clearTimeout(soon);
        // Home once the swipe has landed, if it is still this scene's turn.
        if (!swiped) at(e, false);
        else if (bits.some((b) => b.x || b.y)) soon = window.setTimeout(wake, 600);
      },
      { passive: true },
    ),
  );
  stage.addEventListener('pointerleave', (e) => at(e, false), { passive: true });
  // Another scene, another name: the hand that brought it has not touched it yet.
  stage.addEventListener('stage:scene', () => {
    measured = -Infinity;
    hand.on = false;
    if (swiped) rest();
  });
}
