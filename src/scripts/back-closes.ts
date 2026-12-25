/**
 * Back on an Android phone puts away what lies over the page, as it does in
 * every app (2026-12-25): with the menu open it went to the page before, or
 * out of the site. The browser does this by itself for a <dialog>; this is the
 * same thing for what is not one. Nothing is added to the history. A browser
 * without CloseWatcher (Safari, Firefox, an older Chrome) keeps the X and Esc.
 */
import { onPage } from './page-scope';

interface Watcher {
  onclose: (() => void) | null;
  destroy(): void;
}
const Native = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher;
let open: Watcher | null = null;

/** Nothing lies over the page any more, or it was closed in its own way. */
export function backIsFree() {
  open?.destroy();
  open = null;
}
export function backCloses(close: () => void) {
  backIsFree();
  if (!Native) return;
  open = new Native();
  open.onclose = () => {
    open = null;
    close();
  };
}
// A page left from its open menu (soft-nav.ts) takes it along.
onPage('back', backIsFree);
