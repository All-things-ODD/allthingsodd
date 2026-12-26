/**
 * concept/scroll-home (2026-12-22): what a phone needs to scroll smoothly.
 *
 * - The screen is measured as `100lvh`, once. `innerHeight` changes while the
 *   address bar slides away, in the middle of the very scroll it would steer.
 * - Values are written only when they change, so a frame in which nothing
 *   moved costs no style work.
 */
import { onPage } from './page-scope';

/** Fingers only: the browser scrolls by itself, off the main thread. */
export const TOUCH = window.matchMedia('(hover: none) and (pointer: coarse)').matches;

const probe = document.createElement('div');
probe.style.cssText =
  'position:fixed;top:0;left:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none';
// Not in <body>: soft-nav.ts puts another one in its place.
document.documentElement.append(probe);
let height = 0;
const read = () => (height = probe.offsetHeight || innerHeight);
read();
// Not read again for each page that takes another's place: the screen is the
// same, and to ask had the new page laid out before it was ready (2026-12-26).
onPage('screen', () => addEventListener('resize', read));
/** The height of the screen with the address bar away. */
export const screenH = () => height;

const written = new WeakMap<HTMLElement, Map<string, string>>();
/** Sets a custom property, to three decimals, if it is not that already. */
export function setVar(el: HTMLElement, name: string, value: number | string) {
  const v = typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : value;
  let known = written.get(el);
  if (!known) written.set(el, (known = new Map()));
  if (known.get(name) === v) return;
  known.set(name, v);
  el.style.setProperty(name, v);
}

let hardware: boolean | undefined;
/**
 * Whether this machine draws WebGL with its own graphics hardware. One that
 * would do it in software refuses when asked this way, or names what draws.
 * There every drawn frame is the page's own time: measured in Chromium's
 * software renderer (2026-12-24), the hero's solid mark took seconds to set
 * up in which nothing else moved, and at 1920 by 1080 the scenes' pictures
 * came at a third of the screen's pace.
 */
export function hardwareGL() {
  if (hardware !== undefined) return hardware;
  hardware = false;
  try {
    const gl = document
      .createElement('canvas')
      .getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (gl) {
      // Firefox names what draws here; the others only when asked for it.
      let by = String(gl.getParameter(gl.RENDERER));
      const names = /^webkit webgl$/i.test(by) && gl.getExtension('WEBGL_debug_renderer_info');
      if (names) by = String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL));
      hardware =
        !/llvmpipe|softpipe|swiftshader|swrast|software/i.test(by) &&
        // WebKit names Apple's hardware on every machine. On Linux that is
        // not what draws, and what does is not told: on CI it drew one frame
        // a second (2026-12-24).
        !(/apple/i.test(by) && navigator.platform.startsWith('Linux'));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    /* no WebGL at all */
  }
  return hardware;
}

/**
 * Whether this machine's WebGL has kept up, once something has drawn enough
 * to know: the stage judges its own frames (scroll-stage.ts). Not every
 * software renderer says that it is one. WebKit's names Apple's hardware on
 * any machine.
 */
export const pace: { keeps?: boolean } = {};

/** Calls back when a touch scroll, its momentum included, has come to rest. */
export function onRest(done: () => void, wait = 140) {
  let timer = 0;
  let touching = false;
  const again = () => {
    clearTimeout(timer);
    if (!touching) timer = window.setTimeout(done, wait);
  };
  addEventListener('scroll', again, { passive: true });
  addEventListener('touchstart', () => ((touching = true), clearTimeout(timer)), { passive: true });
  ['touchend', 'touchcancel'].forEach((t) =>
    addEventListener(
      t,
      (e) => {
        touching = (e as TouchEvent).touches.length > 0;
        again();
      },
      { passive: true },
    ),
  );
}
