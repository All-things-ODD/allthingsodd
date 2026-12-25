/**
 * The line of chapters that stays under the nav on a long page (the impact
 * report): it marks the chapter on screen and keeps that name in view. The
 * links are plain anchors and work without this.
 *
 * Imports from screen.ts on purpose: a script that stands alone is inlined, and
 * the CSP header has no room for one more hash (scripts/security-headers.mjs).
 */
import { screenH } from './screen';

const nav = document.querySelector<HTMLElement>('[data-section-nav]');
const links = nav ? [...nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')] : [];
if (nav && links.length) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const past = new Map<string, boolean>();
  let now: HTMLAnchorElement | undefined;
  // All that is above the line counts as passed, or a jump goes unseen.
  const watch = new IntersectionObserver(
    (entries) => {
      for (const e of entries) past.set(e.target.id, e.isIntersecting);
      const next = links.findLast((a) => past.get(a.hash.slice(1)));
      if (next === now) return;
      now?.removeAttribute('aria-current');
      next?.setAttribute('aria-current', 'true');
      now = next;
      nav.scrollTo({
        left: next ? next.offsetLeft - (nav.clientWidth - next.offsetWidth) / 2 : 0,
        behavior: still.matches ? 'instant' : 'smooth',
      });
    },
    { rootMargin: `100000px 0px ${Math.round(screenH() * -0.6)}px 0px` },
  );
  links.forEach((a) => {
    const el = document.getElementById(a.hash.slice(1));
    if (el) watch.observe(el);
  });
}
