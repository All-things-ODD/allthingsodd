// The top nav is sticky, so anything else that pins or fixes itself to the viewport
// (the about-page scroll, the subpage side rails) needs to know its real height
// rather than assuming a number and bleeding underneath it.
const navEl = document.querySelector('body > nav');
if (navEl) {
  const root = document.documentElement;
  const sync = () => {
    // Unrounded: under the desktop root scale the nav's height is fractional,
    // and offsetHeight's whole-pixel rounding left a half-pixel seam under it.
    const { height } = navEl.getBoundingClientRect();
    // Already right in tokens.css, nearly always: writing it restyles the page.
    // (Read off the root's scroll padding, which is this same length in px.)
    const known = parseFloat(getComputedStyle(root).scrollPaddingTop);
    if (Math.abs(known - height) < 0.3) return;
    root.style.setProperty('--nav-h', `${height}px`);
  };
  (window as unknown as { __syncNavHeight?: () => void }).__syncNavHeight = sync;
  window.addEventListener('resize', sync);
  sync();
}

export {};
