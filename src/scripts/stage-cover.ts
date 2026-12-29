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
 *
 * The film cover (the cover since 2026-12-23; the names on Ink stay at
 * /?hero=logos): the worlds' own films fill the screen behind the line and
 * the names, the light is a film's turn, and a chosen name's film simply goes
 * on as the stage. It opens with the three shapes that become the mark
 * (cover-opening.ts). Reduce Motion: no opening and a still, until the film
 * button is pressed.
 *
 * The hero (the cover since later the same day; the film cover stays at
 * /?hero=film): the mark comes together on Ink at the centre of a line that
 * says why ODD is there, and stands. It stays until it is sent on (Aki that
 * night: it went away too easily): a scroll that means it, a swipe up, a key
 * or its own button, and then the mark turns into a window on the first scene
 * and opens. A press anywhere else does nothing, and it does not open by
 * itself unless --tune-hero-hold says after how long.
 * Reduce Motion: the mark and the line stand still, and sent on, the stage is
 * there.
 */
import { coverOpening } from './cover-opening';
import { playFilm } from './film-frames';
import { openFilm } from './film-file';
import { MARK_H, MARK_W, markClip } from './stage-mark';
import type { HeroMark } from './hero-mark';
import type { Rubber } from './mark-stretch';
import { TOUCH, hardwareGL, pace } from './screen';
import { ms, num } from './tuning';

const HOP_MS = 800; // the light's turn on a name
const FILM_MS = 6000; // a film's turn on the film cover
const FADE_MS = 1200; // one film over another (StageCover.astro)
const DWELL_MS = 140; // a pointer rests on a name this long before its film comes
const AHEAD_MS = 900; // the next film is moving this long before its turn
const IDLE_MS = 5200; // left alone this long, the first name opens
const OPEN_MS = 1150;
const HERO_HOLD_MS = ms('--tune-hero-hold', 0); // the hero opens by itself after this long; 0: never
const HERO_PUSH = num('--tune-hero-push', 80); // px of scroll that send the hero on
const HERO_SOLID = num('--tune-hero-solid', 1); // the mark comes alive as a solid (hero-mark.ts): 0 never, 2 on any machine

export function stageCover() {
  const root = document.documentElement;
  const cover = document.querySelector<HTMLElement>('[data-stage-cover]');
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  const sticky = stage?.querySelector<HTMLElement>('.stage-sticky');
  if (!root.classList.contains('stage-covered')) return;
  if (!cover || !stage || !sticky) return root.classList.remove('stage-covered');

  // Under the cover the stage is not there for a key either: Tab goes to the
  // cover's names, not to a link nobody can see.
  stage.inert = true;
  const rows = [...cover.querySelectorAll<HTMLAnchorElement>('[data-cover-go]')];
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FILM = root.classList.contains('cover-film');
  const HERO = root.classList.contains('cover-hero');
  const TALL = window.matchMedia('(max-aspect-ratio: 4/5)');
  const saveData =
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ===
    true;
  const films = FILM ? [...cover.querySelectorAll<HTMLElement>('[data-cover-film]')] : [];
  const button = FILM ? cover.querySelector<HTMLButtonElement>('[data-cover-pause]') : null;
  let live = -1;
  let held = REDUCED || saveData; // the films stand still
  let hand: Rubber | null = null; // the hero's mark draws out with the speed of the hand
  let skip: (() => void) | null = null; // an opening is running: what an early key, press or scroll does
  let cut: (() => void) | null = null; // ends the opening's drawing at once
  const filmOf = (i: number) => films[i]?.querySelector('video') ?? null;
  /** A world's still, and its film on the way. */
  const fetchFilm = (i: number) => {
    const shot = films[i];
    if (!shot) return;
    const img = shot.querySelector('img')!;
    if (!img.src) img.src = (TALL.matches && img.dataset.tall) || img.dataset.wide!;
    const v = filmOf(i);
    if (!v || v.src || held) return;
    v.muted = true;
    v.preload = 'auto';
    openFilm(
      v,
      (TALL.matches && v.dataset.filmMobile) || v.dataset.film!,
      v.dataset.film,
      v.dataset.from,
    );
    v.addEventListener('timeupdate', () => v.currentTime > 0 && v.classList.add('is-playing'));
  };
  const play = (i: number) => {
    const v = filmOf(i);
    if (v && !held) playFilm(v, () => i === live && !held).catch(() => {});
  };
  /** The film cover: the world whose turn it is fills the screen. */
  const show = (i: number) => {
    if (i === live || !films[i]) return;
    const was = live;
    live = i;
    films.forEach((f, k) => {
      f.classList.toggle('is-on', k === i);
      f.classList.toggle('is-under', k === was);
    });
    fetchFilm(i);
    play(i);
    // The one before plays on until it is covered, and the next one's film is
    // fetched while this one plays.
    window.setTimeout(() => {
      if (was !== live) {
        films[was]?.classList.remove('is-under');
        filmOf(was)?.pause();
      }
      if (i === live) fetchFilm((i + 1) % films.length);
    }, FADE_MS);
    ahead();
  };
  /** A moment before its turn the next film is already moving, unseen: one
      film then cuts to another, and not to a still that wakes up. */
  let warm = 0;
  const ahead = () => {
    window.clearTimeout(warm);
    const i = live;
    warm = window.setTimeout(() => {
      const next = (i + 1) % films.length;
      const v = filmOf(next);
      if (i !== live || held || over || !v) return;
      fetchFilm(next);
      v.play().catch(() => {});
      window.setTimeout(() => next !== live && v.pause(), AHEAD_MS + FADE_MS + 600);
    }, FILM_MS - AHEAD_MS);
  };
  if (button) {
    const say = () => (button.textContent = held ? button.dataset.play! : button.dataset.pause!);
    say();
    button.addEventListener('click', () => {
      held = !held;
      say();
      if (held) return filmOf(live)?.pause();
      fetchFilm(live);
      play(live);
    });
  }
  let lit = -1;
  let hop = 0;
  let idle = 0;
  let over = false; // a pointer is on a name
  let opening = false;

  const light = (i: number) => {
    lit = i;
    rows.forEach((r, k) => r.classList.toggle('is-lit', k === i));
    if (FILM) show(i);
  };
  const busy = () => document.hidden || document.body.classList.contains('menu-open');
  const rest = () => {
    window.clearTimeout(idle);
    // The film cover is a reel: it goes on until somebody chooses.
    if (!REDUCED && !FILM && !HERO)
      idle = window.setTimeout(() => (busy() ? rest() : open(0)), IDLE_MS);
  };

  let left = false;
  const done = () => {
    if (left) return;
    left = true;
    // An opening that is still running ends here, before its end can start
    // the reel on a cover that has left.
    skip = null;
    hand?.stop();
    cut?.();
    cover.style.transition = cover.style.opacity = cover.style.background = '';
    window.clearInterval(hop);
    window.clearTimeout(idle);
    window.clearTimeout(warm);
    sticky.style.transform = sticky.style.clipPath = sticky.style.opacity = '';
    stage.style.zIndex = '';
    stage.classList.remove('is-unseen');
    films.forEach((f) => f.querySelector('video')?.pause());
    // The focus goes on from the cover to the scene, and not to nowhere.
    const on = cover.contains(document.activeElement);
    // The whole stage inherits this, so it is worked out anew: after the last
    // frame of the opening and not in it, unless somebody needs it now.
    const awake = () => {
      if (!root.classList.contains('stage-covered')) stage.inert = false;
    };
    root.classList.remove('stage-covered');
    if (on || REDUCED) awake();
    else window.setTimeout(awake, 80);
    if (on)
      stage
        .querySelector<HTMLElement>('[data-cap]:not([inert]) [data-stage-link]')
        ?.focus({ preventScroll: true });
    cover.classList.remove('is-opening');
    removeEventListener('keydown', keys, true);
    dispatchEvent(new Event('stage:uncovered'));
    // The wheel goes back to the stage once it has been still for a moment:
    // what a trackpad still sends after the push is not a step to the next
    // scene. Sent on by a key or a press, it has been still all along, and a
    // scroll right after the opening is the visitor's first one.
    opened = performance.now();
    quiet();
  };
  let opened = 0;
  let still = 0;
  let wheeled = -Infinity;
  const quiet = () => {
    window.clearTimeout(still);
    const left = 220 - (performance.now() - wheeled);
    if (left <= 0 || performance.now() - opened > 2500)
      return removeEventListener('wheel', wheel, { capture: true });
    still = window.setTimeout(() => removeEventListener('wheel', wheel, { capture: true }), left);
  };

  const open = (i: number) => {
    if (opening) return;
    opening = true;
    window.clearInterval(hop);
    window.clearTimeout(idle);
    light(i);
    dispatchEvent(new CustomEvent('stage:place', { detail: i }));
    if (FILM) {
      // The film is the world already: the cover's words go, the stage's come,
      // and the stage's own copy of the film takes the time this one is at.
      const mine = filmOf(i);
      const theirs = [...stage.querySelectorAll<HTMLVideoElement>('video.stage-video')].find(
        (v) => v.dataset.src === mine?.dataset.film,
      );
      if (mine && theirs && mine.currentTime > 0) {
        const at = mine.currentTime;
        const take = () => (theirs.currentTime = at);
        if (theirs.readyState) take();
        else theirs.addEventListener('loadedmetadata', take, { once: true });
      }
      cover.style.transition = 'opacity 0.5s ease';
      cover.style.opacity = '0';
      window.setTimeout(
        () => {
          cover.style.transition = cover.style.opacity = '';
          done();
        },
        REDUCED ? 0 : 500,
      );
      return;
    }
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
    let dwell = 0;
    row.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || opening) return;
      over = true;
      // A film is not brought by a pointer that is only passing.
      if (FILM) dwell = window.setTimeout(() => over && !opening && light(i), DWELL_MS);
      else light(i);
      rest();
    });
    row.addEventListener('pointerleave', () => {
      over = false;
      window.clearTimeout(dwell);
    });
    row.addEventListener('focus', () => !opening && light(i));
  });
  // Scrolling on, a swipe up or a key that means "on": the first name opens.
  // The wheel is taken before the stage hears it, until a moment after the
  // opening: what a trackpad still sends after the push would otherwise carry
  // the stage straight past its first scene.
  // Something that lies over the page and is not of it (the tuning panel)
  // keeps its own wheel and keys.
  const apart = (e: Event) => !!(e.target as Element | null)?.closest?.('[data-apart]');
  // Back from the start is the end: the loop goes both ways, from the hero too.
  const back = () => {
    const last = stage.querySelectorAll('.stage-index button').length - 1;
    // Only where the stage goes round. One that ends has nothing before its start.
    if (!stage.hasAttribute('data-loop')) return;
    if (skip && !opening && last > 0)
      dispatchEvent(new CustomEvent('stage:place', { detail: last }));
    skip?.();
  };
  let pushed = 0;
  let pushedAt = 0;
  const wheel = (e: WheelEvent) => {
    if (document.body.classList.contains('menu-open') || apart(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    wheeled = performance.now();
    if (opened) return quiet();
    if (HERO) {
      // Sent on by a scroll that means it: a notch of a wheel, a push on a
      // trackpad. What a resting hand sends is not one.
      if (e.timeStamp - pushedAt > 400) pushed = 0;
      pushedAt = e.timeStamp;
      const by = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
      pushed += e.deltaY * by;
      if (pushed > HERO_PUSH) skip?.();
      else if (pushed < -HERO_PUSH) back();
      return;
    }
    if (skip) return skip();
    if (!opening && e.deltaY > 8) open(FILM ? Math.max(0, lit) : 0);
  };
  addEventListener('wheel', wheel, { capture: true, passive: false });
  let touchY = 0;
  cover.addEventListener('touchstart', (e) => ((touchY = e.touches[0].clientY), (lastY = 0)), {
    passive: true,
  });
  let lastY = 0;
  cover.addEventListener(
    'touchmove',
    (e) => {
      const y = e.touches[0].clientY;
      hand?.push(y - (lastY || touchY));
      lastY = y;
    },
    { passive: true },
  );
  cover.addEventListener(
    'touchend',
    (e) => {
      const by = touchY - e.changedTouches[0].clientY;
      const up = by > 40;
      // The hero: a swipe sends it on, a touch does not. Down is backwards.
      if (HERO) return void (up ? skip?.() : by < -40 && back());
      if (skip) return skip();
      if (up) open(FILM ? Math.max(0, lit) : 0);
    },
    { passive: true },
  );
  const keys = (e: KeyboardEvent) => {
    if (document.body.classList.contains('menu-open') || apart(e)) return;
    const on = ['ArrowDown', 'PageDown', ' ', 'End'];
    if (HERO && ['ArrowUp', 'PageUp'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      return back();
    }
    // The hero has nothing to choose, so Enter and Escape let it go as well.
    if (!on.includes(e.key) && !(HERO && ['Enter', 'Escape'].includes(e.key))) return;
    if ([' ', 'Enter'].includes(e.key) && (e.target as Element).closest('a, button')) return;
    e.preventDefault();
    e.stopPropagation();
    if (skip) return skip();
    if (!HERO) open(lit > 0 && (over || FILM) ? lit : 0);
  };
  addEventListener('keydown', keys, true);
  addEventListener('pointermove', () => !opening && rest(), { passive: true });

  const turns = (ms: number) =>
    (hop = window.setInterval(
      () => !over && !busy() && !(FILM && held) && light((lit + 1) % rows.length),
      ms,
    ));
  const seen = () => root.classList.add('cover-seen');
  if (HERO) {
    const sign = cover.querySelector<SVGElement>('.arrive-mark');
    const poster = stage.querySelector<HTMLImageElement>('img.stage-poster');
    if (REDUCED) {
      // Nothing moves: sent on, the stage is simply there.
      seen();
      skip = () => {
        opening = true;
        done();
      };
    } else {
      // The canvas draws the mark from here on, and is the Ink as well: what
      // shows through the mark once it is a window is the stage itself.
      root.classList.add('cover-drawn');
      // Once whole, the mark comes alive as a solid (hero-mark.ts) where the
      // machine has the means. It is fetched only now, so nothing of it is in
      // the way of the page arriving. The flat one stands until then, and for
      // good where it has not.
      let solid: HeroMark | null = null;
      // Only where the machine draws 3D with its own hardware (screen.ts):
      // in software, setting the solid up takes seconds in which nothing else
      // on the page moves (2026-12-24: a page chosen from the menu at that
      // moment stood still for four).
      let asked = 0;
      const alive = () => {
        if (!HERO_SOLID || saveData || opening) return;
        // Not under the open menu or in a tab nobody is looking at: later.
        if (busy()) return void window.setTimeout(alive, 600);
        if (HERO_SOLID < 2 && !hardwareGL()) return;
        // The stage under the hero draws with WebGL too, and judges its own
        // frames (scroll-stage.ts): its word first. Where it could not keep
        // up, setting the solid up took six seconds in which nothing moved
        // (software WebGL that does not say it is one, 2026-12-24).
        if (HERO_SOLID < 2 && pace.keeps === false) return;
        // No word after a dozen askings: the stage has had nothing new to
        // draw (a film that has not started), and the name of what draws is
        // all there is to go by. Askings and not seconds, because a page
        // that stood still for ten of them has learnt nothing meanwhile.
        if (
          HERO_SOLID < 2 &&
          pace.keeps === undefined &&
          root.classList.contains('stage-gl') &&
          ++asked < 12
        )
          return void window.setTimeout(alive, 200);
        void import('./hero-mark')
          .then((m) => {
            // Or the homepage has been left meanwhile (soft-nav.ts).
            if (opening || !cover.isConnected) return;
            solid = m.heroMark(
              cover,
              () => sign?.getBoundingClientRect(),
              poster,
              () => drawn.flat(1),
            );
            solid?.show(() => drawn.flat(0));
          })
          .catch(() => {});
      };
      const drawn = coverOpening(cover, {
        at: () => sign?.getBoundingClientRect(),
        stay: true,
        ready: () => !poster || (poster.complete && poster.naturalWidth > 0),
        clear: () => innerHeight,
        whole: () => {
          seen();
          // The Ink is over the whole stage until the mark is let go, and a
          // browser draws what is under it all the same, the film's every
          // frame: four fifths of the work of a hero that stands (2026-12-25).
          if (!opening) stage.classList.add('is-unseen');
          alive();
          // Under a finger only: a laptop paid 1.4 ms a frame for a mark drawn
          // out by three hundredths, and one notch more opens it (2026-12-26).
          if (TOUCH)
            void import('./mark-stretch').then((m) => {
              if (left || !cover.isConnected) return;
              hand = m.rubber((wide, tall) => {
                drawn.stretch(wide, tall);
                solid?.stretch(wide, tall);
              });
            });
          if (HERO_HOLD_MS) window.setTimeout(() => skip?.(), HERO_HOLD_MS);
        },
        opens: () => cover.classList.add('is-open'),
        words: () => {},
        done: () => {
          cut = null;
          solid?.end();
          done();
        },
      });
      cut = drawn;
      // Sent on, the solid comes to rest where the flat mark stands, and that
      // one opens. Sent on before the mark is whole, it opens as soon as it is.
      skip = () => {
        if (opening) return;
        opening = true;
        stage.classList.remove('is-unseen');
        // From here on the stage is looked at through the mark (scroll-stage.ts).
        dispatchEvent(new Event('stage:uncovering'));
        if (!solid?.shown) return drawn.go();
        const there = solid;
        void there.rest().then(() => {
          drawn.flat(1);
          there.leave();
          drawn.go();
        });
      };
      // Without a canvas the opening is over already, and so is the cover.
      if (!left) cover.style.background = 'transparent';
    }
    // The hero's own way on, for a finger, a mouse and a key alike.
    cover.querySelector('[data-cover-on]')?.addEventListener('click', () => skip?.());
  } else if (FILM) {
    light(0);
    if (REDUCED) seen();
    else {
      const first = films[0]?.querySelector('img');
      const words = [...cover.querySelectorAll('.cover-head, .stage-cover-list')];
      skip = cut = coverOpening(cover, {
        ready: () => !first || (first.complete && first.naturalWidth > 0),
        clear: () => Math.min(innerHeight, ...words.map((w) => w.getBoundingClientRect().top)),
        words: seen,
        done: () => {
          skip = cut = null;
          turns(FILM_MS);
          ahead();
        },
      });
      cover.addEventListener('pointerdown', () => skip?.(), { once: true });
    }
  } else if (!REDUCED) {
    light(0);
    turns(HOP_MS);
  }
  rest();
}
