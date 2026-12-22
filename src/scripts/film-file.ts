/**
 * The upright films exist twice: H.264 for everyone, and HEVC at half the size
 * for a browser that says it plays it (every iPhone does).
 */
const HEVC =
  document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') === 'probably';
export const filmFile = (url: string) =>
  HEVC && /-2026-mobile\.mp4$/.test(url) ? url.replace(/\.mp4$/, '-hevc.mp4') : url;
