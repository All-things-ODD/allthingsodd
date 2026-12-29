/**
 * Changes a counter's words. The text node that is there is written over, not
 * swapped for another: each new node has the browser ask every `:has()` rule on
 * <body> and <html> again, and with that restyle the whole page. A clock that
 * ticks once a second did so once a second (School of ODD, 2026-12-26).
 */
export function say(el: Element, words: string) {
  const { firstChild } = el;
  if (firstChild instanceof Text && !firstChild.nextSibling) firstChild.data = words;
  else el.textContent = words;
}
