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

  var shared = function (t) {
    return (
      t === window ||
      t === document ||
      t === document.documentElement ||
      t instanceof MediaQueryList ||
      t === window.visualViewport
    );
  };
  proto.addEventListener = function (type, fn, options) {
    var target = this || window;
    if (fn && shared(target))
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
        undo.push(() => this.disconnect());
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
  ['setTimeout', 'setInterval'].forEach(function (name) {
    var native = window[name].bind(window);
    window[name] = function (fn, wait) {
      if (typeof fn !== 'function') return native(fn, wait);
      var mine = generation;
      var rest = [].slice.call(arguments, 2);
      var id = native(function () {
        if (mine === generation) fn.apply(window, rest);
        else if (name === 'setInterval') clearInterval(id);
      }, wait);
      return id;
    };
  });

  window.oddScope = {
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
