/*
  School of ODD: where the viewer leans, in one place.

  The mark in the hero and the building at the end both lean towards the
  viewer. A mouse leans them by where it is; a phone by where the finger is
  while it is down, and by how the phone is tilted (`deviceorientation`)
  while it is not. `lean.v` is how fast the page is scrolling: the engine
  writes it, the scenes read it.

    lean.x, lean.y   -1..1, the lean (right, down)
    lean.v           -1..1, the scroll speed
    lean.s           running total of horizontal finger travel, in viewport
                     widths, signed (right = +). Consumers keep their own
                     last-seen value and use the difference, so nobody drains it.
    lean.p           count of taps (a finger that went down and up without moving)

  Fingers only read: the listeners are passive, so scrolling stays native.

  Nothing is stored: a tilt reading is used and forgotten, and iOS asks for
  it each visit (see askTilt). consent-config.ts stays the one list of what
  this site keeps.
*/

export const lean = { x: 0, y: 0, v: 0, s: 0, p: 0 };

/** A phone or tablet held in the hand. */
const TOUCH = '(hover: none) and (pointer: coarse)';
/** True on a phone or tablet: the scroll speed leans the scenes there only. */
export const touch = window.matchMedia(TOUCH).matches;
// Degrees of tilt, either way, that lean the scenes all the way.
const RANGE = 20;
// A reading further than this from the one before is the gimbal flipping
// near upright, not a hand.
const JUMP = 60;
// How long the baseline takes to settle on the way the phone is held (ms).
const SETTLE = 2500;
// A finger that moves less than this (px) and lets go within TAP_MS is a tap.
const TAP_PX = 10;
const TAP_MS = 300;
// Under this scroll speed (lean.v) the page counts as still, so a thumb
// stopping a glide is not a tap. lean.v is measured per frame: this is about
// 85 px a second at 60 Hz and 170 px a second on a 120 Hz phone.
const STILL = 0.015;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Where a tilt reading stands: the smoothed lean, the baseline, the last reading. */
export interface Tilt {
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  lastX: number;
  lastY: number;
  angle: number;
  at: number;
  seen: boolean;
}

export const newTilt = (): Tilt => ({
  x: 0,
  y: 0,
  baseX: 0,
  baseY: 0,
  lastX: 0,
  lastY: 0,
  angle: 0,
  at: 0,
  seen: false,
});

/**
  One `deviceorientation` reading into the lean. Pure: it changes `t` and
  nothing else, so it can be tested without a phone.

  `beta` is the front-to-back tilt, `gamma` the left-to-right one, both in
  degrees; `angle` is the screen's own turn (screen.orientation.angle) and
  `now` a time in ms. The lean is measured from a baseline that drifts to
  the way the phone is held, so it answers to moving the phone and not to
  how it lies in the hand.
*/
export function stepTilt(
  t: Tilt,
  beta: number | null,
  gamma: number | null,
  angle: number,
  now: number,
): Tilt {
  if (beta === null || gamma === null) return t;
  const turn = ((Math.round(angle) % 360) + 360) % 360;
  const [x, y] =
    turn === 90
      ? [beta, -gamma]
      : turn === 270
        ? [-beta, gamma]
        : turn === 180
          ? [-gamma, -beta]
          : [gamma, beta];
  const jumped = Math.abs(x - t.lastX) > JUMP || Math.abs(y - t.lastY) > JUMP;
  if (!t.seen || jumped || turn !== t.angle) {
    // First reading, a flip, or the screen turned: this is the new "level".
    t.baseX = x;
    t.baseY = y;
  } else {
    const k = 1 - Math.exp(-Math.min(100, now - t.at) / SETTLE);
    t.baseX += (x - t.baseX) * k;
    t.baseY += (y - t.baseY) * k;
  }
  t.seen = true;
  t.angle = turn;
  t.at = now;
  t.lastX = x;
  t.lastY = y;
  t.x += (clamp((x - t.baseX) / RANGE, -1, 1) - t.x) * 0.3;
  t.y += (clamp((y - t.baseY) / RANGE, -1, 1) - t.y) * 0.3;
  return t;
}

type Gate = { requestPermission?: () => Promise<'granted' | 'denied'> };
const gate = () => (DeviceOrientationEvent as unknown as Gate).requestPermission;

/** True where tilt is on offer but only after a tap (iOS). */
export const canAskTilt = () =>
  typeof DeviceOrientationEvent !== 'undefined' &&
  window.matchMedia(TOUCH).matches &&
  typeof gate() === 'function';

let listening = false;
const tilt = newTilt();
// Set once a tilt reading has arrived.
let tilted = false;
// Any finger on the screen (held), and exactly one of them (down).
let held = false;
let down = false;
let els: HTMLElement[] = [];
let sx = 0;
let sy = 0;

/** One lean for the mouse-less inputs: the numbers, and the CSS that follows them. */
function set(x: number, y: number) {
  lean.x = x;
  lean.y = y;
  // CSS follows too (the hero film moves against it).
  if (Math.abs(x - sx) > 0.002) {
    sx = x;
    for (const el of els) el.style.setProperty('--sod-lx', sx.toFixed(3));
  }
  if (Math.abs(y - sy) > 0.002) {
    sy = y;
    for (const el of els) el.style.setProperty('--sod-ly', sy.toFixed(3));
  }
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener(
    'deviceorientation',
    (e) => {
      stepTilt(tilt, e.beta, e.gamma, screen.orientation?.angle ?? 0, e.timeStamp);
      tilted = true;
      if (!held) set(tilt.x, tilt.y);
    },
    { passive: true },
  );
}

/** Lets go of the page: this module outlives it when it is left (soft-nav.ts). */
export const dropLean = () => {
  els = [];
};

/** Starts the mouse and, where a phone allows it unasked, the tilt. Once a visit. */
export function startLean() {
  // The page may have been left and opened again in the same document
  // (soft-nav.ts), which took the listeners down with it: from the beginning.
  listening = tilted = held = down = false;
  Object.assign(tilt, newTilt());
  Object.assign(lean, { x: 0, y: 0, v: 0, s: 0, p: 0 });
  sx = sy = 0;
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      lean.x = (e.clientX / window.innerWidth) * 2 - 1;
      lean.y = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true },
  );
  els = [...document.querySelectorAll<HTMLElement>('[data-sod-lean]')];
  // The finger leans the page the way the mouse does, and its sideways
  // travel adds up in lean.s. Two fingers (a pinch) change nothing.
  let startX = 0;
  let startY = 0;
  let startAt = 0;
  let lastX = 0;
  let far = 0;
  let still = false;
  const fromFinger = (t: Touch) =>
    set(
      clamp((t.clientX / window.innerWidth) * 2 - 1, -1, 1),
      clamp((t.clientY / window.innerHeight) * 2 - 1, -1, 1),
    );
  window.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      held = true;
      down = e.touches.length === 1;
      if (!down || !t) return;
      startX = lastX = t.clientX;
      startY = t.clientY;
      startAt = e.timeStamp;
      far = 0;
      still = Math.abs(lean.v) < STILL;
      fromFinger(t);
    },
    { passive: true },
  );
  window.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (!down || e.touches.length !== 1 || !t) return;
      // Only a sideways swipe twists the letters: a thumb scrolling the page
      // drifts sideways too, and the scroll already tips the mark through lean.v.
      if (Math.abs(t.clientX - startX) > Math.abs(t.clientY - startY))
        lean.s += (t.clientX - lastX) / window.innerWidth;
      lastX = t.clientX;
      far = Math.max(far, Math.hypot(t.clientX - startX, t.clientY - startY));
      fromFinger(t);
    },
    { passive: true },
  );
  const lift = (e: TouchEvent) => {
    if (e.touches.length) return;
    if (down && still && e.type === 'touchend' && far < TAP_PX && e.timeStamp - startAt < TAP_MS)
      lean.p += 1;
    held = down = false;
    set(tilted ? tilt.x : 0, tilted ? tilt.y : 0);
  };
  window.addEventListener('touchend', lift, { passive: true });
  window.addEventListener('touchcancel', lift, { passive: true });
  if (
    typeof DeviceOrientationEvent !== 'undefined' &&
    window.matchMedia(TOUCH).matches &&
    typeof gate() !== 'function'
  )
    listen();
}

/** iOS: asks for the sensor. Call it inside the tap's own handler. */
// async, so a permission call that throws instead of rejecting still settles
// the promise and the pill still goes away.
export async function askTilt() {
  const ask = gate();
  if (typeof ask !== 'function') return 'denied' as const;
  const answer = await ask.call(DeviceOrientationEvent);
  if (answer === 'granted') listen();
  return answer;
}
