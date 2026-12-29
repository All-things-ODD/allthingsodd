/**
 * Where the sun stands over Helsinki, and what light that makes. The hero's
 * mark is lit by it (hero-mark.ts): at three on a December afternoon it takes
 * the last low gold, at midnight it is silver with ODD's red going round it,
 * and in June it hardly gets dark at all. Nothing is fetched for it: it is
 * reckoned from the clock (the Astronomical Almanac's short formula, good to a
 * fraction of a degree).
 */
const LATITUDE = 60.17;
const LONGITUDE = 24.94;
const DAY = 86_400_000;
const rad = Math.PI / 180;

/** Degrees above the horizon, and round it from north by east. */
export function sunOver(time: number, latitude = LATITUDE, longitude = LONGITUDE) {
  const d = time / DAY - 10957.5; // days from noon on 1 January 2000
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const right = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const turn = (280.46061837 + 360.98564736629 * d + longitude) * rad - right;
  const la = latitude * rad;
  const high = Math.asin(
    Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(turn),
  );
  const way = Math.atan2(
    -Math.sin(turn),
    Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(turn),
  );
  return { high: high / rad, way: (way / rad + 360) % 360 };
}

export interface Daylight {
  /** The sky overhead, and the light along the horizon on the sun's side: red, green, blue, 0 to 255. */
  sky: Colour;
  low: Colour;
  /** How much light the sky gives, 1 at noon in summer. */
  much: number;
  /** How strong ODD's red goes round the mark: most in the dark. */
  red: number;
}
type Colour = [number, number, number];

// By the sun's height. The day is what the mark was lit with before.
const LIGHTS: (Daylight & { at: number })[] = [
  { at: -14, sky: [150, 178, 232], low: [120, 146, 214], much: 0.62, red: 1.7 },
  { at: -6, sky: [128, 158, 236], low: [214, 128, 150], much: 0.7, red: 1.5 },
  { at: -1, sky: [168, 178, 232], low: [255, 146, 92], much: 0.82, red: 1.2 },
  { at: 6, sky: [226, 226, 240], low: [255, 190, 116], much: 0.94, red: 1 },
  { at: 22, sky: [255, 255, 255], low: [255, 250, 240], much: 1, red: 1 },
];

export function daylight(high: number): Daylight {
  let i = LIGHTS.findIndex((l) => l.at > high);
  if (i < 0) i = LIGHTS.length;
  const a = LIGHTS[Math.max(0, i - 1)]!;
  const b = LIGHTS[Math.min(LIGHTS.length - 1, i)]!;
  const k = a === b ? 0 : (high - a.at) / (b.at - a.at);
  const mix = (x: number, y: number) => x + (y - x) * k;
  const blend = (x: Colour, y: Colour) => x.map((v, c) => Math.round(mix(v, y[c]!))) as Colour;
  return {
    sky: blend(a.sky, b.sky),
    low: blend(a.low, b.low),
    much: mix(a.much, b.much),
    red: mix(a.red, b.red),
  };
}

/** Now, or today at `hour` by Helsinki's clock (to look at another hour). */
export function helsinki(hour = -1, now = Date.now()) {
  if (hour < 0) return now;
  const [h = 0, m = 0] = new Date(now)
    .toLocaleTimeString('en-GB', {
      timeZone: 'Europe/Helsinki',
      hour: '2-digit',
      minute: '2-digit',
    })
    .split(':')
    .map(Number);
  return now + (hour - h - m / 60) * 3_600_000;
}
