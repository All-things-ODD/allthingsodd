/**
 * concept/scroll-home (2026-12-26, Aki: nothing has been measured on a real
 * iPhone): `?meter` on any page counts the moments the picture stood still, on
 * the phone it is opened on, and says where they were. A button sends the
 * result wherever the person holding the phone chooses; nothing is sent by
 * itself. It goes on through the visit, on pages that load anew as well, and
 * without `?meter` none of this is loaded.
 *
 * iOS tells a page nothing of its long tasks, so this goes by the gaps between
 * drawn frames. A scroll by finger can glide on while the page is held: the
 * figures say how long the page could not answer, not what the eye saw.
 */
import css from '../styles/tune-panel.css?inline';
import { onPage, scope } from './page-scope';

const KEY = 'odd-meter';
/** A gap this long is seen as a stop, ms. */
const STOP = 80;
/** What happened this long ago is still what a stop belongs to, ms. */
const NEAR = 2500;

interface Stop {
  ms: number;
  page: string;
  when: string;
  where: string;
}
interface Told {
  began: number;
  frames: number;
  late: number;
  watched: number;
  beat: number;
  stops: Stop[];
  loads: string[];
}
const fresh = (): Told => ({
  began: Date.now(),
  frames: 0,
  late: 0,
  watched: 0,
  beat: 0,
  stops: [],
  loads: [],
});
let told = fresh();
try {
  told = { ...told, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') };
} catch {
  /* no storage: it counts this page and those put in place of it */
}
const keep = () => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(told));
    return true;
  } catch {
    return false; // as above
  }
};
// Kept for the visit, so the address need not say it: with `?meter` in it the
// way back here was a whole new page, which is not what is to be measured.
const at = new URL(location.href);
if (keep() && at.searchParams.has('meter')) {
  at.searchParams.delete('meter');
  const put = scope?.address ?? ((_, state, url) => history.replaceState(state, '', url));
  put('replace', history.state, at.href);
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  if (e instanceof HTMLButtonElement) e.type = 'button';
  return e;
};
const panel = el('aside', 'tune');
panel.setAttribute('aria-label', 'Meter');
panel.setAttribute('data-apart', '');
panel.setAttribute('data-shut', '');
const head = el('div', 'tune-head');
const label = () => `Meter ${told.stops.length || ''}`.trim();
const toggle = el('button', '', label());
const body = el('div', 'tune-body');
const list = el('p', 'tune-note');
list.style.whiteSpace = 'pre-line';
body.append(list);
const foot = el('div', 'tune-foot');
const send = el('button', 'tune-go', 'Send result');
const again = el('button', '', 'Start over');
foot.append(send, again);
head.append(el('strong', 'tune-title', 'Meter'), toggle);
panel.append(head, body, foot);

/** The graphics chip as the browser names it (Safari says only "Apple GPU"). */
const chip = () => {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'none';
  const name = String(gl.getParameter(gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
};
const said = () => {
  const worst = [...told.stops].sort((a, b) => b.ms - a.ms);
  const minutes = Math.round((Date.now() - told.began) / 6000) / 10;
  let slide = false;
  try {
    slide = !!sessionStorage.getItem('odd-slide');
  } catch {
    /* no storage */
  }
  return [
    `ODD meter, ${minutes} min`,
    `Usual frame: ${told.beat} ms${told.beat > 25 ? ' (Low Power Mode?)' : ''}`,
    `Late frames: ${told.late} of ${told.frames}`,
    `Stops over ${STOP} ms: ${told.stops.length}`,
    ...worst
      .slice(0, 15)
      .map((s) => `${s.ms} ms, ${s.page}, ${s.when}${s.where && `, ${s.where}`}`),
    '',
    'Loads (first picture):',
    ...told.loads.slice(-8),
    '',
    `Screen ${innerWidth} x ${innerHeight} at ${devicePixelRatio}, graphics: ${chip()}`,
    `Simpler scene changes: ${slide ? 'yes' : 'no'}`,
    navigator.userAgent,
  ].join('\n');
};
toggle.addEventListener('click', () => {
  const shut = panel.toggleAttribute('data-shut');
  if (!shut) list.textContent = said();
  toggle.textContent = shut ? label() : 'Close';
  resume();
});
send.addEventListener('click', () => {
  const text = said();
  const copied = () =>
    navigator.clipboard.writeText(text).then(
      () => (send.textContent = 'Copied'),
      () => window.prompt('Copy the result', text),
    );
  if (navigator.share)
    // Closed without choosing anyone: nothing more happens.
    navigator.share({ text }).catch((e: Error) => {
      if (e.name !== 'AbortError') void copied();
    });
  else void copied();
});
again.addEventListener('click', () => {
  const { beat } = told;
  told = { ...fresh(), beat };
  list.textContent = said();
  keep();
});

let last = 0;
let page = '';
let entered = 0;
let how = 'loading';
let scrolled = -NEAR;
let pressed = -NEAR;
const gaps: number[] = [];
/** The next gap is not the page's doing: it was away, or the panel was used. */
const resume = () => (last = 0);

const step = (now: number) => {
  requestAnimationFrame(step);
  if (document.hidden) return resume();
  const gap = now - last;
  if (last && gap > 0) {
    told.frames++;
    told.watched += gap;
    gaps.push(gap);
    // The usual frame: 17 ms on an iPhone, 8 on a Pro, 33 in Low Power Mode.
    if (gaps.length === 120) {
      told.beat = Math.round(gaps.sort((a, b) => a - b)[60]);
      gaps.length = 0;
      keep();
    }
    if (gap > Math.max(2 * (told.beat || 17), 25)) told.late++;
    if (gap > STOP) {
      const s = now - entered < NEAR ? how : now - scrolled < 300 ? 'scrolling' : '';
      const spot = document
        .elementFromPoint(innerWidth / 2, innerHeight / 2)
        ?.closest('[id], section[class]');
      told.stops.push({
        ms: Math.round(gap),
        page,
        when: s || (now - pressed < 1000 ? 'after a press' : 'standing still'),
        where: spot ? spot.id || spot.classList[0] : '',
      });
      if (panel.hasAttribute('data-shut')) toggle.textContent = label();
      keep();
    }
  }
  last = now;
};

try {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  let first = true;
  // Taken down with every page and set up again on the next (page-scope.js):
  // `last` stays, so the change itself is measured as well.
  onPage('phone-meter', () => {
    document.body.append(panel);
    page = location.pathname;
    entered = first ? 0 : performance.now();
    how = first ? 'loading' : 'changing page';
    addEventListener('scroll', () => (scrolled = performance.now()), { passive: true });
    addEventListener('pointerdown', () => (pressed = performance.now()), { passive: true });
    document.addEventListener('visibilitychange', resume);
    addEventListener('pagehide', keep);
    if (first)
      setTimeout(() => {
        const [shown] = performance.getEntriesByName('first-contentful-paint');
        told.loads.push(`${page}: ${shown ? `${Math.round(shown.startTime)} ms` : 'not told'}`);
        keep();
      }, 3000);
    first = false;
    requestAnimationFrame(step);
  });
} catch {
  /* a browser without sheets made in script: no meter */
}
