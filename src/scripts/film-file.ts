import { scope } from './page-scope';

/**
 * WebKit's Linux port (GNOME Web, and the WebKit that CI tests in) holds the
 * whole page still for some fifteen seconds when a film is sought before it
 * has started. Measured on the homepage (CI, 2026-12-24): no frame and no
 * timer from the first second to the fifteenth, with the stage on WebGL and
 * on the page's own layers alike, and none of it without the films. Films
 * that are not sought as they load play there as they should (the pages'
 * own, the phone's upright cuts). The cause (stack of the held process,
 * 2026-12-25): the seek waits for the download, the download waits for room in
 * a buffer of 2 MB, and the page waits for both at its next pause(). `loop`
 * makes that WebKit seek once by itself as a film starts, so there every
 * looping film over 2 MB can do it (11 homepage runs of 12), and one just
 * under still did once in 48. School of ODD's is the phone's cut there, at
 * half of that (filmFile below). So there a film with a place to start from
 * is not opened, and its scene stands on its photograph. Every WebKit names
 * Apple as its vendor; only this one runs on Linux.
 */
const LINUX_WEBKIT = navigator.vendor.startsWith('Apple') && navigator.platform.startsWith('Linux');

/**
 * The upright films exist twice: H.264 for everyone, and HEVC at half the size
 * for a browser that says it plays it (every iPhone does). The same Linux port
 * says so too, and then an HEVC film stands still for good at its first loop,
 * whatever made the file; its H.264 twin goes round (measured 2026-12-25).
 */
const HEVC =
  !LINUX_WEBKIT &&
  document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') === 'probably';
export const filmFile = (url: string) =>
  LINUX_WEBKIT && /\/school-of-odd\/intro-v3\.mp4$/.test(url)
    ? '/school-of-odd/intro-v2-mobile.mp4'
    : HEVC && /-2026-mobile\.mp4$/.test(url)
      ? url.replace(/\.mp4$/, '-hevc.mp4')
      : url;

/**
 * A line that cannot carry a film (2026-12-25). The upright ones run at 1 to 2
 * Mbit/s: under one, the film stood still more than it moved, and took the line
 * from the photographs and the next page. There the still stays, and the film
 * comes if the line gets better. Safari and Firefox do not tell, and get it.
 */
type Line = EventTarget & { downlink?: number };
const line = (navigator as Navigator & { connection?: Line }).connection;
export const lineIsThin = () => (line?.downlink ?? 10) < 1;
export function onceLineCarries(then: () => void) {
  const look = () => {
    if (lineIsThin()) return;
    line?.removeEventListener('change', look);
    then();
  };
  line?.addEventListener('change', look);
}

/**
 * Opens a scene's film. A wide film starts at `from` seconds and comes back
 * there when it has run out: a film's own opening is made for the film
 * (ODDfest's is eleven dark seconds before the first face), and a scene has a
 * few seconds to say what it is. The upright cuts start where they should
 * already, so they take no `from`.
 */
export function openFilm(v: HTMLVideoElement, url: string, wide?: string, from?: string | number) {
  const at = url === wide ? Number(from) || 0 : 0;
  if (at && LINUX_WEBKIT) return;
  if (lineIsThin()) return onceLineCarries(() => v.src || openFilm(v, url, wide, from));
  v.src = filmFile(url) + (at ? `#t=${at}` : '');
  if (!at) return;
  let last = 0;
  const back = () => {
    const t = v.currentTime;
    if (v.duration - t < 0.3 || (last > v.duration - 1 && t < 1)) v.currentTime = at;
    last = t;
  };
  // It goes along with the film into the next page (soft-nav.ts).
  if (scope) scope.keep(v, 'timeupdate', back);
  else v.addEventListener('timeupdate', back);
}

/**
 * Where the film this screen would play starts from (see openFilm). The page
 * that is told a place seeks its own film there as it loads, so where that
 * holds the page still it is told none.
 */
export const filmStart = (v: HTMLVideoElement) =>
  LINUX_WEBKIT || (window.matchMedia('(max-aspect-ratio: 4/5)').matches && v.dataset.srcMobile)
    ? 0
    : Number(v.dataset.from) || 0;
