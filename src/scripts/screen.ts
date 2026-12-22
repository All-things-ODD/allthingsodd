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
onPage('screen', () => {
  read();
  addEventListener('resize', read);
});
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
