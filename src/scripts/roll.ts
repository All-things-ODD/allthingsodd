/**
 * concept/scroll-home (2026-12-22): the pages behind the homepage stage move
 * the way it does. The scroll position is the only clock: nothing here plays
 * by itself, takes over the wheel or snaps.
 *
 * - The hero's picture holds still while the page's first statement rolls over
 *   it (`.roll-hold`, RollStatement `over`), so the film from the homepage is
 *   still running when you start reading.
 * - Words, names and steps light up as they pass (`data-roll="…"`).
 * - A stack of photographs opens one inside the other through the ODD mark
 *   (RollStack.astro), as the films do on the homepage.
 *
 * Everything is complete and readable without this file and with Reduce
 * Motion: all of it is gated on html.roll-js (global.css and the components).
 */
import { MARK_PATH, MARK_W, MARK_H } from './stage-mark';

const root = document.documentElement;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const all = (s: string, from: ParentNode = document) => [...from.querySelectorAll<HTMLElement>(s)];

const lit = all('[data-roll="lit"]');
const pinned = all('[data-roll="pinned"]');
const steps = all('[data-roll="step"]');
const films = all('.af-still');
const hold = document.querySelector<HTMLElement>('.roll-hold');
const over = document.querySelector<HTMLElement>('[data-roll-over]');

interface Stack {
  el: HTMLElement;
  panels: HTMLElement[];
  caps: HTMLElement[];
  count: HTMLElement | null;
  path: SVGPathElement;
  clip: string;
}
const stacks: Stack[] = all('[data-roll-stack]').map((el, i) => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const clip = document.createElementNS(ns, 'clipPath');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  clip.id = `roll-mark-${i}`;
  path.setAttribute('d', MARK_PATH);
  clip.append(path);
  svg.append(clip);
  el.append(svg);
  return {
    el,
    panels: all('[data-roll-panel]', el),
    caps: all('[data-roll-cap]', el),
    count: el.querySelector<HTMLElement>('[data-roll-count]'),
    path,
    clip: `url(#${clip.id})`,
  };
});

/** Where a stack is: 0 on its first picture, n − 1 on its last. */
const stackAt = (s: Stack, vh: number) => {
  const r = s.el.getBoundingClientRect();
  return clamp(-r.top / Math.max(1, r.height - vh)) * (s.panels.length - 1);
};

function frame() {
  const vh = innerHeight;
  if (hold && over) {
    const top = over.getBoundingClientRect().top;
    // The hero's words are gone before the statement reaches them.
    hold.style.setProperty('--hero', String(clamp((top / vh - 0.55) / 0.4)));
    hold.style.setProperty('--dim', String(clamp((1 - top / vh) * 1.1) * 0.58));
  }
  for (const el of pinned) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    // Starts as the words come in, done with a little of the pin to spare.
    const end = Math.max(1, r.height - vh) - vh * 0.15;
    el.style.setProperty('--p', String(clamp((vh * 0.45 - r.top) / (vh * 0.45 + end))));
    // Read, then gone, before the words can slide under the nav.
    el.style.setProperty('--out', String(clamp((vh - r.bottom) / (vh * 0.3))));
  }
  for (const el of lit) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    // From the first line at 85% of the screen to the last at 55%.
    el.style.setProperty('--p', String(clamp((vh * 0.85 - r.top) / (r.height + vh * 0.3))));
  }
  for (const el of steps) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    const off = Math.abs(r.top + r.height / 2 - vh * 0.5) / vh;
    el.style.setProperty('--on', String(clamp(1.35 - off * 3.2)));
  }
  for (const el of films) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    el.style.setProperty('--p', String(clamp((vh - r.top) / (vh * 0.85))));
  }
  for (const s of stacks) {
    const r = s.el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    const p = stackAt(s, vh);
    const w = s.panels[0].clientWidth;
    const h = s.panels[0].clientHeight;
    const now = Math.round(p);
    s.el.style.setProperty('--out', String(clamp((vh - r.bottom) / (vh * 0.35))));
    s.panels.forEach((panel, i) => {
      // Each picture rests before it gives way.
      const k = i === 0 ? 1 : clamp((p - (i - 1) - 0.22) / 0.72);
      const t = k * k * (3 - 2 * k);
      const next = clamp(p - i);
      panel.style.visibility = t > 0 && next < 1 ? 'visible' : 'hidden';
      panel.style.setProperty('--t', String(t));
      panel.style.setProperty('--next', String(next));
      if (t > 0 && t < 1) {
        const tall = Math.max(1, Math.hypot(w, h) * 1.18 * t ** (w < h ? 3.5 : 2.7));
        const scale = tall / MARK_H;
        const pivot = MARK_W / 2 + 17 * clamp((t - 0.45) / 0.45);
        s.path.setAttribute(
          'transform',
          `translate(${w / 2 - pivot * scale} ${h / 2 - tall / 2}) scale(${scale})`,
        );
        panel.style.clipPath = s.clip;
      } else panel.style.clipPath = '';
    });
    s.caps.forEach((cap, i) => {
      const d = p - i;
      cap.style.setProperty('--a', String(clamp(1 - (Math.abs(d) - 0.24) / 0.2)));
      cap.style.setProperty('--d', String(d));
      cap.classList.toggle('is-now', i === now);
    });
    if (s.count)
      s.count.textContent = `${String(now + 1).padStart(2, '0')} / ${String(s.panels.length).padStart(2, '0')}`;
  }
}

let ticking = false;
const request = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    if (!reduced.matches) frame();
  });
};

/** A statement too tall for the screen scrolls by instead of being pinned. */
function measure() {
  // A hero taller than the screen is held by its foot, so all of it is seen.
  hold?.style.setProperty('--hold-top', `${Math.min(0, innerHeight - hold.offsetHeight)}px`);
  for (const el of pinned) {
    const kids = el.querySelector<HTMLElement>('[data-roll-inner]')?.children;
    if (!kids?.length) continue;
    // The words themselves, not the full-screen box they are centred in.
    const words =
      kids[kids.length - 1].getBoundingClientRect().bottom - kids[0].getBoundingClientRect().top;
    el.classList.toggle('is-tall', words > innerHeight - 170);
  }
}

function start() {
  root.classList.toggle('roll-js', !reduced.matches);
  if (reduced.matches) {
    stacks.forEach((s) =>
      s.panels.forEach((p) => {
        p.style.visibility = '';
        p.style.clipPath = '';
      }),
    );
    return;
  }
  measure();
  frame();
}

if (hold || lit.length || pinned.length || steps.length || stacks.length) {
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', () => {
    if (!reduced.matches) measure();
    request();
  });
  addEventListener('load', () => (start(), request()));
  reduced.addEventListener('change', start);
  // Tabbing back into the hero brings the hero back.
  hold?.addEventListener('focusin', () => {
    if (!reduced.matches && over && over.getBoundingClientRect().top < innerHeight * 0.55)
      scrollTo({ top: 0, behavior: 'instant' });
  });
  // Tabbing to a picture's link brings that picture up.
  for (const s of stacks)
    s.caps.forEach((cap, i) =>
      cap.addEventListener('focusin', () => {
        if (reduced.matches || Math.round(stackAt(s, innerHeight)) === i) return;
        const r = s.el.getBoundingClientRect();
        const top = r.top + scrollY + ((r.height - innerHeight) * i) / (s.panels.length - 1);
        scrollTo({ top, behavior: 'instant' });
      }),
    );
  start();
}
