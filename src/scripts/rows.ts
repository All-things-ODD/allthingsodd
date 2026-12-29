/**
 * Rows that run for ever (the logos, ODDference's speakers, a page's ticker) and
 * the pictures that change places in ODDspace's hero ran the whole time the
 * page was read, screens away from anyone (2026-12-25). They stand while they
 * are out of sight and go on from where they were (global.css `data-unseen`).
 */
import { onPage } from './page-scope';

/** What is watched, and what in it runs. */
const ROWS: [string, string][] = [
  ['.oddf-ticker', '.oddf-ticker-track'],
  ['.oddc-past', '.oddc-past-track'],
  ['.oddc-past-logos', '.oddc-past-logo-track'],
  ['.logo-strip-scroll', '.logo-strip-track'],
  ['.space-hero', '.space-hero-cell, .space-hero-cell img'],
];

onPage('rows', () => {
  if (!('IntersectionObserver' in window)) return;
  const runs = new Map<Element, NodeListOf<Element>>();
  const watch = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) =>
        runs.get(e.target)?.forEach((el) => el.toggleAttribute('data-unseen', !e.isIntersecting)),
      ),
    { rootMargin: '100px 0px' },
  );
  for (const [row, what] of ROWS)
    document.querySelectorAll(row).forEach((el) => {
      runs.set(el, el.querySelectorAll(what));
      watch.observe(el);
    });
});
