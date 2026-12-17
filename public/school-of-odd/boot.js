// Runs before first paint on /school-of-odd/ (a plain script tag, not a
// module). It is a file and not inline because every inline script costs the
// site-wide Content-Security-Policy line 52 characters it does not have: see
// MAX_LINE in scripts/security-headers.mjs.
(function () {
  var d = document.documentElement;
  try {
    // A phone on its side has no room for a pinned screen: it gets the page
    // as plain flowing sections.
    var tall = window.matchMedia('(min-height: 520px)');
    if (
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      tall.matches &&
      'IntersectionObserver' in window &&
      window.CSS &&
      CSS.supports('height', '100svh') &&
      // The pinned screens size their type with container units.
      CSS.supports('height', '1cqh')
    ) {
      d.classList.add('sod-js');
      // Turned on its side later, it loads again as the plain page. One way
      // only: a plain page has no listener, so nothing can loop. It starts
      // from the top: a scroll position in the pinned page means nothing in
      // the plain one. Scrolling there first is what the reload restores, and
      // it leaves the history entry's own scroll restoring alone.
      var turn = function () {
        scrollTo(0, 0);
        location.reload();
      };
      tall.addEventListener('change', turn);
      // Module scripts are deferred: they have run by DOMContentLoaded, and
      // start() sets data-sod-ready synchronously. A timer gave up on slow
      // phones that were only still downloading.
      var check = function () {
        if (d.hasAttribute('data-sod-ready')) return;
        // The scripts never came up: the page is plain now, so it stays put.
        d.classList.remove('sod-js');
        tall.removeEventListener('change', turn);
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
          setTimeout(check, 0);
        });
      } else check();
    }
  } catch (e) {
    d.classList.remove('sod-js');
  }
})();
