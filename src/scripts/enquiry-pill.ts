/**
 * The way to the enquiry form (EnquiryPill.astro): shown from the first words
 * after the hero until the form, or the closing ask, is on screen.
 *
 * Imports from screen.ts on purpose: a script that stands alone is inlined, and
 * the CSP header has no room for one more hash (scripts/security-headers.mjs).
 */
import { screenH } from './screen';

const ABOVE = 100_000;
const pill = document.querySelector<HTMLElement>('[data-enquiry-pill]');
const from = document.querySelector('[data-roll-over]');
const until = pill && document.querySelector(pill.dataset.enquiryPill!);
if (pill && from && until) {
  // Past: its top edge has come above the lower third of the screen. All that is
  // above the screen counts as on it, or a jump over an element goes unseen.
  const past = new Map<Element, boolean>();
  const watch = new IntersectionObserver(
    (entries) => {
      for (const e of entries) past.set(e.target, e.isIntersecting);
      pill.classList.toggle('is-shown', !!past.get(from) && !past.get(until));
    },
    { rootMargin: `${ABOVE}px 0px ${Math.round(screenH() * -0.35)}px 0px` },
  );
  watch.observe(from);
  watch.observe(until);
}

// "Explore partnerships" leads to this page's own form with the choice made
// (?interest=…). From here that needs no new page: choose it and go down.
const form = document.getElementById('enquiry-form');
const select = form?.querySelector<HTMLSelectElement>('#we-interest');
if (form && select)
  document
    .querySelectorAll<HTMLAnchorElement>('main a[href^="/work-with-odd/?interest="]')
    .forEach((a) =>
      a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        select.value = new URL(a.href).searchParams.get('interest') ?? '';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        history.pushState(null, '', '#enquiry-form');
        form.scrollIntoView();
      }),
    );
