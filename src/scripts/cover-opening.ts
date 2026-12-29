/**
 * The cover's opening (StageCover.astro): three shapes at the edges of a
 * dark screen come together, are the ODD mark, and the mark opens onto the
 * film. Aki's homepage hero prototype of December 2026 (the team's open loop
 * T001), drawn on one canvas over the film and under the words. The mark
 * comes together in the room above the words, wherever they stand. Any key,
 * press or scroll goes straight to the film.
 *
 * The hero (the cover since 2026-12-23) is the same opening, held: the mark
 * stands whole for a while in a box the page gives it (`at`, `hold`), and
 * what it then opens onto is the stage itself.
 */
import { MARK_H as H, MARK_PATH, MARK_W as W } from './stage-mark';
import { num } from './tuning';

const R = H / 2;
// Seconds on the prototype's clock, which runs a little faster here.
const BASE = { go: 1.1, meet: 2.75, fuse: 3.15, look: 3.7, seen: 4.3, open: 4.75, end: 6.1 };
const PACE = num('--tune-hero-pace', 1.3);
// A lobe is a circle that grows the flat side it will join by.
const LOBES = [
  { c: 86, l: 0, r: 172, d: 0 },
  { c: 234.44, l: 166.4, r: 303.4, d: 1 },
  { c: 365.46, l: 297.3, r: 434.41, d: 1 },
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const out = (k: number) => 1 - (1 - k) ** 3;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

interface Opening {
  /** The picture under the canvas is there. */
  ready: () => boolean;
  /** How far down the screen is free: where the words begin. */
  clear: () => number;
  /** The film is in sight: the rest of the words may come. */
  words: () => void;
  done: () => void;
  /** The hero: the mark's own box on screen, where the page has put it. */
  at?: () => DOMRect | undefined;
  /** The hero: seconds the whole mark stands before it turns into a window. */
  hold?: number;
  /** The hero: the whole mark stands until `go()` is called on what this returns. */
  stay?: boolean;
  /** The mark is whole. */
  whole?: () => void;
  /** The mark starts to open. */
  opens?: () => void;
}
const BAR = 64; // the corner's mark and Menu

/**
 * Runs the opening over `host`. Returns the way to cut it short, with `go` to
 * let a standing mark open, `flat` to say how much of it is drawn and `stretch`
 * to draw it out (mark-stretch.ts).
 */
export function coverOpening(
  host: HTMLElement,
  { ready, clear, words, done, at, hold = 0, stay = false, whole, opens }: Opening,
) {
  const wait = hold * PACE;
  // A mark that stands for a while is looked at before it is looked through.
  const stands = hold > 0 || stay;
  const T = {
    ...BASE,
    look: BASE.look + wait,
    seen: BASE.seen + wait,
    open: BASE.open + wait,
    end: BASE.end + wait,
  };
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) {
    words();
    done();
    return Object.assign(() => {}, {
      go: () => {},
      flat: (_much: number) => {},
      stretch: (_wide: number, _tall: number) => {},
    });
  }
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none';
  host.append(canvas);
  const mark = new Path2D(MARK_PATH);
  const css = getComputedStyle(host);
  const INK = css.backgroundColor;
  const PAPER = css.color;

  let parked = false; // the hero's whole mark stands, and nothing is drawn
  let vw = 0;
  let vh = 0;
  let s = 1;
  let ox = 0;
  let oy = 0;
  let low = Infinity; // on a narrow screen the words are as wide as it is: the shapes keep above them
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 2);
    vw = host.clientWidth;
    vh = host.clientHeight;
    canvas.width = vw * d;
    canvas.height = vh * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    // In the room between the bar and the words, and no taller than it.
    const floor = Math.max(BAR + 72, clear());
    s = Math.min(vw * (vw < 821 ? 0.7 : 0.4), 620, ((floor - BAR - 32) / H) * W) / W;
    ox = (vw - W * s) / 2;
    oy = Math.min(vh * (vw < 821 ? 0.22 : 0.33), (BAR + floor) / 2) - R * s;
    low = vw < 821 ? floor - R * s * 0.62 - 10 : Infinity;
    // The hero's mark stands in a box of the page's own: as large as fits it.
    const box = at?.();
    if (box?.width) {
      s = Math.min(box.width / W, box.height / H);
      ox = box.left + (box.width - W * s) / 2;
      oy = box.top + (box.height - H * s) / 2;
      low = vw < 821 ? floor - R * s * 0.62 - 10 : Infinity;
    }
  };

  // Drawn out by the speed of the hand. A mark that stands is not drawn again
  // for it: the finished canvas is scaled about the mark's middle, over the same
  // Ink, which its edges leave bare.
  let wide = 1;
  let tall = 1;
  const pose = () => {
    const by = parked && (wide !== 1 || tall !== 1);
    if (!by && !canvas.style.transform) return;
    canvas.style.transformOrigin = `${ox + (W * s) / 2}px ${oy + R * s}px`;
    canvas.style.willChange = by ? 'transform' : '';
    host.style.background = by ? INK : 'transparent';
    canvas.style.transform = by ? `scale(${wide.toFixed(4)}, ${tall.toFixed(4)})` : '';
  };

  const lobe = (p: (typeof LOBES)[number], cx: number, cy: number, k: number, z: number) => {
    const q = k * k * k;
    const l = mix(-R, p.l - p.c, q) * z;
    const r = mix(R, p.r - p.c, q) * z;
    const h = R * z;
    g.beginPath();
    if (p.d) {
      const a = mix(R, 25, q) * z;
      g.moveTo(cx + r - h, cy - h);
      g.arc(cx + r - h, cy, h, -Math.PI / 2, Math.PI / 2);
      g.lineTo(cx + l + a, cy + h);
      g.arcTo(cx + l, cy + h, cx + l, cy, a);
      g.lineTo(cx + l, cy - h + a);
      g.arcTo(cx + l, cy - h, cx + l + a, cy - h, a);
    } else {
      // A circle to the mark's own O, the same four curves.
      const m = cx + (l + r) / 2;
      const w = (r - l) / 2;
      const v = mix(0.5523, 0.6424, q) * h;
      const u = mix(0.5523, 0.6422, q) * w;
      g.moveTo(m - w, cy);
      g.bezierCurveTo(m - w, cy - v, m - u, cy - h, m, cy - h);
      g.bezierCurveTo(m + u, cy - h, m + w, cy - v, m + w, cy);
      g.bezierCurveTo(m + w, cy + v, m + u, cy + h, m, cy + h);
      g.bezierCurveTo(m - u, cy + h, m - w, cy + v, m - w, cy);
    }
    g.closePath();
    g.fill();
  };

  const draw = (t: number) => {
    pose();
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = INK;
    g.fillRect(0, 0, vw, vh);
    const from =
      vw < 821
        ? [
            [0, 0.16],
            [1, 0.09],
            [0.93, 0.52],
          ]
        : [
            [0, 0.3],
            [0.8, 0],
            [1, 0.63],
          ];
    if (t < T.fuse) {
      g.fillStyle = PAPER;
      LOBES.forEach((p, n) => {
        const k = inOut(span(t, T.go + n * 0.13, T.meet - (2 - n) * 0.05));
        const pop = out(span(t, 0.1 + n * 0.12, 0.9 + n * 0.12));
        // The hero's line stands above and below the mark's place, so nothing
        // crosses it: the middle shape grows where it stands, and the outer
        // two come in from the sides along the mark's own line.
        if (at) {
          const home = ox + p.c * s;
          const x = mix(n === 1 ? home : n ? vw + R * s : -R * s, home, k);
          return lobe(p, x, oy + R * s, k, s * mix(0.62, 1, k) * (n === 1 ? pop : 1));
        }
        const x = mix(from[n][0] * vw, ox + p.c * s, k);
        const y =
          mix(
            Math.min(low, from[n][1] * vh) + Math.sin(t * 1.7 + n * 2) * 5 * (1 - k),
            oy + R * s,
            k,
          ) -
          Math.sin(k * Math.PI) * (n - 1) * Math.min(vh, low) * 0.05;
        lobe(p, x, y, k, s * mix(0.62, 1, k) * pop);
      });
      // The bridges: the real mark, let through in a growing slot at each join.
      const b = out(span(t, T.meet - 0.06, T.fuse));
      if (b > 0) {
        g.save();
        g.translate(ox, oy);
        g.scale(s, s);
        g.beginPath();
        for (const x of [165.5, 296.5]) g.rect(x - 26 * b, R - R * b, 52 * b, H * b);
        g.clip();
        g.fill(mark);
        g.restore();
      }
      return;
    }
    const o = span(t, T.open, T.end);
    const e = o <= 0 ? 0 : o * o * o * (o * (6 * o - 15) + 10);
    const big = Math.hypot(vw, vh) / (R * 1.7);
    const z = s * (big / s) ** e;
    // A breath in before it opens.
    const dip = 1 - 0.045 * Math.sin(Math.PI * span(t, T.seen, T.open + 0.2)) * (1 - e);
    const ax = 234.44;
    const cx = mix(ox + ax * s, vw / 2, e);
    const cy = mix(oy + R * s, vh / 2, e);
    const own = (k: number) => g.scale(k * (parked ? 1 : wide), k * (parked ? 1 : tall));
    const put = () => {
      g.save();
      g.translate(cx, cy);
      own(z * dip);
      g.translate(-ax, -R);
      g.fill(mark);
      g.restore();
    };
    // A window only once it is looked through: a whole mark that stands for a
    // while has no rim of the picture round it.
    const see = stands ? inOut(span(t, T.look, T.seen)) : 1;
    if (see > 0) {
      g.globalCompositeOperation = 'destination-out';
      put();
      g.globalCompositeOperation = 'source-over';
    }
    g.fillStyle = PAPER;
    g.globalAlpha = (1 - inOut(span(t, T.look, T.seen))) * paper;
    if (g.globalAlpha > 0) put();
    // The hero's window keeps the mark's outline until it opens: over a dark
    // moment of the film the mark is still the mark.
    if (stands && see > 0 && e < 0.5) {
      g.globalAlpha = see * (1 - e * 2);
      g.strokeStyle = PAPER;
      g.lineWidth = 2 / (z * dip);
      g.save();
      g.translate(cx, cy);
      own(z * dip);
      g.translate(-ax, -R);
      g.stroke(mark);
      g.restore();
    }
    g.globalAlpha = 1;
  };

  // How much of the flat mark is drawn: while it stands, something else may
  // be standing in its place (hero-mark.ts).
  let paper = 1;
  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    canvas.remove();
    removeEventListener('resize', fit);
    words();
    done();
  };
  let t = 0;
  let last = 0;
  let waited = 0;
  let started = false;
  // The hero's whole mark stands, and nothing is drawn, until it is let go.
  let free = !stay;
  const go = () => {
    free = true;
    if (!parked || over) return;
    parked = false;
    last = 0;
    requestAnimationFrame(step);
  };
  // A new size empties the canvas, and a standing mark has no next frame.
  const fit = () => {
    size();
    if (parked) draw(t);
  };
  const flat = (much: number) => {
    paper = much;
    if (parked && !over) draw(t);
  };
  const stretch = (by: number, up: number) => {
    wide = by;
    tall = up;
    if (parked && !over) pose();
  };
  const step = (now: number) => {
    if (over) return;
    // The clock is the wall's down to four frames a second: a slow screen
    // gets a rougher opening, not a longer one. (Ten until 2026-12-24: on a
    // machine that drew two frames a second the mark took most of a minute.)
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    // The mark waits for the picture, never the other way round.
    if (t >= T.look - 0.1 && !started) {
      if (!free) {
        // Exactly before the window begins, however long the last frame took:
        // a slow frame must not leave a hole where the mark stands.
        t = T.look - 0.1;
        parked = true;
        return draw(t);
      }
      if (ready() || waited > 3) started = true;
      else {
        waited += dt;
        requestAnimationFrame(step);
        return;
      }
    }
    const was = t;
    t += dt * PACE;
    if (was < T.fuse && t >= T.fuse) whole?.();
    if (was < T.open && t >= T.open) opens?.();
    if (t > T.open + 0.55) words();
    if (t >= T.end) return finish();
    draw(t);
    requestAnimationFrame(step);
  };
  size();
  addEventListener('resize', fit);
  draw(0);
  requestAnimationFrame(step);
  return Object.assign(finish, { go, flat, stretch });
}
