/*
  School of ODD: where the viewer leans, in one place.

  The mark in the hero and the building at the end both lean towards the
  viewer. A mouse leans them by where it is; a phone, which has no pointer
  to follow, by how it is tilted (`deviceorientation`). `lean.v` is how fast
  the page is scrolling: the engine writes it, the scenes read it.

    lean.x, lean.y   -1..1, the lean (right, down)
    lean.v           -1..1, the scroll speed

  Nothing is stored: a tilt reading is used and forgotten, and iOS asks for
  it each visit (see askTilt). consent-config.ts stays the one list of what
  this site keeps.
*/

export const lean = { x: 0, y: 0, v: 0 };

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

let started = false;
let listening = false;

function listen() {
  if (listening) return;
  listening = true;
  const t = newTilt();
  const els = [...document.querySelectorAll<HTMLElement>('[data-sod-lean]')];
  let sx = 0;
  let sy = 0;
  window.addEventListener(
    'deviceorientation',
    (e) => {
      stepTilt(t, e.beta, e.gamma, screen.orientation?.angle ?? 0, e.timeStamp);
      lean.x = t.x;
      lean.y = t.y;
      // CSS follows the tilt too (the hero film moves against it).
      if (Math.abs(t.x - sx) > 0.002) {
        sx = t.x;
        for (const el of els) el.style.setProperty('--sod-lx', sx.toFixed(3));
      }
      if (Math.abs(t.y - sy) > 0.002) {
        sy = t.y;
        for (const el of els) el.style.setProperty('--sod-ly', sy.toFixed(3));
      }
    },
    { passive: true },
  );
}

/** Starts the mouse and, where a phone allows it unasked, the tilt. Once. */
export function startLean() {
  if (started) return;
  started = true;
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      lean.x = (e.clientX / window.innerWidth) * 2 - 1;
      lean.y = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true },
  );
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
