// concept/scroll-home: runs before every other script on the homepage and the
// five pages behind it (Layout.astro). It remembers what a page's scripts hang
// on the window, the document and the clock, so that src/scripts/soft-nav.ts
// can take all of it down when it puts the next page in place of this one. The
// scripts themselves need to know nothing about it. A file and not inline: see
// public/school-of-odd/boot.js.
(function () {
  if (window.oddScope) return;
  var proto = EventTarget.prototype;
  var add = proto.addEventListener;
  var remove = proto.removeEventListener;
  var undo = [];
  var generation = 0;
  var enter = {};

  // The two measuring tags belong to the visit, not to the page they were started
  // on. Their listeners and clocks taken down with it, GA4 lost the events it was
  // holding back to send together, the time spent and every click on a way out
  // after the first change of page (2026-12-25).
  var TAGS = /googletagmanager\.com|google-analytics\.com|connect\.facebook\.net/;
  var tag = function () {
    return !!(window.gtag || window.fbq) && TAGS.test(new Error().stack || '');
  };

  var shared = function (t) {
    return (
      t === window ||
      t === document ||
      t === document.documentElement ||
      t instanceof MediaQueryList ||
      // A film can move into the next page (soft-nav.ts), and what the page it
      // came from still heard from it stopped it there.
      t instanceof HTMLVideoElement ||
      t === navigator.connection ||
      t === window.visualViewport
    );
  };
  proto.addEventListener = function (type, fn, options) {
    var target = this || window;
    if (fn && shared(target) && !tag())
      undo.push(function () {
        remove.call(target, type, fn, options);
      });
    return add.call(target, type, fn, options);
  };

  ['ResizeObserver', 'IntersectionObserver', 'MutationObserver'].forEach(function (name) {
    var Native = window[name];
    if (!Native) return;
    window[name] = class extends Native {
      constructor(done, options) {
        super(done, options);
        if (!tag()) undo.push(() => this.disconnect());
      }
    };
  });

  var raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (fn) {
    var mine = generation;
    return raf(function (now) {
      if (mine === generation) fn(now);
    });
  };
  // Stopped when the page is left, not only kept from running: one that waits
  // for fifteen seconds holds the page it was set on for as long.
  var timers = new Set();
  var stop = window.clearTimeout.bind(window); // the same for both kinds
  window.clearTimeout = window.clearInterval = function (id) {
    timers.delete(id);
    stop(id);
  };
  ['setTimeout', 'setInterval'].forEach(function (name) {
    var native = window[name].bind(window);
    window[name] = function (fn, wait) {
      if (typeof fn !== 'function' || tag()) return native.apply(window, arguments);
      var rest = [].slice.call(arguments, 2);
      var id = native(function () {
        if (name === 'setTimeout') timers.delete(id);
        fn.apply(window, rest);
      }, wait);
      timers.add(id);
      return id;
    };
  });

  // A page whose own script did not arrive (a new version was published while
  // this one was open) stands still and its links lie on each other. A fresh
  // copy names the right files. Once, so that it can never go round.
  var again = function () {
    try {
      if (Date.now() - Number(sessionStorage.getItem('odd-again') || 0) < 30000) return;
      sessionStorage.setItem('odd-again', String(Date.now()));
    } catch (e) {
      return;
    }
    location.reload();
  };
  // Only when the file is really gone. A browser that is leaving the page
  // for another cancels what was still loading and reports that as an error
  // as well (Firefox), and a reload then takes the visitor's own way from
  // them: a link pressed while the page was still arriving led back to the
  // same page (2026-12-24). Asked again, a cancelled file fails again and a
  // missing one answers 404.
  add.call(
    window,
    'error',
    function (e) {
      var s = e.target;
      if (s && s.tagName === 'SCRIPT' && s.src && s.src.indexOf(location.origin + '/') === 0)
        fetch(s.src, { method: 'HEAD', cache: 'no-store' }).then(
          function (r) {
            if (r.status === 404) again();
          },
          // The line went as the page came: it is without its script until there
          // is one. The page is then read anew, where it stands (2026-12-25).
          function () {
            add.call(window, 'online', again, { once: true });
          },
        );
    },
    true,
  );

  // The browser's own, taken before GA4 lays its ear to them: a change of page
  // is reported once, by analytics.ts, and a scene of the homepage not at all.
  var past = window.history;
  var put = { push: past.pushState, replace: past.replaceState };

  window.oddScope = {
    again: again,
    /** The address changes, and no measuring tag hears of it. */
    address: function (how, state, url) {
      put[how].call(past, state, '', url);
    },
    /** A listener that outlives the page. */
    keep: function (target, type, fn, options) {
      add.call(target, type, fn, options);
    },
    /** Runs now and again for every page that follows. */
    onPage: function (name, fn) {
      enter[name] = fn;
      fn();
    },
    leave: function () {
      generation++;
      timers.forEach(stop);
      timers.clear();
      undo.splice(0).forEach(function (f) {
        f();
      });
    },
    enter: function () {
      Object.keys(enter).forEach(function (k) {
        enter[k]();
      });
    },
  };
})();
