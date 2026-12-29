/**
 * concept/scroll-home (2026-12-22): leaving a full-screen film for the page it
 * belongs to. Used by the homepage stage and by the index on each page
 * (stage-jump.ts). The words step aside, the picture on screen is
 * handed to the next page (stage-handoff.ts picks it up before first paint),
 * and only then does the address change: the film never stops.
 */
import { filmStart } from './film-file';
import { framesOf } from './film-frames';
import { ms, num } from './tuning';

const KEY = 'odd-stage-handoff';

/**
 * The film stands still on the frame its page was opened on, and goes on there
 * (soft-nav.ts). The films cut about once a second: one that ran on cut in the
 * middle of the change every now and then, and it looked as if something else
 * had flashed from behind the page (2026-12-25, Aki, ODDfest's first opening).
 * 0 lets it run. A film that is drawn frame by frame is left alone.
 */
export function holdFilm(film?: HTMLVideoElement | null) {
  if (!film || film.paused || framesOf(film) || !num('--tune-change-hold', 1)) return false;
  film.pause();
  return true;
}

/**
 * The canvas as a JPEG in an address, packed away from the page's own thread:
 * packed on it, it held a slow phone for 50 ms right at the change (2026-12-26).
 */
const jpeg = (canvas: HTMLCanvasElement) =>
  new Promise<string>((done) =>
    canvas.toBlob(
      (blob) => {
        const plain = () => done(canvas.toDataURL('image/jpeg', 0.82));
        if (!blob) return plain();
        const reader = new FileReader();
        reader.onload = () => done(reader.result as string);
        reader.onerror = plain;
        reader.readAsDataURL(blob);
      },
      'image/jpeg',
      0.82,
    ),
  );

/**
 * Leaves the picture on screen, and a film's time, for the next page. `of`:
 * the film a still stands for. Where that film does not start from its
 * beginning (film-file.ts), the page is told where, so the still it opens on
 * is the film's own frame.
 */
export async function handOffPicture(
  p: HTMLVideoElement | HTMLImageElement,
  still = -1,
  zoom = 1,
  of?: HTMLVideoElement,
  atOnce = false,
) {
  const film = p instanceof HTMLVideoElement;
  const from = !film && of ? filmStart(of) : 0;
  // A film that is drawn (film-frames.ts) is handed over from its canvas.
  const drawn = film ? framesOf(p) : undefined;
  const w0 = drawn ? drawn.canvas.width : film ? p.videoWidth : p.naturalWidth;
  const h0 = drawn ? drawn.canvas.height : film ? p.videoHeight : p.naturalHeight;
  if (!w0 || (film && !drawn && p.readyState < 2)) return;
  try {
    // A photograph is a file the browser already has: its address goes along,
    // not a new copy of it. Making one took a phone a quarter of a second, on
    // the way to ODDspace, and was a shade softer.
    if (!film) {
      sessionStorage.setItem(
        KEY,
        JSON.stringify({
          src: from ? of?.dataset.src : '',
          still,
          t: from,
          at: Date.now(),
          frame: p.currentSrc || p.src,
          zoom,
        }),
      );
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1600, w0);
    canvas.height = Math.round((h0 / w0) * canvas.width);
    // As close as it was on screen, so the cut to the next page cannot jump.
    const w = canvas.width * zoom;
    const h = canvas.height * zoom;
    canvas
      .getContext('2d')
      ?.drawImage(drawn?.canvas ?? p, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    const t = drawn ? drawn.time : p.currentTime;
    const frame = atOnce ? canvas.toDataURL('image/jpeg', 0.82) : await jpeg(canvas);
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ src: p.dataset.src, still, t, at: Date.now(), frame }),
    );
  } catch {
    /* storage full or blocked: the next page simply starts from its poster */
  }
}

/** Picks up what the last page left, once. */
export function takeHandOff(): {
  src: string;
  t: number;
  at: number;
  frame: string;
} | null {
  try {
    const h = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    sessionStorage.removeItem(KEY);
    return h && Date.now() - h.at < 15000 ? h : null;
  } catch {
    return null;
  }
}

/** A click that should open here, in this tab, and not somewhere else. */
export const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * A press on a scene's button, or on one of the stage's own buttons: it is
 * for the button and does not hold the picture (stage-hold.ts). The link's
 * own box is the whole scene and lies over its button too, so the press is
 * placed by where it landed and not by what it hit, with a finger's width of
 * slack round the button.
 */
export const onButton = (target: EventTarget | null, x: number, y: number) => {
  const el = target as Element;
  if (el.closest('button, .stage-also')) return true;
  const r = el.closest('[data-stage-link]')?.querySelector('.stage-cta')?.getBoundingClientRect();
  return !!r && x > r.left - 8 && x < r.right + 8 && y > r.top - 8 && y < r.bottom + 8;
};

/**
 * Where a press on a scene goes: on its button, or by the keyboard, where the
 * button says (a form); anywhere else on the picture, the page from its top.
 */
export const pressed = (link: HTMLAnchorElement, e: MouseEvent) =>
  !e.detail || onButton(e.target, e.clientX, e.clientY) ? link.href : pageOf(link);
/** The scene's own page, which its picture opens. */
const pageOf = (link: HTMLAnchorElement) =>
  link.dataset.page ? new URL(link.dataset.page, location.href).href : link.href.split('#')[0];
/**
 * A button that leads to another page than the scene's own (ODDspace's
 * membership): an ordinary link. No picture goes along, since that page has
 * no hero to take it.
 */
export const elsewhere = (link: HTMLAnchorElement, to: string) =>
  !!link.dataset.page && to === link.href;

/** The page opens no sooner than this after the press (tuning.css). */
export const LEAVE_MS = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ? 0
  : ms('--tune-leave-least', 420);
/** A phone leaves a little sooner than the fades' full length. */
export const LEAVE_TOUCH_MS = Math.min(LEAVE_MS, ms('--tune-leave-least-touch', 300));
const LEAVE_OVER_MS = ms('--tune-leave-over', 500);

/**
 * Resolves once the scene has stepped aside: `least` ms on the clock, and the
 * leaving fades themselves (the words, the names, the shade) all but through.
 *
 * The clock alone was not enough. On a laptop the fades were seen to start
 * 200 ms after the click, a frame held up by drawing, while the page still
 * opened at 420 ms: in the middle of them, as a step (measured 2026-12-23).
 * Never more than `--tune-leave-over` over, whatever is still fading, and
 * by the clock as well as by the frames: a machine that draws none for a
 * second (CI's WebKit, 2026-12-24) kept the page waiting for one.
 */
export const whenLeft = (stage: Element, least = LEAVE_MS) =>
  new Promise<void>((done) => {
    const t0 = performance.now();
    const fading = () =>
      stage.getAnimations({ subtree: true }).some((a) => {
        if (!(a instanceof CSSTransition) || a.transitionProperty !== 'opacity') return false;
        const on = (a.effect as KeyframeEffect | null)?.target;
        if (!on?.closest('[data-cap], .stage-scrim, .stage-index')) return false;
        const length = Number(a.effect?.getComputedTiming().duration) || 0;
        // Three quarters of the way in time is all but there for the eye.
        return a.playState === 'running' && Number(a.currentTime ?? 0) < length * 0.75;
      });
    const look = () => {
      const now = performance.now() - t0;
      if ((now >= least && !fading()) || now >= least + LEAVE_OVER_MS) done();
      else requestAnimationFrame(look);
    };
    if (!least) return done();
    requestAnimationFrame(look);
    setTimeout(done, least + LEAVE_OVER_MS);
  });

/**
 * Where the name stood when its panel was left. The page often says a line or
 * two more under it, so there the name rises from that place to its own.
 */
let from: { top: number; at: number } | null = null;
export const nameLeft = (name: Element | null | undefined) => {
  from = name ? { top: name.getBoundingClientRect().top, at: performance.now() } : null;
};
/** False when no name was on screen before this one: it is new here. */
export function nameArrives(name: HTMLElement | null | undefined) {
  const was = from;
  from = null;
  if (!name || !was || performance.now() - was.at > 6000) return false;
  const by = was.top - name.getBoundingClientRect().top;
  if (Math.abs(by) < 2 || Math.abs(by) > innerHeight) return true;
  name.animate([{ translate: `0 ${by}px` }, { translate: '0 0' }], {
    duration: ms('--tune-name-rise', 700),
    easing: 'cubic-bezier(0.6, 0, 0.1, 1)',
  });
  return true;
}
