/**
 * concept/scroll-home (2026-12-22, Aki): an ODD headline is a whole sentence and
 * ends in a full stop. When you get to it, the full stop hops. That is all, and
 * nothing else on the page moves like it. The words never wait for it, it is
 * always in its place without JS and with Reduce Motion (global.css .full-stop).
 */
const last = (node: Node): Text | null => {
  for (let c = node.lastChild; c; c = c.previousSibling) {
    if (c instanceof Text && c.data.trim()) return c;
    if (c instanceof Element) {
      const t = last(c);
      if (t) return t;
    }
  }
  return null;
};

/** Gives each sentence's full stop an element of its own. */
export function fullStops(heads: Iterable<HTMLElement>) {
  const out: HTMLElement[] = [];
  for (const el of heads) {
    const text = el.querySelector('.full-stop') ? null : last(el);
    const m = text?.data.match(/^([\s\S]*?)(\S*)\.(\s*)$/);
    if (!text || !m) continue;
    // With its word, so that a line can never break between the two.
    const word = document.createElement('span');
    word.style.whiteSpace = 'nowrap';
    const stop = document.createElement('span');
    stop.className = 'full-stop';
    stop.textContent = '.';
    word.append(m[2], stop);
    text.replaceWith(m[1], word, m[3]);
    out.push(el);
  }
  return out;
}

/** On a page: each one hops as its headline comes to be read. */
export function hopping(heads: Iterable<HTMLElement>) {
  const seen = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.target.classList.toggle('is-read', e.isIntersecting)),
    { rootMargin: '0px 0px -28% 0px', threshold: 0.9 },
  );
  fullStops(heads).forEach((el) => seen.observe(el));
}
