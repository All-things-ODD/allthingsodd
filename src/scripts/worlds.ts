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

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const UPRIGHT = window.matchMedia('(max-aspect-ratio: 1/1)');
const TALL = window.matchMedia('(max-aspect-ratio: 4/5)');
const saveData =
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
const MOVE = 880; // the way there, as --go in the CSS
const TURN = 3400; // a film's turn on a phone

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
  const lead = worlds[0].querySelector<HTMLElement>('.world-words')!;
  /** All of them, each in its own place. */
  const spread = () => {
    const w: number[] = cells.map((_, i) => {
      if (i === cells.length - 1) return UPRIGHT.matches ? 1.45 : 1.25;
      // The first one lies under the bar as well.
      return i === 0 ? 1.3 : 1;
    });
    // On a low screen that is not enough: the bar, and its own words under it.
    const css = getComputedStyle(lead);
    const need =
      bar.offsetHeight +
      [...lead.children].reduce((h, c) => h + (c as HTMLElement).offsetHeight, 0) +
      2 * parseFloat(css.rowGap) +
      parseFloat(css.paddingBottom);
    const others = w.reduce((a, b) => a + b, 0) - w[0];
    w[0] = Math.max(w[0], (need * others) / Math.max(1, innerHeight - need));
    const all = w.reduce((a, b) => a + b, 0);
    const starts = w.map((_, i) => (w.slice(0, i).reduce((a, b) => a + b, 0) / all) * 100);
    place(
      (i) => starts[i],
      (i) => (w[i] / all) * 100,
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
    const cap = document.querySelector('[data-cap]:not([inert])');
    if (cap) return worlds.findIndex((w) => cap.id === `stage-${w.dataset.world}`);
    return here >= 0 && scrollY < innerHeight * 0.4 ? here : -1;
  };
  /** Its film goes on in the window from where it is. */
  const follow = (i: number) => {
    const v = films[i];
    if (!v) return;
    const own = [...document.querySelectorAll<HTMLVideoElement>('video[data-src]')].find(
      (o) => o.dataset.src === v.dataset.film && o.currentTime > 0,
    );
    if (!own) return;
    const at = () => (v.currentTime = own.currentTime);
    if (v.readyState) at();
    else v.addEventListener('loadedmetadata', at, { once: true });
  };

  let timer = 0;
  let from = -1;
  let going = false;

  worlds.forEach((w, i) => {
    const look = () => {
      if (going || !overlay.classList.contains('is-set')) return;
      run(i);
      void warm(w.href)?.catch(() => {});
    };
    w.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && look());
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
      fill(i);
      window.setTimeout(
        () => {
          const v = films[i];
          const drawn = !!framesOf(v);
          const running = drawn || (!!v?.classList.contains('is-playing') && !v.paused);
          // The very same film moves into the page (soft-nav.ts).
          if (v && running) v.dataset.src = v.dataset.film;
          const zoom = new DOMMatrix(getComputedStyle(pics[i]).transform).a || 1;
          const joined = 'joined' in pics[i].dataset && !TALL.matches;
          handOffPicture(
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
      if (performance.now() > landing) return;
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
  UPRIGHT.addEventListener('change', () => {
    if (overlay.classList.contains('is-set')) still(spread);
  });

  return {
    open() {
      going = false;
      window.clearTimeout(timer);
      fetchPics();
      from = behind();
      overlay.classList.add('is-moving');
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
      timer = window.setTimeout(
        () => {
          overlay.classList.remove('is-moving');
          run(-1);
        },
        REDUCED.matches ? 0 : MOVE,
      );
    },
  };
}
