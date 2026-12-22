// Runs before first paint on /school-of-odd/ (a plain script tag, not a
// module). It is a file and not inline because every inline script costs the
// site-wide Content-Security-Policy line 52 characters it does not have: see
// MAX_LINE in scripts/security-headers.mjs.
(function () {
  var d = document.documentElement;
  var search = location.search;
  // Why the plain page was chosen. Also on <html> as data-sod-still, so a
  // screenshot, a test or a stylesheet can tell why it went still.
  var still = '';
  var opened = false;
  var prod = /^(www\.)?allthingsodd\.co$/.test(location.hostname);

  function stay(reason, failed) {
    still = reason;
    d.setAttribute('data-sod-still', reason);
    // A failure the owner should see: on the preview hosts the panel opens by
    // itself. Reduce Motion and a phone on its side are choices, not failures.
    if (failed && !prod) open();
  }

  try {
    // A phone on its side has no room for a pinned screen: it gets the page
    // as plain flowing sections. Only that (a short desktop window is not a
    // phone: it is `pointer: coarse` that says touch): a portrait phone with Display
    // Zoom or tall toolbars is short too, and must still move.
    var side = window.matchMedia(
      '(orientation: landscape) and (max-height: 519px) and (pointer: coarse)',
    );
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var modern =
      'IntersectionObserver' in window &&
      window.CSS &&
      CSS.supports('height', '100svh') &&
      // The pinned screens size their type with container units.
      CSS.supports('height', '1cqh');
    // ?motion is the visitor's own yes under Reduce Motion. Nothing is
    // stored: the parameter is read once and cleaned from the address bar.
    // A copied "Let it move" link does turn motion on for its first load;
    // a reload, or the clean URL, holds still again.
    var asked = /[?&]motion(=|&|$)/.test(search);
    if (asked) {
      try {
        history.replaceState(
          history.state,
          '',
          location.pathname +
            search.replace(/([?&])motion(=[^&]*)?(&|$)/g, function (m, a, b, c) {
              return c ? a : '';
            }) +
            location.hash,
        );
      } catch (e) {}
      if (reduce) d.classList.add('sod-moved');
    }
    // Turned on its side later, it loads again as the plain page; turned
    // upright again, as the moving one. It reloads only when this query
    // changes, and a reload starts a fresh page, so nothing can loop. It starts
    // from the top: a scroll position in the pinned page means nothing in the
    // plain one. Scrolling there first is what the reload restores, and it
    // leaves the history entry's own scroll restoring alone.
    var turn = function () {
      scrollTo(0, 0);
      location.reload();
    };
    // Reduce Motion switched on while the page is open: the note shows, and a
    // page that was moving loads again as the plain one.
    var wish = window.matchMedia('(prefers-reduced-motion: reduce)');
    wish.addEventListener('change', function () {
      if (!wish.matches || asked) return;
      d.classList.add('sod-calm');
      if (d.classList.contains('sod-js')) turn();
    });
    if (reduce && !asked) {
      d.classList.add('sod-calm');
      stay('reduce motion is on');
    } else if (side.matches) {
      stay('phone on its side');
      side.addEventListener('change', turn);
    } else if (!modern) stay('browser too old', true);
    else {
      d.classList.add('sod-js');
      side.addEventListener('change', turn);
      // By the HTML spec, module scripts have run by DOMContentLoaded, and
      // start() sets data-sod-ready synchronously. An engine that runs the
      // module a little late gets a short grace, so it keeps the moving page.
      // The grace is capped (window load, or 4 seconds, whichever is first), so
      // a failed bundle never hides content for more than about 4 seconds.
      var check = function () {
        if (d.hasAttribute('data-sod-ready')) {
          // Up, but a step of it threw (start() writes data-sod-error).
          if (d.hasAttribute('data-sod-error') && !prod) open();
          return;
        }
        // The scripts never came up: the page is plain now, so it stays put.
        d.classList.remove('sod-js');
        side.removeEventListener('change', turn);
        stay('page script did not start', true);
      };
      var wait = function () {
        // Everything has loaded already (a cached repeat visit): check now. Not
        // when the page came in without a new document (src/scripts/soft-nav.ts):
        // that one was complete before this page's scripts were even asked for.
        var soft = window.oddScope && window.oddScope.soft;
        if (d.hasAttribute('data-sod-ready') || (document.readyState === 'complete' && !soft)) {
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
    stay('error: ' + e.message, true);
  }

  // /school-of-odd/?why: a small panel saying what this phone got and why. The
  // owner screenshots it from a phone and sends it. It also opens by itself
  // on the preview hosts when the page failed (stay() and check() above).
  // It is built with DOM calls and style properties only, which the
  // Content-Security-Policy allows. Otherwise nothing is added.
  function open() {
    if (opened) return;
    opened = true;
    if (document.readyState === 'complete') show();
    else window.addEventListener('load', show);
  }
  if (/[?&]why(=|&|$)/.test(search)) open();
  function show() {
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
    s.font = '11px/1.4 var(--font-body)';
    s.fontVariantNumeric = 'tabular-nums';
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
        moving
          ? 'mode moving' +
            (d.classList.contains('sod-moved') ? ' (asked for under Reduce Motion)' : '')
          : 'mode still: ' + (d.getAttribute('data-sod-still') || still || '-'),
        d.hasAttribute('data-sod-error') ? 'error ' + d.getAttribute('data-sod-error') : 'error -',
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
  }
})();
