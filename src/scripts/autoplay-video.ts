/*
  One shared lifecycle for every decorative autoplaying video on the site —
  the ODDfest hero, the ODDference hero and the two film previews on the
  homepage (VideoAndPictures.astro).

  Added 2026-09-02 (mobile experience pass), replacing three divergent
  approaches: the two heroes shipped a bare `<video autoplay muted loop
  playsinline poster=…>` and simply hoped, while Aftermovie.astro ran an
  inline script that removed its poster `<img>` and called `video.load()`
  *before* knowing whether the video would ever play. That last one is a real,
  reproduced bug, not a theoretical one — measured across all 14 mobile
  viewports in both engines, the homepage aftermovie ended up with the poster
  gone, `paused === true` and `currentTime === 0`: a plain black rectangle
  where the film should be. (Chromium additionally reported the .mp4 request
  as ERR_ABORTED, WebKit as `cancelled` — `load()` tearing down the fetch
  `autoplay` had already started, with nothing retrying afterwards.)

  The rule this module enforces: **the poster is the truth until playback is
  proven.** Nothing is swapped, faded or removed on an intention; only a video
  that has actually decoded a frame and is actually advancing gets to replace
  the still.

  Contract (see VideoAndPictures.astro / FullbleedVideoHero.astro for the
  markup):

    <div data-video-stage>
      <img data-video-poster … >          ← always rendered, always the LCP
      <video data-autoplay-video
             muted loop playsinline preload="none"
             data-src="/video/x.mp4"></video>
      <VideoToggle />                     ← optional, shown once playing
    </div>

  `data-src` rather than a `<source src>` so nothing is fetched until this
  module decides to — which it doesn't do while reduced motion is on, and
  doesn't do until the stage is near the viewport otherwise.

  2026-10-04: loading and playing are two separate decisions now. Loading
  starts 200px before the stage scrolls in; playing happens only while it is
  actually on screen, in a visible tab, with motion allowed, no full film
  playing (film-player.ts) and the visitor's own pause not pressed. Before,
  one 200px observer decided both, so a preview played while still offscreen,
  and play() ran as soon as a load finished even if the visitor had scrolled
  past or switched tabs in the meantime. Turning reduced motion off again
  mid-visit now restarts playback; it used to leave the poster for good.

  2026-10-06: a refusal is no longer the end. An iPhone in Low Power Mode
  (and Playwright's WebKit) rejects a muted play() with NotAllowedError until
  the visitor touches the page, and WebKit lifts that per element once play()
  runs inside a tap or key press (MediaElementSession,
  RequireUserGestureForVideoDueToLowPowerMode). This used to tear the loaded
  video down on the first refusal, so those visitors kept the poster even
  after tapping. Now the video stays loaded and the first tap starts it.
  Data Saver (navigator.connection.saveData) keeps the poster and loads
  nothing: these are the heaviest files on the site.
*/

import { drawFilm } from './film-frames';
import { keepMoving } from './film-watch';
import { filmFile, lineIsThin, onceLineCarries } from './film-file';
import { onPage } from './page-scope';

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
// /school-of-odd/ lets a visitor ask for motion under Reduce Motion (?motion):
// boot.js then puts `sod-moved` on <html>. Everywhere else it is REDUCED.matches.
const reduced = () => REDUCED.matches && !document.documentElement.classList.contains('sod-moved');
const SAVE_DATA =
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

interface Stage {
  root: HTMLElement;
  video: HTMLVideoElement;
  toggle: HTMLButtonElement | null;
  /** Load started. */
  loading: boolean;
  /** A frame is decoded. */
  ready: boolean;
  /** Playback proven at least once — the video may be the visible layer. */
  confirmed: boolean;
  failed: boolean;
  /** How often it has failed to come. */
  tries: number;
  /** Actually on screen, not merely inside the load margin. */
  visible: boolean;
  /** The visitor pressed pause (VideoToggle). */
  userPaused: boolean;
}

const stages: Stage[] = [];
/** A full film is playing (film-player.ts); no preview competes with it. */
let held = false;

const wanted = (s: Stage) => s.visible && !document.hidden && !reduced() && !held && !s.userPaused;

function show(stage: Stage, layer: 'poster' | 'playing') {
  stage.root.dataset.videoState = layer;
  // Nothing to pause while the still is the rendering.
  if (stage.toggle) stage.toggle.hidden = layer !== 'playing';
}

function markFailed(stage: Stage) {
  // Poster stays exactly where it is. The <video> is hidden outright rather
  // than left at opacity 0 so it can never contribute a black box, and its
  // buffer is released — there is nothing useful left for it to hold.
  stage.failed = true;
  show(stage, 'poster');
  stage.video.removeAttribute('src');
  try {
    stage.video.load();
  } catch {
    /* a detached/reset media element can throw here; nothing depends on it */
  }
  // A line that dropped as the film was sent for left the still for good
  // (2026-12-25). Asked for again, more and more seldom, and then no more.
  if (++stage.tries > 5) return;
  setTimeout(() => {
    if (!stages.includes(stage)) return;
    stage.failed = stage.loading = stage.ready = false;
    if (stage.visible) void load(stage);
  }, stage.tries * 4000);
}

/** Resolves true only once the element has really rendered a frame. */
function whenReady(video: HTMLVideoElement): Promise<boolean> {
  // HAVE_CURRENT_DATA — there is a frame for the current position. Anything
  // less and "play()" resolving still tells us nothing about what's on screen.
  if (video.readyState >= 2) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      video.removeEventListener('loadeddata', ok0);
      video.removeEventListener('error', err);
      window.clearTimeout(timer);
      resolve(ok);
    };
    const ok0 = () => done(true);
    const err = () => done(false);
    video.addEventListener('loadeddata', ok0);
    video.addEventListener('error', err);
    // A stalled fetch never fires either event. Give up rather than leave the
    // stage in limbo — the poster is already a complete, correct rendering.
    const timer = window.setTimeout(() => done(video.readyState >= 2), 12000);
  });
}

/**
 * concept/scroll-home (2026-12-21): a film handed over from a homepage stage
 * panel (FullbleedVideoHero.astro's inline script set these) continues from
 * the very frame it was clicked on (the still that is on screen meanwhile),
 * so it goes on instead of cutting ahead. Resolves once the seek has landed, or after 1.5s.
 */
function resumeHandoff(video: HTMLVideoElement): Promise<void> {
  const t = Number(video.dataset.handoffT);
  delete video.dataset.handoffT;
  if (!Number.isFinite(t)) return Promise.resolve();
  let to = t;
  if (Number.isFinite(video.duration) && video.duration > 0) to %= video.duration;
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 1500);
    video.addEventListener(
      'seeked',
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    try {
      video.currentTime = to;
    } catch {
      window.clearTimeout(timer);
      resolve();
    }
  });
}

async function load(stage: Stage) {
  if (stage.loading || stage.failed || reduced() || SAVE_DATA) return;
  stage.loading = true;
  if (lineIsThin()) {
    onceLineCarries(() => {
      stage.loading = false;
      if (stages.includes(stage) && stage.visible) void load(stage);
    });
    return;
  }

  // Pick once when loading. Rotating a phone must not interrupt playback.
  const { mobileSrc, src: defaultSrc } = stage.video.dataset;
  const src = mobileSrc && window.matchMedia('(max-width: 760px)').matches ? mobileSrc : defaultSrc;
  if (!src) {
    markFailed(stage);
    return;
  }
  stage.video.src = filmFile(src);
  // preload="none" is the shipped attribute; flip it now that this element is
  // genuinely wanted, so the browser fetches rather than waiting for play().
  stage.video.preload = 'auto';
  stage.video.load();
  // An iPhone may fetch nothing until it is asked to play, whatever preload says.
  if (wanted(stage)) stage.video.play().catch(() => {});

  if (!(await whenReady(stage.video)) && stage.video.error) {
    markFailed(stage);
    return;
  }
  await resumeHandoff(stage.video);
  stage.ready = true;
  prove(stage);
  // Not play(): the visitor may have scrolled past or switched tabs while
  // this loaded. sync() asks.
  sync(stage);
}

function prove(stage: Stage) {
  // play() having resolved still isn't proof of a moving picture — confirm the
  // clock actually advanced before handing the frame over. A phone can take a
  // second or more to get going, so this waits for it and never gives up: the
  // poster is on screen meanwhile.
  const t0 = stage.video.currentTime;
  const confirm = () => {
    if (stage.failed || stage.confirmed) stage.video.removeEventListener('timeupdate', confirm);
    else if (wanted(stage) && !stage.video.paused && stage.video.currentTime !== t0) {
      stage.video.removeEventListener('timeupdate', confirm);
      stage.confirmed = true;
      // Only now — a decoded frame exists and the clock is moving — is the video
      // allowed to become the visible layer. The poster fades out under it
      // rather than being removed, so a later pause/stall never exposes an empty
      // frame, and `object-fit: cover` on both keeps the swap geometrically
      // identical.
      show(stage, 'playing');
    }
  };
  stage.video.addEventListener('timeupdate', confirm);
}

async function play(stage: Stage) {
  try {
    // play() rejects on any autoplay policy that isn't satisfied (and WebKit
    // in particular rejects in more situations than Chromium). A rejection is
    // a normal outcome here, not an error to report — it just means this
    // visitor keeps the poster. AbortError is different: our own pause()
    // interrupted the start because the stage left the screen, and the next
    // sync() will try again. NotAllowedError means "not without a tap": the
    // file is fine, so it stays loaded for the visitor's first touch.
    await stage.video.play();
  } catch (e) {
    const name = (e as DOMException | null)?.name;
    if (name === 'NotAllowedError') {
      waitForGesture(stage);
      // Until then it is drawn, where the browser can do that, and what moves
      // can be paused. Where it cannot, nothing moves and there is no button.
      drawFilm(
        stage.video,
        () => wanted(stage),
        (is) => {
          if (stage.toggle)
            stage.toggle.hidden = !is && stage.root.dataset.videoState !== 'playing';
        },
      );
    } else if (!stage.confirmed && name !== 'AbortError' && stage.video.error) markFailed(stage);
    return;
  }
}

/** Plays exactly when wanted() says so; the one place that decides. */
function sync(stage: Stage) {
  if (stage.failed) return;
  if (reduced()) {
    // A visitor turning reduced motion on mid-visit stops seeing motion
    // immediately, and gets the still back rather than a frozen frame.
    if (!stage.video.paused) stage.video.pause();
    show(stage, 'poster');
    return;
  }
  if (!stage.ready) return;
  if (stage.confirmed) show(stage, 'playing');
  const want = wanted(stage);
  if (want && stage.video.paused) void play(stage);
  else if (!want && !stage.video.paused) stage.video.pause();
}

/** Stages whose play() was refused until the visitor interacts. */
const refused = new Set<Stage>();
const GESTURES = ['pointerup', 'touchend', 'keydown'];

function waitForGesture(stage: Stage) {
  if (!refused.size) {
    GESTURES.forEach((t) =>
      document.addEventListener(t, onGesture, { capture: true, passive: true }),
    );
  }
  refused.add(stage);
}

function onGesture() {
  GESTURES.forEach((t) => document.removeEventListener(t, onGesture, true));
  // play() has to run inside the gesture, so no await before it. A stage that
  // shouldn't be moving yet (offscreen) is started and stopped at once: that
  // is enough to lift WebKit's restriction on it, and sync() plays it once it
  // scrolls in. A refusal again (not a gesture after all) re-arms via play().
  refused.forEach((s) => {
    if (wanted(s)) sync(s);
    else if (!reduced()) {
      s.video.play().then(
        () => {
          s.video.pause();
          sync(s);
        },
        () => {},
      );
    }
  });
  refused.clear();
}

/** film-player.ts: true while a full film plays, false when it closes. */
export function holdPreviews(on: boolean) {
  held = on;
  stages.forEach(sync);
}

const last = (entries: IntersectionObserverEntry[]) => entries[entries.length - 1];

// Several pages share this module, so it runs once: each page is set up here.
onPage('films', () => {
  stages.length = 0;
  refused.clear();
  held = false;
  document.querySelectorAll<HTMLElement>('[data-video-stage]').forEach((root) => {
    const video = root.querySelector<HTMLVideoElement>('video[data-autoplay-video]');
    if (!video) return;
    const stage: Stage = {
      root,
      video,
      toggle: root.querySelector<HTMLButtonElement>('[data-video-toggle]'),
      loading: false,
      ready: false,
      confirmed: false,
      failed: false,
      tries: 0,
      visible: false,
      userPaused: false,
    };
    stages.push(stage);

    // Belt and braces: markup already ships `muted`/`playsinline`, but without
    // both of them iOS refuses inline autoplay outright and Chromium refuses
    // unmuted autoplay, so neither is left to chance.
    video.muted = true;
    video.setAttribute('muted', '');
    video.playsInline = true;
    video.setAttribute('playsinline', '');

    // Moved here from the page before, still running (soft-nav.ts).
    const live = video.hasAttribute('data-live');
    if (live) {
      stage.loading = stage.ready = stage.confirmed = true;
      delete video.dataset.handoffT;
    }

    // Under reduced motion the poster is the whole rendering and nothing is
    // downloaded; load() refuses until the preference changes.
    show(stage, live ? 'playing' : 'poster');

    stage.toggle?.addEventListener('click', () => {
      const t = stage.toggle!;
      stage.userPaused = !stage.userPaused;
      t.setAttribute(
        'aria-label',
        (stage.userPaused ? t.dataset.playLabel : t.dataset.pauseLabel) ?? '',
      );
      t.dataset.paused = String(stage.userPaused);
      sync(stage);
    });

    if (!('IntersectionObserver' in window)) {
      stage.visible = true;
      void load(stage);
      return;
    }
    // Begin loading a little before the stage scrolls in, so the swap has
    // usually already happened by the time it is actually looked at, without
    // competing with the initial viewport's own LCP work…
    new IntersectionObserver(
      (entries) => {
        if (last(entries).isIntersecting) void load(stage);
      },
      { rootMargin: '200px 0px' },
    ).observe(root);
    // …but play only while some of it is really on screen. (load() again here
    // for a stage that came near while reduced motion was still on.)
    new IntersectionObserver((entries) => {
      stage.visible = last(entries).isIntersecting;
      if (stage.visible) void load(stage);
      sync(stage);
    }).observe(root);
  });

  if (stages.length) {
    document.addEventListener('visibilitychange', () => stages.forEach(sync));
    // Whatever stopped a film (a call, a lost connection, the phone itself), it
    // goes on again. Set for each page: a page's timers go with it, and one set
    // for all of them watched the first page's films only (2026-12-25).
    setInterval(() => {
      stages.forEach((s) => {
        if (!s.ready || s.failed || !wanted(s)) return;
        if (s.video.paused) sync(s);
        else keepMoving(s.video);
      });
    }, 1000);
    REDUCED.addEventListener('change', () =>
      stages.forEach((stage) => {
        // Turned off again: a stage that never loaded starts now if it is
        // close; sync() alone covers one that already had.
        if (!reduced() && stage.visible) void load(stage);
        sync(stage);
      }),
    );
  }
});
