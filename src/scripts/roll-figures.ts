/**
 * concept/scroll-home (2026-12-24): a figure counts up once as it comes on
 * screen. Only the digits move; whatever stands round them ("+", "€", a
 * comma) stays as written. Reduce Motion, or no IntersectionObserver: the
 * figure is left as the page wrote it.
 */
import { ms } from './tuning';

const TIME = ms('--tune-count', 1100); // how long a figure takes to count up; 0: it just stands there
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');

const count = (el: HTMLElement) => {
  const text = el.textContent ?? '';
  const m = /\d[\d,.\s]*\d|\d/.exec(text);
  if (!m) return;
  const to = Number(m[0].replace(/[^\d]/g, ''));
  if (!to) return;
  const grouped = /,/.test(m[0]);
  const t0 = performance.now();
  // The box keeps its final width, so nothing beside it moves.
  el.style.minWidth = `${el.offsetWidth}px`;
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / TIME);
    const n = Math.round(to * (1 - (1 - k) ** 3));
    el.textContent = text.replace(m[0], grouped ? n.toLocaleString('en-GB') : String(n));
    if (k < 1) requestAnimationFrame(step);
    else el.textContent = text;
  };
  requestAnimationFrame(step);
};

if (TIME > 0 && !REDUCED.matches && 'IntersectionObserver' in window) {
  const seen = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        seen.unobserve(e.target);
        count(e.target as HTMLElement);
      }),
    { threshold: 0.6 },
  );
  document.querySelectorAll<HTMLElement>('[data-figure]').forEach((el) => seen.observe(el));
}
