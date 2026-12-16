// Runs before first paint on /school-of-odd/ (a plain script tag, not a
// module). It is a file and not inline because every inline script costs the
// site-wide Content-Security-Policy line 52 characters it does not have: see
// MAX_LINE in scripts/security-headers.mjs.
(function () {
  var d = document.documentElement;
  try {
    if (
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      'IntersectionObserver' in window &&
      window.CSS &&
      CSS.supports('height', '100svh')
    ) {
      d.classList.add('sod-js');
      setTimeout(function () {
        if (!d.hasAttribute('data-sod-ready')) d.classList.remove('sod-js');
      }, 4000);
    }
  } catch (e) {
    d.classList.remove('sod-js');
  }
})();
