/**
 * The homepage stage's one script tag (2026-12-25): a phone gets the stage for
 * a finger and a laptop the one for a mouse, not both. Which one it will be is
 * named in the page's head as well (scripts/module-preload.mjs), so the
 * browser fetches it side by side with this and not a round trip later.
 */
import { TOUCH } from './screen';
import { untilDates } from './until';

untilDates();

const stage = document.querySelector<HTMLElement>('[data-stage]');
if (stage) {
  // Not when the homepage has been left meanwhile (soft-nav.ts): it then took
  // the arrow keys of the page after it.
  if (TOUCH) void import('./stage-touch').then((m) => stage.isConnected && m.touchStage(stage));
  else void import('./scroll-stage').then((m) => stage.isConnected && m.wheelStage(stage));
}
