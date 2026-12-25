/**
 * The line is down when a page is asked for (2026-12-25): a lift, a tunnel, the
 * metro. The browser then put its own error page in place of this one, and with
 * it went everything there was to read. This page now stays, says so in a line,
 * and opens the one that was pressed when the line is back.
 *
 * Only where the browser would have failed: with a line, or a page that is here
 * already, nothing in this file runs.
 */
import { onPage } from './page-scope';

const WORDS = 'You are offline. The page opens when you are back online.';
/** Somebody who has read on for this long is not taken away in mid sentence. */
const LONG = 60000;

let note: HTMLElement | null = null;
let asked = 0;

const quiet = () => {
  note?.remove();
  note = null;
};
const say = () => {
  if (note?.isConnected) return;
  note = document.createElement('p');
  note.className = 'line-note';
  note.setAttribute('role', 'status');
  note.dataset.apart = '';
  document.body.append(note);
  // Said once it is there, or a screen reader does not hear it.
  note.textContent = WORDS;
};
/** Whether the site answers at all, whatever the browser believes. */
const answers = async () => {
  if (!navigator.onLine) return false;
  try {
    await fetch('/robots.txt', {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    return true;
  } catch {
    return false;
  }
};

/**
 * True once the site can be reached: at once when it can. False when another
 * page was asked for meanwhile, or it took too long.
 */
export async function lineIsBack(): Promise<boolean> {
  const mine = ++asked;
  const from = Date.now();
  while (!(await answers())) {
    if (mine !== asked) return false;
    if (Date.now() - from > LONG) {
      quiet();
      return false;
    }
    say();
    await new Promise<void>((next) => {
      const on = () => {
        clearTimeout(timer);
        removeEventListener('online', on);
        next();
      };
      const timer = setTimeout(on, 2000);
      addEventListener('online', on);
    });
  }
  if (mine !== asked) return false;
  quiet();
  return true;
}

onPage('line', () => {
  quiet();
  asked++;
  // A picture that failed while the line was down is never asked for again by
  // the browser: it stayed an empty place on the page.
  addEventListener('online', () => {
    for (const img of document.images)
      if (img.complete && !img.naturalWidth && img.getAttribute('src'))
        img.setAttribute('src', img.getAttribute('src')!);
  });
  // The links soft-nav.ts leaves to the browser. It is asked first, and what it
  // takes is taken (`defaultPrevented`): a page fetched already opens offline.
  document.addEventListener('click', (e) => {
    if (navigator.onLine || e.defaultPrevented || e.button) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
    if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin) return;
    if (a.pathname === location.pathname && a.hash) return;
    e.preventDefault();
    void lineIsBack().then((is) => is && (location.href = a.href));
  });
});
