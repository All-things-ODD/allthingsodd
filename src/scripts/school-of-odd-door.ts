/*
  The red door. A plain click on a link to the application page grows a red
  layer out of the button's own rectangle until it fills the screen, then
  navigates. Reduced motion (unless the visitor asked for motion) and modified clicks (new tab, download) are left to
  the browser. The layer is removed on pageshow, so Back from the form never
  shows a red page.
*/

const APPLY_PATH = '/school-of-odd/apply/';
const DURATION_MS = 380;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'; // --ease-out-expo
// The page-local red; the fallback only matters if the page stops declaring it.
const FALLBACK_RED = 'rgb(226 223 222)';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
// A visitor who asked for motion under Reduce Motion (boot.js adds this).
const moved = document.documentElement.classList.contains('sod-moved');
let layer: HTMLElement | null = null;

function red(): string {
  const host = document.querySelector('.sod') ?? document.documentElement;
  return getComputedStyle(host).getPropertyValue('--red').trim() || FALLBACK_RED;
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if ((reduced.matches && !moved) || layer) return;
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
  if (!link || link.target || link.hasAttribute('download')) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || url.pathname !== APPLY_PATH) return;

  event.preventDefault();
  const r = link.getBoundingClientRect();
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `position:fixed;inset:0;z-index:2147483000;pointer-events:all;background:${red()};clip-path:inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px)`;
  document.body.append(el);
  layer = el;
  const go = () => location.assign(url.href);
  const anim = el.animate(
    [{ clipPath: el.style.clipPath }, { clipPath: 'inset(0px 0px 0px 0px)' }],
    { duration: DURATION_MS, easing: EASE, fill: 'forwards' },
  );
  anim.finished.then(go, go);
});

window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  layer?.remove();
  layer = null;
});

export {};
