/**
 * concept/scroll-home (2026-12-22, Aki): each name on the stage arrives in its
 * own way (StageName.astro has the movements, all CSS). This says whose turn it
 * is, and works out where the words of "Work with ODD" stand when they are in
 * the wrong order, since that depends on how the line breaks.
 */
import { fullStops } from './full-stop';

const place = (name: HTMLElement) => {
  const words = [...name.querySelectorAll<HTMLElement>('[data-word]')];
  if (words.length !== 3) return;
  const at = words.map((w) => ({ x: w.offsetLeft, y: w.offsetTop, w: w.offsetWidth }));
  // The line's own word space, from whichever two words share a line.
  const k = at[0].y === at[1].y ? 0 : 1;
  const space = at[k].y === at[k + 1].y ? at[k + 1].x - at[k].x - at[k].w : 0;
  let x = 0;
  // Last word first, first word last, the lines broken where they are.
  [2, 1, 0].forEach((word, slot) => {
    if (slot && at[slot].y !== at[slot - 1].y) x = 0;
    words[word].style.setProperty('--x', `${x - at[word].x}px`);
    words[word].style.setProperty('--y', `${at[slot].y - at[word].y}px`);
    x += at[word].w + space;
  });
  name.toggleAttribute('data-one-line', at[0].y === at[2].y);
};

/**
 * One scene can be reached, the others are inert. The words of a scene that
 * goes take the focus with them, so an arrow key pressed on a scene's button
 * left the Tab key to start over from the top (2026-12-25). It goes on to the
 * new scene's button, and only from inside the scene left behind. That button
 * may not be on screen yet, so it is asked again until it is; a focus that has
 * gone somewhere else meanwhile stays there.
 */
export function onlyScene(caps: HTMLElement[]) {
  // The browser lets go as soon as the words are out of sight, before the next
  // scene is on: what had the focus is remembered from when it got it.
  let held: Element | null = null;
  let ring = false; // only for somebody who had one
  addEventListener('focusin', (e) => {
    held = e.target as Element;
    ring = held.matches(':focus-visible');
  });
  addEventListener('pointerdown', () => (held = null), { passive: true, capture: true });
  const free = () => {
    const at = document.activeElement;
    return !at || at === document.body || at === held;
  };
  return (active: number) => {
    const inside = free() && caps.some((c, i) => i !== active && c.contains(held));
    caps.forEach((c, i) => c.toggleAttribute('inert', i !== active));
    if (!inside) return;
    let tries = 40;
    const hand = () => {
      if (!held || !free()) return;
      const link = caps
        .find((c) => c.isConnected && !c.inert)
        ?.querySelector<HTMLElement>('[data-stage-link]');
      link?.focus({ preventScroll: true, focusVisible: ring } as FocusOptions);
      if (link && document.activeElement !== link && tries--) window.setTimeout(hand, 50);
    };
    hand();
  };
}

/**
 * `there`: the name has been on screen all along (the page was put in place of
 * the one before it, soft-nav.ts), so it does not arrive a second time.
 */
export function sayName(caps: HTMLElement[], isOn: (i: number) => boolean, there = false) {
  fullStops(caps.flatMap((c) => [...c.querySelectorAll<HTMLElement>('.stage-statement')]));
  caps.forEach((cap, i) => {
    const name = cap.querySelector<HTMLElement>('[data-stage-logo]');
    if (!name) return;
    const on = isOn(i) && !there;
    if (on && !name.classList.contains('is-said')) place(name);
    name.classList.toggle('is-said', on);
  });
}
