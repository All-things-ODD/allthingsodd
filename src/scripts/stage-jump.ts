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
document.querySelectorAll<HTMLAnchorElement>('[data-stage-go]').forEach((a) => {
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
    leaving = true;
    // The answer to the press: on a slow line the picture takes a moment.
    a.dataset.going = '';
    void warm(a.href)?.catch(() => {});
    const { box, img, film } = prepare(a);
    box.style.clipPath = markClip(innerWidth, innerHeight, 0);
    document.body.append(box);
    if (film) playFilm(film).catch(() => {});
    const go = async () => {
      const running = !!framesOf(film) || film?.classList.contains('is-playing');
      // Several photographs in one picture have no single place on the page.
      const joined = !film && !!a.dataset.posterMobile && img.naturalWidth > img.naturalHeight;
      await handOffPicture(running ? film! : img, running || joined ? -1 : 0);
      void goTo(a.href);
    };
    let t0 = 0;
    const step = (now: number) => {
      t0 ||= now;
      const k = Math.min(1, (now - t0) / OPEN);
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
  });
});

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
