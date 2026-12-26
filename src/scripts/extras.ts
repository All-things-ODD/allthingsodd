/**
 * The small movements that are nobody's reason to visit (2026-12-26): nothing
 * here is needed to read or use a page. They are fetched once the page has
 * loaded and settled (Layout.astro), stand still with Reduce Motion, and are
 * the first thing to go on a phone that falls behind. `--tune-extras`: 0 turns
 * all of them off, 2 keeps them on whatever the frames say.
 */
import { figuresDrop } from './figures-drop';
import { markStretch } from './mark-stretch';
import { spare } from './spare';

/** For the page that is on screen now: called again for each one put in its place. */
export function extras() {
  // School of ODD is a world of its own, with its own movements.
  if (!spare() || location.pathname.startsWith('/school-of-odd')) return;
  markStretch();
  figuresDrop();
}
