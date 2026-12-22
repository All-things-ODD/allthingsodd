/**
 * concept/scroll-home (2026-12-22): leaving a full-screen film for the page it
 * belongs to. Used by the homepage stage and by the "next" film at the end of
 * each page (StageNext.astro). The words step aside, the picture on screen is
 * handed to the next page (stage-handoff.ts picks it up before first paint),
 * and only then does the address change: the film never stops.
 */
const KEY = 'odd-stage-handoff';

/** Leaves the picture on screen, and a film's time, for the next page. */
export function handOffPicture(p: HTMLVideoElement | HTMLImageElement, still = -1) {
  const film = p instanceof HTMLVideoElement;
  const w0 = film ? p.videoWidth : p.naturalWidth;
  const h0 = film ? p.videoHeight : p.naturalHeight;
  if (!w0 || (film && p.readyState < 2)) return;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1600, w0);
    canvas.height = Math.round((h0 / w0) * canvas.width);
    canvas.getContext('2d')?.drawImage(p, 0, 0, canvas.width, canvas.height);
    sessionStorage.setItem(
      KEY,
      JSON.stringify({
        src: film ? p.dataset.src : '',
        still,
        t: film ? p.currentTime : 0,
        at: Date.now(),
        frame: canvas.toDataURL('image/jpeg', 0.82),
      }),
    );
  } catch {
    /* storage full or blocked: the next page simply starts from its poster */
  }
}

/** A click that should open here, in this tab, and not somewhere else. */
export const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** How long the words take to step aside (matches `.is-leaving` in CSS). */
export const LEAVE_MS = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420;
