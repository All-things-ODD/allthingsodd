/**
 * concept/scroll-home (2026-12-22): the pages behind the homepage stage move
 * the way it does. The scroll position is the only clock: nothing here plays
 * by itself.
 *
 * - The hero's picture holds still while the page's first statement rolls over
 *   it (`.roll-hold`, RollStatement `over`), so the film from the homepage is
 *   still running when you start reading.
 * - Words, names and steps light up as they pass (`data-roll="…"`).
 * - A stack of photographs opens one inside the other through the ODD mark
 *   (RollStack.astro), as the films do on the homepage.
 *
 * - The page has no end, like the homepage: after the footer its own hero opens
 *   again through the mark, and that is the top of the page. It is the same
 *   element, not a copy, so its film never stops and the join cannot show.
 *
 * Everything is complete and readable without this file and with Reduce
 * Motion: all of it is gated on html.roll-js (global.css and the components).
 */
import { TOUCH, onRest, screenH, setVar } from './screen';
import { markClip } from './stage-mark';
import { wheelLoop } from './wheel-loop';
import { hopping } from './full-stop';
import { nameArrives } from './stage-leave';
import { sayName } from './stage-names';
import { num } from './tuning';

const root = document.documentElement;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** Something on the page and where it is, measured once and not while scrolling. */
interface Box {
  el: HTMLElement;
  top: number;
  height: number;
}
const box = (el: HTMLElement): Box => ({ el, top: 0, height: 0 });
/** Words that light up in order: each has its own stretch of the way, `from` to `to`. */
interface Lit extends Box {
  words: { el: HTMLElement; from: number; to: number }[];
}
const all = (s: string, from: ParentNode = document) => [...from.querySelectorAll<HTMLElement>(s)];

/** What global.css folds under `data-folded`: the two say the same. */
const FOLDED =
  ':is(.oddf-center > *, main > .roll-film ~ *, main ~ footer):not(script, [data-open])';
/**
 * How far a section has come, `--p`, is told to the words themselves and not to
 * the section: from there every word on it was worked out again in every frame,
 * two hundred of them on ODDference (2026-12-25). A word is told only while its
 * own turn lasts, which is two or three of them at a time. `soft` is the width
 * of the travelling edge, as in RollStatement.astro and RollNames.astro.
 */
const reading = (el: HTMLElement): Lit => {
  const words = all('.w', el);
  const soft = el.matches('.roll-statement') ? 6 : 2;
  const n = Number(el.style.getPropertyValue('--n')) + soft;
  return {
    ...box(el),
    words: words.map((w) => {
      const i = Number(w.style.getPropertyValue('--i'));
      return { el: w, from: (i + soft * 0.6) / n, to: (i + soft) / n };
    }),
  };
};
const progress = (b: Lit, p: number) => {
  if (!b.words.length) setVar(b.el, '--p', p);
  for (const w of b.words) setVar(w.el, '--p', clamp(p, w.from, w.to));
};
const lit = all('[data-roll="lit"]').map(reading);
const pinned = all('[data-roll="pinned"]').map((el) => ({
  ...reading(el),
  /** What goes away once it has been read (RollStatement.astro). */
  leaves: all('.roll-statement-in, .eyebrow, h2', el),
}));
const steps = all('[data-roll="step"]').map(box);
const films = all('.af-still').map(box);
const hold = document.querySelector<HTMLElement>('.roll-hold');
/** The hero's words, as global.css fades them by `--hero`. */
const heroEls = all(
  '.oddfest-hero-overlay, .space-hero-overlay, .hero-centered > .wrap',
  hold ?? root,
);
const overEl = document.querySelector<HTMLElement>('[data-roll-over]');
const over = overEl && box(overEl);

interface Stack extends Box {
  panels: HTMLElement[];
  /** Each panel's picture, which is what moves. */
  pics: (HTMLElement | null)[];
  caps: HTMLElement[];
  count: HTMLElement | null;
  w: number;
  h: number;
  now: number;
}
const stacks: Stack[] = all('[data-roll-stack]').map((el) => ({
  ...box(el),
  panels: all('[data-roll-panel]', el),
  pics: all('[data-roll-panel]', el).map((p) => p.querySelector('img')),
  caps: all('[data-roll-cap]', el),
  count: el.querySelector<HTMLElement>('[data-roll-count]'),
  w: 0,
  h: 0,
  now: -1,
}));

// ---- the loop
const endEl = document.querySelector<HTMLElement>('[data-roll-end]');
const end = endEl && box(endEl);
const START = 0.35; // the end's top edge, in screens, when the mark appears
/** The scroll position that is the top of the page again. */
const span = () => (end ? end.top + (1 - START) * screenH() : Infinity);
const wheel = end ? wheelLoop(span, () => reduced.matches) : null;
let gliding = 0;
let resting = 0;
let holdH = 0;

/** Every place on the page, read in one go. */
function places() {
  const y = scrollY;
  for (const b of [...lit, ...pinned, ...steps, ...films, ...stacks, over, end]) {
    if (!b) continue;
    const r = b.el.getBoundingClientRect();
    b.top = r.top + y;
    b.height = r.height;
  }
  for (const s of stacks) {
    s.w = s.panels[0].clientWidth;
    s.h = s.panels[0].clientHeight;
  }
}

/** How much of the hero's words is there. Too faint to read, they take no press either. */
function heroWords(v: number) {
  if (!hold) return;
  heroEls.forEach((el) => setVar(el, '--hero', v));
  hold.classList.toggle('is-under', v < 0.15);
}

/** From the open hero to the same hero at the top. */
function wrap() {
  if (!hold) return;
  const by = -span();
  hold.classList.remove('is-closing');
  hold.style.clipPath = '';
  wheel?.shift(by);
  cancelAnimationFrame(gliding);
  // A finger's scroll ran out on the open hero, so that is where it goes on.
  scrollTo({ top: TOUCH ? 0 : Math.max(0, scrollY + by), behavior: 'instant' });
}
const opened = () => !!hold?.classList.contains('is-closing') && scrollY >= span() - 1;

/** The hero opens over the end of the page. True while it does. */
function close(y: number, vh: number) {
  if (!end || !hold) return false;
  const top = end.top - y;
  const t = clamp(START - top / vh);
  const closing = top < vh * START;
  if (closing !== hold.classList.contains('is-closing')) {
    if (closing) setVar(hold.parentElement!, '--hold-h', `${holdH}px`);
    hold.classList.toggle('is-closing', closing);
    if (!closing) hold.style.clipPath = '';
  }
  if (!closing) return false;
  // Under a finger the page may not jump: Safari's momentum would carry on
  // from where it was. The hero stays open and the jump waits for rest.
  if (t >= 1 && !TOUCH) {
    wrap();
    return false;
  }
  hold.style.clipPath = t >= 1 ? '' : markClip(innerWidth, holdH, t);
  heroWords(clamp((t - 0.72) * 5));
  sayName([hold], () => t > 0.72);
  setVar(hold, '--dim', 0);
  return true;
}

/** Left between two pictures, the page goes on to the nearer one. */
function toPicture() {
  if (reduced.matches) return;
  const vh = screenH();
  for (const s of stacks) {
    if (scrollY <= s.top || scrollY >= s.top + s.height - vh) continue;
    const p = stackAt(s, vh);
    const at = Math.round(p);
    // At rest already: the words are whole and nothing is opening.
    if (Math.abs(p - at) < 0.3) return;
    const each = (s.height - vh) / (s.panels.length - 1);
    const to = s.top + each * (at - Math.sign(at - p) * 0.2);
    if (TOUCH) scrollTo({ top: to, behavior: 'smooth' });
    else glideTo(to);
    return;
  }
}
function glideTo(to: number) {
  const from = scrollY;
  const t0 = performance.now();
  const step = (now: number) => {
    const k = clamp((now - t0) / 900);
    if (k < 1) gliding = requestAnimationFrame(step);
    scrollTo({ top: from + (to - from) * k * k * (3 - 2 * k), behavior: 'instant' });
  };
  cancelAnimationFrame(gliding);
  gliding = requestAnimationFrame(step);
}

/** Left halfway, the mark opens the rest of the way by itself. */
function finish() {
  toPicture();
  if (!hold?.classList.contains('is-closing') || reduced.matches) return;
  if (opened()) {
    if (TOUCH) wrap();
    return;
  }
  const from = scrollY;
  const to = span() + 1;
  if (to - from > screenH() * 0.65) return;
  if (TOUCH) {
    scrollTo({ top: to, behavior: 'smooth' });
    return;
  }
  glideTo(to);
}
function settle() {
  clearTimeout(resting);
  resting = window.setTimeout(() => (wheel?.moving() ? settle() : finish()), 320);
}

/** Where a stack is: 0 on its first picture, n − 1 on its last. */
const stackAt = (s: Stack, vh: number, y = scrollY) =>
  clamp((y - s.top) / Math.max(1, s.height - vh)) * (s.panels.length - 1);

function frame() {
  const vh = screenH();
  const y = scrollY;
  // With room to spare: back at the top the next words are exactly a screen
  // away, and a fraction of a pixel decided whether they were lit again.
  const away = (b: Box) => b.top + b.height < y - vh / 2 || b.top > y + vh * 1.5;
  if (!close(y, vh) && hold && over) {
    const top = over.top - y;
    // The hero's words are gone before the statement reaches them.
    // Gone by, they are whole again: out of sight, and not left see-through.
    heroWords(away(over) && top < 0 ? 1 : clamp((top / vh - 0.55) / 0.4));
    setVar(hold, '--dim', clamp((1 - top / vh) * 1.1) * 0.58);
  }
  for (const b of pinned) {
    if (away(b)) {
      if (b.top < y) b.leaves.forEach((el) => setVar(el, '--out', 0));
      continue;
    }
    // Starts as the words come in, done with a little of the pin to spare.
    const pin = Math.max(1, b.height - vh) - vh * 0.15;
    progress(b, clamp((vh * 0.45 - b.top + y) / (vh * 0.45 + pin)));
    // Read, then gone, before the words can slide under the nav.
    const out = clamp((vh - b.top - b.height + y) / (vh * 0.3));
    b.leaves.forEach((el) => setVar(el, '--out', out));
  }
  for (const b of lit) {
    if (away(b)) continue;
    // From the first line at 85% of the screen to the last at 55%.
    progress(b, clamp((vh * 0.85 - b.top + y) / (b.height + vh * 0.3)));
  }
  for (const b of steps) {
    if (away(b)) continue;
    const off = Math.abs(b.top - y + b.height / 2 - vh * 0.5) / vh;
    setVar(b.el, '--on', clamp(1.35 - off * 3.2));
  }
  for (const b of films) {
    if (away(b)) continue;
    setVar(b.el, '--p', clamp((vh - b.top + y) / (vh * 0.85)));
  }
  for (const s of stacks) {
    if (away(s)) continue;
    // `y` and not scrollY: read here, after what is written above, it had the
    // browser style and lay the page out a second time in every frame.
    const p = stackAt(s, vh, y);
    const now = Math.round(p);
    const out = clamp((vh - s.top - s.height + y) / (vh * 0.35));
    if (s.count) setVar(s.count, '--out', out);
    s.panels.forEach((panel, i) => {
      // Each picture rests before it gives way.
      const k = i === 0 ? 1 : clamp((p - (i - 1) - 0.34) / 0.36);
      const t = k * k * (3 - 2 * k);
      const next = clamp(p - i);
      const seen = t > 0 && next < 1;
      panel.style.visibility = seen ? 'visible' : 'hidden';
      if (!seen) return;
      const pic = s.pics[i];
      if (pic) {
        setVar(pic, '--pic-t', t);
        setVar(pic, '--pic-next', next);
      }
      panel.style.clipPath = t < 1 ? markClip(s.w, s.h, t) : '';
    });
    s.caps.forEach((cap, i) => {
      const d = clamp(p - i, -1, 1);
      setVar(cap, '--out', out);
      setVar(cap, '--cap-a', clamp(1 - (Math.abs(d) - 0.36) / 0.12));
      // Still while it is read, and only then on its way.
      setVar(cap, '--cap-d', Math.sign(d) * Math.max(0, Math.abs(d) - 0.32));
    });
    if (now !== s.now) {
      s.now = now;
      s.caps.forEach((cap, i) => cap.classList.toggle('is-now', i === now));
      if (s.count)
        s.count.textContent = `${String(now + 1).padStart(2, '0')} / ${String(s.panels.length).padStart(2, '0')}`;
    }
  }
}

let ticking = false;
/** The page has another height than when it was measured. */
let moved = false;
const request = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    if (reduced.matches) return;
    if (moved) measure();
    moved = false;
    frame();
  });
};

/** A statement too tall for the screen scrolls by instead of being pinned. */
function measure() {
  // A hero taller than the screen is held by its foot, so all of it is seen.
  if (hold) {
    holdH = hold.offsetHeight;
  }
  const tall = pinned.map(({ el }) => {
    const kids = el.querySelector<HTMLElement>('[data-roll-inner]')?.children;
    if (!kids?.length) return false;
    // The words themselves, not the full-screen box they are centred in.
    const words =
      kids[kids.length - 1].getBoundingClientRect().bottom - kids[0].getBoundingClientRect().top;
    return words > screenH() - 170;
  });
  // Read first and written after, so that the page is laid out once.
  if (hold) setVar(hold, '--hold-top', `${Math.min(0, screenH() - holdH)}px`);
  pinned.forEach(({ el }, i) => el.classList.toggle('is-tall', tall[i]));
  places();
}

function dress() {
  const snaps = TOUCH && !!stacks.length && !!num('--tune-roll-snap', 1);
  if (!root.hasAttribute('data-roll-ready')) root.setAttribute('data-roll-ready', '');
  root.classList.toggle('roll-js', !reduced.matches);
  root.classList.toggle('roll-snaps', snaps);
}

/**
 * The first frame draws the opening screens and leaves the rest folded
 * (Layout.astro, global.css): a long page laid out in one go held a phone still
 * for a quarter of a second (2026-12-25). Opens the next `n` sections, all of
 * them without a number, and says whether any are left.
 */
function unfold(n = Infinity) {
  if (!root.hasAttribute('data-folded')) return false;
  const folded = all(FOLDED);
  folded.slice(0, n).forEach((el) => {
    el.setAttribute('data-open', '');
    if (n < Infinity) void el.offsetHeight;
  });
  // The word stays on <html>: taking it off is a restyle of the whole page.
  return folded.length > n;
}

function start() {
  dress();
  if (reduced.matches) {
    hold?.classList.remove('is-closing');
    if (hold) hold.style.clipPath = '';
    stacks.forEach((s) =>
      s.panels.forEach((p) => {
        p.style.visibility = '';
        p.style.clipPath = '';
      }),
    );
    return;
  }
  measure();
  frame();
  // Every section has its own height now (nothing folded): tests wait for it.
  if (!root.hasAttribute('data-folded') || !all(FOLDED).length)
    root.setAttribute('data-roll-ready', 'whole');
}

if (hold || lit.length || pinned.length || steps.length || stacks.length) {
  addEventListener('scroll', request, { passive: true });
  if (end) {
    if (TOUCH) {
      onRest(finish);
      // Straight on from the open hero: the jump goes before the finger moves.
      addEventListener('touchstart', () => opened() && !reduced.matches && wrap(), {
        passive: true,
      });
    } else addEventListener('scroll', settle, { passive: true });
    ['wheel', 'touchstart', 'keydown'].forEach((t) =>
      addEventListener(t, () => cancelAnimationFrame(gliding), { passive: true }),
    );
    // End means the end of the page, the footer, not once round the loop.
    addEventListener('keydown', (e) => {
      if (e.key !== 'End' || e.defaultPrevented || reduced.matches) return;
      if ((e.target as Element).closest?.('input, textarea, select, [role="dialog"]')) return;
      e.preventDefault();
      scrollTo({ top: end.top - innerHeight, behavior: 'instant' });
    });
  }
  // Anything that moves the page (a picture arriving, an answer opening) and a
  // turned phone; not the address bar, which changes neither.
  // Measured in the next frame and not here: measuring sets how tall some of it
  // is, and the browser then reports that this very watch goes round in circles.
  new ResizeObserver(() => {
    moved = true;
    request();
  }).observe(document.body);
  addEventListener('load', () => (start(), request()));
  reduced.addEventListener('change', start);
  // Tabbing back into the hero brings the hero back. Not its pause button,
  // which is there through the hold: pressing it must not move the page.
  hold?.addEventListener('focusin', (e) => {
    if (hold.classList.contains('is-closing')) return;
    if ((e.target as Element).closest('[data-video-toggle]')) return;
    if (!reduced.matches && over && over.top - scrollY < screenH() * 0.55)
      scrollTo({ top: 0, behavior: 'instant' });
  });
  // Tabbing to a picture's link brings that picture up.
  for (const s of stacks)
    s.caps.forEach((cap, i) =>
      cap.addEventListener('focusin', (e) => {
        // Reached with the Tab key from above, the first picture has still to
        // come: the browser's own scroll to its link stopped at the second.
        const above = scrollY < s.top && (e.target as Element).matches(':focus-visible');
        if (reduced.matches || (!above && Math.round(stackAt(s, screenH())) === i)) return;
        const top = s.top + ((s.height - screenH()) * i) / (s.panels.length - 1);
        scrollTo({ top, behavior: 'instant' });
      }),
    );
  hopping(all('main h1, main h2'));
  const fromStage = root.classList.contains('from-stage');
  const open = () => {
    start();
    // Coming from the homepage the name is already there, and stays as it is.
    if (hold && !fromStage) sayName([hold], () => true);
    else if (!reduced.matches) nameArrives(hold?.querySelector<HTMLElement>('.say'));
  };
  // Opened at its top, the page is drawn as it now is and then measured, in two
  // turns: measured at once, a phone stood still for both (0.16 s, 2026-12-25).
  // Anywhere else its pictures have to stand right in the first frame.
  if (fromStage || scrollY > 8 || location.hash || reduced.matches) {
    unfold();
    open();
  } else {
    dress();
    const next = () => (unfold(1) ? setTimeout(next) : open());
    requestAnimationFrame(() => setTimeout(next));
  }
}
