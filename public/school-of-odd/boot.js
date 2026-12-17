// Runs before first paint on /school-of-odd/ (a plain script tag, not a
// module). It is a file and not inline because every inline script costs the
// site-wide Content-Security-Policy line 52 characters it does not have: see
// MAX_LINE in scripts/security-headers.mjs.
(function () {
  var d = document.documentElement;
  // Why the plain page was chosen, for the ?why panel below.
  var still = '';
  try {
    // A phone on its side has no room for a pinned screen: it gets the page
    // as plain flowing sections.
    var tall = window.matchMedia('(min-height: 520px)');
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var modern =
      'IntersectionObserver' in window &&
      window.CSS &&
      CSS.supports('height', '100svh') &&
      // The pinned screens size their type with container units.
      CSS.supports('height', '1cqh');
    if (reduce) still = 'reduce motion is on';
    else if (!tall.matches) still = 'screen under 520px tall';
    else if (!modern) still = 'browser too old';
    else {
      d.classList.add('sod-js');
      // Turned on its side later, it loads again as the plain page. One way
      // only: a plain page has no listener, so nothing can loop. It starts
      // from the top: a scroll position in the pinned page means nothing in the
      // plain one. Scrolling there first is what the reload restores, and
      // it leaves the history entry's own scroll restoring alone.
      var turn = function () {
        scrollTo(0, 0);
        location.reload();
      };
      tall.addEventListener('change', turn);
      // By the HTML spec, module scripts have run by DOMContentLoaded, and
      // start() sets data-sod-ready synchronously. An engine that runs the
      // module a little late gets a short grace, so it keeps the moving page.
      // The grace is capped (window load, or 4 seconds, whichever is first), so
      // a failed bundle never hides content for more than about 4 seconds.
      var check = function () {
        if (d.hasAttribute('data-sod-ready')) return;
        // The scripts never came up: the page is plain now, so it stays put.
        d.classList.remove('sod-js');
        tall.removeEventListener('change', turn);
        still = 'page script did not start';
      };
      var wait = function () {
        if (d.hasAttribute('data-sod-ready')) return;
        // Everything has loaded already (a cached repeat visit): check now.
        if (document.readyState === 'complete') {
          check();
          return;
        }
        var done = false;
        var once = function () {
          if (done) return;
          done = true;
          check();
        };
        window.addEventListener('load', once);
        setTimeout(once, 4000);
      };
      if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', function () {
          setTimeout(wait, 0);
        });
      else setTimeout(wait, 0);
    }
  } catch (e) {
    d.classList.remove('sod-js');
    still = 'error: ' + e.message;
  }

  // /school-of-odd/?why: a small panel saying what this phone got and why. The
  // owner screenshots it from a phone and sends it. It is built with DOM calls
  // and style properties only, which the Content-Security-Policy allows.
  // Without ?why nothing is added.
  if (!/[?&]why(=|&|$)/.test(location.search)) return;
  var show = function () {
    var box = document.createElement('pre');
    box.setAttribute('data-sod-why', '');
    var s = box.style;
    s.position = 'fixed';
    s.left = 'max(0.5rem, env(safe-area-inset-left))';
    s.bottom = 'max(0.5rem, env(safe-area-inset-bottom))';
    s.maxWidth = '92vw';
    s.margin = '0';
    s.padding = '0.5rem 0.75rem';
    s.whiteSpace = 'pre-wrap';
    s.overflowWrap = 'anywhere';
    s.background = 'rgb(14 9 11 / 88%)';
    s.color = '#e2dfde';
    s.font = '11px/1.4 ui-monospace, Menlo, Consolas, monospace';
    s.pointerEvents = 'none';
    s.zIndex = '2147483647';
    document.body.appendChild(box);
    var attr = function (name) {
      var el = document.querySelector('[' + name + ']');
      return (el && el.getAttribute(name)) || '-';
    };
    var refresh = function () {
      var moving = d.classList.contains('sod-js');
      var video = document.querySelector('video');
      var lean = document.querySelector('[data-sod-lean]');
      var read = function (name) {
        return (lean && lean.style.getPropertyValue(name).trim()) || '-';
      };
      var tilt = 'none';
      if (typeof DeviceOrientationEvent !== 'undefined')
        tilt =
          typeof DeviceOrientationEvent.requestPermission === 'function'
            ? 'needs a tap'
            : 'on its own';
      var save = navigator.connection && navigator.connection.saveData;
      box.setAttribute('data-mode', moving ? 'moving' : 'still');
      box.textContent = [
        'page ' + document.lastModified,
        moving ? 'mode moving' : 'mode still: ' + still,
        'ready ' +
          (d.hasAttribute('data-sod-ready') ? 'yes' : 'no') +
          '  mark ' +
          attr('data-mark-state') +
          '  scene ' +
          attr('data-scene-state'),
        video
          ? 'video ' + (video.paused ? 'paused' : 'playing') + ' rs' + video.readyState
          : 'video none',
        'tilt ' + tilt,
        'lean ' + read('--sod-lx') + ',' + read('--sod-ly'),
        'view ' +
          innerWidth +
          'x' +
          innerHeight +
          ' @' +
          devicePixelRatio +
          '  touch ' +
          (matchMedia('(hover: none) and (pointer: coarse)').matches ? 'yes' : 'no') +
          '  save-data ' +
          (save ? 'yes' : 'no'),
        'ua ' + navigator.userAgent,
      ].join('\n');
    };
    refresh();
    setInterval(refresh, 1000);
  };
  if (document.readyState === 'complete') show();
  else window.addEventListener('load', show);
})();
