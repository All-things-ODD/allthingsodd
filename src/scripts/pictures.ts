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
 * A group of a few (SMALL) is no field: it hangs as one set, all of it on the
 * screen, that gives when pulled and swings back (`hang`).
 *
 * Gathered, the pictures on screen fly into one pile per group; a pile opened
 * becomes a field of that group alone. Both are the same movement (`fly`).
 */
import { address, openView, setView } from './pictures-view';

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
  /** How much of the hand's way it goes in a set that hangs. */
  k?: number;
  /** What was last written on it. */
  put?: string;
  dim?: string;
}

const POOL = 40;
const START = 'amber-silhouette';
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const here = location.pathname;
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
  { k: 0.64, w: 116, cw: 262, ch: 300, a: 0.74, swell: 0.45 },
  { k: 1, w: 268, cw: 410, ch: 470, a: 1, swell: 0.1 },
];
const PUSH = 0.24;
/** A group of this many or fewer would meet itself in an endless field. */
const SMALL = 12;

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
/**
 * A few pictures as one set, hung like a wall: rows of unlike heights that fill
 * the room between the menu row and the group's name, every picture whole and
 * none of them twice. All ways of breaking the list into rows are tried.
 */
interface Hung {
  pic: Pic;
  x: number;
  y: number;
  w: number;
  h: number;
  k: number;
}
let set: Hung[] | null = null;
const lift = () => parseFloat(getComputedStyle(root).getPropertyValue('--consent')) || 0;
const hang = (mine: Pic[]): Hung[] => {
  const small = W < 700;
  const side = small ? 14 : Math.max(56, W * 0.07);
  // The menu row and the name grow with a large screen.
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
  const top = small ? 84 : 88 * rem;
  let wide = W - 2 * side;
  const high = H - top - (small ? 112 : 132 * rem) - lift();
  const gap = small ? 12 : 22;
  // The strongest ones are spread through the row and not all at its head.
  const lead = shuffled(
    mine.filter((p) => p.near),
    2,
  );
  const rest = shuffled(
    mine.filter((p) => !p.near),
    2,
  );
  const out: Hung[] = [];
  const add = (pic: Pic, x: number, y: number, w: number, h: number) =>
    out.push({ pic, x, y, w, h, k: 0.8 + 0.34 * hash(pic.n, 1, 53) });
  // Where there is width, one of them is the large one and the rest hang beside
  // it: rows alone made a contact sheet there. On a phone a row of one does it.
  let left = -W / 2 + side;
  const large = small ? undefined : lead.find((p) => p.ar > 1);
  if (large) {
    lead.splice(lead.indexOf(large), 1);
    mine = mine.filter((p) => p !== large);
    const w = Math.min(wide * 0.47, high * 0.86 * large.ar);
    const h = w / large.ar;
    const right = large.group % 2;
    add(
      large,
      right ? W / 2 - side - w / 2 : left + w / 2,
      top + (high - h) * (right ? 0.3 : 0.62) + h / 2 - H / 2,
      w,
      h,
    );
    wide -= w + gap * 1.6;
    if (!right) left += w + gap * 1.6;
  }
  const order: Pic[] = [];
  const every = Math.max(1, Math.round(mine.length / Math.max(1, lead.length)));
  for (let i = 0; i < mine.length; i++)
    order.push((i % every ? (rest.shift() ?? lead.shift()) : (lead.shift() ?? rest.shift()))!);
  let best = { score: -Infinity, rows: [order], heights: [0], scale: 1 };
  for (let cuts = 0; cuts < 1 << (order.length - 1); cuts++) {
    const rows: Pic[][] = [[]];
    order.forEach((p, i) => {
      rows[rows.length - 1].push(p);
      if ((cuts >> i) & 1 && i < order.length - 1) rows.push([]);
    });
    const heights = rows.map(
      (row) => (wide - gap * (row.length - 1)) / row.reduce((n, p) => n + p.ar, 0),
    );
    const total = heights.reduce((a, b) => a + b, 0);
    const scale = Math.min(1, (high - gap * (rows.length - 1)) / total);
    const fill = (total * scale ** 2 * wide) / (wide * high);
    const unlike = Math.max(...heights) / Math.min(...heights);
    // Rows of one height are a contact sheet; one giant leaves the rest stamps.
    const score = fill - 0.35 * Math.max(0, unlike - 2) - (unlike < 1.15 ? 0.06 : 0);
    if (score > best.score) best = { score, rows, heights, scale };
  }
  const { rows, heights, scale } = best;
  const used = heights.reduce((a, b) => a + b * scale, 0) + gap * (rows.length - 1);
  let y = top + (high - used) / 2 - H / 2;
  rows.forEach((row, j) => {
    const h = heights[j] * scale;
    const long = row.reduce((n, p) => n + p.ar * h, 0) + gap * (row.length - 1);
    // What a row leaves free is at its left and its right by turns.
    let x = left + (wide - long) * (j % 2 ? 0.72 : 0.28);
    row.forEach((pic) => {
      const slot = pic.ar * h;
      // A little smaller than its place, and never in the middle of it.
      const s = 1 - 0.18 * hash(pic.n, j, 41);
      add(
        pic,
        x + slot / 2 + slot * (1 - s) * (hash(pic.n, j, 43) - 0.5),
        y + h / 2 + h * (1 - s) * (hash(pic.n, j, 47) - 0.5),
        slot * s,
        h * s,
      );
      x += slot + gap;
    });
    y += h + gap;
  });
  return out;
};

const settleOn = (group: number) => {
  of = group;
  const mine = group < 0 ? pics : pics.filter((p) => p.group === group);
  set = mine.length <= SMALL ? hang(mine) : null;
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
interface Glide {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  d: number;
  /** Starts and ends at nothing: a drift and not a shove. */
  drift?: boolean;
}
let glide: Glide | null = null;
/** What the field does of its own accord when a visit begins (the end of this
 *  file). Over at the first touch. */
let opening: Glide[] = [];
const halt = () => {
  glide = null;
  opening = [];
};

const tiles = new Map<string, Tile>();
/** Cells left empty because their picture was on the screen already. */
const skipped = new Set<string>();
let shown: 'field' | 'piles' = 'field';
let chosen: Pic | null = null;
let held: Tile | null = null;
let away: Pic | null = null;

const spotAt = (t: Tile, out: Spot): Spot => {
  if (t.k) {
    out.x = (t.x - cam.x * t.k) * zoom;
    out.y = (t.y - cam.y * t.k) * zoom;
    out.s = zoom;
    out.a = 1;
    return out;
  }
  const p = PLANES[t.plane];
  const x = t.x - cam.x * p.k;
  const y = t.y - cam.y * p.k;
  const r = Math.min(W, H) * 0.4 + Math.max(W, H) * 0.14;
  const g = Math.exp(-(x * x + y * y) / (r * r));
  const push = 1 + (still ? 0 : PUSH * g);
  out.x = x * push * zoom;
  out.y = y * push * zoom;
  out.s = (1 + (still ? 0 : p.swell * g)) * zoom;
  // The light falls on the middle. On the pictures themselves: as a shade over
  // the whole screen it was the dearest thing here for Safari (2026-12-26).
  const far = Math.hypot(out.x / (W * 0.75), out.y / (H * 0.7));
  const dark = Math.min(1, Math.max(0, (far - 0.42) / 0.55));
  out.a = (p.a + (1 - p.a) * g) * (1 - (t.plane === 2 ? 0.22 : 0.55) * dark);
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
  i = Math.min(i, files.length - (files.length > 3 && !t.k ? 2 : 1));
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
        t.el.style.opacity = t.dim = t.now.a.toFixed(2);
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
const put = (key: string, plane: number, c: ReturnType<typeof cellAt> & { k?: number }): Tile => {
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
    k: c.k,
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
  if (set) {
    const on = new Set([...tiles.values()].map((t) => t.pic));
    for (const c of set) if (!on.has(c.pic)) put(`set:${c.pic.id}`, 2, c);
    return;
  }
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
    const e = glide.drift ? glide.t ** 2 * (3 - 2 * glide.t) : 1 - (1 - glide.t) ** 4;
    aim.x = cam.x = glide.x0 + (glide.x1 - glide.x0) * e;
    aim.y = cam.y = glide.y0 + (glide.y1 - glide.y0) * e;
    pace = glide.drift
      ? 0
      : (Math.hypot(glide.x1 - glide.x0, glide.y1 - glide.y0) / glide.d) * (1 - glide.t) ** 2;
    if (glide.t === 1) {
      glide = opening.shift() ?? null;
      // It hardly moves now: the pictures get their sharp files meanwhile.
      if (glide?.drift) (rest(), keep());
    }
    moving = true;
  } else {
    if (set && !finger) {
      // It hangs: pulled or shoved, it swings back to its place.
      const swing = (at: number, v: number) => v + (-95 * at - 13 * v) * dt;
      speed.x = swing(aim.x, speed.x);
      speed.y = swing(aim.y, speed.y);
      aim.x += speed.x * dt;
      aim.y += speed.y * dt;
      if (Math.hypot(aim.x, aim.y) < 0.4 && Math.hypot(speed.x, speed.y) < 8)
        aim.x = aim.y = speed.x = speed.y = 0;
    } else if (speed.x || speed.y) {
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
    if (glide?.drift) rest();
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
      const z = String(t.pile ? t.plane + 3 : t.plane);
      if (u >= 0.5 && t.el.style.zIndex !== z) t.el.style.zIndex = z;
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
    // Only what has changed is written: a set at rest and a pile cost nothing.
    const put = `translate3d(${(n.x + W / 2 - t.w / 2).toFixed(2)}px,${(n.y + H / 2 - t.h / 2).toFixed(2)}px,0) scale(${(n.s * press).toFixed(4)})`;
    const dim = (n.a * t.lit).toFixed(2);
    if (put !== t.put) t.el.style.transform = t.put = put;
    if (dim !== t.dim) t.el.style.opacity = t.dim = dim;
  }

  raf = 0;
  if (moving) raf = requestAnimationFrame(frame);
  else {
    pace = 0;
    rest();
    keep();
  }
}

/** Where the field lies goes with the address: back from another page, the
 *  visitor is where they were. */
const keep = (x = cam.x, y = cam.y) => {
  if (location.pathname !== here || away || shown !== 'field') return;
  address('replace', { ...history.state, field: [x / U, y / U, of] }, location.href);
};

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
  const foot = (W < 700 ? 92 : 124) + lift();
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
  halt();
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
    // The piles are no copies of each other: every other one is turned round.
    const [sx, sy] = [g % 2 ? -1 : 1, g % 3 === 1 ? -1 : 1];
    // By area, so an upright one is no giant.
    const w = top[2] * at.size * Math.sqrt(t.pic.ar / 1.5);
    t.pile = {
      x: at.x + sx * top[0] * at.size,
      y: at.y + sy * top[1] * at.size,
      s: w / t.w,
      a: slot ? 1 : 0,
    };
    t.leaving = !slot;
    t.k = undefined;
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
    // Under the lowest of its pictures, not across it.
    const low = [...tiles.values()]
      .filter((t) => t.pile && !t.leaving && t.pic.group === g)
      .reduce((y, t) => Math.max(y, t.pile!.y + (t.h * t.pile!.s) / 2), 0 - H);
    const under = Math.min(low - 4, at.y + at.size * 0.43);
    b.style.marginLeft = '';
    b.style.transform = `translate(calc(${(at.x + W / 2).toFixed(1)}px - 50%), ${(under + H / 2).toFixed(1)}px)`;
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
  halt();
  speed.x = speed.y = 0;
  goal = null;
  shown = 'field';
  // The middle of the new field: a near picture just off the centre.
  const c = cellAt(2, 0, 0);
  aim.x = cam.x = set ? 0 : c.x + (W < 700 ? 0.1 : 0.16) * W;
  aim.y = cam.y = set ? 0 : c.y + 0.06 * H;
  zoom = 1;
  skipped.clear();
  const places = pilePlaces();
  const old = new Map([...tiles.values()].map((t) => [t.pic, t]));
  const wanted: { p: number; key: string; c: ReturnType<typeof cellAt> & { k?: number } }[] = (
    set ?? []
  ).map((h) => ({ p: 2, key: `set:${h.pic.id}`, c: h }));
  const on = new Set<Pic>();
  for (let p = 2; p >= 0 && !set; p--)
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
      Object.assign(t, { key, plane: p, x: cell.x, y: cell.y, w: cell.w, h: cell.h, k: cell.k });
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
  root.classList.toggle('has-name', !!name);
  groupName.classList.toggle('is-here', !!name);
  if (shown === 'piles' || name) greeted();
  list.querySelectorAll<HTMLElement>('[data-list-group]').forEach((s, g) => {
    s.hidden = of >= 0 && g !== of;
  });
};
const greeted = () => {
  words.classList.add('is-gone');
  root.classList.add('is-greeted');
};

/* ---- going to a picture */
const visit = (pic: Pic, jump = false) => {
  if (of >= 0 && pic.group !== of) letGo(-1);
  if (shown === 'piles') letGo(of);
  halt();
  // All of a set that hangs is on the screen.
  if (set) {
    speed.x = speed.y = 0;
    if (jump || still) aim.x = aim.y = cam.x = cam.y = 0;
    return wake();
  }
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
  halt();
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
    /** Under a picture that covers it nobody sees it, and it costs nothing. */
    cover: (on) => (field.style.visibility = on ? 'hidden' : ''),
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
        t.el.style.opacity = t.dim = t.now.a.toFixed(2);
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
  halt();
  goal = null;
  // A set gives less the further it is pulled.
  const slack = set ? 0.6 / (1 + Math.hypot(aim.x, aim.y) / (Math.min(W, H) * 0.3)) : 1;
  aim.x -= dx * slack;
  aim.y -= dy * slack;
};
field.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button) return;
  down.set(e.pointerId, { x: e.clientX, y: e.clientY });
  field.setPointerCapture(e.pointerId);
  // A hand laid on a moving field stops it, and does not open what is under it.
  went = pace > 60 ? 100 : 0;
  speed.x = speed.y = 0;
  if (!glide) {
    aim.x = cam.x;
    aim.y = cam.y;
  }
  halt();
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
const letUp = (e: PointerEvent) => {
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
  // Where it will come to rest: whoever leaves before that comes back to it.
  if (!set) keep(aim.x + speed.x * 0.62, aim.y + speed.y * 0.62);
};
field.addEventListener('pointerup', letUp);
field.addEventListener('pointercancel', letUp);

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
    halt();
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
  if (set) settleOn(of);
  aim.x = cam.x *= U / was;
  aim.y = cam.y *= U / was;
  speed.x = speed.y = 0;
  const piles = shown === 'piles';
  [...tiles.values()].forEach(take);
  skipped.clear();
  goal = null;
  halt();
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

/* ---- the start
   Nobody is told how: the field is thrown in from one side, takes a shove from
   another and comes to rest on the picture a visit begins with, all within two
   seconds. Then it drifts a while, very slowly. The first touch ends it. */
setView();
measure();
const left = (history.state as { field?: [number, number, number] } | null)?.field;
settleOn(left?.[2] ?? -1);
if (left) {
  aim.x = cam.x = left[0] * U;
  aim.y = cam.y = left[1] * U;
  if (of >= 0) label();
} else {
  const first = cellAt(2, 0, 0);
  aim.x = cam.x = first.x + (W < 700 ? 0.08 : 0.12) * W;
  aim.y = cam.y = first.y + (W < 700 ? 0.1 : 0.02) * H;
  if (!still) {
    const by = Math.min(W, H);
    const way = [
      [0.5 * by, -0.62 * by],
      [-0.5 * by, -0.3 * by],
      [0, 0],
      [0.2 * by, 0.12 * by],
    ].map(([x, y]) => [cam.x + x, cam.y + y]);
    opening = [0.85, 1.25, 16].map((d, i) => ({
      x0: way[i][0],
      y0: way[i][1],
      x1: way[i + 1][0],
      y1: way[i + 1][1],
      t: 0,
      d,
      drift: i === 2,
    }));
    glide = opening.shift()!;
    cam.x = aim.x = glide.x0;
    cam.y = aim.y = glide.y0;
  }
}
root.dataset.ready = '';
wake();
const asked = named();
if (asked) {
  visit(asked, true);
  frame(performance.now());
  open(asked, false);
}
