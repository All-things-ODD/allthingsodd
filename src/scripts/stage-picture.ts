/**
 * A page's picture, ready to open over the page one is on: from a press
 * (stage-jump.ts) or under the scroll at a page's end (roll.ts). It listens
 * for nothing by itself: the scripts of several pages share it.
 */
import { openFilm } from './film-file';
import { framesOf } from './film-frames';
import { handOffPicture } from './stage-leave';

export interface Picture {
  box: HTMLElement;
  img: HTMLImageElement;
  film: HTMLVideoElement | null;
}
let pictures = new WeakMap<HTMLAnchorElement, Picture>();
/** The pictures made so far are of a page that is gone. */
export const forget = () => (pictures = new WeakMap());

/** The picture, and the film where there is one, of the page `a` leads to (StageIndex.astro). */
export const prepare = (a: HTMLAnchorElement): Picture => {
  const known = pictures.get(a);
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
  pictures.set(a, p);
  return p;
};

/** The open picture of `a` is handed to its page, and the page comes. */
export async function leaveWith(a: HTMLAnchorElement, to: HTMLAnchorElement) {
  const { img, film } = prepare(a);
  const running = !!framesOf(film) || film?.classList.contains('is-playing');
  // Several photographs in one picture have no single place on the page.
  const joined = !film && !!a.dataset.posterMobile && img.naturalWidth > img.naturalHeight;
  await handOffPicture(running ? film! : img, running || joined ? -1 : 0);
  // Asked for here and not at the top: a page that only rolls does not get the
  // soft change of pages by reading this file.
  const { go } = await import('./soft-nav');
  void go(to.href);
}
