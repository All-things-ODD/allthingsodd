/**
 * The upright films exist twice: H.264 for everyone, and HEVC at half the size
 * for a browser that says it plays it (every iPhone does).
 */
const HEVC =
  document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') === 'probably';
export const filmFile = (url: string) =>
  HEVC && /-2026-mobile\.mp4$/.test(url) ? url.replace(/\.mp4$/, '-hevc.mp4') : url;

/**
 * Opens a scene's film. A wide film starts at `from` seconds and comes back
 * there when it has run out: a film's own opening is made for the film
 * (ODDfest's is eleven dark seconds before the first face), and a scene has a
 * few seconds to say what it is. The upright cuts start where they should
 * already, so they take no `from`.
 */
export function openFilm(v: HTMLVideoElement, url: string, wide?: string, from?: string | number) {
  const at = url === wide ? Number(from) || 0 : 0;
  v.src = filmFile(url) + (at ? `#t=${at}` : '');
  if (!at) return;
  let last = 0;
  v.addEventListener('timeupdate', () => {
    const t = v.currentTime;
    if (v.duration - t < 0.3 || (last > v.duration - 1 && t < 1)) v.currentTime = at;
    last = t;
  });
}

/** Where the film this screen would play starts from (see openFilm). */
export const filmStart = (v: HTMLVideoElement) =>
  window.matchMedia('(max-aspect-ratio: 4/5)').matches && v.dataset.srcMobile
    ? 0
    : Number(v.dataset.from) || 0;
