/**
 * The ODD mark is rubber (2026-12-26): it draws out along the way the page is
 * going, by how fast it goes, and springs back past itself once when the hand
 * lets go. As much narrower as it is taller, so its size stays the same, and
 * never more than --tune-extras-mark, so it is always the mark. At rest it has
 * no transform at all: the proportions are the logo's own.
 *
 * The homepage's hero feeds it by hand (stage-cover.ts), since nothing scrolls
 * there; on the pages it is the bar's mark, fed by the scroll.
 */
import { loop, spare } from './spare';
import { TOUCH } from './screen';
import { num } from './tuning';

const MUCH = num('--tune-extras-mark', 0.12);
/** The speed, in px a ms, at which it is well drawn out: that of a swipe. At the
 *  pace somebody reads at it all but stands still. */
const FAST = 0.95;
const PULL = 420;
const DRAG = 12;
/** Less than this is at rest. */
const REST = 0.003;
/** At a reading pace no frame is asked for at all. */
const SLOW = 3; // px between two scroll events

export interface Rubber {
  /** The hand, the wheel or the page went this many px. */
  push: (px: number) => void;
  stop: () => void;
}
/**
 * `put` draws a mark this much wider and taller; 1 and 1 is the logo. A step
 * smaller than `seen` is not drawn: on a small mark it is a part of a px.
 */
export function rubber(put: (wide: number, tall: number) => void, seen = REST): Rubber {
  let gone = 0; // px since the last frame
  let fast = 0; // px a ms, evened out: a wheel comes in notches
  let by = 0;
  let speed = 0;
  let drawn = 0;
  const { wake, stop } = loop(
    (dt) => {
      fast += (gone / (dt * 1000) - fast) * (1 - Math.exp(-dt * 24));
      gone = 0;
      const want = MUCH * (1 - Math.exp(-((fast / FAST) ** 2)));
      speed += ((want - by) * PULL - speed * DRAG) * dt;
      by = Math.max(-MUCH, Math.min(MUCH, by + speed * dt));
      if (Math.abs(by - drawn) > seen) put(1 / (1 + by), 1 + (drawn = by));
      return want > REST || Math.abs(by) > REST || Math.abs(speed) > 0.05;
    },
    () => {
      gone = fast = by = speed = drawn = 0;
      put(1, 1);
    },
  );
  return {
    push(px) {
      if (!MUCH || !px) return;
      gone += Math.abs(px);
      if (Math.abs(px) > SLOW) wake();
    },
    stop,
  };
}

/**
 * The bar's mark goes with the page, under a finger as in the hero. Measured on a slowed machine
 * and left out (2026-12-26): the larger mark in a page's hero, two ms a frame
 * more where a film and a fade are drawn already, and a mouse wheel, whose
 * notches draw the mark out by a fiftieth, which nobody sees.
 */
export function markStretch() {
  if (!MUCH || !TOUCH || !spare()) return;
  const mark = document.querySelector<SVGSVGElement>('body > nav .mark svg');
  if (!mark) return;
  let at = scrollY;
  const { push } = rubber((wide, tall) => {
    // Its layer is made at the first movement and kept: it is a thumbnail, and
    // making it anew each time paints the whole bar twice.
    mark.style.willChange = 'transform';
    mark.style.transform = tall === 1 ? '' : `scale(${wide.toFixed(4)}, ${tall.toFixed(4)})`;
  }, 0.008);
  addEventListener(
    'scroll',
    () => {
      const by = scrollY - at;
      at = scrollY;
      // A jump to another place on the page is not a movement.
      if (Math.abs(by) < innerHeight * 0.8) push(by);
    },
    { passive: true },
  );
}
