/**
 * concept/scroll-home (2026-12-22): leaving a full-screen film for the page it
 * belongs to. Used by the homepage stage and by the index on each page
 * (stage-jump.ts). The words step aside, the picture on screen is
 * handed to the next page (stage-handoff.ts picks it up before first paint),
 * and only then does the address change: the film never stops.
 */
const KEY = 'odd-stage-handoff';

/** Leaves the picture on screen, and a film's time, for the next page. */
export function handOffPicture(p: HTMLVideoElement | HTMLImageElement, still = -1, zoom = 1) {
  const film = p instanceof HTMLVideoElement;
  const w0 = film ? p.videoWidth : p.naturalWidth;
  const h0 = film ? p.videoHeight : p.naturalHeight;
  if (!w0 || (film && p.readyState < 2)) return;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1600, w0);
    canvas.height = Math.round((h0 / w0) * canvas.width);
    // As close as it was on screen, so the cut to the next page cannot jump.
    const w = canvas.width * zoom;
    const h = canvas.height * zoom;
    canvas.getContext('2d')?.drawImage(p, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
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

/** How long the words take to step aside (matches `.is-leaving` in CSS). */
export const LEAVE_MS = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420;
