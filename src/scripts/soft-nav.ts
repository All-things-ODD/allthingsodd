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
import { hasConsent } from './consent';
import { framesOf } from './film-frames';
import { scope } from './page-scope';
import { nameArrives } from './stage-leave';

const SCHOOL = '/school-of-odd/';
const PAGES = ['/', '/oddfest/', '/oddference/', SCHOOL, '/oddspace/', '/work-with-odd/'];
const slash = (p: string) => (p.endsWith('/') ? p : `${p}/`);

type Sheet = HTMLLinkElement | HTMLStyleElement;
interface Page {
  doc: Document;
  sheets: Sheet[];
}
const fetched = new Map<string, Promise<Page>>();
const scrolls = new Map<number, number>();
const wasSchool = () => slash(here) === SCHOOL;
let here = location.pathname;
let place = 0;
let runs = 0;
let schoolSeen = wasSchool();
let busy = false;

const can = (url: URL) =>
  !!scope &&
  url.origin === location.origin &&
  !url.search &&
  PAGES.includes(slash(url.pathname)) &&
  PAGES.includes(slash(here)) &&
  slash(url.pathname) !== slash(here) &&
  // Each page's modules hold on to it for as long as the document lives, so a
  // long visit gets a clean one now and then.
  runs < 12 &&
  // The School's 3D modules set themselves up once in a document: in and out,
  // but not in again. A loaded Turnstile has listeners of its own that must
  // not be taken down.
  !(slash(url.pathname) === SCHOOL && schoolSeen) &&
  !('turnstile' in window);

const SHEETS = 'head link[rel="stylesheet"], head style';
const known = (like: Element) =>
  [...document.querySelectorAll<Sheet>(SHEETS)].find((l) =>
    like.tagName === 'STYLE'
      ? l.textContent === like.textContent && l.tagName === 'STYLE'
      : l.getAttribute('href') === like.getAttribute('href'),
  );

/** Fetches a page and its styles and scripts, once. Costs nothing on screen. */
export function warm(href: string): Promise<Page> | null {
  const url = new URL(href, location.href);
  if (!can(url)) return null;
  const key = slash(url.pathname);
  let page = fetched.get(key);
  if (page) return page;
  page = (async () => {
    const res = await fetch(key, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`${key} ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    // In the page's own order. New ones are loaded now but not in use yet.
    const loaded: Promise<unknown>[] = [];
    const sheets = [...doc.querySelectorAll<Sheet>(SHEETS)].map((like) => {
      let el = known(like);
      if (!el) {
        el = document.createElement(like.tagName) as Sheet;
        for (const { name, value } of like.attributes) el.setAttribute(name, value);
        el.media = 'not all';
        el.textContent = like.textContent;
        document.head.append(el);
      }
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
    doc.querySelectorAll('script[src]').forEach((s) => {
      const link = document.createElement('link');
      const module = s.getAttribute('type') === 'module';
      link.rel = module ? 'modulepreload' : 'preload';
      if (!module) link.as = 'script';
      link.href = s.getAttribute('src')!;
      document.head.append(link);
    });
    await Promise.all(loaded);
    return { doc, sheets };
  })();
  fetched.set(key, page);
  page.catch(() => fetched.delete(key));
  return page;
}

/** A parsed script does not run; a new one with the same content does. */
const revive = (old: HTMLScriptElement, fresh: boolean) => {
  const s = document.createElement('script');
  for (const { name, value } of old.attributes) s.setAttribute(name, value);
  // A module address runs once per document, so each page gets its own.
  if (old.src && fresh) s.src = `${old.getAttribute('src')}?p=${runs}`;
  s.async = false;
  s.textContent = old.textContent;
  return s;
};
const runnable = (s: HTMLScriptElement) => !s.type || s.type === 'module';

async function swap(url: URL, page: Page, back: number | null) {
  const root = document.documentElement;
  const doc = page.doc.cloneNode(true) as Document;
  // Every film that has started, the one on top first.
  const films = [...document.querySelectorAll('video')].filter((v) => v.currentTime > 0).reverse();
  runs++;
  scope!.soft = true;
  scope!.leave();

  // The new head's own scripts put classes on <html> before anything is shown.
  // One that is a file has to arrive first, while this page still stands.
  const before = new Set([...root.classList]);
  const attrs = new Set(root.getAttributeNames());
  const headScripts = [...doc.head.querySelectorAll('script')].filter(
    (s) => runnable(s) && !s.src.includes('page-scope'),
  );
  const files = headScripts.filter((s) => s.src);
  for (const old of files)
    await new Promise((resolve, reject) => {
      const s = revive(old, false);
      s.onload = resolve;
      s.onerror = reject;
      document.head.append(s);
    });
  const added = [...root.classList].filter((c) => !before.has(c));
  root.getAttributeNames().forEach((a) => attrs.has(a) && a !== 'class' && root.removeAttribute(a));
  root.setAttribute('lang', doc.documentElement.lang);
  root.className = added.join(' ');
  headScripts
    .filter((s) => !s.src)
    .forEach((old) => {
      const s = revive(old, false);
      document.head.append(s);
      s.remove();
    });

  document.title = doc.title;
  for (const q of ['meta[name="description"]', 'link[rel="canonical"]']) {
    const next = doc.head.querySelector(q);
    if (next) document.head.querySelector(q)?.replaceWith(document.adoptNode(next));
  }
  page.sheets.forEach((l) => (l.media = 'all'));

  const old = document.body;
  const body = document.adoptNode(doc.body);
  const scripts = [...body.querySelectorAll('script')].filter(runnable);
  root.append(body);
  // The film moves over while both pages are in the document, so it plays on.
  const slots = [...body.querySelectorAll<HTMLVideoElement>('video[data-src]')];
  for (const film of films) {
    const slot = slots.find((v) => v.isConnected && v.dataset.src === film.dataset.src);
    if (!slot) continue;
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
    if (film.paused) film.play().catch(() => {});
    // A film that has been moved takes a frame or two to be drawn again. Its
    // picture as it is at this moment lies under it meanwhile: not the page's
    // poster and not the still left when the words stepped aside, which the
    // film has run past by now.
    const drawn = framesOf(film)?.canvas ?? film;
    const still = document.createElement('canvas');
    still.width = film.videoWidth || drawn.width;
    still.height = film.videoHeight || drawn.height;
    if (still.width && still.height) {
      still.getContext('2d')?.drawImage(drawn, 0, 0, still.width, still.height);
      const like = getComputedStyle(film);
      still.setAttribute('aria-hidden', 'true');
      still.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      still.style.objectFit = like.objectFit;
      still.style.objectPosition = like.objectPosition;
      still.style.filter = like.filter;
      film.before(still);
      still
        .animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1500 })
        .finished.then(() => still.remove());
    }
  }
  // A browser keeps only so many 3D pictures alive: this page's are done.
  old.querySelectorAll<HTMLCanvasElement>('canvas[data-gl]').forEach((c) => {
    c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  old.remove();
  document.querySelectorAll<Sheet>(SHEETS).forEach((l) => {
    if (page.sheets.includes(l)) return;
    // Kept for the way back, out of use.
    l.media = 'not all';
  });

  here = url.pathname;
  if (wasSchool()) schoolSeen = true;
  scrollTo({ top: back ?? 0, behavior: 'instant' });
  // The name rises from where it stood to its place on this page now, not
  // when the page's own script has arrived: on a slow line that was a second
  // later, and it jumped there and back first.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    nameArrives(body.querySelector<HTMLElement>('.roll-hold .say'));
  scope!.enter();
  scripts.forEach((s) => s.replaceWith(revive(s, true)));
  // The homepage is nothing without its script: if it has not started, load anew.
  if (slash(here) === '/')
    setTimeout(() => root.classList.contains('stage-js') || scope!.again(), 6000);
  // Its images and forms can change the height above: say where again.
  if (back) requestAnimationFrame(() => scrollTo({ top: back, behavior: 'instant' }));
  if (url.hash && slash(here) !== '/')
    document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });

  const main = document.getElementById('main-content');
  if (main) {
    main.tabIndex = -1;
    main.style.outline = 'none';
    main.focus({ preventScroll: true });
  }
  if (hasConsent('marketing')) window.fbq?.('track', 'PageView');
}

/** Goes there: without a new document if it can be done, with one if not. */
export async function go(href: string) {
  const url = new URL(href, location.href);
  const ready = busy ? null : warm(url.href);
  if (!ready) {
    location.href = url.href;
    return;
  }
  busy = true;
  try {
    // A slow connection: the browser's own way shows that it is working.
    const page = await Promise.race([
      ready,
      new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 4000)),
    ]);
    history.scrollRestoration = 'manual';
    scrolls.set(place, scrollY);
    history.replaceState({ ...history.state, odd: place }, '');
    place = Math.max(place, ...scrolls.keys()) + 1;
    history.pushState({ odd: place }, '', url.href);
    await swap(url, page, null);
  } catch {
    location.href = url.href;
    if (location.pathname === url.pathname) location.reload();
  } finally {
    busy = false;
  }
}

if (scope) {
  scope.keep(window, 'popstate', async (e: PopStateEvent) => {
    const url = new URL(location.href);
    if (slash(url.pathname) === slash(here)) return;
    const page = busy ? null : warm(url.href);
    if (!page) return location.reload();
    busy = true;
    try {
      scrolls.set(place, scrollY);
      place = (e.state as { odd?: number } | null)?.odd ?? 0;
      await swap(url, await page, scrolls.get(place) ?? 0);
    } catch {
      location.reload();
    } finally {
      busy = false;
    }
  });
  // Any other link to one of these pages: the menu, the footer, a line of text.
  scope.keep(document, 'click', (e: MouseEvent) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
    if (!a || a.target || a.hasAttribute('download') || !can(new URL(a.href))) return;
    e.preventDefault();
    void go(a.href);
  });
  scope.keep(
    document,
    'pointerdown',
    (e: PointerEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (a) void warm(a.href)?.catch(() => {});
    },
    { passive: true },
  );
}
