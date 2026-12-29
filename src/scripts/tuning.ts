/**
 * The knobs, read from script (concept/scroll-home, 2026-12-23).
 *
 * src/styles/tuning.css holds every time, pace and strength that shapes how
 * the hero, the scenes, the menu and the changes between pages feel. The
 * styles use them as var(); a script asks here. Each call names the value in
 * the file, and that is what it gets, unless a link or the panel gave another.
 * The page's own styles are not asked: to answer, the browser works out every
 * element that waits to be worked out, there and then, which was 30 ms of a
 * phone's start and of every press (2026-12-26). That the two are the same is
 * seen to by scripts/tuning.test.mjs.
 */
import { onPage } from './page-scope';

/**
 * A link can carry values of its own, for trying them out without touching the
 * file: `?tune=hero-pace:1.6,shade-stage:0.7,leave:500ms`. The panel
 * (tune-panel.ts, opened by `?tune`) writes such a link. Nothing is stored.
 * Read here, before anything asks for a value, so the styles and the scripts
 * get the same ones.
 */
const NAME = /^[a-z][a-z-]{1,40}$/;
const VALUE = /^\d{1,6}(\.\d{1,3})?(ms|s)?$/;
const asked = new URLSearchParams(location.search);
const given = new Map<string, string>();
/** What stands over the file's values now: the link's, then the panel's. */
let over: ReadonlyMap<string, string> = given;
for (const pair of (asked.get('tune') ?? '').split(',')) {
  const [k, v] = pair.split(':');
  if (k && v && NAME.test(k) && VALUE.test(v)) given.set(k, v);
}

/** The values the link gave, by knob name without `--tune-`. */
export const tuned = (): ReadonlyMap<string, string> => given;

/** This address with these values in it, and the panel. */
export function tunedLink(values: ReadonlyMap<string, string>) {
  const url = new URL(location.href);
  url.searchParams.delete('tune');
  const rest = url.searchParams.toString();
  // Written by hand: a colon and a comma read better than their escapes.
  const list = [...values].map(([k, v]) => `${k}:${v}`).join(',');
  return `${url.pathname}?${rest ? `${rest}&` : ''}tune${list ? `=${list}` : ''}${url.hash}`;
}

/**
 * Puts values over the file's, for the styles. A sheet of the document's own
 * and not an attribute on <html>: soft-nav.ts clears those when it puts the
 * next page in place of this one. One sheet however often this runs.
 */
export function tune(values: ReadonlyMap<string, string>) {
  over = values;
  const doc = document as Document & { oddTune?: CSSStyleSheet };
  try {
    if (!doc.oddTune) {
      doc.oddTune = new CSSStyleSheet();
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, doc.oddTune];
    }
    const list = [...values].filter(([k, v]) => NAME.test(k) && VALUE.test(v));
    doc.oddTune.replaceSync(`:root{${list.map(([k, v]) => `--tune-${k}:${v}`).join(';')}}`);
  } catch {
    /* a browser without sheets made in script: the file's values stand */
  }
}
if (given.size) tune(given);
// A page put in place of this one gets its address without the values (soft-nav.ts).
if (asked.has('tune'))
  onPage('tune', () => {
    if (!new URLSearchParams(location.search).has('tune'))
      history.replaceState(history.state, '', tunedLink(given));
  });

const value = (name: string) => over.get(name.slice('--tune-'.length))?.trim() ?? '';

/** A time in ms: written `380ms` or `0.38s`. */
export const ms = (name: string, or: number) => {
  const v = value(name);
  const n = parseFloat(v);
  if (Number.isNaN(n)) return or;
  return v.endsWith('ms') ? n : v.endsWith('s') ? n * 1000 : n;
};

/** A plain number: a pace, a share, a strength. */
export const num = (name: string, or: number) => {
  const n = parseFloat(value(name));
  return Number.isNaN(n) ? or : n;
};
