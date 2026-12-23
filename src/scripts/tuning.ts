/**
 * The knobs, read from script (concept/scroll-home, 2026-12-23).
 *
 * src/styles/tuning.css holds every time, pace and strength that shapes how
 * the hero, the scenes, the menu and the changes between pages feel. The
 * styles use them as var(); a script asks here. Each call names the value it
 * falls back on, which is the one in the file: a stylesheet that has not
 * arrived must not leave a time at nothing.
 */
const style = getComputedStyle(document.documentElement);

/** A time in ms: written `380ms` or `0.38s` in the styles. */
export const ms = (name: string, or: number) => {
  const v = style.getPropertyValue(name).trim();
  const n = parseFloat(v);
  if (!v || Number.isNaN(n)) return or;
  return v.endsWith('ms') ? n : v.endsWith('s') ? n * 1000 : n;
};

/** A plain number: a pace, a share, a strength. */
export const num = (name: string, or: number) => {
  const n = parseFloat(style.getPropertyValue(name));
  return Number.isNaN(n) ? or : n;
};
