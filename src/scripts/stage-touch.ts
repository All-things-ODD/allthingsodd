/**
 * concept/scroll-home (2026-12-22): the homepage stage under a finger.
 *
 * The page does not scroll on a phone. The panels follow the finger and one
 * flick is one panel, onwards or back, without an end: the position is a
 * number that only ever grows or shrinks, and the panel is that number modulo
 * five. So there is no copy of the first panel, no jump back to the top, and
 * nothing for the browser's own momentum or address bar to fight with. A new
 * touch takes over a change in flight at any moment.
 *
 * The films are plain <video> elements (no WebGL, no filter). The next one
 * opens inside the ODD mark, a clip-path on one layer; where that costs frames
 * the panels slide instead and only transform and opacity change.
 *
 * Films: the panel's own film plays; its neighbours are started once and held
 * on a frame, so a swipe never waits for one. A refused play() (Low Power
 * Mode) is tried again inside the next touch. The poster is on screen until
 * a film is proven to move.
 */
import { go as goTo, warm } from './soft-nav';
import { openFilm } from './film-file';
import { framesOf, playFilm } from './film-frames';
import { keepMoving } from './film-watch';
import { stageExtras } from './stage-extras';
import { stageAnswer } from './stage-answer';
import { stageCover } from './stage-cover';
import { stageHint, stageHintSeen } from './stage-hint';
import { stageHold } from './stage-hold';
import { beat, enterOf, lightAt } from './stage-story';
import { onlyScene, sayName } from './stage-names';
import { MARK_H, MARK_W, markAt, markClip, stageClip } from './stage-mark';
import {
  LEAVE_TOUCH_MS,
  handOffPicture,
  holdFilm,
  nameLeft,
  onButton,
  plainClick,
  pressed,
  takeHandOff,
  whenLeft,
} from './stage-leave';
import { scope } from './page-scope';
import { ms, num } from './tuning';

const LOBES = num('--tune-mark-lobes', 1); // the mark opens lobe by lobe
const WINDOW = num('--tune-next-window', 1); // the next scene stands small in the mark; 0: not there
const WINDOW_GROW = ms('--tune-next-grow', 550); // how long that window takes to open
const WINDOW_WAIT = ms('--tune-next-wait', 100); // after the scene has landed
const FLICK = num('--tune-flick', 1); // how much the speed of a flick shapes the opening; 0: not at all
const TRAVEL = 0.45 * num('--tune-words-travel', 0.6); // screens the words come and go by
const REST = ms('--tune-hold-rest', 260); // a finger that stays this long without moving holds the film
const HOLD = ms('--tune-photo-turn-touch', 2800); // a photograph's turn

/**
 * The opening: Ink, the mark as a window on the first film, a breath, and
 * then it opens to the whole screen. Any touch opens it at once.
 */
function open(stage: HTMLElement) {
  const root = document.documentElement;
  const sticky = stage.querySelector<HTMLElement>('.stage-sticky');
  if (!sticky) return;
  try {
    sessionStorage.setItem('odd-stage-seen', '1');
  } catch {
    /* private mode: it simply runs again */
  }
  const HOLD_MS = 650;
  const OPEN_MS = 1250;
  const w = innerWidth;
  const h = innerHeight;
  // Where markClip is as wide as two thirds of the screen.
  const from = ((w * 0.66) / 3.15 / (Math.hypot(w, h) * 1.18)) ** (1 / (w < h ? 3.5 : 2.7));
  root.classList.add('stage-opening');
  sticky.style.clipPath = markClip(w, h, from);
  let t0 = 0;
  let hurry = 0;
  const skip = () => (hurry ||= performance.now());
  addEventListener('touchstart', skip, { once: true, passive: true });
  const step = (now: number) => {
    t0 ||= now;
    const begun = hurry ? Math.min(hurry, t0 + HOLD_MS) : t0 + HOLD_MS;
    const k = Math.min(1, Math.max(0, (now - begun) / OPEN_MS));
    const e = k * k * (3 - 2 * k);
    if (k > 0.45) root.classList.remove('stage-opening');
    if (k >= 1) {
      sticky.style.clipPath = '';
      removeEventListener('touchstart', skip);
      return;
    }
    sticky.style.clipPath = markClip(w, h, from + (1 - from) * e);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function touchStage(stage: HTMLElement) {
  const root = document.documentElement;
  // First visit in this tab: it opens through the mark, as on a desktop.
  const first = root.classList.contains('stage-intro');
  root.classList.remove('stage-intro');
  root.classList.add('stage-js', 'stage-touch');

  const ids = (stage.dataset.ids ?? '').split(' ');
  const n = ids.length;
  // The copy that closes the desktop's loop is not needed here.
  const own = (s: string) => {
    const found = [...stage.querySelectorAll<HTMLElement>(s)];
    found.slice(n).forEach((el) => el.remove());
    return found.slice(0, n);
  };
  const layers = own('[data-layer]');
  const caps = own('[data-cap]');
  const only = onlyScene(caps);
  const jumps = own('[data-jump]');
  const medias = layers.map((l) => l.querySelector<HTMLElement>('[data-media]')!);
  const films = layers.map((l) => l.querySelector<HTMLVideoElement>('video'));
  const posters = layers.map((l) => l.querySelector<HTMLImageElement>('.stage-poster')!);
  const count = stage.querySelector<HTMLElement>('[data-count]');
  const scrims = layers.map((l) => l.querySelector<HTMLElement>('.stage-scrim')!);
  const lights = layers.map((layer, i) => {
    const color = beat(ids[i]).light;
    if (!color) return null;
    const el = document.createElement('div');
    el.className = 'stage-light';
    el.style.background = `rgb(${color.join(' ')})`;
    layer.append(el);
    return el;
  });

  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  const TALL = window.matchMedia('(max-aspect-ratio: 4/5)');
  const saveData =
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ===
    true;
  const moving = () => !REDUCED.matches && !saveData && !stage.hasAttribute('data-still');
  const mod = (i: number) => ((i % n) + n) % n;
  /** A jump: from place `at` on, the panels are counted from `to` instead, so
   *  the one that was chosen stands next to the one it was chosen on. */
  let via: { at: number; to: number } | null = null;
  const panel = (k: number) => mod(via && k >= via.at ? via.to + k - via.at : k);
  const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

  let height = stage.offsetHeight || innerHeight;
  let width = stage.offsetWidth || innerWidth;
  // Cutting a film to a shape is more work than moving it. A phone that cannot
  // keep up with it gets the plain slide from then on.
  let through = true;
  try {
    through = sessionStorage.getItem('odd-slide') !== '1';
  } catch {
    /* no storage: it is found out again on every visit */
  }
  let slow = 0;
  let p = Math.max(0, ids.indexOf(location.hash.slice(1)));
  let goal = p;
  let current = -1;
  let pair = '';
  // How hard the change was thrown (0 let go of, 1 a hard flick), and the same
  // with its direction: below nothing is back.
  let rush = 0;
  let fly = 0;
  // Put in place of a page (soft-nav.ts): the name on it has been read already.
  let there = !!scope?.soft;
  // Held, the mark opens above the finger: a window into the next world.
  const eye = { x: 0, y: 0, toX: 0, toY: 0, k: 0 };

  // The next scene, small in the mark beside the button (2026-12-25): it says
  // that there is more and what it is, and it is the window that opens under
  // the finger. The same layer all the way, so nothing is handed over. Its
  // place is the CSS's ([data-stage-next]); where that has no box (a tablet,
  // which has the names) the mark is made in the middle as before.
  const spot = stage.querySelector<HTMLElement>('[data-stage-next]');
  const rim = spot?.querySelector('svg');
  const door = { x: 0, y: 0, wide: 0, k: 0, of: -1 };
  const place = () => {
    // Not there, it is not there for a finger either.
    if (spot && !(WINDOW && through)) spot.style.display = 'none';
    door.wide = spot?.offsetWidth ?? 0;
    if (!door.wide || !spot) return;
    door.x = spot.offsetLeft + door.wide / 2;
    door.y = spot.offsetTop + spot.offsetHeight / 2;
  };
  place();
  const smooth = (x: number) => {
    const k = clamp(x);
    return k * k * (3 - 2 * k);
  };
  /** The mark on its way from that small window (0) to past the corners (1). */
  const doorAt = (o: number) => {
    // Let go gently (rush 0) it opens as it was drawn; thrown, it opens sooner.
    const e = o && o ** (0.8 - 0.2 * rush);
    const full = Math.hypot(width, height) * 1.18;
    const small = Math.max(1, ((door.wide * MARK_H) / MARK_W) * (e > 0 ? 1 : door.k));
    const tall = small * (full / small) ** e;
    // In the middle by the time it is as wide as the screen; at the very end
    // it is gone through at its middle lobe, as everywhere (markClip).
    const m = smooth(e / 0.4);
    const x = door.x + (width / 2 - door.x) * m;
    // Thrown, it flies past the middle the way the finger went, and comes back.
    const y = door.y + (height / 2 - door.y) * m - fly * 1.4 * height * e * (1 - e) * (1 - e);
    const off = (17 * clamp((e - 0.45) / 0.45) * tall) / MARK_H;
    // The picture in it is the whole scene from further away, never smaller
    // than the window, with what is a little above its middle in view.
    const near = 1 + (0.2 + 0.25 * rush) * (1 - e);
    const least = Math.max(0.26, (door.wide * 1.3) / width);
    const scale = least * (near / least) ** clamp(e / 0.4);
    const up = 0.1 * height * scale * (1 - m);
    return { x: x - off, y, tall, toX: x - width / 2, toY: y - height / 2 + up, scale };
  };
  type Door = ReturnType<typeof doorAt>;
  const show = (i: number, d: Door) => {
    layers[i].style.clipPath = markAt(d.x, d.y, d.tall);
    medias[i].style.transform =
      `translate3d(${d.toX.toFixed(1)}px,${d.toY.toFixed(1)}px,0) scale(${d.scale.toFixed(4)})`;
  };
  /** The line round the window, gone by the time it is well on its way. */
  const line = (d: Door | null, seen = 1) => {
    if (!rim) return;
    rim.style.opacity = d ? clamp(seen).toFixed(3) : '0';
    if (d)
      rim.style.transform = `translate3d(${(d.x - door.x).toFixed(1)}px,${(d.y - door.y).toFixed(1)}px,0) scale(${((d.tall * MARK_W) / MARK_H / door.wide).toFixed(4)})`;
  };
  // It opens a moment after the scene has landed: the words are read first,
  // and then something moves where the next one is.
  let growing = 0;
  // Put in place of a page: after the words are back, not across the change.
  let late = scope?.soft ? ms('--tune-arrive-wait', 350) + ms('--tune-arrive', 450) : 0;
  let growWait = 0;
  const grow = () => {
    cancelAnimationFrame(growing);
    clearTimeout(growWait);
    if (!door.wide || !through) return;
    if (root.classList.contains('stage-covered')) return; // stage:uncovered asks again
    if (REDUCED.matches) {
      door.k = 1;
      return draw();
    }
    growWait = window.setTimeout(() => {
      const t0 = performance.now();
      const step = (now: number) => {
        // A finger got here first: the window is whole from then on (draw).
        if (door.k >= 1) return;
        const k = WINDOW_GROW ? clamp((now - t0) / WINDOW_GROW) : 1;
        door.k = k >= 1 ? 1 : Math.min(0.999, Math.max(0.01, 1 - (1 - k) ** 3));
        draw();
        if (k < 1) growing = requestAnimationFrame(step);
      };
      growing = requestAnimationFrame(step);
    }, WINDOW_WAIT + late);
    late = 0;
  };
  addEventListener('stage:uncovered', () => grow());

  // How each scene comes in (stage-story.ts BLOCKS, the same choice as the
  // desktop's): 0 through the mark, 1 wiped, 2 dissolved, 3 zoomed.
  const enters = ids.map(enterOf);
  const GONE = 0.07; // the small window has stepped aside by then, where the mark is not the way in

  // ---- one frame
  const draw = () => {
    const base = Math.floor(p + 1e-4);
    const t = clamp(p - base);
    const a = panel(base);
    const b = panel(base + 1);
    const peek = t < 1e-3 ? eye.k : 0;
    if (t > 1e-3) {
      door.of = b;
      door.k = 1;
    } else if (door.of !== b) {
      door.of = b;
      door.k = 0;
      grow();
    }
    const small = through && door.wide > 0 && door.k > 0;
    if (small && peek < 0.999)
      line(doorAt(enters[b] ? 0 : t), t ? 1 - t / (enters[b] ? GONE : 0.3) : 1 - peek * 4);
    else line(null);
    const into = small ? clamp((t - GONE) / (1 - GONE)) : t;
    layers.forEach((layer, i) => {
      const on = i === a || (i === b && (t > 0 || peek > 0 || small));
      layer.style.visibility = on ? 'visible' : 'hidden';
      layer.classList.toggle('is-off', !on);
      if (!on) return;
      const next = i === b && t > 0;
      const rest = i === b && !next && !peek; // the small window, waiting
      layer.classList.toggle('is-next', rest);
      // The shade is for the words on it, and they come later.
      scrims[i].style.opacity =
        i === b && small && t < 0.5 && !(enters[b] && t >= GONE)
          ? smooth(peek || t / 0.5).toFixed(3)
          : '';
      if (rest) {
        layer.style.zIndex = '2';
        layer.style.transform = '';
        layer.style.opacity = '';
        show(i, doorAt(0));
        if (lights[i]) lights[i]!.style.opacity = '0';
        return;
      }
      layer.style.zIndex = next ? '2' : '1';
      layer.style.opacity = '';
      if (peek > 0) {
        const tall = Math.max(1, width * 0.28 * peek);
        layer.style.zIndex = i === b ? '2' : '1';
        layer.style.transform = '';
        if (i !== b) layer.style.clipPath = medias[i].style.transform = '';
        else {
          const at = {
            x: clamp(eye.x, width * 0.46, width * 0.54),
            y: eye.y,
            tall,
            toX: (width / 2 - eye.x) * 0.12,
            toY: (height / 2 - eye.y) * 0.12,
            scale: 1.16,
          };
          // The small window is the one that comes to the finger.
          if (small) {
            const from = doorAt(0);
            const k = smooth(peek);
            for (const q of Object.keys(at) as (keyof Door)[])
              at[q] = from[q] + (at[q] - from[q]) * k;
          }
          show(i, at);
        }
        if (lights[i]) lights[i]!.style.opacity = '0';
        return;
      }
      const light = lights[i];
      if (light)
        light.style.opacity =
          next && through ? (lightAt(t) * (small ? smooth(t / 0.3) : 1)).toFixed(3) : '0';
      if (through) {
        const kind = enters[b] ?? 0;
        layer.style.transform = '';
        if (kind && next && small && t < GONE) {
          // Not this scene's way in: the small window steps aside first.
          layer.style.opacity = (1 - t / GONE).toFixed(3);
          show(i, doorAt(0));
        } else if (kind === 1) {
          // Wiped in from the foot of the screen, the way the finger pushes.
          layer.style.clipPath = next ? `inset(${((1 - into) * 100).toFixed(2)}% 0 0 0)` : '';
          medias[i].style.transform = `scale(${(next ? 1.1 - 0.1 * into : 1).toFixed(4)})`;
        } else if (kind >= 2) {
          // Dissolved, and for a zoom from further out: opacity is the
          // compositor's own work, no clip to redraw.
          const far = kind === 3 ? 0.5 : 0.08;
          layer.style.clipPath = '';
          if (next) layer.style.opacity = into.toFixed(3);
          medias[i].style.transform =
            `scale(${(next ? 1 + far * (1 - into) : 1 + far * 0.3 * t).toFixed(4)})`;
        } else if (next && small) {
          // The small window opens, from the first pixel the finger moves.
          show(i, doorAt(t));
        } else {
          // The next world opens inside the mark, the one before leans towards it.
          layer.style.clipPath = next ? stageClip(width, height, t ** 0.8, LOBES, rush) : '';
          medias[i].style.transform = `scale(${(next ? 1.22 - 0.22 * t : 1 + 0.1 * t).toFixed(4)})`;
        }
        return;
      }
      layer.style.clipPath = '';
      layer.style.transform = `translate3d(0,${next ? (1 - t) * height : 0}px,0)`;
      medias[i].style.transform =
        `translate3d(0,${next ? (t - 1) * height * 0.72 : t * height * -0.16}px,0)`;
    });
    caps.forEach((cap, i) => {
      const d = i === a ? t : i === b && t > 0 ? t - 1 : 2;
      // The words going out leave before the mark is made where they stand.
      const seen = clamp(1 - (d === t ? (t - 0.03) / 0.17 : (Math.abs(d) - 0.12) / 0.3));
      cap.style.visibility = seen > 0 ? 'visible' : 'hidden';
      if (!seen) return;
      cap.style.opacity = seen.toFixed(3);
      cap.style.transform = `translate3d(0,${(-d * height * TRAVEL).toFixed(1)}px,0)`;
    });
    const active = panel(Math.round(p));
    // The one coming in runs from the first glimpse of it, not from halfway.
    const now = t > 1e-3 ? `${a} ${b}` : `${a}`;
    const turned = now !== pair;
    pair = now;
    if (active === current) {
      if (turned) drive();
      return;
    }
    current = active;
    stage.dispatchEvent(new CustomEvent('stage:scene', { detail: ids[active] }));
    only(active);
    jumps.forEach((j, i) => {
      j.setAttribute('aria-current', String(i === active));
      j.style.setProperty('--on', i === active ? '1' : '0');
    });
    if (count)
      count.textContent = `${String(active + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    sayName(caps, (i) => i === active, there);
    there = false;
    drive();
  };

  // ---- films
  let refused = false;
  const seen = (i: number) => {
    const base = Math.floor(p + 1e-4);
    return i === panel(base) || ((p - base > 1e-3 || eye.k > 0) && i === panel(base + 1));
  };
  const near = (i: number) => [current, mod(current + 1), mod(current - 1)].includes(i);
  const start = (v: HTMLVideoElement) =>
    playFilm(v).catch((e: DOMException) => {
      if (e.name === 'NotAllowedError') refused = true;
    });
  const wired = new Set<number>();
  const fetchFilm = (i: number) => {
    const v = films[i];
    if (!v || wired.has(i)) return;
    // One at a time: a neighbour waits until the film on screen is running.
    const shown = films[current];
    if (i !== current && !seen(i) && shown && !shown.classList.contains('is-playing')) return;
    wired.add(i);
    v.muted = true;
    // One that came along from the page before is already open.
    if (!v.src)
      openFilm(
        v,
        (TALL.matches && v.dataset.srcMobile) || v.dataset.src || '',
        v.dataset.src,
        v.dataset.from,
      );
    v.preload = 'auto';
    v.addEventListener('timeupdate', () => {
      if (!v.currentTime) return;
      v.classList.add('is-playing');
      // Started only to have a frame ready: it waits there for its turn.
      if (!seen(i) && !v.paused) v.pause();
    });
  };
  const drive = () => {
    const awake =
      moving() &&
      document.visibilityState === 'visible' &&
      !document.body.classList.contains('menu-open');
    // Held for the change of page (stage-leave.ts).
    if (root.classList.contains('is-leaving')) return;
    films.forEach((v, i) => {
      if (!v) return;
      if (!awake) {
        if (!v.paused) v.pause();
        return;
      }
      if (!near(i) && !seen(i)) {
        if (!v.paused) v.pause();
        return;
      }
      fetchFilm(i);
      if (!v.src) return;
      if (v.paused && !v.ended && (seen(i) || !v.classList.contains('is-playing'))) void start(v);
    });
    // Only the scene that has landed: a neighbour makes its entrance on its
    // first photograph, which is its poster. Fetched for the neighbours too,
    // the last scene's five photographs took the line from the first film
    // as the page opened (2026-12-24).
    if (current >= 0 && resting()) void fetchReel(current);
  };
  stage.addEventListener('stage:still', drive);
  // Nobody saw the first film under the hero: in case a browser rested it.
  addEventListener('stage:uncovering', drive);
  // Whatever stopped a film (a call, a lost connection), it goes on again.
  setInterval(() => {
    drive();
    if (!moving() || document.hidden || document.body.classList.contains('menu-open')) return;
    if (!root.classList.contains('is-leaving'))
      films.forEach((v, i) => v?.src && seen(i) && !eye.k && keepMoving(v));
  }, 1000);
  document.addEventListener('visibilitychange', drive);
  REDUCED.addEventListener('change', drive);

  // ---- photographs that take turns, each slowly coming closer
  const photos: HTMLImageElement[][] = layers.map((_, i) => [posters[i]]);
  const turn = layers.map(() => 0);
  // One after the other, in the order of their turns: the next photograph is
  // there first, and no two are being unpacked at once.
  const fetchReel = async (i: number) => {
    const urls = JSON.parse(layers[i].dataset.reel ?? '[]') as string[];
    delete layers[i].dataset.reel;
    if (!urls.length || !moving()) return;
    posters[i].classList.add('stage-photo', 'is-on');
    for (const [k, url] of urls.slice(1).entries()) {
      const img = new Image();
      img.alt = '';
      img.className = 'stage-photo';
      img.src = url;
      try {
        await img.decode();
      } catch {
        continue;
      }
      medias[i].append(img);
      photos[i][k + 1] = img;
    }
  };
  setInterval(() => {
    const set = photos[current];
    if (!set || set.length < 2 || !resting() || document.hidden || !moving()) return;
    // The photograph handed to the page stays up while the page is fetched.
    if (root.classList.contains('is-leaving')) return;
    const was = turn[current];
    let next = was;
    do next = (next + 1) % set.length;
    while (!set[next] && next !== was);
    if (next === was) return;
    set.forEach((img, k) => {
      img?.classList.toggle('was-on', k === was);
      img?.classList.toggle('is-on', k === next);
    });
    turn[current] = next;
  }, HOLD);

  // ---- landing on a panel
  let frame = 0;
  const resting = () => !frame && !finger;
  const land = (to: number, v0 = 0) => {
    cancelAnimationFrame(frame);
    goal = to;
    const x0 = p - to;
    // Flicked harder, it lands sooner.
    const thrown = clamp((Math.abs(v0) - 0.7) / 2.3) * FLICK;
    const SPRING = beat(ids[panel(to)]).spring * (1 + 0.3 * thrown);
    if (REDUCED.matches || Math.abs(x0) < 0.0008) return arrive();
    // Critically damped, and never thrown past the panel it is going to.
    const v = clamp(v0, -SPRING * Math.abs(x0), SPRING * Math.abs(x0));
    const t0 = performance.now();
    let before = 0;
    let late = 0;
    let frames = 0;
    const step = (now: number) => {
      if (before) {
        frames++;
        if (now - before > 34) late++;
      }
      before = now;
      const t = Math.max(0, now - t0) / 1000;
      const x = (x0 + (v + SPRING * x0) * t) * Math.exp(-SPRING * t);
      if (t > 0.05 && Math.abs(x) < 0.0015) {
        // Badly late once, or a little late twice in a row.
        if (!through || late <= Math.max(3, frames * 0.25)) slow = 0;
        else slow += late > frames * 0.4 ? 2 : 1;
        if (slow > 1) {
          through = false;
          try {
            sessionStorage.setItem('odd-slide', '1');
          } catch {
            /* as above */
          }
        }
        return arrive();
      }
      p = to + x;
      // Taken on over a few frames: the finger's own opening goes on from where it is.
      rush += (thrown - rush) * 0.35;
      fly += (thrown * Math.sign(v0) - fly) * 0.35;
      draw();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  let placed = false;
  const arrive = () => {
    frame = 0;
    rush = fly = 0;
    // Back to a small number; the panel, and so the picture, is the same.
    p = goal = panel(goal);
    place();
    via = null;
    draw();
    drive();
    // The address named another scene while this one was arriving: on to it,
    // and the address stays as it was written.
    const next = asked;
    asked = -1;
    if (next >= 0 && next !== goal) return go(next);
    const link = caps[goal].querySelector<HTMLAnchorElement>('[data-stage-link]');
    if (link && !saveData) void warm(link.href)?.catch(() => {});
    // Under the cover nobody has chosen a scene yet, so the address stays
    // bare: a reload there is the cover again.
    if (root.classList.contains('stage-covered') && !placed) return;
    if (location.hash !== `#${ids[goal]}`)
      scope?.address('replace', history.state, `#${ids[goal]}`);
  };

  // ---- the finger
  let finger: { y: number; p: number; dragging: boolean } | null = null;
  let trail: [number, number][] = [];
  let queued = false;
  const breath = stageHold(() => films[panel(goal)], REST);
  const hold = (on: boolean) => {
    if (!moving()) return;
    if (on) breath.down();
    else breath.up();
  };
  let looking = 0;
  const look = () => {
    cancelAnimationFrame(looking);
    let last = performance.now();
    const step = (now: number) => {
      const f = 1 - Math.exp((-(now - last) / 1000) * 14);
      last = now;
      eye.x += (eye.toX - eye.x) * f;
      eye.y += (eye.toY - eye.y) * f;
      const was = eye.k;
      // Gone at once if a swipe or a jump takes over.
      eye.k = frame || finger?.dragging ? 0 : breath.k > 0.01 ? breath.k : 0;
      if (eye.k || was) draw();
      if (!was !== !eye.k) drive();
      looking = eye.k || (finger && !finger.dragging) ? requestAnimationFrame(step) : 0;
    };
    looking = requestAnimationFrame(step);
  };
  /** Where the finger is, and the window clear of it. */
  const aim = (t: Touch) => {
    eye.toX = t.clientX;
    eye.toY = Math.max(width * 0.24, t.clientY - width * 0.3);
  };
  stage.addEventListener(
    'touchstart',
    (e) => {
      if (leaving) return;
      if (e.touches.length > 1) return release();
      cancelAnimationFrame(frame);
      frame = 0;
      const y = e.touches[0].clientY;
      finger = { y, p, dragging: false };
      // A finger on a button is pressing the button, not holding the picture.
      const pressing = onButton(e.target, e.touches[0].clientX, y);
      if (pressing) breath.pass();
      else hold(true);
      window.clearTimeout(lean);
      if (moving() && !pressing)
        lean = window.setTimeout(() => {
          if (!finger) return;
          root.classList.add('is-held');
          eye.x = eye.toX;
          eye.y = eye.toY;
          look();
        }, REST);
      aim(e.touches[0]);
      trail = [[e.timeStamp, y]];
    },
    { passive: true },
  );
  stage.addEventListener(
    'touchmove',
    (e) => {
      if (!finger || e.touches.length > 1) return;
      if (e.cancelable) e.preventDefault();
      aim(e.touches[0]);
      // Looking: the finger moves the window, not the world.
      if (eye.k > 0 || breath.held) return;
      const y = e.touches[0].clientY;
      trail.push([e.timeStamp, y]);
      if (trail.length > 6) trail.shift();
      if (!finger.dragging) {
        if (Math.abs(finger.y - y) < 6) return;
        finger.dragging = true;
        // A swipe is not a hold: the film runs on under it.
        window.clearTimeout(lean);
        root.classList.remove('is-held');
        hold(false);
        finger.y += Math.sign(y - finger.y) * 6; // what it took to be sure, and no more
      }
      p = clamp(finger.p + (finger.y - y) / height, goal - 1, goal + 1);
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        draw();
      });
    },
    { passive: false },
  );
  let lean = 0;
  const release = (e?: TouchEvent) => {
    window.clearTimeout(lean);
    root.classList.remove('is-held');
    stageHintSeen(eye.k > 0.5);
    hold(false);
    if (refused) {
      refused = false;
      films.forEach((v) => v?.src && v.paused && void start(v));
    }
    if (!finger) return;
    const dragged = finger.dragging;
    finger = null;
    const [t1, y1] = trail[0];
    const [t2, y2] = trail[trail.length - 1];
    const held = !e || e.timeStamp - t2 > 90;
    const speed = held || t2 === t1 ? 0 : (y1 - y2) / (t2 - t1); // px per ms, up is onwards
    const gone = p - goal;
    let to = goal;
    if (dragged && !REDUCED.matches) {
      if (speed > 0.2 || (gone > 0.2 && speed > -0.1)) to = goal + 1;
      else if (speed < -0.2 || (gone < -0.2 && speed < 0.1)) to = goal - 1;
    } else if (dragged) to = goal + (Math.abs(gone) > 0.08 ? Math.sign(gone) : 0);
    if (REDUCED.matches) p = to;
    land(to, (speed * 1000) / height);
  };
  stage.addEventListener('touchend', release, { passive: true });
  stage.addEventListener('touchcancel', () => release(), { passive: true });
  // A long press holds the film; it does not ask what to do with a link.
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- without one: the index, a keyboard, a tablet's trackpad
  const go = (i: number) => {
    if (frame || finger || i === goal) return;
    via = { at: goal + 1, to: i };
    land(goal + 1);
  };
  jumps.forEach((j, i) => j.addEventListener('click', () => go(i)));
  spot?.addEventListener('click', () => land(goal + 1));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || document.body.classList.contains('menu-open')) return;
    const by = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    land(goal + by);
  });
  let wheeled = 0;
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (e.timeStamp - wheeled < 600 || Math.abs(e.deltaY) < 8) return;
      wheeled = e.timeStamp;
      land(goal + Math.sign(e.deltaY));
    },
    { passive: false },
  );
  // A change that is running is not interrupted; the scene the address names
  // comes after it. It used to be dropped, and the address written over with
  // the scene that had arrived (2026-12-24).
  let asked = -1;
  addEventListener('hashchange', () => {
    const i = ids.indexOf(location.hash.slice(1));
    if (i < 0) return;
    if (frame || finger) asked = i;
    else if (i !== panel(goal)) go(i);
  });
  // The cover (stage-cover.ts) puts a scene in place before it opens on it.
  addEventListener('stage:place', (e) => {
    if (frame || finger) return;
    placed = true;
    via = { at: goal, to: (e as CustomEvent<number>).detail };
    arrive();
  });
  new ResizeObserver(() => {
    height = stage.offsetHeight || innerHeight;
    width = stage.offsetWidth || innerWidth;
    place();
    draw();
  }).observe(stage);
  // The cookie question came or went: the window goes along with the button.
  let settling = 0;
  new MutationObserver(() => {
    const until = performance.now() + ms('--tune-settle', 600) + 100;
    cancelAnimationFrame(settling);
    const step = () => {
      place();
      if (!frame && !finger) draw();
      if (performance.now() < until) settling = requestAnimationFrame(step);
    };
    settling = requestAnimationFrame(step);
  }).observe(stage, { attributeFilter: ['style'] });

  // ---- into the page: the words step aside, the picture goes along
  let leaving = false;
  stage.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('[data-stage-link]');
    if (!link || !plainClick(e) || link.hasAttribute('data-plain')) return;
    e.preventDefault();
    // Letting go of a held film is not opening its page.
    if (breath.wasLong()) return;
    // From the moment its words are whole, not only once it has stopped.
    const i = caps.findIndex((c) => c.contains(link));
    if (leaving || i !== panel(goal) || Math.abs(p - goal) > 0.12) return;
    leaving = true;
    const to = pressed(link, e);
    breath.drop();
    root.classList.add('is-leaving');
    holdFilm(films[i]);
    // A phone leaves a little sooner than the fades' full length, as before.
    void whenLeft(stage, LEAVE_TOUCH_MS).then(async () => {
      const film = films[i];
      if (film && (framesOf(film) || film.classList.contains('is-playing')))
        await handOffPicture(film);
      else if (film) {
        // A film that has not started yet: the poster it still stands on.
        const poster = film
          .closest('[data-layer]')
          ?.querySelector<HTMLImageElement>('.stage-poster');
        if (poster) await handOffPicture(poster, -1, 1, film);
      } else {
        const photo = photos[i][turn[i]];
        const zoom = new DOMMatrix(getComputedStyle(photo).transform).a;
        await handOffPicture(photo, turn[i], zoom);
      }
      nameLeft(caps[i].querySelector('[data-stage-logo]'));
      void goTo(to);
    });
  });
  // Back by the browser's own memory of the page, as it was left. Not the
  // first showing: a press made before everything had loaded was undone by it.
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    leaving = false;
    root.classList.remove('is-leaving');
    drive();
  });

  // Back from that panel's own page: its film goes on from where it was.
  const back = takeHandOff();
  const film = films[p];
  if (back?.src && film?.dataset.src === back.src) {
    posters[p].parentElement?.querySelectorAll('source').forEach((s) => s.remove());
    posters[p].removeAttribute('srcset');
    posters[p].src = back.frame;
    film.addEventListener('loadedmetadata', () => (film.currentTime = back.t % film.duration), {
      once: true,
    });
  }

  if (moving()) stageHint(stage);
  draw();
  if (first && moving()) open(stage);
  stageExtras(stage);
  stageAnswer(stage);
  stageCover();
  // Not in the way of the first picture.
  setTimeout(() => !frame && !finger && arrive(), 1200);
}
