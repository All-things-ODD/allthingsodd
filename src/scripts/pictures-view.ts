/**
 * One picture of the field, full screen (/pictures/).
 *
 * It opens inside the ODD mark: the picture's edges draw in to the mark's
 * shape where it lies, and the mark then opens past the corners of the screen
 * with the picture growing in it. Closing is the same way back. The mark is a
 * path() on one layer (stage-mark.ts says why).
 *
 * A finger moves it along to the next one or down to put it away; the browser's
 * back closes it, and its address is its own.
 */
import { scope } from './page-scope';
import { markAt, MARK_H, MARK_W } from './stage-mark';
import type { Pic, Rect } from './pictures';

interface Field {
  still: boolean;
  rectOf(pic: Pic): (Rect & { src: string }) | null;
  blank(pic: Pic | null): void;
  cover(on: boolean): void;
  follow(pic: Pic): void;
  closed(at: Pic): void;
}
interface Shown {
  pic: Pic;
  el: HTMLElement;
  /** Where it lies when it is open. */
  at: Rect;
}

// A page may come in again without a new document (soft-nav.ts), and a module
// two files share runs once: setView() takes the page's own dialog each time.
let view: HTMLDialogElement;
const part = (name: string) => view.querySelector<HTMLElement>(`[data-view-${name}]`)!;
let ink: HTMLElement;
let hold: HTMLElement;

/** The address changes, and GA4 does not take a picture for a page. */
export const address = (how: 'push' | 'replace', state: unknown, url: string) => {
  try {
    if (scope) scope.address(how, state, url);
    else history[how === 'push' ? 'pushState' : 'replaceState'](state, '', url);
  } catch {
    /* Safari takes only so many in half a minute */
  }
};

let list: Pic[] = [];
let field: Field;
let now: Shown | null = null;
let beside: Shown | null = null;
/** An opening, a turn or a closing is under way. */
let busy = false;
let pushed = false;
let closing = false;
/** The browser's back was pressed meanwhile: it closes once that is done. Left
 *  open, its own Close button then went back a page too far (2026-12-26). */
let backed = false;
const free = () => {
  busy = false;
  if (backed) void close();
  return !backed;
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const grow = (a: number, b: number, t: number) => a * (b / a) ** t;
const soft = (t: number) => t * t * (3 - 2 * t);
const out = (t: number) => 1 - (1 - t) ** 4;
const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Runs `each` from 0 to 1 over a time, and says when it is done. */
const run = (time: number, each: (t: number) => void) =>
  new Promise<void>((done) => {
    if (field.still) {
      each(1);
      return done();
    }
    let from = 0;
    const step = (t: number) => {
      from ||= t;
      const k = Math.min(1, (t - from) / time);
      each(k);
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });

const place = (s: Shown, r: Rect) =>
  (s.el.style.transform = `translate3d(${r.x.toFixed(2)}px,${r.y.toFixed(2)}px,0) scale(${(r.w / s.at.w).toFixed(5)})`);

/**
 * As large as the screen gives and no larger than its file is sharp at. Half of
 * the pictures are 960 px wide: on a large screen such a one hangs smaller,
 * with its caption at its foot, as a print does, and is not blown up.
 */
const roomFor = (pic: Pic): Rect => {
  const W = innerWidth;
  const H = innerHeight;
  const phone = W < 700;
  const side = phone ? 0 : 64;
  const foot = phone ? 104 : 100;
  const head = phone ? 76 : 72;
  const sharp = pic.files[pic.files.length - 1][0] / Math.min(Math.max(devicePixelRatio, 1), 1.4);
  const w = Math.min(W - 2 * side, (H - head - foot) * pic.ar, phone ? W : sharp);
  const h = w / pic.ar;
  return { x: (W - w) / 2, y: head + (H - head - foot - h) / 2, w, h };
};

const best = (pic: Pic, w: number) => {
  const need = w * Math.min(devicePixelRatio || 1, 2.5) * 0.9;
  return (pic.files.find(([width]) => width >= need) ?? pic.files[pic.files.length - 1])[1];
};
const make = (pic: Pic, low?: string): Shown => {
  const at = roomFor(pic);
  const el = document.createElement('div');
  el.className = 'view-picture';
  el.style.width = `${at.w}px`;
  el.style.height = `${at.h}px`;
  const add = (src: string, alt: string) => {
    const img = new Image();
    img.alt = alt;
    img.draggable = false;
    img.src = src;
    el.append(img);
    return img;
  };
  add(low ?? pic.files[Math.min(1, pic.files.length - 1)][1], '');
  const alt = pic.link.querySelector('.list-alt')!.textContent!;
  const sharp = add(best(pic, at.w), alt);
  // Over the small one, and only once it is whole.
  sharp.style.opacity = '0';
  sharp
    .decode()
    .catch(() => {})
    .finally(() => (sharp.style.opacity = ''));
  hold.append(el);
  const s = { pic, el, at };
  place(s, at);
  return s;
};

const say = ({ pic, at }: Shown) => {
  // At the picture's foot; on a phone in the corner (pictures.astro).
  const said = part('said').style;
  said.left = innerWidth < 700 ? '' : `${at.x.toFixed(1)}px`;
  said.top = innerWidth < 700 ? '' : `${(at.y + at.h + 16).toFixed(1)}px`;
  part('where').textContent = pic.link.querySelector('.list-where')!.textContent;
  part('who').textContent = pic.link.querySelector('.list-who')!.textContent;
};

/**
 * The mark round the picture: t 0 is so large that the picture lies whole in
 * it, PINCH the mark itself with the picture as its filling, 1 past the screen.
 */
const PINCH = 0.44;
const cut = (s: Shown, r: Rect, t: number) => {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const drawn = (r.w * 1.0 * MARK_H) / MARK_W;
  const whole = Math.hypot(r.w, r.h) * 1.2;
  const full = Math.hypot(innerWidth, innerHeight) * 1.25;
  let tall: number;
  let lobe: number;
  let x = cx;
  let y = cy;
  if (t < PINCH) {
    const k = soft(t / PINCH);
    tall = grow(whole, drawn, k);
    lobe = 1 - k;
  } else {
    const k = (t - PINCH) / (1 - PINCH);
    tall = grow(drawn, full, soft(k));
    lobe = soft(k);
    x = mix(cx, innerWidth / 2, k);
    y = mix(cy, innerHeight / 2, k);
  }
  // It opens in its middle letter, not in the gap between two.
  x -= (17 * lobe * tall) / MARK_H;
  // On the picture's own box, in its own measure: a clip over the whole screen
  // was a screen of pixels to cut for every frame. Past its corners, none.
  const k = s.at.w / r.w;
  const middle = Math.max(Math.abs(x - r.x), Math.abs(r.x + r.w - x));
  const past = Math.hypot(middle, r.h / 2 + Math.abs(y - cy)) < tall * 0.46;
  s.el.style.clipPath = past ? '' : markAt((x - r.x) * k, (y - r.y) * k, tall * k);
};

const opened = () => {
  now!.el.style.clipPath = '';
  field.cover(true);
  view.classList.add('is-open');
  // The next ones are on their way before they are asked for. Not on Data Saver.
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
    return;
  for (const d of [1, -1]) {
    const pic = neighbour(d);
    new Image().src = best(pic, roomFor(pic).w);
  }
};
const neighbour = (d: number) => list[(list.indexOf(now!.pic) + d + list.length) % list.length];

export async function openView(all: Pic[], pic: Pic, push: boolean, f: Field) {
  list = all;
  field = f;
  closing = backed = false;
  pushed = push;
  if (push) address('push', { ...history.state, picture: pic.id }, `#${pic.id}`);
  const from = f.rectOf(pic);
  hold.replaceChildren();
  now = make(pic, from?.src);
  say(now);
  const start = from ?? small(now.at);
  if (!f.still) now.el.style.clipPath = 'inset(50%)';
  place(now, start);
  ink.style.opacity = f.still ? '1' : '0';
  busy = true;
  view.showModal();
  // Not its first button: a press would put a ring on it.
  view.focus({ preventScroll: true });
  if (f.still) {
    place(now, now.at);
    view.animate([{ opacity: 0 }, { opacity: 1 }], 160);
  } else {
    // The small picture is in memory: it is there on the first frame.
    await (now.el.firstElementChild as HTMLImageElement).decode().catch(() => {});
    const s = now;
    let hidden = false;
    await run(900, (t) => {
      const r = between(start, s.at, inOut(t));
      place(s, r);
      cut(s, r, t);
      ink.style.opacity = String(soft(Math.min(1, Math.max(0, (t - 0.2) / 0.5))));
      if (!hidden && t > 0) {
        hidden = true;
        f.blank(pic);
      }
    });
  }
  if (free()) opened();
}

const small = (r: Rect): Rect => ({
  x: r.x + r.w * 0.4,
  y: r.y + r.h * 0.4,
  w: r.w * 0.2,
  h: r.h * 0.2,
});
const between = (a: Rect, b: Rect, t: number): Rect => {
  const w = grow(a.w, b.w, t);
  // The middle goes in step with the size, so it moves in a straight line.
  const k = Math.abs(b.w - a.w) < 1 ? t : (w - a.w) / (b.w - a.w);
  const x = mix(a.x + a.w / 2, b.x + b.w / 2, k);
  const y = mix(a.y + a.h / 2, b.y + b.h / 2, k);
  const h = mix(a.h, b.h, k);
  return { x: x - w / 2, y: y - h / 2, w, h };
};

/** The picture goes back to its place. `from`: where a finger has left it. */
async function close(from?: Rect) {
  if (closing || busy || !now) return;
  closing = true;
  busy = true;
  view.classList.remove('is-open');
  field.cover(false);
  const s = now;
  if (field.still) {
    await view.animate([{ opacity: 1 }, { opacity: 0 }], 140).finished.catch(() => {});
  } else {
    const start = from ?? s.at;
    const dark = Number(ink.style.opacity || 1);
    const home = field.rectOf(s.pic) ?? small(s.at);
    await run(680, (t) => {
      const r = between(start, home, inOut(t));
      place(s, r);
      ink.style.opacity = String(dark * (1 - soft(Math.min(1, t / 0.65))));
      cut(s, r, 1 - t);
    });
  }
  field.closed(s.pic);
  view.close();
  hold.replaceChildren();
  now = beside = null;
  busy = false;
}
/** Closed by hand: the browser's own back is taken along. */
const shut = (from?: Rect) => {
  if (busy || closing) return;
  void close(from);
  if (pushed) history.back();
  else
    address(
      'replace',
      { ...history.state, picture: undefined },
      location.pathname + location.search,
    );
};

async function turn(d: number, dx = 0, v = 0) {
  if (busy || !now) return;
  busy = true;
  const W = innerWidth;
  const s = now;
  if (beside && beside.pic !== neighbour(d)) {
    beside.el.remove();
    beside = null;
  }
  const next = (beside ??= make(neighbour(d)));
  now = next;
  beside = null;
  view.classList.add('is-turning');
  address('replace', { ...history.state, picture: next.pic.id }, `#${next.pic.id}`);
  if (!field.still)
    await run(Math.max(260, 460 - Math.abs(v) * 90), (t) => {
      const x = mix(dx, -d * W, out(t));
      place(s, { ...s.at, x: s.at.x + x });
      place(next, { ...next.at, x: next.at.x + x + d * W });
    });
  place(next, next.at);
  say(next);
  view.classList.remove('is-turning');
  s.el.remove();
  field.follow(next.pic);
  field.blank(next.pic);
  if (free()) opened();
}

/* ---- the hand */
let start: { x: number; y: number; id: number } | null = null;
let way: 'x' | 'y' | null = null;
let trail: { x: number; y: number; t: number }[] = [];
let lies: Rect | null = null;

export function setView() {
  view = document.querySelector<HTMLDialogElement>('[data-view]')!;
  ink = part('ink');
  hold = part('hold');
  now = beside = start = null;
  busy = closing = false;
  view.addEventListener('pointerdown', (e) => {
    if (
      busy ||
      !now ||
      (e.target as Element).closest('button') ||
      (e.button && e.pointerType === 'mouse')
    )
      return;
    if (e.pointerType === 'mouse' && (e.target as Element).closest('p')) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    way = null;
    lies = null;
    trail = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
    view.setPointerCapture(e.pointerId);
  });
  view.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id || !now) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
    if (!way) {
      if (Math.hypot(dx, dy) < 8) return;
      way = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (way === 'y') {
        view.classList.remove('is-open');
        field.cover(false);
      }
    }
    if (way === 'x') {
      const d = dx < 0 ? 1 : -1;
      if (beside?.pic !== neighbour(d)) {
        beside?.el.remove();
        beside = make(neighbour(d));
      }
      place(now, { ...now.at, x: now.at.x + dx });
      place(beside!, { ...beside!.at, x: beside!.at.x + dx + d * innerWidth });
    } else {
      // It leaves the wall, smaller and with the field showing behind it.
      const k = Math.min(1, Math.max(0, dy) / (innerHeight * 0.5));
      const s = 1 - 0.3 * k;
      const y = dy > 0 ? dy : dy * 0.25;
      const { at } = now;
      lies = {
        x: at.x + dx + (at.w * (1 - s)) / 2,
        y: at.y + y + (at.h * (1 - s)) / 2,
        w: at.w * s,
        h: at.h * s,
      };
      place(now, lies);
      ink.style.opacity = String(1 - 0.75 * soft(k));
    }
  });
  const letGo = async (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id || !now) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    if (!way) return;
    const a = trail[0];
    const t = Math.max(1, e.timeStamp - a.t);
    const vx = (e.clientX - a.x) / t;
    const vy = (e.clientY - a.y) / t;
    const gone = e.type === 'pointercancel';
    if (way === 'x') {
      const d = dx < 0 ? 1 : -1;
      const on = !gone && (Math.abs(dx) > innerWidth * 0.3 || (Math.abs(vx) > 0.35 && vx * dx > 0));
      if (on) return void turn(d, dx, vx);
      const s = now;
      const b = beside;
      busy = true;
      await run(320, (k) => {
        const x = dx * (1 - out(k));
        place(s, { ...s.at, x: s.at.x + x });
        if (b) place(b, { ...b.at, x: b.at.x + x + d * innerWidth });
      });
      b?.el.remove();
      beside = null;
      free();
    } else if (!gone && lies && (dy > innerHeight * 0.16 || (vy > 0.5 && dy > 20))) shut(lies);
    else if (lies) {
      const from = lies;
      const s = now;
      const dark = Number(ink.style.opacity);
      busy = true;
      await run(320, (k) => {
        place(s, between(from, s.at, out(k)));
        ink.style.opacity = String(mix(dark, 1, k));
      });
      if (!free()) return;
      field.cover(true);
      view.classList.add('is-open');
    }
  };
  view.addEventListener('pointerup', letGo);
  view.addEventListener('pointercancel', letGo);

  view.addEventListener('cancel', (e) => {
    e.preventDefault();
    shut();
  });
  view.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      void turn(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      shut();
    }
  });
  part('close').addEventListener('click', () => shut());
  view
    .querySelectorAll<HTMLElement>('[data-view-go]')
    .forEach((b) => b.addEventListener('click', () => void turn(Number(b.dataset.viewGo))));
  addEventListener('popstate', () => {
    if (!view.open || closing) return;
    if (busy) backed = true;
    else void close();
  });
  addEventListener('resize', () => {
    if (!now || busy) return;
    now.at = roomFor(now.pic);
    say(now);
    now.el.style.width = `${now.at.w}px`;
    now.el.style.height = `${now.at.h}px`;
    place(now, now.at);
  });
}
