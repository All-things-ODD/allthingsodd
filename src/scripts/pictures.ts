/**
 * The field of pictures (/pictures/, 2026-12-25).
 *
 * Three planes lie one behind the other, each an endless scatter of its own:
 * the near one follows the hand, the further ones follow slower and are
 * smaller. Whatever comes to the middle of the screen swells and pushes the
 * others aside, whatever leaves it sinks back into the dark. Thrown hard, the
 * whole field draws back a little and settles again as it slows.
 *
 * Nothing is stored about where a picture is: a cell of a plane always holds
 * the same picture in the same place (`cellAt`), so the field is endless and
 * still the same when you come back. At most POOL pictures are in the document,
 * each one <img> moved by transform and opacity alone. The loop stops when
 * nothing moves.
 *
 * Gathered, the pictures on screen fly into one pile per group; a pile opened
 * becomes a field of that group alone. Both are the same movement (`fly`).
 */
import { openView } from './pictures-view';

export interface Pic {
  id: string;
  /** Its place in the list. */
  n: number;
  group: number;
  w: number;
  h: number;
  ar: number;
  near: boolean;
  /** Smallest first: [width, address]. */
  files: [number, string][];
  link: HTMLAnchorElement;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Spot {
  x: number;
  y: number;
  s: number;
  a: number;
}
interface Tile {
  key: string;
  pic: Pic;
  el: HTMLImageElement;
  plane: number;
  /** Its place in the plane, and its size there. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Which file it shows, -1 none yet. */
  file: number;
  asked: number;
  /** Fades in once its file is there. */
  lit: number;
  now: Spot;
  from?: Spot;
  start: number;
  /** In a pile, or on its way out of the document. */
  pile?: Spot;
  leaving?: boolean;
}

const POOL = 40;
const START = 'amber-silhouette';
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.querySelector<HTMLElement>('[data-pictures]')!;
const field = root.querySelector<HTMLElement>('[data-field]')!;
const words = root.querySelector<HTMLElement>('[data-words]')!;
const groupName = root.querySelector<HTMLElement>('[data-group]')!;
const names = root.querySelector<HTMLElement>('[data-names]')!;
const nameButtons = [...names.querySelectorAll<HTMLButtonElement>('button')];
const gatherButton = root.querySelector<HTMLButtonElement>('[data-gather]')!;
const list = root.querySelector<HTMLElement>('[data-list]')!;

/** Far, middle, near: how much of the hand's way each goes, the width of a 3:2
 *  picture on a phone, the size of a cell, how bright it lies, and how much it
 *  grows in the middle of the screen. */
const PLANES = [
  { k: 0.36, w: 60, cw: 172, ch: 186, a: 0.34, swell: 0.7 },
  { k: 0.64, w: 116, cw: 262, ch: 300, a: 0.66, swell: 0.45 },
  { k: 1, w: 268, cw: 410, ch: 470, a: 1, swell: 0.1 },
];
const PUSH = 0.24;

/* ---- the pictures */
type Row = [string, number, number, number, number, string, [number, string][], [number, string][]];
const rows = JSON.parse(root.querySelector('[data-field-of]')!.textContent!) as Row[];
const links = [...list.querySelectorAll<HTMLAnchorElement>('a')];
const pics: Pic[] = rows.map(([id, group, w, h, near, base, avif], n) => ({
  id,
  n,
  group,
  w,
  h,
  ar: w / h,
  near: !!near,
  files: avif.map(([width, rest]) => [width, base + rest]),
  link: links[n],
}));
/** An old browser gets WebP (one picture of one pixel tells). */
const reads = new Image();
reads.onerror = () => {
  rows.forEach((r, i) => (pics[i].files = r[7].map(([width, rest]) => [width, r[5] + rest])));
  tiles.forEach((t) => ((t.file = t.asked = -1), light(t)));
};
reads.src =
  'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=';

/* ---- the screen */
let W = 0;
let H = 0;
let U = 1;
const dpr = Math.min(devicePixelRatio || 1, 2);
const measure = () => {
  W = innerWidth;
  H = innerHeight;
  // Not in step with the screen: a big one shows more pictures, not only bigger.
  U = Math.min(2.4, Math.max(0.78, (Math.sqrt(W * H) / 574) ** 0.8));
};

/* ---- the lie of the field */
interface Lie {
  list: Pic[];
  a: number;
  b: number;
  off: number;
}
let lies: Lie[] = [];
/** The group the field is of, -1 for all of them. */
let of = -1;

const hash = (i: number, j: number, s: number) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const shuffled = (from: Pic[], seed: number) =>
  from
    .map((p) => [hash(p.n, seed, 7), p] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, p]) => p);

/** Steps across and down the list that keep a picture furthest from itself. */
const lay = (from: Pic[], off: number, cw: number, ch: number): Lie => {
  const n = from.length;
  let best = { a: 1, b: 1, d: -1 };
  for (let a = 1; a < Math.min(n, 14); a++)
    for (let b = 1; b < n; b++) {
      let d = Infinity;
      for (let i = 0; i <= 7 && d > best.d; i++)
        for (let j = -7; j <= 7; j++)
          if ((i || j) && (i * a + j * b) % n === 0) d = Math.min(d, Math.hypot(i * cw, j * ch));
      if (d > best.d) best = { a, b, d };
    }
  return { list: from, a: best.a, b: best.b, off };
};
const settleOn = (group: number) => {
  of = group;
  const mine = group < 0 ? pics : pics.filter((p) => p.group === group);
  const near = mine.filter((p) => p.near);
  const rest = shuffled(
    mine.filter((p) => !p.near),
    3,
  );
  // Few of them: every plane has them all, and none is shown twice at once.
  const lists =
    mine.length < 60
      ? [shuffled(mine, 1), shuffled(mine, 2), shuffled([...near, ...near, ...rest], 5)]
      : [
          rest.filter((_, i) => i % 2),
          [
            ...rest.filter((_, i) => !(i % 2)),
            ...near.filter((p, i) => i % 3 === 0 && p.id !== START),
          ],
          shuffled(
            near.filter((p, i) => i % 3 || p.id === START),
            5,
          ),
        ];
  lies = lists.map((l, p) => lay(l, p * 5, PLANES[p].cw, PLANES[p].ch));
  // The visit begins on one of the archive's own colours.
  const begin = group < 0 ? lies[2].list.findIndex((p) => p.id === START) : -1;
  if (begin >= 0) lies[2].off = begin;
};

const mod = (v: number, n: number) => ((v % n) + n) % n;
/** What lies in a cell: which picture, where and how large. */
const cellAt = (p: number, i: number, j: number) => {
  const { cw, ch, w } = PLANES[p];
  const { list, a, b, off } = lies[p];
  const pic = list[mod(i * a + j * b + off, list.length)];
  const size = w * U * (0.7 + 0.56 * hash(i, j, p + 11));
  const tw = size * Math.sqrt(pic.ar / 1.5);
  const th = tw / pic.ar;
  const loose = 0.92;
  return {
    pic,
    w: tw,
    h: th,
    x: (i + (hash(i, j, p + 21) - 0.5) * loose * (1 - Math.min(1, tw / (cw * U)) * 0.6)) * cw * U,
    y:
      (j +
        (mod(i, 2) ? 0.5 : 0) +
        (hash(i, j, p + 31) - 0.5) * loose * (1 - Math.min(1, th / (ch * U)) * 0.6)) *
      ch *
      U,
  };
};

/* ---- the hand */
/** Where the field is, where it is going, and how fast it was let go. */
const cam = { x: 0, y: 0 };
const aim = { x: 0, y: 0 };
const speed = { x: 0, y: 0 };
let zoom = 1;
let pace = 0;
/** How closely it follows: a hand closely, a wheel and a key softer. */
let give = 0.045;
let glide: { x0: number; y0: number; x1: number; y1: number; t: number; d: number } | null = null;

const tiles = new Map<string, Tile>();
/** Cells left empty because their picture was on the screen already. */
const skipped = new Set<string>();
let shown: 'field' | 'piles' = 'field';
let chosen: Pic | null = null;
let held: Tile | null = null;
let away: Pic | null = null;

const spotAt = (t: Tile, out: Spot): Spot => {
  const p = PLANES[t.plane];
  const x = t.x - cam.x * p.k;
  const y = t.y - cam.y * p.k;
  const r = Math.min(W, H) * 0.4 + Math.max(W, H) * 0.14;
  const g = Math.exp(-(x * x + y * y) / (r * r));
  const push = 1 + (still ? 0 : PUSH * g);
  out.x = x * push * zoom;
  out.y = y * push * zoom;
  out.s = (1 + (still ? 0 : p.swell * g)) * zoom;
  out.a = p.a + (1 - p.a) * g;
  return out;
};

/* ---- the pictures' files */
let loading = 0;
const light = (t: Tile, calm = false) => {
  if (pace > 4200) return;
  const need = t.w * t.now.s * (dpr > 1 ? dpr * 0.8 : 1.15);
  const files = t.pic.files;
  let i = files.findIndex(([w]) => w >= need);
  if (i < 0) i = files.length - 1;
  i = Math.min(i, files.length - (files.length > 3 ? 2 : 1));
  // First a small one; the sharp one when the field has come to rest.
  if (t.file < 0) i = Math.min(i, t.plane ? 1 : 0);
  else if (!calm) return;
  if (i <= t.file || i <= t.asked || (calm && loading > 2)) return;
  t.asked = i;
  const { pic } = t;
  const url = files[i][1];
  const first = t.file < 0;
  const img = first ? t.el : new Image();
  if (!first) loading++;
  img.src = url;
  img
    .decode()
    .then(() => {
      if (t.pic !== pic || tiles.get(t.key) !== t) return;
      if (!first) t.el.src = url;
      t.file = i;
      // Behind an open picture nothing runs: it is simply there on the way back.
      if (away) {
        t.lit = 1;
        t.el.style.opacity = t.now.a.toFixed(3);
      }
      wake();
    })
    .catch(() => {
      if (tiles.get(t.key) === t) t.asked = t.file;
    })
    .finally(() => {
      if (!first) {
        loading--;
        rest();
      }
    });
};
/** At rest: the pictures nearest the middle get the files their size asks for. */
let resting = 0;
const rest = () => {
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    [...tiles.values()]
      // Only what the light falls on: at the edges the small one is enough.
      .filter((t) => !t.leaving && Math.abs(t.now.x) < W * 0.42 && Math.abs(t.now.y) < H * 0.38)
      .sort((a, b) => b.w * b.now.s - a.w * a.now.s)
      .forEach((t) => light(t, true));
  }, 60);
};

const spare: HTMLImageElement[] = [];
const put = (key: string, plane: number, c: ReturnType<typeof cellAt>): Tile => {
  const el = spare.pop() ?? new Image();
  el.alt = '';
  el.draggable = false;
  el.decoding = 'async';
  el.style.width = `${c.w.toFixed(1)}px`;
  el.style.height = `${c.h.toFixed(1)}px`;
  el.style.zIndex = String(plane);
  el.style.opacity = '0';
  const t: Tile = {
    key,
    pic: c.pic,
    el,
    plane,
    x: c.x,
    y: c.y,
    w: c.w,
    h: c.h,
    file: -1,
    asked: -1,
    lit: 0,
    now: { x: 0, y: 0, s: 1, a: 1 },
    start: 0,
  };
  spotAt(t, t.now);
  tileOf.set(el, t);
  tiles.set(key, t);
  mark(t);
  field.append(el);
  light(t);
  return t;
};
const tileOf = new WeakMap<Element, Tile>();
const take = (t: Tile) => {
  tiles.delete(t.key);
  t.el.remove();
  t.el.removeAttribute('src');
  t.el.className = '';
  if (spare.length < 12) spare.push(t.el);
};
const mark = (t: Tile) => t.el.classList.toggle('is-chosen', t.pic === chosen);

/** The cells of a plane that can be seen, with a little round them. */
const seen = (p: number, over: number, each: (key: string, i: number, j: number) => void) => {
  const { k, cw, ch, w } = PLANES[p];
  const reach = (w * U * 1.25) / 2 + over;
  const x0 = Math.floor((cam.x * k - W / 2 / zoom - reach) / (cw * U));
  const x1 = Math.ceil((cam.x * k + W / 2 / zoom + reach) / (cw * U));
  const y0 = Math.floor((cam.y * k - H / 2 / zoom - reach) / (ch * U)) - 1;
  const y1 = Math.ceil((cam.y * k + H / 2 / zoom + reach) / (ch * U));
  for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) each(`${p}:${i}:${j}`, i, j);
};
const sees = (p: number, c: { x: number; y: number; w: number; h: number }, over: number) => {
  const { k } = PLANES[p];
  return (
    Math.abs(c.x - cam.x * k) < W / 2 / zoom + c.w * 0.5 + over &&
    Math.abs(c.y - cam.y * k) < H / 2 / zoom + c.h * 0.5 + over
  );
};
/** The cell a visit is on its way to: its picture is kept for it. */
let goal: { key: string; pic: Pic } | null = null;
const stock = () => {
  for (const t of tiles.values()) if (!t.from && !sees(t.plane, t, 70)) take(t);
  const on = new Set([...tiles.values()].map((t) => t.pic));
  const there = new Set<string>();
  // The near ones first: where the forty run out, it is far away.
  for (let p = 2; p >= 0; p--)
    seen(p, 30, (key, i, j) => {
      if (tiles.has(key)) return;
      const c = cellAt(p, i, j);
      if (!sees(p, c, 30)) return;
      there.add(key);
      if (goal?.key === key) skipped.delete(key);
      if (skipped.has(key) || tiles.size >= POOL) return;
      if (on.has(c.pic) || (goal && goal.pic === c.pic && goal.key !== key))
        return void skipped.add(key);
      on.add(c.pic);
      put(key, p, c);
    });
  for (const key of skipped) if (!there.has(key)) skipped.delete(key);
};

/* ---- the loop */
let raf = 0;
let last = 0;
let stocked = { x: 1e9, y: 0, z: 0 };
const ease = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const FLIGHT = 950;

const wake = () => {
  if (raf || document.hidden || away) return;
  last = 0;
  raf = requestAnimationFrame(frame);
};
const target: Spot = { x: 0, y: 0, s: 1, a: 1 };

function frame(now: number) {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
  last = now;
  let moving = false;

  if (glide) {
    glide.t = Math.min(1, glide.t + dt / glide.d);
    const e = 1 - (1 - glide.t) ** 4;
    aim.x = cam.x = glide.x0 + (glide.x1 - glide.x0) * e;
    aim.y = cam.y = glide.y0 + (glide.y1 - glide.y0) * e;
    pace = (Math.hypot(glide.x1 - glide.x0, glide.y1 - glide.y0) / glide.d) * (1 - glide.t) ** 2;
    if (glide.t === 1) glide = null;
    moving = true;
  } else {
    if (speed.x || speed.y) {
      aim.x += speed.x * dt;
      aim.y += speed.y * dt;
      // Heavy: it loses a little more than half its speed in half a second.
      const f = Math.exp(-dt / 0.62);
      speed.x *= f;
      speed.y *= f;
      if (Math.hypot(speed.x, speed.y) < 6) speed.x = speed.y = 0;
    }
    const f = still ? 1 : 1 - Math.exp(-dt / give);
    const dx = (aim.x - cam.x) * f;
    const dy = (aim.y - cam.y) * f;
    cam.x += dx;
    cam.y += dy;
    pace = Math.hypot(dx, dy) / dt;
    if (Math.hypot(aim.x - cam.x, aim.y - cam.y) > 0.1 || speed.x || speed.y || finger)
      moving = true;
    else {
      cam.x = aim.x;
      cam.y = aim.y;
    }
  }
  const wide = still ? 1 : 1 - 0.13 * Math.min(1, pace / 2400) ** 0.8;
  zoom += (wide - zoom) * (1 - Math.exp(-dt / (wide < zoom ? 0.16 : 0.32)));
  if (Math.abs(wide - zoom) > 0.0006) moving = true;
  else zoom = wide;

  if (
    shown === 'field' &&
    (Math.hypot(cam.x - stocked.x, cam.y - stocked.y) > 24 || Math.abs(zoom - stocked.z) > 0.01)
  ) {
    stock();
    stocked = { x: cam.x, y: cam.y, z: zoom };
  }

  for (const t of tiles.values()) {
    if (t.file < 0 && t.asked < 0) light(t);
    if (t.pile) Object.assign(target, t.pile);
    else spotAt(t, target);
    const n = t.now;
    if (t.from) {
      const u = Math.min(1, Math.max(0, (now - t.start) / FLIGHT));
      const e = ease(u);
      const dx = target.x - t.from.x;
      const dy = target.y - t.from.y;
      // One current: they all bend the same way round.
      const bend = Math.sin(Math.PI * e) * 0.16;
      n.x = t.from.x + dx * e - dy * bend;
      n.y = t.from.y + dy * e + dx * bend;
      n.s = t.from.s * (target.s / t.from.s) ** e;
      n.a = t.from.a + (target.a - t.from.a) * Math.min(1, u * 1.8);
      if (u >= 0.5) t.el.style.zIndex = String(t.pile ? t.plane + 3 : t.plane);
      if (u === 1) {
        t.from = undefined;
        if (t.leaving) {
          take(t);
          continue;
        }
      }
      moving = true;
    } else Object.assign(n, target);
    if (t.file >= 0 && t.lit < 1) {
      t.lit = still ? 1 : Math.min(1, t.lit + dt / 0.45);
      moving = true;
    }
    const press = t === held ? 0.965 : 1;
    t.el.style.transform = `translate3d(${(n.x + W / 2 - t.w / 2).toFixed(2)}px,${(n.y + H / 2 - t.h / 2).toFixed(2)}px,0) scale(${(n.s * press).toFixed(4)})`;
    t.el.style.opacity = (n.a * t.lit).toFixed(3);
  }

  raf = 0;
  if (moving) raf = requestAnimationFrame(frame);
  else {
    pace = 0;
    rest();
  }
}

/* ---- gathering and letting go */
/** Where a pile's pictures lie round its middle, in the pile's own width. */
const PILE = [
  [0.02, 0.0, 0.62],
  [-0.33, -0.2, 0.36],
  [0.34, -0.17, 0.3],
  [0.31, 0.2, 0.38],
  [-0.3, 0.2, 0.27],
  [0.03, -0.31, 0.25],
];
const flyFrom = (t: Tile, delay: number) => {
  t.from = { ...t.now, s: Math.max(0.02, t.now.s) };
  t.start = performance.now() + (still ? -FLIGHT : delay);
};
const pilePlaces = () => {
  const across = W < 700 ? 2 : 3;
  const down = Math.ceil(nameButtons.length / across);
  const top = 84;
  const foot =
    (W < 700 ? 92 : 124) + (parseFloat(getComputedStyle(root).getPropertyValue('--consent')) || 0);
  const cw = Math.min(W / across, 470);
  const ch = (H - top - foot) / down;
  return nameButtons.map((_, g) => {
    const i = g % across;
    const j = Math.floor(g / across);
    const lean = across === 2 ? (i ? 0.13 : -0.02) : [0.02, -0.07, 0.05][i];
    return {
      x: (i - (across - 1) / 2) * cw,
      y: top + (j + 0.44 + lean) * ch - H / 2,
      size: Math.min(cw * 0.98, ch * (across === 2 ? 1.16 : 1), (ch - 32) / 0.78),
    };
  });
};

const gather = () => {
  if (shown === 'piles') return;
  shown = 'piles';
  speed.x = speed.y = 0;
  glide = null;
  aim.x = cam.x;
  aim.y = cam.y;
  const places = pilePlaces();
  const lying = places.map(() => 0);
  const inOrder = [...tiles.values()]
    .filter((t) => !t.leaving)
    .sort((a, b) => b.plane - a.plane || (b.pic.near ? 1 : 0) - (a.pic.near ? 1 : 0));
  const lieIn = (t: Tile, g: number, delay: number) => {
    const at = places[g];
    const slot = PILE[lying[g]++];
    const top = slot ?? [0, 0, 0.3];
    // By area, so an upright one is no giant.
    const w = top[2] * at.size * Math.sqrt(t.pic.ar / 1.5);
    t.pile = {
      x: at.x + top[0] * at.size,
      y: at.y + top[1] * at.size,
      s: w / t.w,
      a: slot ? 1 : 0,
    };
    t.leaving = !slot;
    t.plane = slot ? PILE.length - lying[g] : -1;
    flyFrom(t, delay);
  };
  const far = Math.hypot(W, H) / 2;
  for (const t of inOrder) lieIn(t, t.pic.group, (Math.hypot(t.now.x, t.now.y) / far) * 140);
  // What a pile lacks comes in from the dark beyond its own corner.
  const lack = places.reduce((n, _, g) => n + PILE.length - Math.min(PILE.length, lying[g]), 0);
  let over = tiles.size + lack - POOL;
  for (const t of [...tiles.values()].reverse()) if (over > 0 && t.leaving) (take(t), over--);
  places.forEach((at, g) => {
    const out = [...tiles.values()].map((t) => t.pic);
    const more = shuffled(
      pics.filter((p) => p.group === g && !out.includes(p)),
      9,
    ).sort((a, b) => (b.near ? 1 : 0) - (a.near ? 1 : 0));
    while (lying[g] < PILE.length && more.length && tiles.size < POOL) {
      const pic = more.shift()!;
      const w = 150 * U * Math.sqrt(pic.ar / 1.5);
      const t = put(`pile:${pic.id}`, 1, { pic, w, h: w / pic.ar, x: 0, y: 0 });
      const d = Math.hypot(at.x, at.y) || 1;
      t.now = { x: (at.x / d) * far * 1.5, y: (at.y / d) * far * 1.5, s: 0.7, a: 1 };
      lieIn(t, g, 60 + lying[g] * 22);
    }
  });
  nameButtons.forEach((b, g) => {
    const at = places[g];
    b.style.marginLeft = '';
    b.style.transform = `translate(calc(${(at.x + W / 2).toFixed(1)}px - 50%), ${(at.y + H / 2 + at.size * 0.335).toFixed(1)}px)`;
  });
  names.hidden = false;
  // No name runs off a narrow screen.
  nameButtons.forEach((b) => {
    const r = b.getBoundingClientRect();
    const off = Math.max(6 - r.left, 0) || Math.min(W - 6 - r.right, 0);
    if (off) b.style.marginLeft = `${off}px`;
  });
  requestAnimationFrame(() => names.classList.add('is-here'));
  label();
  wake();
};

const letGo = (group: number) => {
  if (shown === 'field' && of === group) return;
  settleOn(group);
  goal = null;
  shown = 'field';
  // The middle of the new field: a near picture just off the centre.
  const c = cellAt(2, 0, 0);
  aim.x = cam.x = c.x + (W < 700 ? 0.1 : 0.16) * W;
  aim.y = cam.y = c.y + 0.06 * H;
  zoom = 1;
  skipped.clear();
  const places = pilePlaces();
  const old = new Map([...tiles.values()].map((t) => [t.pic, t]));
  const wanted: { p: number; key: string; c: ReturnType<typeof cellAt> }[] = [];
  const on = new Set<Pic>();
  for (let p = 2; p >= 0; p--)
    seen(p, 30, (key, i, j) => {
      const cell = cellAt(p, i, j);
      if (!sees(p, cell, 30) || wanted.length >= POOL) return;
      if (on.has(cell.pic)) return void skipped.add(key);
      on.add(cell.pic);
      wanted.push({ p, key, c: cell });
    });
  tiles.clear();
  const far = Math.hypot(W, H) / 2;
  for (const { p, key, c: cell } of wanted) {
    const was = old.get(cell.pic);
    let t: Tile;
    if (was) {
      old.delete(cell.pic);
      t = was;
      // The same picture, now with a place in the field.
      const shownAt = (was.now.s * was.w) / cell.w;
      Object.assign(t, { key, plane: p, x: cell.x, y: cell.y, w: cell.w, h: cell.h });
      t.now.s = shownAt;
      t.pile = undefined;
      t.leaving = false;
      t.el.style.width = `${cell.w.toFixed(1)}px`;
      t.el.style.height = `${cell.h.toFixed(1)}px`;
      tiles.set(key, t);
    } else {
      t = put(key, p, cell);
      const at = places[cell.pic.group];
      const spread = at.size * 0.5;
      t.now = {
        x: at.x + (hash(cell.pic.n, 1, 1) - 0.5) * spread,
        y: at.y + (hash(cell.pic.n, 2, 1) - 0.5) * spread,
        s: 0.3,
        a: 0,
      };
    }
    flyFrom(t, Math.min(260, (Math.hypot(cell.x - cam.x, cell.y - cam.y) / far) * 130));
  }
  // The rest are blown off the screen, the way they lie.
  let n = 0;
  for (const t of old.values()) {
    if (tiles.size >= POOL + 8) {
      take(t);
      continue;
    }
    const d = Math.hypot(t.now.x, t.now.y) || 1;
    t.key = `out:${n++}`;
    t.pile = { x: (t.now.x / d) * far * 1.7, y: (t.now.y / d) * far * 1.7, s: t.now.s * 1.5, a: 0 };
    t.leaving = true;
    tiles.set(t.key, t);
    flyFrom(t, 0);
  }
  stocked = { x: cam.x, y: cam.y, z: 1 };
  names.classList.remove('is-here');
  names.hidden = true;
  label();
  wake();
};

const label = () => {
  const { gather: on, scatter: off } = gatherButton.dataset;
  gatherButton.textContent = shown === 'piles' ? off! : on!;
  const name = shown === 'field' && of >= 0 ? nameButtons[of].textContent!.trim() : '';
  if (name) groupName.textContent = name;
  groupName.classList.toggle('is-here', !!name);
  if (shown === 'piles' || name) greeted();
  list.querySelectorAll<HTMLElement>('[data-list-group]').forEach((s, g) => {
    s.hidden = of >= 0 && g !== of;
  });
};
const greeted = () => words.classList.add('is-gone');

/* ---- going to a picture */
const visit = (pic: Pic, jump = false) => {
  if (of >= 0 && pic.group !== of) letGo(-1);
  if (shown === 'piles') letGo(of);
  let best: { x: number; y: number; d: number; key: string } | null = null;
  goal = null;
  const near = [...tiles.values()].find((t) => t.pic === pic && !t.pile);
  if (near) {
    const k = PLANES[near.plane].k;
    best = { x: near.x / k, y: near.y / k, d: 0, key: near.key };
  } else
    for (let p = 2; p >= 0; p--) {
      const { list, a, b, off } = lies[p];
      const m = list.indexOf(pic);
      if (m < 0) continue;
      const { k, cw, ch } = PLANES[p];
      const ci = Math.round((cam.x * k) / (cw * U));
      const cj = Math.round((cam.y * k) / (ch * U));
      for (let i = ci - 8; i <= ci + 8; i++)
        for (let j = cj - 24; j <= cj + 24; j++)
          if (mod(i * a + j * b + off - m, list.length) === 0) {
            const c = cellAt(p, i, j);
            const d = Math.hypot(c.x / k - cam.x, c.y / k - cam.y);
            if (!best || d < best.d) best = { x: c.x / k, y: c.y / k, d, key: `${p}:${i}:${j}` };
          }
    }
  if (!best) return;
  goal = { key: best.key, pic };
  speed.x = speed.y = 0;
  if (jump || still) {
    aim.x = cam.x = best.x;
    aim.y = cam.y = best.y;
    glide = null;
  } else {
    const d = Math.hypot(best.x - cam.x, best.y - cam.y);
    glide = {
      x0: cam.x,
      y0: cam.y,
      x1: best.x,
      y1: best.y,
      t: 0,
      d: 0.6 + Math.min(0.7, d / 4000),
    };
  }
  wake();
};
const choose = (pic: Pic | null) => {
  chosen = pic;
  tiles.forEach(mark);
};

/* ---- opening one */
const rectOf = (pic: Pic): (Rect & { src: string }) | null => {
  const t = [...tiles.values()].find((x) => x.pic === pic && !x.leaving);
  if (!t || t.file < 0) return null;
  const w = t.w * t.now.s;
  const h = t.h * t.now.s;
  return {
    x: t.now.x + W / 2 - w / 2,
    y: t.now.y + H / 2 - h / 2,
    w,
    h,
    src: t.el.currentSrc || t.el.src,
  };
};
const blank = (pic: Pic | null) =>
  tiles.forEach((t) => (t.el.style.visibility = t.pic === pic ? 'hidden' : ''));

const open = (pic: Pic, push = true) => {
  if (away) return;
  greeted();
  speed.x = speed.y = 0;
  aim.x = cam.x;
  aim.y = cam.y;
  const back = document.activeElement as HTMLElement | null;
  const mine = of < 0 ? pics : pics.filter((p) => p.group === of);
  if (shown === 'piles' && of < 0) visit(pic, true);
  cancelAnimationFrame(raf);
  raf = 0;
  openView(mine.includes(pic) ? mine : pics, pic, push, {
    still,
    rectOf,
    blank,
    /** Another picture is being looked at: the field goes to it, unseen. */
    follow(next) {
      away = null;
      visit(next, true);
      cancelAnimationFrame(raf);
      zoom = 1;
      stocked.x = 1e9;
      frame(performance.now());
      cancelAnimationFrame(raf);
      raf = 0;
      away = next;
      tiles.forEach((t) => {
        if (t.file < 0) return;
        t.lit = 1;
        t.el.style.opacity = t.now.a.toFixed(3);
      });
    },
    closed(at) {
      away = null;
      blank(null);
      if (back && back !== document.body) at.link.focus({ preventScroll: true });
      wake();
    },
  });
  away = pic;
};

/* ---- the hand, the wheel, the keys */
let finger = false;
const down = new Map<number, { x: number; y: number }>();
let trail: { x: number; y: number; t: number }[] = [];
let went = 0;
let spread = 0;

const pull = (dx: number, dy: number) => {
  glide = goal = null;
  aim.x -= dx;
  aim.y -= dy;
};
field.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button) return;
  down.set(e.pointerId, { x: e.clientX, y: e.clientY });
  field.setPointerCapture(e.pointerId);
  // A hand laid on a moving field stops it, and does not open what is under it.
  went = pace > 60 || glide ? 100 : 0;
  speed.x = speed.y = 0;
  if (!glide) {
    aim.x = cam.x;
    aim.y = cam.y;
  }
  glide = null;
  trail = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
  finger = shown === 'field';
  give = 0.04;
  spread = 0;
  if (went < 9 && down.size === 1) {
    held =
      document
        .elementsFromPoint(e.clientX, e.clientY)
        .map((el) => tileOf.get(el))
        .find((t) => t && tiles.get(t.key) === t) ?? null;
    wake();
  }
});
field.addEventListener('pointermove', (e) => {
  const was = down.get(e.pointerId);
  if (!was) return;
  const dx = e.clientX - was.x;
  const dy = e.clientY - was.y;
  down.set(e.pointerId, { x: e.clientX, y: e.clientY });
  went += Math.hypot(dx, dy);
  if (went > 9) held = null;
  if (down.size > 1) {
    // Two fingers: drawn together they gather the field, spread they let it go.
    const [a, b] = [...down.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    spread ||= d;
    went = 100;
    if (d < spread * 0.72 && shown === 'field') gather();
    else if (d > spread * 1.35 && shown === 'piles') letGo(-1);
    return;
  }
  if (shown !== 'field') return;
  if (went > 9) greeted();
  pull(dx, dy);
  trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
  wake();
});
const lift = (e: PointerEvent) => {
  if (!down.delete(e.pointerId)) return;
  if (down.size) return;
  finger = false;
  const pressed = held;
  held = null;
  wake();
  if (e.type === 'pointercancel') return;
  if (went <= 9) {
    if (!pressed) return;
    if (shown === 'piles') letGo(pressed.pic.group);
    else open(pressed.pic);
    return;
  }
  const a = trail[0];
  const t = e.timeStamp - a.t;
  if (still || shown !== 'field' || t < 8 || e.timeStamp - trail[trail.length - 1].t > 100) return;
  const v = Math.hypot(e.clientX - a.x, e.clientY - a.y) / t;
  const most = Math.min(1, 5.2 / (v || 1));
  speed.x = (-(e.clientX - a.x) / t) * 1000 * most;
  speed.y = (-(e.clientY - a.y) / t) * 1000 * most;
};
field.addEventListener('pointerup', lift);
field.addEventListener('pointercancel', lift);

root.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (e.ctrlKey) {
      if (e.deltaY > 6) gather();
      else if (e.deltaY < -6 && shown === 'piles') letGo(-1);
      return;
    }
    if (shown !== 'field') return;
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? H : 1;
    const side = e.shiftKey && !e.deltaX;
    give = 0.1;
    speed.x = speed.y = 0;
    pull(-(side ? e.deltaY : e.deltaX) * unit, -(side ? 0 : e.deltaY) * unit);
    greeted();
    wake();
  },
  { passive: false },
);

const WAY: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
addEventListener('keydown', (e) => {
  if (away || e.metaKey || e.ctrlKey || e.altKey) return;
  // The menu, the cookie question and the like have the keys while they are open.
  const at = document.activeElement;
  if (at && at !== document.body && !root.contains(at)) return;
  if (document.body.classList.contains('menu-open')) return;
  const way = WAY[e.key];
  if (way && shown === 'field') {
    e.preventDefault();
    give = 0.16;
    glide = null;
    const step = Math.min(W, H) * (still ? 0.4 : e.repeat ? 0.16 : 0.42);
    aim.x += way[0] * step;
    aim.y += way[1] * step;
    greeted();
    wake();
  } else if (e.key === 'Escape' && (shown === 'piles' || of >= 0)) letGo(-1);
});

gatherButton.addEventListener('click', () => (shown === 'piles' ? letGo(-1) : gather()));
nameButtons.forEach((b, g) =>
  b.addEventListener('click', () => {
    letGo(g);
    gatherButton.focus({ preventScroll: true });
  }),
);

links.forEach((a, n) => {
  a.addEventListener('focus', () => {
    if (away || !a.matches(':focus-visible')) return;
    choose(pics[n]);
    greeted();
    visit(pics[n]);
  });
  a.addEventListener('blur', () => choose(null));
  a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open(pics[n]);
  });
});

/** An address with a picture's name opens on it. */
const named = () => pics.find((p) => p.id === decodeURIComponent(location.hash.slice(1)));
addEventListener('popstate', () => {
  const pic = named();
  if (pic && !away) open(pic, false);
});
addEventListener('resize', () => {
  const was = U;
  measure();
  aim.x = cam.x *= U / was;
  aim.y = cam.y *= U / was;
  speed.x = speed.y = 0;
  const piles = shown === 'piles';
  [...tiles.values()].forEach(take);
  skipped.clear();
  goal = null;
  stocked.x = 1e9;
  if (piles) {
    shown = 'field';
    stock();
    gather();
    tiles.forEach((t) => (t.start = -1e9));
  }
  wake();
});
document.addEventListener('visibilitychange', wake);

/* ---- the start: the field comes gliding in and lies still */
measure();
settleOn(-1);
const first = cellAt(2, 0, 0);
aim.x = cam.x = first.x + (W < 700 ? 0.08 : 0.12) * W;
aim.y = cam.y = first.y + (W < 700 ? 0.1 : 0.02) * H;
if (!still) {
  const run = Math.min(W, H) * 0.42;
  glide = { x0: cam.x - run, y0: cam.y - run * 0.55, x1: cam.x, y1: cam.y, t: 0, d: 1.8 };
  cam.x = aim.x = glide.x0;
  cam.y = aim.y = glide.y0;
}
root.dataset.ready = '';
wake();
const asked = named();
if (asked) {
  visit(asked, true);
  frame(performance.now());
  open(asked, false);
}
