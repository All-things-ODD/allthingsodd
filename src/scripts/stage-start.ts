/**
 * The homepage stage's one script tag (2026-12-25): a phone gets the stage for
 * a finger and a laptop the one for a mouse, not both. Which one it will be is
 * named in the page's head as well (scripts/module-preload.mjs), so the
 * browser fetches it side by side with this and not a round trip later.
 */
import { TOUCH } from './screen';

const stage = document.querySelector<HTMLElement>('[data-stage]');
if (stage) {
  if (TOUCH) void import('./stage-touch').then((m) => m.touchStage(stage));
  else void import('./scroll-stage').then((m) => m.wheelStage(stage));
}
