/**
 * concept/scroll-home (2026-12-22, Aki): the homepage told as one night and the
 * morning after. The same five panels, but not at one even pace.
 *
 *   ODDfest        night: it opens out of the dark, slowly
 *   ODDference     somebody stops and asks
 *   School of ODD  the turn: quickest, and the only colour
 *   ODDspace       morning: the mark is full of light before it is a room
 *   Work with ODD  the look turns to you, and then the lights go out again
 */
import { num } from './tuning';

export type Light = readonly [r: number, g: number, b: number];
/**
 * The building blocks (2026-12-24): the ways one scene can give way to the
 * next. A scene names the one it arrives by, here in STORY or as a knob
 * (`--tune-enter-<scene>` in tuning.css: 0 as written here, 1 the first
 * in this list, and so on), so a
 * change of direction is one word and never new code. The stage's shader
 * draws them (stage-gl.ts); a new one is a branch there and a name here.
 * On a phone the stage is still layers, and every scene arrives by the mark.
 */
export const BLOCKS = ['mark', 'wipe', 'dissolve', 'zoom'] as const;
export type Block = (typeof BLOCKS)[number];
interface Beat {
  /** The block this scene arrives by. The mark as a window, if left out. */
  enter?: Block;
  /** How long a push takes to land here, ms (desktop). */
  pace: number;
  /** How fast a released panel lands here, 1/s (phone). */
  spring: number;
  /** What fills the mark before the picture does. */
  light?: Light;
}
const INK: Light = [14, 9, 11];
const PAPER: Light = [226, 223, 222];
const STORY: Record<string, Beat> = {
  oddfest: { pace: 1250, spring: 8.5, light: INK },
  oddference: { pace: 1000, spring: 10 },
  'school-of-odd': { pace: 800, spring: 12.5 },
  oddspace: { pace: 1300, spring: 8, light: PAPER },
  'work-with-odd': { pace: 950, spring: 10.5 },
  // The end: everybody who made it, and what it was all for. Then night again.
  odd: { pace: 1400, spring: 7.5, light: INK, enter: 'dissolve' },
};
export const beat = (id: string): Beat => STORY[id] ?? { pace: 950, spring: 11 };
/** The number of the block a scene arrives by: the knob if it is set, else the story. */
export const enterOf = (id: string) => {
  // 0: as the story says. 1 onwards: that block in the list.
  const k = Math.round(num(`--tune-enter-${id}`, 0));
  return k >= 1 && k <= BLOCKS.length ? k - 1 : BLOCKS.indexOf(beat(id).enter ?? 'mark');
};
/** How much of that light is left when the mark is open by t. */
export const lightAt = (t: number) => {
  const k = Math.min(1, Math.max(0, (t - 0.42) / 0.5));
  return 1 - k * k * (3 - 2 * k);
};
