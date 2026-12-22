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
export type Light = readonly [r: number, g: number, b: number];
interface Beat {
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
  odd: { pace: 1400, spring: 7.5, light: INK },
};
export const beat = (id: string): Beat => STORY[id] ?? { pace: 950, spring: 11 };
/** How much of that light is left when the mark is open by t. */
export const lightAt = (t: number) => {
  const k = Math.min(1, Math.max(0, (t - 0.42) / 0.5));
  return 1 - k * k * (3 - 2 * k);
};
