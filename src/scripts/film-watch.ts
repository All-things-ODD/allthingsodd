/**
 * concept/scroll-home (2026-12-22, Aki: "Mobiilissa videot jää jumiin"): a film
 * can say that it is playing while its picture stands still, on a phone above
 * all, and then nothing pauses, fails or fires an event. So whoever runs a film
 * asks here once a second, for as long as it should be moving. Gentlest first:
 * play again, a small step forward, and in the end the file anew from the same
 * place. A film that is only waiting for the network gets longer.
 */
import { drawFilm } from './film-frames';

const watched = new WeakMap<HTMLVideoElement, { at: number; still: number }>();
const renewed = new WeakSet<HTMLVideoElement>();

export function keepMoving(film: HTMLVideoElement) {
  const was = watched.get(film);
  const at = film.currentTime;
  if (!was || film.paused || at !== was.at) {
    // A film with an error never plays again by itself, paused or not.
    if (film.error && film.src) return renew(film, at);
    watched.set(film, { at, still: 0 });
    return;
  }
  was.still++;
  const waiting = film.readyState < 3;
  if (was.still >= (waiting ? 10 : 6)) renew(film, at);
  else if (waiting) return;
  else if (was.still === 2) {
    film.pause();
    film.play().catch(() => {});
  } else if (was.still === 4) film.currentTime = at + 0.05;
}

function renew(film: HTMLVideoElement, at: number) {
  // Ten seconds' grace before it is looked at again.
  watched.set(film, { at: -1, still: -10 });
  // Not even that helped the last time: it is drawn instead.
  if (renewed.has(film)) {
    film.pause();
    drawFilm(film);
    return;
  }
  renewed.add(film);
  film.addEventListener('loadedmetadata', () => (film.currentTime = at % (film.duration || 1)), {
    once: true,
  });
  film.load();
  film.play().catch(() => {});
}
