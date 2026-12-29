/**
 * concept/scroll-home (2026-12-22, Aki): the menu as all the worlds at once
 * (MobileMenu.astro has the picture of it). This decides where each window
 * stands, which film runs, and carries the chosen one's film on into its page.
 *
 * One film at a time: the world you came from, the one under the mouse, or on a
 * phone each in turn.
 *
 * The windows never move under a hand (2026-12-23, Aki: pressed ODDference,
 * got ODDfest). The one under the mouse used to take more room, which pushed
 * its neighbours away from where they had just been aimed at, and a press
 * while the windows were still on their way in went to whichever was passing.
 * They now stand still from the moment they have landed, and a press on the
 * way in goes to the window that will stand there.
 */
import { framesOf, playFilm } from './film-frames';
import { openFilm } from './film-file';
import { go as goTo, warm } from './soft-nav';
import { handOffPicture, plainClick } from './stage-leave';
import { TOUCH } from './screen';
import { ms, num } from './tuning';

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const UPRIGHT = window.matchMedia('(max-aspect-ratio: 1/1)');
const TALL = window.matchMedia('(max-aspect-ratio: 4/5)');
const saveData =
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
const MOVE = ms('--tune-menu-move', 850) + 30; // the way there, as --go in the CSS, and a frame or two
const WIDE = num('--tune-menu-wide', 2.4); // the window under a mouse takes this many shares of the screen; 1: it stands still
const TURN = ms('--tune-menu-film-turn', 3400); // a film's turn on a phone

export function worldsMenu(overlay: HTMLElement, toggle: HTMLElement, shut: () => void) {
  const worlds = [...overlay.querySelectorAll<HTMLAnchorElement>('[data-world]')];
  const cells: HTMLElement[] = [
    ...worlds,
    overlay.querySelector<HTMLElement>('[data-world-rest]')!,
  ];
  const films = worlds.map((w) => w.querySelector('video'));
  const pics = worlds.map((w) => w.querySelector('img')!);
  const here = worlds.findIndex((w) => w.pathname === location.pathname);
  if (here >= 0) worlds[here].setAttribute('aria-current', 'page');

  // ---- pictures, once somebody is about to look
  let fetched = false;
  const fetchPics = () => {
    if (fetched) return;
    fetched = true;
    pics.forEach((img) => (img.src = (TALL.matches && img.dataset.tall) || img.dataset.wide!));
  };
  ['pointerenter', 'pointerdown', 'focus'].forEach((t) => toggle.addEventListener(t, fetchPics));

  // ---- where the windows stand, in per cent of the screen
  const place = (at: (i: number) => number, size: (i: number) => number) =>
    cells.forEach((c, i) => {
      c.style.setProperty('--at', at(i).toFixed(3));
      c.style.setProperty('--size', size(i).toFixed(3));
    });
  const bar = overlay.querySelector<HTMLElement>('.menu-topbar')!;
  const words = cells.map((c) => c.querySelector<HTMLElement>('.world-words')!);
  /**
   * What each window must have, in px: its words and the air under them (the
   * air over them is the first to go). The first holds the bar as well, the
   * last everything that is not a world, with its own air all round.
   */
  const needs = () =>
    words.map((el, i) => {
      // Not what a low screen has given up (see spread).
      const kids = ([...el.children] as HTMLElement[]).filter((c) => c.offsetHeight);
      const css = getComputedStyle(el);
      const need =
        Math.max(...kids.map((c) => c.offsetTop + c.offsetHeight)) -
        Math.min(...kids.map((c) => c.offsetTop)) +
        parseFloat(css.paddingBottom) +
        (i === words.length - 1 ? parseFloat(css.paddingTop) : 0);
      return i ? need : bar.offsetHeight + need + parseFloat(css.rowGap);
    });
  /** All of them, each in its own place. */
  const spread = (wide = -1) => {
    const w: number[] = cells.map((_, i) => {
      // The one under a mouse opens, so that its film can be seen
      // (2026-12-24, Aki). It only grows, so the mouse stays inside it.
      if (i === wide) return WIDE;
      if (i === cells.length - 1) return UPRIGHT.matches ? 1.45 : 1.25;
      // The first one lies under the bar as well.
      return i === 0 ? 1.3 : 1;
    });
    // A screen too low for all of it (a small phone, a phone on its side)
    // gives things up one step at a time: the supporters and some air, then
    // the line over each name (MobileMenu.astro).
    const over = () => needs().reduce((a, b) => a + b, 0) > innerHeight;
    overlay.classList.remove('is-tight', 'is-tighter');
    if (over()) overlay.classList.add('is-tight');
    if (overlay.classList.contains('is-tight') && over()) overlay.classList.add('is-tighter');
    // Each window gets what it needs and the rest share the rest.
    const need = needs();
    const px = w.map(() => 0);
    const fixed = new Set<number>();
    for (;;) {
      const room = innerHeight - [...fixed].reduce((h, i) => h + px[i], 0);
      const free = w.reduce((a, b, i) => (fixed.has(i) ? a : a + b), 0);
      w.forEach((b, i) => {
        if (!fixed.has(i)) px[i] = (b / free) * room;
      });
      const short = px.findIndex((h, i) => !fixed.has(i) && h < need[i]);
      if (short < 0) break;
      px[short] = need[short];
      fixed.add(short);
    }
    // Still too much: the foot keeps what is left and scrolls inside it.
    const last = px.length - 1;
    px[last] = Math.min(px[last], innerHeight - px.slice(0, last).reduce((a, b) => a + b, 0));
    const starts = px.map(
      (_, i) => (px.slice(0, i).reduce((a, b) => a + b, 0) / innerHeight) * 100,
    );
    place(
      (i) => starts[i],
      (i) => (px[i] / innerHeight) * 100,
    );
  };
  /** Only the k-th, over the whole screen; -1 is none of them. */
  const fill = (k: number) =>
    place(
      (i) => (i <= k ? 0 : 100),
      (i) => (i === k ? 100 : 100 / cells.length),
    );
  const still = (fn: () => void) => {
    cells.forEach((c) => {
      c.style.transition = 'none';
      c.querySelector<HTMLElement>('.world-pic')?.style.setProperty('transition', 'none');
    });
    fn();
    void overlay.offsetWidth;
    cells.forEach((c) => {
      c.style.transition = '';
      c.querySelector<HTMLElement>('.world-pic')?.style.removeProperty('transition');
    });
  };

  // ---- films
  let live = -1;
  const run = (i: number) => {
    if (i === live) return;
    films[live]?.pause();
    live = i;
    const v = films[i];
    if (!v || REDUCED.matches || saveData) return;
    if (!v.src) {
      v.muted = true;
      openFilm(
        v,
        (TALL.matches && v.dataset.filmMobile) || v.dataset.film!,
        v.dataset.film,
        v.dataset.from,
      );
      v.addEventListener('timeupdate', () => v.currentTime > 0 && v.classList.add('is-playing'));
    }
    playFilm(v, () => i === live).catch(() => {});
  };
  let turns = 0;
  const takeTurns = () => {
    window.clearInterval(turns);
    if (!TOUCH || REDUCED.matches) return;
    const with_ = films.flatMap((v, i) => (v ? [i] : []));
    turns = window.setInterval(() => run(with_[(with_.indexOf(live) + 1) % with_.length]), TURN);
  };

  // ---- the world on screen behind the menu, if its picture is what you see
  const behind = () => {
    // Under the homepage's hero what you see is the Ink and the mark, not a
    // world: the windows all come in over it (2026-12-24: the menu opened on
    // a full screen of ODDfest that had not been on screen).
    if (document.documentElement.classList.contains('stage-covered')) return -1;
    const cap = document.querySelector('[data-cap]:not([inert])');
    if (cap) return worlds.findIndex((w) => cap.id === `stage-${w.dataset.world}`);
    return here >= 0 && scrollY < innerHeight * 0.4 ? here : -1;
  };
  /** The film the page behind is showing for this world, once it has started. */
  const shown = (i: number) =>
    [...document.querySelectorAll<HTMLVideoElement>('video[data-src]')].find(
      (o) => o.dataset.src === films[i]?.dataset.film && o.currentTime > 0,
    );
  /** Its film goes on in the window from where it is. */
  const follow = (i: number) => {
    const v = films[i];
    const own = shown(i);
    if (!v || !own) return;
    const at = () => (v.currentTime = own.currentTime);
    if (v.readyState) at();
    else v.addEventListener('loadedmetadata', at, { once: true });
  };
  /**
   * The window opens as the whole screen, on the picture that was there: the
   * film's frame at this moment, drawn over the window's own poster until the
   * window's film has caught up. The poster is another picture, and on a phone
   * the menu opened with it at full light over a dark scene (filmed
   * 2026-12-23: 28 to 145 of 255 and back down).
   */
  const shot = (i: number) => {
    overlay.querySelectorAll('.world-shot').forEach((c) => c.remove());
    const own = i >= 0 ? shown(i) : undefined;
    const drawn = own && (framesOf(own)?.canvas ?? (own.readyState >= 2 ? own : null));
    if (!own || !drawn) return;
    try {
      const c = document.createElement('canvas');
      c.className = 'world-shot';
      c.setAttribute('aria-hidden', 'true');
      c.width = own.videoWidth || drawn.width;
      c.height = own.videoHeight || drawn.height;
      if (!c.width || !c.height) return;
      c.getContext('2d')?.drawImage(drawn, 0, 0, c.width, c.height);
      pics[i].after(c);
    } catch {
      /* nothing drawn: the poster it is */
    }
  };

  let timer = 0;
  let from = -1;
  let going = false;
  /** Which opening or closing this is: a late answer to an earlier one is dropped. */
  let turnOf = 0;

  worlds.forEach((w, i) => {
    const look = () => {
      if (going || !overlay.classList.contains('is-set')) return;
      run(i);
      void warm(w.href)?.catch(() => {});
    };
    w.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      look();
      if (WIDE > 1 && !going && overlay.classList.contains('is-set')) spread(i);
    });
    w.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse' || WIDE <= 1 || going) return;
      // On to another window: that one opens. Off them all: back to even.
      const to = e.relatedTarget as Element | null;
      if (!to?.closest?.('[data-world]') && overlay.classList.contains('is-set')) spread();
    });
    w.addEventListener('focus', () => w.matches(':focus-visible') && look());
    w.addEventListener('click', (e) => {
      if (!plainClick(e)) return;
      e.preventDefault();
      if (going) return;
      if (i === here) {
        from = i;
        scrollTo({ top: 0, behavior: 'instant' });
        return shut();
      }
      going = true;
      window.clearInterval(turns);
      void warm(w.href)?.catch(() => {});
      run(i);
      overlay.classList.remove('is-set');
      // The page's own Ink comes on as the window opens (MobileMenu.astro).
      overlay.classList.add('is-going');
      fill(i);
      window.setTimeout(
        async () => {
          const v = films[i];
          const drawn = !!framesOf(v);
          const running = drawn || (!!v?.classList.contains('is-playing') && !v.paused);
          // The very same film moves into the page (soft-nav.ts).
          if (v && running) v.dataset.src = v.dataset.film;
          const zoom = new DOMMatrix(getComputedStyle(pics[i]).transform).a || 1;
          const joined = 'joined' in pics[i].dataset && !TALL.matches;
          await handOffPicture(
            v && running ? v : pics[i],
            running || joined ? -1 : 0,
            running ? 1 : zoom,
          );
          void goTo(w.href);
        },
        REDUCED.matches ? 0 : MOVE,
      );
    });
  });
  // A press while the windows are still on their way in: it is for the window
  // that will stand where the press was, not for the one passing under it.
  let landing = 0;
  overlay.addEventListener(
    'click',
    (e) => {
      if (!e.isTrusted || going || (e.target as Element).closest('.menu-topbar')) return;
      // Before the windows have set off there is nothing to aim at: the one
      // window on screen is the world behind the menu, and it is not a choice.
      if (!overlay.classList.contains('is-set')) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // A key has no place on the screen: Enter on a link is for that link.
      if (performance.now() > landing || !e.detail) return;
      const box = overlay.getBoundingClientRect();
      const y = ((e.clientY - box.top) / box.height) * 100;
      const k = cells.findIndex((c) => {
        const at = Number(c.style.getPropertyValue('--at'));
        return y >= at && y < at + Number(c.style.getPropertyValue('--size'));
      });
      if (k < 0 || cells[k].contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      worlds[k]?.click();
    },
    true,
  );
  // A screen that changes while the menu is open: turned over, or a window
  // made lower, where the two ends need another share of it.
  const again = () => {
    if (overlay.classList.contains('is-set')) still(spread);
  };
  UPRIGHT.addEventListener('change', again);
  addEventListener('resize', again);

  return {
    open() {
      going = false;
      turnOf++;
      window.clearTimeout(timer);
      fetchPics();
      from = behind();
      overlay.classList.remove('is-going');
      overlay.classList.add('is-moving');
      shot(from);
      still(() => fill(from));
      if (from >= 0) follow(from);
      run(from >= 0 ? from : 0);
      const pic = pics[Math.max(0, from)];
      // Not from a dark window: the picture first, but never a long wait.
      void Promise.race([
        pic.decode().catch(() => {}),
        new Promise((r) => setTimeout(r, 260)),
      ]).then(() => {
        if (!overlay.classList.contains('is-open')) return;
        spread();
        landing = REDUCED.matches ? 0 : performance.now() + MOVE;
        overlay.classList.add('is-set');
        takeTurns();
      });
    },
    close() {
      window.clearInterval(turns);
      if (going) return;
      overlay.classList.remove('is-set');
      fill(from);
      const mine = ++turnOf;
      const gone = () => {
        if (mine !== turnOf) return;
        turnOf++;
        // The frame under the film stays until the next opening: the menu
        // goes as a dissolve, and without it the poster would show through.
        overlay.classList.remove('is-moving');
        run(-1);
      };
      timer = window.setTimeout(
        () => {
          // The film behind stood still while the menu was open and the
          // window's went on: it carries on from where the window's has got
          // to, and the menu goes once it is there. Without this the picture
          // cut back two seconds as the menu went (filmed 2026-12-23).
          const v = films[from];
          const own = from >= 0 ? shown(from) : undefined;
          if (
            !v ||
            !own ||
            framesOf(own) ||
            v.paused ||
            !(v.currentTime > 0) ||
            Math.abs(own.currentTime - v.currentTime) < 0.15
          )
            return gone();
          own.addEventListener('seeked', gone, { once: true });
          own.currentTime = v.currentTime;
          timer = window.setTimeout(gone, 400);
        },
        REDUCED.matches ? 0 : MOVE,
      );
    },
  };
}
