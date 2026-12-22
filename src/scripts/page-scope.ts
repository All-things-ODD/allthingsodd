/** Typed door to public/page-scope.js, which only the stage pages load. */
interface Scope {
  /** Loads the page anew, at most once in half a minute. */
  again(): void;
  keep(target: EventTarget, type: string, fn: (e: never) => void, options?: unknown): void;
  onPage(name: string, fn: () => void): void;
  /** This page came in without a new document. */
  soft?: boolean;
  leave(): void;
  enter(): void;
}
declare global {
  interface Window {
    oddScope?: Scope;
  }
}
export const scope = window.oddScope;

/**
 * For a module that several pages share, and that therefore runs only once:
 * `fn` sets it up, now and for every page put in place of this one.
 */
export const onPage = (name: string, fn: () => void) => (scope ? scope.onPage(name, fn) : fn());
