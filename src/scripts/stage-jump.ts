/**
 * concept/scroll-home (2026-12-22): from one thing straight to another. The
 * chosen one's picture opens through the ODD mark over the page you are on,
 * fills the screen, and its page takes over with the film still running
 * (stage-leave.ts). Without JS or with Reduce Motion these are plain links.
 *
 * The mark in the bar goes to the homepage the same way: its panel there
 * carries on with this page's film.
 */
import { handOffPicture, plainClick } from './stage-leave';
import { framesOf, playFilm } from './film-frames';
import { openFilm } from './film-file';
import { go as goTo, warm } from './soft-nav';
import { markClip } from './stage-mark';
import { ms } from './tuning';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
const OPEN = ms('--tune-jump-open', 1050);
/** From a link in the words of a page: the same, and sooner over. */
const LINK = ms('--tune-jump-link', 720);

interface Picture {
  box: HTMLElement;
  img: HTMLImageElement;
  film: HTMLVideoElement | null;
}
const pictures = new Map<string, Picture>();

const prepare = (a: HTMLAnchorElement): Picture => {
  const known = pictures.get(a.href);
  if (known) return known;
  const box = document.createElement('div');
  box.className = 'stage-jump';
  box.setAttribute('aria-hidden', 'true');
  const img = new Image();
  img.alt = '';
  const tall = window.matchMedia('(max-aspect-ratio: 4/5)').matches;
  img.src = (tall && a.dataset.posterMobile) || a.dataset.poster!;
  box.append(img);
  let film: HTMLVideoElement | null = null;
  if (a.dataset.stageFilm) {
    film = document.createElement('video');
    film.muted = film.loop = film.playsInline = true;
    film.dataset.src = a.dataset.stageFilm;
    openFilm(
      film,
      (tall && a.dataset.stageFilmMobile) || a.dataset.stageFilm,
      a.dataset.stageFilm,
      a.dataset.stageFrom,
    );
    film.preload = 'auto';
    const v = film;
    v.addEventListener('timeupdate', () => v.currentTime > 0 && v.classList.add('is-playing'));
    box.append(v);
  }
  const p = { box, img, film };
  pictures.set(a.href, p);
  return p;
};

let leaving = false;
/** Opens the picture of `a` over the page, then its page (or `to`, the same one). */
const jump = (a: HTMLAnchorElement, to: HTMLAnchorElement, takes: number) => {
  leaving = true;
  // The answer to the press: on a slow line the picture takes a moment.
  to.dataset.going = '';
  void warm(to.href)?.catch(() => {});
  const { box, img, film } = prepare(a);
  box.style.clipPath = markClip(innerWidth, innerHeight, 0);
  document.body.append(box);
  if (film) playFilm(film).catch(() => {});
  const go = async () => {
    const running = !!framesOf(film) || film?.classList.contains('is-playing');
    // Several photographs in one picture have no single place on the page.
    const joined = !film && !!a.dataset.posterMobile && img.naturalWidth > img.naturalHeight;
    await handOffPicture(running ? film! : img, running || joined ? -1 : 0);
    void goTo(to.href);
  };
  let t0 = 0;
  const step = (now: number) => {
    t0 ||= now;
    const k = Math.min(1, (now - t0) / takes);
    const t = k * k * (3 - 2 * k);
    box.style.clipPath = markClip(innerWidth, innerHeight, t);
    box.style.setProperty('--t', String(t));
    if (k < 1) requestAnimationFrame(step);
    else {
      box.style.clipPath = '';
      void go();
    }
  };
  // Not into the dark: the picture first, but never a long wait for it.
  Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 700))]).then(() =>
    requestAnimationFrame(step),
  );
};

const listed = [...document.querySelectorAll<HTMLAnchorElement>('[data-stage-go]')];
listed.forEach((a) => {
  const ready = () => {
    if (!reduced.matches && a.pathname !== location.pathname) prepare(a);
  };
  a.addEventListener('pointerenter', ready);
  a.addEventListener('focus', ready);
  a.addEventListener('click', (e) => {
    if (reduced.matches || !plainClick(e)) return;
    e.preventDefault();
    if (leaving) return;
    if (a.pathname === location.pathname) {
      scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    jump(a, a, OPEN);
  });
});

/**
 * Any other link to one of those pages, a button or a word in a sentence, opens
 * its picture the same way: they used to cut from one page to the next
 * (2026-12-26). Not one to a place further down a page, whose picture is not
 * what comes, nor one in the menu, which has its own (worlds.ts).
 */
const sameWay = (e: Event) => {
  const to = (e.target as Element).closest?.<HTMLAnchorElement>(
    '#main-content a[href], footer a[href]',
  );
  if (!to || to.target || to.hash || to.search || to.hasAttribute('data-stage-go')) return null;
  if (to.origin !== location.origin || to.pathname === location.pathname) return null;
  const a = listed.find((l) => l.pathname === to.pathname);
  return a?.dataset.poster ? { a, to } : null;
};
if (listed.length && !document.querySelector('[data-stage]')) {
  document.addEventListener('pointerover', (e) => {
    const found = e.pointerType === 'mouse' && !reduced.matches && sameWay(e);
    if (found) prepare(found.a);
  });
  document.addEventListener(
    'click',
    (e) => {
      if (reduced.matches || e.defaultPrevented || !plainClick(e)) return;
      const found = sameWay(e);
      if (!found) return;
      e.preventDefault();
      if (!leaving) jump(found.a, found.to, LINK);
    },
    // Before the site's own answer to a link (soft-nav.ts).
    true,
  );
}

document.querySelector('body.film-top > nav .mark')?.addEventListener('click', (e) => {
  const film = document.querySelector<HTMLVideoElement>('.roll-hold video');
  if (film && plainClick(e as MouseEvent) && !document.body.classList.contains('past-film'))
    // The page may open the browser's own way, at once.
    void handOffPicture(film, -1, 1, undefined, true);
});

// Back by the browser's own memory of the page. Not its first showing: that
// comes with the last picture, and took away the one just opening under a press
// made before then (2026-12-25).
addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  leaving = false;
  root.querySelectorAll('[data-going]').forEach((a) => a.removeAttribute('data-going'));
  root.querySelectorAll('.stage-jump').forEach((b) => b.remove());
  pictures.clear();
});
