/**
 * concept/scroll-home (2026-12-22): from the homepage into a page, on to the
 * next one and back, without loading a new document. The next page is fetched
 * while you are still looking at this one, its <body> takes this one's place,
 * and a film that is on both of them is the same <video> element, moved: it is
 * never opened again, so it never stops.
 *
 * public/page-scope.js takes down what the old page's scripts left on the
 * window; the new page's own scripts are run afresh.
 *
 * Everything is still a page of its own with an address of its own. If
 * anything here is missing or fails, the browser simply goes there.
 */
import { trackPageView } from './analytics';
import { hasConsent, ROOM } from './consent';
import { dropFrames, framesOf } from './film-frames';
import { lineIsBack } from './line-down';
import { scope } from './page-scope';
import { nameArrives, nameLeft } from './stage-leave';
import { ms } from './tuning';

// The words come in on a page after its name has risen to its place (tuning.css).
const ARRIVE = ms('--tune-arrive', 450);
const ARRIVE_WAIT = ms('--tune-arrive-wait', 350);
const ASIDE = ms('--tune-aside', 180);
// The parts of a page that are there from the start: its hero and what follows it.
const FIRST = 2;
/** Parts with more in them than this come in as the parts they are made of. */
const PIECE = 150;
const SCHOOL = '/school-of-odd/';
const PAGES = [
  '/',
  '/oddfest/',
  '/oddference/',
  SCHOOL,
  '/oddspace/',
  '/work-with-odd/',
  '/about/',
  '/oddfest-2026/',
  '/pictures/',
];
const slash = (p: string) => (p.endsWith('/') ? p : `${p}/`);

type Sheet = HTMLLinkElement | HTMLStyleElement;
interface Page {
  doc: Document;
  sheets: Sheet[];
  /** A copy to put in, made before it is asked for. */
  copy?: Document;
}
const fetched = new Map<string, Promise<Page>>();
const scrolls = new Map<number, number>();
/** Which of a page's pinned words roll.ts found too tall to pin, by the same place. */
const talls = new Map<number, number[]>();
const pins = (body = document.body) => [...body.querySelectorAll('[data-roll="pinned"]')];
/** Where this page is left. */
const leave = () => {
  scrolls.set(place, scrollY);
  talls.set(
    place,
    [...pins().entries()].flatMap(([n, el]) => (el.matches('.is-tall') ? n : [])),
  );
};
/** Where each page of the visit was opened from, as document.referrer has it. */
const from = new Map<number, string>();
let here = location.pathname;
let place = 0;
let runs = 0;
/**
 * A module address runs once per document, so a page's scripts get a new one
 * each time the page is put in: the page's number and which time this is.
 * After a `#`, which makes it another module but the same file: after a `?`
 * the browser fetched again what it had (20 kB from the homepage to a page).
 */
const turns = new Map<string, number>();
const turn = (key: string) => `#${PAGES.indexOf(key)}.${(turns.get(key) ?? 0) + 1}`;
let busy = false;
/** Where the change under way leads, and whether another page was pressed since. */
let bound = '';
let overtaken = false;
/** The change under way, if there is one, is done. */
let settled = Promise.resolve();
/** The page asked for has not come yet: lets go of the wait for it. */
let giveUp: (() => void) | null = null;
/**
 * This page's own scripts have run. Left before that, they ran on the page
 * after it, a second time over its own: back at once on a slow line, and the
 * newsletter was signed up for twice in one press (2026-12-26). A script that
 * has set off cannot be called back, so the change waits for it.
 */
let started: Promise<unknown> = new Promise((ran) =>
  document.addEventListener('DOMContentLoaded', ran, { once: true }),
);
/** On the way to the next page: scripts not sent for yet stay unsent. */
let leaving = false;

/** Something is typed or chosen in a form on this page. A new page then opens
 *  the browser's own way, which has the answers waiting on the way back; taken
 *  out of the document, the form came back empty (2026-12-25). */
const typed = () =>
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].some(
    (f) =>
      !!f.form &&
      f.type !== 'hidden' &&
      (/^(checkbox|radio)$/.test(f.type)
        ? (f as HTMLInputElement).checked !== (f as HTMLInputElement).defaultChecked
        : f.value !== f.defaultValue),
  );

/** Consent has been taken back, or is being asked for again, with the tag it was
 *  for already running. It cannot be stopped, so the next page is a new
 *  document, which starts without it. */
const withdrawn = () =>
  (!!window.gtag && !hasConsent('statistics')) || (!!window.fbq && !hasConsent('marketing'));

const can = (url: URL) =>
  !!scope &&
  url.origin === location.origin &&
  !url.search &&
  PAGES.includes(slash(url.pathname)) &&
  PAGES.includes(slash(here)) &&
  slash(url.pathname) !== slash(here) &&
  // Each change runs a page's modules anew and the browser keeps their code (0.1
  // MB; not the page, see scripts/release-pages.mjs), so a long visit gets a
  // clean document now and then.
  runs < 12 &&
  // A loaded Turnstile has listeners of its own that must not be taken down.
  !('turnstile' in window) &&
  !withdrawn() &&
  !typed();

const SHEETS = 'head link[rel="stylesheet"], head style';
const known = (like: Element) =>
  [...document.querySelectorAll<Sheet>(SHEETS)].find((l) =>
    like.tagName === 'STYLE'
      ? l.tagName === 'STYLE' &&
        // A sheet that was a file says which (scripts/inline-styles.mjs).
        (like.hasAttribute('data-from')
          ? l.getAttribute('data-from') === like.getAttribute('data-from')
          : l.textContent === like.textContent)
      : l.getAttribute('href') === like.getAttribute('href'),
  );

/**
 * The page's scripts, fetched under the address they will run from (revive):
 * they start at the change and not a round trip after it, when the homepage
 * stood for a second without its script and a page's name came in late.
 */
const ahead = (key: string, { doc }: Page) => {
  const there = new Set(
    [...document.head.querySelectorAll('link')].map((l) => l.getAttribute('href')),
  );
  doc.querySelectorAll<HTMLScriptElement>('script[src]').forEach((s) => {
    const src = s.getAttribute('src')!;
    const module = s.getAttribute('type') === 'module';
    const href = module && s.closest('body') ? src + turn(key) : src;
    if (there.has(href)) return;
    const link = document.createElement('link');
    link.rel = module ? 'modulepreload' : 'preload';
    if (!module) link.as = 'script';
    link.href = href;
    document.head.append(link);
  });
  // And what they import, as the page's own head names it (module-preload.mjs).
  doc.head.querySelectorAll('link[rel="modulepreload"]').forEach((l) => {
    if (!there.has(l.getAttribute('href'))) document.head.append(document.importNode(l));
  });
};

/** Pressed, and what moves first waits for the page: no pauses then. */
let hurry = false;
/** How long this change of page has stood waiting between its pieces, ms. */
let stood = 0;
let lately = 0;
// Where one drawing takes half a second (3D without a graphics card), every
// pause lets one in, and twenty of them were ten seconds (2026-12-26).
const STOOD = 200;
/** Lets the browser draw, and hear a press, between two pieces of work. Not by a
 *  timer: those stop with the page, and one page fetched while another was put
 *  in then never came. */
const pause = async () => {
  const from = performance.now();
  // A second without any: another change.
  if (from - lately > 1000) stood = 0;
  lately = from;
  if (stood > STOOD) return;
  await new Promise((next) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => (port1.close(), next(0));
    port2.postMessage(0);
  });
  lately = performance.now();
  stood += lately - from;
};
const breath = () => (hurry ? null : pause());

const asked = new Map<string, Promise<string>>();
/** Asks for a page's text and leaves it at that. */
const ask = (key: string) => {
  let text = asked.get(key);
  if (!text) {
    text = fetch(key, { credentials: 'same-origin' }).then((res) => {
      if (!res.ok) throw new Error(`${key} ${res.status}`);
      return res.text();
    });
    asked.set(key, text);
    text.catch(() => asked.delete(key));
  }
  return text;
};

/**
 * A page's text to a document, a piece at a time: in one go a phone stood still
 * for it for 60 ms, as often as not just as it was pressed (2026-12-26). Like
 * DOMParser's, the document runs no scripts and fetches nothing.
 */
const CHUNK = 24_000;
const parse = async (html: string) => {
  const doc = document.implementation.createHTMLDocument('');
  doc.open();
  for (let at = 0; at < html.length;) {
    // After a tag, so that no letter is cut in two.
    const end = html.indexOf('>', at + CHUNK) + 1 || html.length;
    doc.write(html.slice(at, end));
    at = end;
    await breath();
  }
  doc.close();
  return doc;
};

/** Fetches a page and its styles and scripts, once. Costs nothing on screen. */
export function warm(href: string): Promise<Page> | null {
  const url = new URL(href, location.href);
  if (!can(url)) return null;
  const key = slash(url.pathname);
  let page = fetched.get(key);
  if (page) {
    // Opened once already: its scripts have a new address since.
    page
      .then((p) => {
        ahead(key, p);
        p.copy ??= p.doc.cloneNode(true) as Document;
      })
      .catch(() => {});
    return page;
  }
  page = (async () => {
    const html = await ask(key);
    asked.delete(key);
    await breath();
    const doc = await parse(html);
    // Parsed without scripts, what a page has for a browser without them is
    // real here: its styles hid Menu, its pictures would all be fetched.
    doc.querySelectorAll('noscript').forEach((n) => n.remove());
    await breath();
    // In the page's own order. New ones are loaded now but not in use yet.
    const loaded: Promise<unknown>[] = [];
    const sheets = [...doc.querySelectorAll<Sheet>(SHEETS)].map((like) => {
      let el = known(like);
      if (!el) {
        el = document.createElement(like.tagName) as Sheet;
        for (const { name, value } of like.attributes) el.setAttribute(name, value);
        el.media = 'not all';
        // A stylesheet that applies to nothing yet is the last thing a browser
        // fetches. On a slow line it stood behind every picture the stage was
        // still loading, the press waited its whole four seconds for it and
        // the page then opened the long way (measured at 1.5 Mbit/s, 2026-12-24).
        el.setAttribute('fetchpriority', 'high');
        el.textContent = like.textContent;
        document.head.append(el);
      }
      // Not to be copied along with the page, and never read again.
      if (like.hasAttribute('data-from')) like.textContent = '';
      const made = el;
      if (made.tagName === 'LINK' && !made.sheet)
        loaded.push(
          new Promise((resolve, reject) => {
            made.addEventListener('load', resolve);
            made.addEventListener('error', reject);
          }),
        );
      return made;
    });
    ahead(key, { doc, sheets });
    await breath();
    const copy = doc.cloneNode(true) as Document;
    await Promise.all(loaded);
    return { doc, sheets, copy };
  })();
  fetched.set(key, page);
  page.catch(() => fetched.delete(key));
  return page;
}

/** A parsed script does not run; a new one with the same content does. */
const revive = (old: HTMLScriptElement, fresh = '') => {
  const s = document.createElement('script');
  for (const { name, value } of old.attributes) s.setAttribute(name, value);
  if (old.src && fresh) s.src = old.getAttribute('src') + fresh;
  s.async = false;
  s.textContent = old.textContent;
  return s;
};
const runnable = (s: HTMLScriptElement) => !s.type || s.type === 'module';

/**
 * What lies below the first screen comes in piece by piece once the page has
 * been drawn: worked out together with it, it held the change back for longer
 * than all the rest. Returns what waits.
 */
const parts = (el?: Element | null) =>
  [...(el?.children ?? [])].filter((e) => !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(e.tagName));
/** What a big part is made of, where it is only a frame round other parts. */
const split = (el: Element): Element[] => {
  const own = parts(el);
  const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue?.trim());
  return own.length < 2 || words || el.getElementsByTagName('*').length < PIECE
    ? [el]
    : own.flatMap(split);
};
const later = (body: HTMLElement) => {
  const main = body.querySelector('#main-content');
  let list = parts(main);
  // School of ODD's film comes after its bar and its canvas: left to wait, it
  // was gone for a frame and the screen was black (2026-12-25).
  const top = () => list.findIndex((el) => el.matches(':has(h1, video)'));
  // One frame round the whole page: what is in it, then. ODDference has a bar
  // beside its frame, and all of the page came in at once (2026-12-26).
  for (let at = top(); at >= 0; at = top()) {
    const own = parts(list[at]);
    if (list.length > 1 && (own.length < 2 || list[at].matches('.roll-film, [class*="hero"]')))
      break;
    if (!own.length || list[at].matches('h1, video')) break;
    list = [...list.slice(0, at), ...own, ...list.slice(at + 1)];
  }
  const waits = list.slice(Math.max(FIRST, top() + 1)).flatMap(split);
  // The words under the picture, and what follows the page's own part: the list
  // of pages and the footer. Asked for as "the first footer", ODDfest's was the
  // one in its form, and its real one was worked out with the first screen.
  waits.push(...body.querySelectorAll('.roll-film > .roll-hold ~ *'));
  for (let el = main?.nextElementSibling; el; el = el.nextElementSibling)
    if (el.matches('footer, .stage-index-list')) waits.push(el);
  return [...new Set(waits)];
};
/** What a page has ready but not on screen: worked out along with the page, it
 *  was a third of the work of opening one. */
const unseen = (body: HTMLElement, url: URL) => {
  const out = [...body.querySelectorAll('#menuOverlay, #newsletterPopup, dialog:not([open])')];
  // The homepage's scenes, but for the one it opens on.
  const stage = body.querySelector<HTMLElement>('[data-stage]');
  if (stage) {
    const at = Math.max(0, (stage.dataset.ids ?? '').split(' ').indexOf(url.hash.slice(1)));
    for (const row of ['[data-cap]', '[data-layer]'])
      out.push(...[...stage.querySelectorAll(row)].filter((_, i) => i !== at));
  }
  return out;
};
/** As much at a time as fits in half a frame, then the browser may draw. */
const SLICE = 8;
const whole = async (waits: Element[]) => {
  let from = performance.now();
  for (const el of waits) {
    el.removeAttribute('data-later');
    // Worked out here, so that two of them never add up to one long stop.
    void (el as HTMLElement).offsetHeight;
    if (performance.now() - from < SLICE) continue;
    await new Promise((next) => setTimeout(next));
    from = performance.now();
  }
};

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Data Saver: nothing is fetched before it is asked for. */
const lean =
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** The name standing on the picture: a page's hero's, or the homepage panel's. */
const nameOn = (body: HTMLElement) =>
  body.classList.contains('past-film')
    ? null
    : ([...body.querySelectorAll<HTMLElement>('[data-stage-logo]')].find((n) => {
        const r = n.getBoundingClientRect();
        return (
          r.height > 0 &&
          r.bottom > 0 &&
          r.top < innerHeight &&
          getComputedStyle(n).visibility !== 'hidden'
        );
      }) ?? null);

/** A film's box on screen, when it is the picture there and not a small one. */
const boxOf = (film: Element) => {
  const r = film.getBoundingClientRect();
  return r.width > innerWidth * 0.9 && r.height > innerHeight * 0.5 && r.bottom > 0 ? r : null;
};

/**
 * What stands round the name on a page's first screen, or on the homepage's.
 * `home`: the homepage is at the other end, which has no way back in its bar;
 * from page to page that stays where it is.
 */
const ROUND =
  ':is(.oddfest-hero-overlay, .space-hero-overlay, .hero-centered-head) > *, .roll-hold [data-video-toggle], .sod-bar, .sod-art, .sod-hero-in, [data-cap]:not([inert], [data-later]) > *, .stage-index, .stage-count, .stage-sound';
const WAY_BACK = '.film-top > nav :is(.mark, .nav-back)';
const round = (body: HTMLElement, home: boolean) =>
  [...body.querySelectorAll<HTMLElement>(home ? `${ROUND}, ${WAY_BACK}` : ROUND)].filter(
    (el) => !el.matches('[data-stage-logo]') && !el.querySelector('[data-stage-logo]'),
  );

/**
 * The name goes along, and often the film: what stands round them steps aside
 * first, as it does on the homepage on the way here. On the way back it was
 * gone in one frame, or lay across the next page's words while the two faded
 * (2026-12-25). It also answers the press at once.
 */
const aside = async (to: URL) => {
  if (!nameOn(document.body) || answered()) return;
  fade(round(document.body, slash(to.pathname) === '/'), 0);
  await new Promise((done) => setTimeout(done, ASIDE));
};
/** The menu, the homepage's scene and the index have an answer of their own. */
const answered = () =>
  document.body.classList.contains('menu-open') ||
  document.documentElement.classList.contains('is-leaving') ||
  !!document.body.querySelector(':scope > .stage-jump');
const fade = (els: Element[], opacity: number) =>
  els.map((el) => el.animate({ opacity }, { duration: ASIDE, easing: 'ease', fill: 'forwards' }));

/**
 * The page asked for is not here yet: the link and the words round the name go
 * dim, so that the press has an answer. On a slow line nothing at all happened
 * for a second (1.6 Mbit/s, 2026-12-25). Undone when the browser brings this
 * very page back from its memory.
 */
let dimmed: Animation[] = [];
const waiting = (to: URL, link?: Element | null) => {
  if (answered() || calm()) return;
  const name = nameOn(document.body);
  dimmed = fade(
    [...(link ? [link] : []), ...(name ? round(document.body, slash(to.pathname) === '/') : [])],
    0.45,
  );
};

/** The page is on screen: the focus goes to it, and it is counted. Both have it
 *  worked out once more, so they wait until it has been drawn. */
const arrived = (title: string) => {
  const main = document.getElementById('main-content');
  if (main) {
    main.tabIndex = -1;
    // What a screen reader says as the focus lands: which page this is now.
    main.setAttribute('aria-label', title);
    main.style.outline = 'none';
    main.focus({ preventScroll: true });
  }
  // One page view each, as a full load sends. Both are silent without consent.
  trackPageView();
  if (hasConsent('marketing')) window.fbq?.('track', 'PageView');
};

/**
 * What can be made ready while this page still stands, in pieces of its own:
 * the next page's body, and each film's picture as it is now. Before the
 * address changes, so that the address and the page change together.
 */
const make = async (page: Page) => {
  const doc = page.copy ?? (page.doc.cloneNode(true) as Document);
  page.copy = undefined;
  await pause();
  const body = document.adoptNode(doc.body);
  // Every film that has started, the one on top first.
  const films = [...document.querySelectorAll('video')].filter((v) => v.currentTime > 0).reverse();
  const wanted = new Set(
    [...body.querySelectorAll<HTMLVideoElement>('video[data-src]')].map((v) => v.dataset.src),
  );
  const stills = new Map<HTMLVideoElement, HTMLCanvasElement>();
  for (const film of films) {
    if (!wanted.has(film.dataset.src)) continue;
    await pause();
    const drawn = framesOf(film)?.canvas ?? film;
    const still = document.createElement('canvas');
    still.width = film.videoWidth || drawn.width;
    still.height = film.videoHeight || drawn.height;
    if (!still.width || !still.height) continue;
    still.getContext('2d')?.drawImage(drawn, 0, 0, still.width, still.height);
    stills.set(film, still);
  }
  // Films nobody sees, of the scenes next to this one: to let go of them was
  // nearly all the work of taking the old page away (2026-12-26).
  for (const film of document.querySelectorAll('video')) {
    if (stills.has(film) || (film.checkVisibility?.({ visibilityProperty: true }) ?? true))
      continue;
    await pause();
    film.remove();
  }
  await pause();
  return { page, doc, body, films, stills };
};
let made: Awaited<ReturnType<typeof make>> | null = null;

async function swap(url: URL, page: Page, back: number | null, shown?: () => Promise<unknown>) {
  const root = document.documentElement;
  const left = location.origin + slash(here);
  const down = scrollY;
  const home = slash(here) === '/';
  // Where the name stands now: on the next page it sets off from there
  // (stage-leave.ts), whichever way the change goes. Not from under the menu
  // or a picture that has opened over it: nobody saw it there.
  const covered =
    document.body.classList.contains('menu-open') ||
    !!document.body.querySelector(':scope > .stage-jump');
  if (!calm()) nameLeft(covered ? null : nameOn(document.body));
  const { doc, body, films, stills } = made?.page === page ? made : await make(page);
  made = null;
  const boxes = new Map(films.map((f) => [f, boxOf(f)]));
  let carried = false;
  const mine = ++runs;
  leaving = false;
  dimmed = [];
  scope!.soft = true;
  scope!.leave();

  // The new head's own scripts put classes on <html> before anything is shown.
  // One that is a file has to arrive first, while this page still stands.
  const before = new Set([...root.classList]);
  const attrs = new Set(root.getAttributeNames());
  const headScripts = [...doc.head.querySelectorAll('script')].filter(
    (s) => runnable(s) && !s.hasAttribute('data-scope'),
  );
  // School of ODD's stands in its body and is one of these too: run after the
  // page was in, it showed the page as it is without its script for a moment.
  const plain = [...body.querySelectorAll<HTMLScriptElement>('script[src]:not([type])')];
  plain.forEach((s) => s.remove());
  const files = [...headScripts.filter((s) => s.src), ...plain];
  for (const old of files)
    await new Promise((resolve, reject) => {
      const s = revive(old);
      s.onload = resolve;
      s.onerror = reject;
      document.head.append(s);
    });
  const added = [...root.classList].filter((c) => !before.has(c));
  root.getAttributeNames().forEach((a) => attrs.has(a) && a !== 'class' && root.removeAttribute(a));
  // `lang`, and what the head's script and tokens.css go by (Layout.astro).
  for (const { name, value } of doc.documentElement.attributes)
    if (name !== 'class' && name !== 'style') root.setAttribute(name, value);
  root.className = added.join(' ');
  headScripts
    .filter((s) => !s.src)
    .forEach((old) => {
      const s = revive(old);
      document.head.append(s);
      s.remove();
    });

  document.title = doc.title;
  // What the page says of itself to whoever it is shared with, too.
  for (const q of [
    'meta[name="description"]',
    'meta[name="theme-color"]',
    'link[rel="canonical"]',
    ...['title', 'description', 'url', 'image'].map((k) => `meta[property="og:${k}"]`),
    'meta[name="twitter:image"]',
  ]) {
    const next = doc.head.querySelector(q);
    if (next) document.head.querySelector(q)?.replaceWith(document.adoptNode(next));
  }
  // The new page's styles in and this one's out in one go, and this page out
  // of the reckoning, before anything below asks how something looks: every
  // element was worked out three times over, and this page's with them, which
  // held a phone still for a fifth of a second (2026-12-25). Nothing is drawn
  // in between. This one's are kept for the way back, out of use.
  // On the sheet and not on the <link>: a <link> whose media changes is read
  // anew by Safari, and until then the page stood without its styles. The
  // homepage was then placed on the wrong scene, for as long as its script took.
  document.querySelectorAll<Sheet>(SHEETS).forEach((l) => {
    const media = page.sheets.includes(l) ? 'all' : 'not all';
    if (l.sheet) l.sheet.media.mediaText = media;
    else l.media = media;
  });
  const old = document.body;
  old.style.display = 'none';
  // To the top while there is nothing to lay out: asked for once the new page
  // was in, it had all of it worked out before its first scripts had run.
  // Not at all where it is at the top: even that has the styles gone through.
  if (down) scrollTo({ top: 0, behavior: 'instant' });
  const scripts = [...body.querySelectorAll('script')].filter(runnable);
  // The cookie question stays up through the change. The new page's own is
  // down until its script has come back, a moment after the page: it went
  // out and rose in again at every change (2026-12-24). Before the page is
  // in the document, so that it is simply there and does not rise.
  const asked = old.querySelector('#consentBanner');
  if (asked?.classList.contains('is-visible')) {
    const again = body.querySelector('#consentBanner');
    again?.classList.add('is-visible');
    again?.toggleAttribute('data-asked', asked.hasAttribute('data-asked'));
    // And the room it takes: its script comes back late on a slow line, and
    // the words would stand too low, then jump.
    const room = old.querySelector<HTMLElement>(ROOM)?.style.getPropertyValue('--consent');
    if (room) body.querySelector<HTMLElement>(ROOM)?.style.setProperty('--consent', room);
  }
  const below = [...(back === null && !url.hash ? later(body) : []), ...unseen(body, url)];
  below.forEach((el) => el.setAttribute('data-later', ''));
  root.append(body);
  // Words too tall to pin take less room, which roll.ts finds out a moment
  // later: a page gone back to then stood too far down (2026-12-26).
  if (back) talls.get(place)?.forEach((n) => pins(body)[n]?.classList.add('is-tall'));
  // The drawn pointer stays under the hand; cursor.ts has it again at the
  // next move. Without this the browser's own arrow stood in for it.
  const pointer = old.querySelector<HTMLElement>(':scope > .cursor');
  const next = body.querySelector<HTMLElement>(':scope > .cursor');
  if (pointer && next) {
    next.className = pointer.className;
    next.style.transform = pointer.style.transform;
    body.classList.toggle('cursor-ready', old.classList.contains('cursor-ready'));
  }
  // The film moves over while both pages are in the document, so it plays on.
  const slots = [...body.querySelectorAll<HTMLVideoElement>('video[data-src]')];
  const dress: (() => void)[] = [];
  for (const film of films) {
    const slot = slots.find((v) => v.isConnected && v.dataset.src === film.dataset.src);
    if (!slot) continue;
    carried = true;
    const src = film.src;
    film.getAttributeNames().forEach((a) => a !== 'src' && film.removeAttribute(a));
    for (const { name, value } of slot.attributes)
      if (name !== 'src') film.setAttribute(name, value);
    if (film.src !== src) film.src = src;
    film.muted = true;
    film.playbackRate = 1;
    film.dataset.live = '';
    film.classList.add('is-playing');
    // It is already on screen: it does not fade in again from the dark.
    film.style.transition = 'none';
    const stage = slot.closest<HTMLElement>('[data-video-stage]');
    if (stage) stage.dataset.videoState = 'playing';
    const parent = slot.parentNode as ParentNode & {
      moveBefore?: (node: Node, child: Node | null) => void;
    };
    if (parent.moveBefore) parent.moveBefore(film, slot);
    else slot.before(film);
    slot.remove();
    // A film that has been moved takes a frame or two to be drawn again, and
    // some browsers draw another frame of it first. Its picture as it is now
    // lies over it meanwhile: not the page's poster and not the still left
    // when the words stepped aside. It goes once the film has moved on.
    const waits = film.paused && !framesOf(film);
    const still = stills.get(film);
    if (still) {
      still.setAttribute('aria-hidden', 'true');
      still.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      // Asked for once the page's own first scripts have run (below): what they
      // put on the page had it all worked out a second time.
      dress.push(() => {
        const like = getComputedStyle(film);
        still.style.objectFit = like.objectFit;
        still.style.objectPosition = like.objectPosition;
        still.style.filter = like.filter;
        still.style.transform = like.transform;
      });
      // Over a film that stands on this very frame; under one that runs.
      if (waits) film.after(still);
      else film.before(still);
      const gone = () => still.remove();
      setTimeout(gone, 1500);
      if (waits) {
        const at = film.currentTime;
        const moved = () => {
          if (film.currentTime === at) return;
          film.removeEventListener('timeupdate', moved);
          if (film.requestVideoFrameCallback) film.requestVideoFrameCallback(gone);
          else gone();
        };
        film.addEventListener('timeupdate', moved);
      }
    }
    // It goes on once this page has been drawn. Started here it ran on over the
    // old one while a slow phone put the page together, and its next cut
    // flashed there before the held picture came back (2026-12-25).
    if (film.paused)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => film.isConnected && film.play().catch(() => {})),
      );
  }
  // A browser keeps only so many 3D pictures alive: this page's are done.
  old.querySelectorAll<HTMLCanvasElement>('canvas[data-gl]').forEach((c) => {
    c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  old.remove();
  dropFrames();

  here = url.pathname;
  if (back) scrollTo({ top: back, behavior: 'instant' });
  scope!.enter();
  // The inline ones run here and now: the picture handed over
  // (stage-handoff.ts), the homepage panel the address names (ScrollStage).
  const key = slash(here);
  const fresh = turn(key);
  turns.set(key, (turns.get(key) ?? 0) + 1);
  scripts.filter((s) => !s.src).forEach((s) => s.replaceWith(revive(s, fresh)));
  dress.forEach((put) => put());
  // The files wait until the page has been drawn, or until the two pages have
  // faded into each other: setting the homepage up takes the browser a third
  // of a second, and taken at once it held the change itself back that long.
  // By then the whole page is there: they measure it.
  const rest = async () => {
    if (mine === runs) arrived(doc.title);
    await whole(below);
    if (leaving || mine !== runs) return;
    started = Promise.all(
      scripts.map((s) => {
        if (!s.src || !s.isConnected) return;
        const run = revive(s, fresh);
        const ran = new Promise((done) => (run.onload = run.onerror = done));
        s.replaceWith(run);
        return ran;
      }),
    );
  };
  // The field of pictures takes no time to set up, and is black until then.
  if (shown && key !== '/pictures/') shown().then(rest, rest);
  else requestAnimationFrame(() => requestAnimationFrame(rest));
  // The name goes from where it stood to its place on this page now, not when
  // the page's own script has arrived: on a slow line that was a second later,
  // and it jumped there and back first.
  if (!calm()) {
    // The picture's place is not quite the same on both (School of ODD has a
    // bar over it): it moves there from where it was, it does not jump.
    for (const [film, was] of boxes) {
      const now = was && film.isConnected ? boxOf(film) : null;
      if (!was || !now) continue;
      const wide = film.videoWidth || 16;
      const high = film.videoHeight || 9;
      const by = (r: DOMRect) => Math.max(r.width / wide, r.height / high);
      const k = by(was) / by(now);
      const x = was.left + was.width / 2 - now.left - now.width / 2;
      const y = was.top + was.height / 2 - now.top - now.height / 2;
      if (Math.abs(k - 1) < 0.005 && Math.hypot(x, y) < 2) continue;
      const rest = getComputedStyle(film).transform;
      const own = rest === 'none' ? '' : rest;
      for (const el of film.parentElement?.querySelectorAll<HTMLElement>(
        ':scope > video, :scope > canvas',
      ) ?? [])
        el.animate(
          [
            { transform: `translate(${x}px, ${y}px) scale(${k}) ${own}` },
            { transform: own || 'none' },
          ],
          { duration: ms('--tune-name-rise', 700), easing: 'cubic-bezier(0.6, 0, 0.1, 1)' },
        );
    }
    const name = nameOn(body);
    // New here, over a picture that came along: it comes in before the words.
    if (!nameArrives(name) && (carried || root.classList.contains('from-stage')))
      name?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ARRIVE, easing: 'ease' });
    // So does Menu, where the picture had opened over it (stage-jump.ts).
    if (covered)
      body
        .querySelector('#menuToggle')
        ?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ARRIVE, easing: 'ease' });
    // The homepage's words follow it in, as a page's do (one-edge.css).
    // On a page opened from the homepage the stylesheet does it.
    if (name && !root.classList.contains('from-stage'))
      for (const el of round(body, home))
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: ARRIVE,
          delay: ARRIVE_WAIT,
          easing: 'ease',
          fill: 'backwards',
        });
  }
  // The homepage is nothing without its script: if it has not started, load anew.
  if (slash(here) === '/')
    setTimeout(() => root.classList.contains('stage-js') || scope!.again(), 6000);
  // Its images and forms can change the height above: say where again.
  if (back) requestAnimationFrame(() => scrollTo({ top: back, behavior: 'instant' }));
  if (slash(here) !== '/') spot(url)?.scrollIntoView({ behavior: 'instant' });

  // Back is the likeliest way on from here: the page just left is fetched
  // while this one is read, so going back does not wait for the line.
  if (!lean) setTimeout(() => void warm(left)?.catch(() => {}), 1200);
}

const seen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
};
/** The part of a page its address names, further down. Not a form that opens
 *  in a dialog: that lies over the page's top, with its film running on. */
const spot = (url: URL, doc = document) => {
  const el = url.hash && doc.getElementById(url.hash.slice(1));
  return el && !el.querySelector('dialog') ? el : null;
};
/** One panel of a homepage's stage, by its place in the row. */
const layer = (stage: Element, at: number) => [
  ...(stage.querySelectorAll('[data-layer]')[at]?.querySelectorAll('video') ?? []),
];

/** True when nothing of this page's picture goes along to the next. */
const strange = (url: URL, { doc }: Page) => {
  try {
    const h = JSON.parse(sessionStorage.getItem('odd-stage-handoff') ?? 'null');
    if (h && Date.now() - h.at < 15000) return false;
  } catch {
    /* no storage: nothing was handed over */
  }
  // The menu lies over it: what goes away is the menu.
  if (document.body.classList.contains('menu-open')) return true;
  // The films on screen here: on the homepage, the panel whose name is up.
  const stage = document.querySelector('[data-stage]');
  const cap = stage && nameOn(document.body)?.closest('[data-cap]');
  const now = stage
    ? layer(stage, cap ? [...stage.querySelectorAll('[data-cap]')].indexOf(cap) : -1)
    : [...document.querySelectorAll('video')].filter(seen);
  // The films the next page opens on: on the homepage, the panel the address names.
  const next = doc.querySelector<HTMLElement>('[data-stage]');
  const then = next
    ? layer(next, Math.max(0, (next.dataset.ids ?? '').split(' ').indexOf(url.hash.slice(1))))
    : [...doc.querySelectorAll('video')];
  return !now.some((v) => v.currentTime > 0 && then.some((s) => s.dataset.src === v.dataset.src));
};

/**
 * Puts the page in. Where no film and no still carries over, the two pages
 * fade into each other instead of cutting (global.css `soft-change`).
 */
async function change(url: URL, page: Page, back: number | null) {
  leaving = true;
  // Straight to a place further down: the picture handed over is not on it.
  if (slash(url.pathname) !== '/' && spot(url, page.doc))
    try {
      sessionStorage.removeItem('odd-stage-handoff');
    } catch {
      /* no storage: nothing was handed over */
    }
  if (calm()) return swap(url, page, back);
  await aside(url);
  if (!document.startViewTransition || !strange(url, page)) return swap(url, page, back);
  const root = document.documentElement;
  // The name is one thing that moves across, not one fading out as another
  // fades in a little further down. Under the open menu it is out of sight, and
  // naming it would lift it over the menu.
  const under = document.body.classList.contains('menu-open');
  // The heroes' own names are for a new document (global.css).
  const heroes: [HTMLElement, string][] = [];
  const nameless = (from: ParentNode) =>
    from.querySelectorAll<HTMLElement>('[style*="view-transition-name"]').forEach((el) => {
      heroes.push([el, el.style.getPropertyValue('view-transition-name')]);
      el.style.setProperty('view-transition-name', 'none');
    });
  const name = () => !under && nameOn(document.body)?.setAttribute('data-soft-name', '');
  root.classList.add('soft-change');
  nameless(document.body);
  if (made?.page === page) nameless(made.body);
  name();
  const fade = document.startViewTransition(async () => {
    await swap(url, page, back, () => fade.finished);
    // swap() gives <html> the new page's classes.
    root.classList.add('soft-change');
    nameless(document.body);
    name();
  });
  const done = () => {
    root.classList.remove('soft-change');
    document.querySelector('[data-soft-name]')?.removeAttribute('data-soft-name');
    // The first one told of an element is its own; the last, "none", is ours.
    heroes.reverse().forEach(([el, own]) => el.style.setProperty('view-transition-name', own));
  };
  fade.ready.catch(() => {});
  fade.finished.then(done, done);
  await fade.updateCallbackDone;
}

/** The page, once this one's scripts have run, or nothing if `off` comes first. */
const inTime = (page: Promise<Page>, off?: Promise<void>) =>
  Promise.race([
    page.then(async (p) => {
      // They may set off while the page is on its way.
      for (let was; was !== started;) await (was = started);
      return p;
    }),
    ...(off ? [off] : []),
    new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 4000)),
  ]);

/** Goes there: without a new document if it can be done, with one if not. */
export async function go(href: string, link?: Element) {
  const url = new URL(href, location.href);
  // The same link once more while its page is coming: it threw the change away
  // for a whole new document (a double click, 2026-12-25).
  if (busy && url.href === bound) return;
  const ready = busy ? null : warm(url.href);
  if (!ready) {
    overtaken = true;
    if (navigator.onLine || (await lineIsBack())) location.href = url.href;
    return;
  }
  busy = true;
  bound = url.href;
  overtaken = false;
  let over = () => {};
  settled = new Promise<void>((free) => (over = free));
  // With the name on screen the words round it step aside at once (aside). Read
  // on past it, nothing on screen answered the press until the page came.
  hurry = !!nameOn(document.body);
  const dim = setTimeout(() => waiting(url, link), hurry ? 120 : 0);
  const off = new Promise<void>((free) => (giveUp = free));
  try {
    // A slow connection: the browser's own way shows that it is working.
    const page = await inTime(ready, off);
    giveUp = null;
    clearTimeout(dim);
    // The visitor is on the way to the page pressed last, not to this one.
    if (overtaken || !page) return;
    made = await make(page);
    if (overtaken) return;
    history.scrollRestoration = 'manual';
    leave();
    scope!.address('replace', { ...history.state, odd: place }, location.href);
    const left = location.href.split('#')[0];
    place = Math.max(place, ...scrolls.keys()) + 1;
    from.set(place, left);
    scope!.referrer = left;
    scope!.address('push', { odd: place }, url.href);
    // The two take a phone 15 ms: not in the same breath as the page itself.
    await pause();
    await change(url, page, null);
  } catch (e) {
    clearTimeout(dim);
    if (overtaken) return;
    // No line: the browser's own way would end on its error page. This page
    // comes back to full light and stays until there is one (line-down.ts).
    if ((e as Error).message !== 'slow') {
      dimmed.splice(0).forEach((a) => a.cancel());
      // Back does not wait for the line: that page is here.
      if (!(await Promise.race([lineIsBack(), off])) || overtaken) return;
    }
    location.href = url.href;
    if (location.pathname === url.pathname) location.reload();
  } finally {
    clearTimeout(dim);
    giveUp = null;
    busy = hurry = false;
    over();
  }
}

if (scope) {
  // GA4 listens for these as well, and would count the page a second time.
  const quiet = (e: Event) => {
    if (busy || slash(location.pathname) !== slash(here)) e.stopImmediatePropagation();
  };
  scope.keep(window, 'hashchange', quiet, true);
  scope.keep(
    window,
    'popstate',
    async (e: PopStateEvent) => {
      quiet(e);
      const url = new URL(location.href);
      // Back while the page pressed is still on its way: that press is off. It
      // came in all the same, over the page gone back to (2026-12-26).
      if (giveUp && slash(url.pathname) !== slash(here)) {
        overtaken = true;
        giveUp();
      }
      // Back again while the last page is still coming in: when it is there, and
      // not with a whole new page (a screen gone black for a second).
      await settled;
      if (location.href !== url.href || slash(url.pathname) === slash(here)) return;
      const page = busy ? null : warm(url.href);
      if (!page) return void lineIsBack().then((is) => is && location.reload());
      busy = true;
      bound = url.href;
      overtaken = false;
      let over = () => {};
      settled = new Promise<void>((free) => (over = free));
      try {
        leave();
        place = (e.state as { odd?: number } | null)?.odd ?? 0;
        scope!.referrer = from.get(place) ?? document.referrer;
        const next = await inTime(page);
        if (next && !overtaken) made = await make(next);
        if (next && !overtaken) await change(url, next, scrolls.get(place) ?? 0);
      } catch {
        if (overtaken || !(await lineIsBack()) || overtaken) return;
        location.reload();
      } finally {
        busy = false;
        over();
      }
    },
    true,
  );
  scope.keep(window, 'pageshow', (e: PageTransitionEvent) => {
    if (e.persisted) dimmed.splice(0).forEach((a) => a.cancel());
  });
  // Any other link to one of these pages: the menu, the footer, a line of text.
  scope.keep(document, 'click', (e: MouseEvent) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
    if (!a || a.target || a.hasAttribute('download') || !can(new URL(a.href))) return;
    e.preventDefault();
    void go(a.href, a);
  });
  let touch = 0;
  scope.keep(
    document,
    'pointerdown',
    (e: PointerEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (!a) return;
      if (e.pointerType !== 'touch') return void warm(a.href)?.catch(() => {});
      // A finger that lands on a link is as often on its way down the page, and
      // to take a page apart under it held the picture for 0.1 s (2026-12-26).
      // Only the text is asked for until it is clear which of the two it is.
      const url = new URL(a.href);
      const key = slash(url.pathname);
      if (can(url) && !fetched.has(key)) ask(key).catch(() => {});
      clearTimeout(touch);
      touch = window.setTimeout(() => void warm(a.href)?.catch(() => {}), 70);
    },
    { passive: true },
  );
  // The browser has taken the finger for a scroll.
  scope.keep(document, 'pointercancel', () => clearTimeout(touch), { passive: true });
  // A mouse rests on a link before it presses it: by then the page is here. It
  // has to be moved there: a link that scrolls in under a still mouse, or that a
  // page opens under it, is not a wish to go.
  let over = 0;
  let on: EventTarget | null = null;
  scope.keep(
    document,
    'pointermove',
    (e: PointerEvent) => {
      if (e.target === on || e.pointerType !== 'mouse') return;
      on = e.target;
      clearTimeout(over);
      const a = lean ? null : (on as Element).closest?.<HTMLAnchorElement>('a[href]');
      // Nothing of the field of pictures before it is asked for.
      if (a && slash(a.pathname) !== '/pictures/')
        over = window.setTimeout(() => {
          if (a.matches(':hover')) void warm(a.href)?.catch(() => {});
        }, 90);
    },
    { passive: true },
  );
}
