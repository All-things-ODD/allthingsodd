// Progressive-enhancement submit for the "Work with ODD" business-enquiry
// form, posting to /api/business-enquiry on the Growth OS Worker (see
// ../odd-growth-os's worker/src/index.ts and this repo's api-base.ts for
// why it's a cross-origin absolute URL, not same-origin). No API key or
// vendor SDK here — this is a plain fetch to our own endpoint, which is
// what actually holds the Attio secret.
import { lanePhrase } from './venue-lanes';
import { captureSubmitSource } from './utm';
import { API_BASE } from './api-base';
import { trackEvent } from './analytics';
import { postJson, failureText, keepInView } from './post-json';
import { turnstileHeaders } from './turnstile';

// The Worker copies every enquiry to this inbox (CLAUDE.md, Growth OS).
const FALLBACK_EMAIL = 'hello@oddfest.co';

const form = document.getElementById('workEnquiryForm');
if (form instanceof HTMLFormElement) {
  const status = form.querySelector<HTMLElement>('.form-status');

  // Product-specific pages (ODDagency, Membership, ...) link here with
  // ?interest=<../odd-growth-os/schemas/products.yml value> so a visitor coming from "Bring
  // us a brief" lands with the right option already selected, instead of a
  // blank dropdown that loses the context they arrived with.
  const interestSelect = form.querySelector<HTMLSelectElement>('#we-interest');
  const params = new URLSearchParams(window.location.search);
  const requestedInterest = params.get('interest');
  if (interestSelect && requestedInterest) {
    const match = Array.from(interestSelect.options).find((o) => o.value === requestedInterest);
    if (match) interestSelect.value = requestedInterest;
  }

  // "Explore partnerships" leads to this page's own form with the choice made.
  // From here that needs no new page: choose it and go down.
  document
    .querySelectorAll<HTMLAnchorElement>('main a[href^="/work-with-odd/?interest="]')
    .forEach((a) =>
      a.addEventListener('click', (e) => {
        if (!interestSelect || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        interestSelect.value = new URL(a.href).searchParams.get('interest') ?? '';
        interestSelect.dispatchEvent(new Event('change', { bubbles: true }));
        history.pushState(null, '', '#enquiry-form');
        document.getElementById('enquiry-form')?.scrollIntoView();
      }),
    );

  // ODDspace's two CTAs ("Become a member" / "Organise an event") both share
  // the single `oddspace` interest value (the Worker's products.yml enum
  // isn't touched by this website-only change) but mean genuinely different
  // things — neither a personal member nor someone enquiring about renting
  // the space for an event is necessarily part of a business, so both
  // shouldn't be asked for a "work email" and a required "organisation" as
  // though they were. `requestedIntent` is carried through to the Worker
  // below (see ../../odd-growth-os/worker/src/validate.ts's `intent` field)
  // — Attio has no dedicated structured field for it today, so it lands in
  // the same human-readable submission note goal/timing/referrer already
  // do, not silently folded into the visitor's own free-text message.
  // `studio` added 2026-09-21. /oddstudio has linked here with
  // ?interest=oddspace&intent=studio from two places since that page was
  // built, and neither this gate nor the Worker's INTENTS set recognised the
  // value — so every ODDstudio enquiry arrived as a bare `interest=oddspace`,
  // indistinguishable from someone renting the gallery for an evening, and
  // was additionally asked for a work email and a required organisation.
  // A solo musician booking studio time is exactly who that friction was
  // supposed to spare. The Worker half shipped in ../odd-growth-os
  // (validate.ts's INTENTS) and both halves are needed: the frontend gate
  // below is the only reason an unrecognised value was not already being
  // rejected with a 400.
  const INTENTS = ['membership', 'event', 'studio'] as const;
  const requestedIntent = params.get('intent');
  const intent = INTENTS.find((i) => i === requestedIntent);

  // The dropdown's ODDstudio entry (2026-09-24) — a UI-only value, translated
  // below into the interest/intent pair the Worker and Attio actually know.
  // Kept in sync by hand with WorkEnquiryForm.astro's STUDIO_OPTION.
  const STUDIO_OPTION = 'oddstudio';
  // /oddstudio still deep-links with ?interest=oddspace&intent=studio, because
  // every ?interest= value on the site has to be a real products.yml product
  // (CLAUDE.md, Growth OS integration). Land those visitors on the option they
  // came for rather than on the broader "ODDspace" one.
  if (intent === 'studio' && interestSelect) interestSelect.value = STUDIO_OPTION;
  const isStudio = () => intent === 'studio' || interestSelect?.value === STUDIO_OPTION;

  // Neither a personal member, someone renting the space for an evening, nor a
  // solo musician booking studio time is necessarily part of a business, so
  // none of them should be asked for a "work email" and a required
  // "organisation" as though they were.
  const relaxForIndividual = () => {
    const emailLabel = form.querySelector<HTMLLabelElement>('#we-email-label');
    const orgLabel = form.querySelector<HTMLLabelElement>('#we-org-label');
    const orgInput = form.querySelector<HTMLInputElement>('#we-org');
    if (emailLabel) emailLabel.textContent = 'Email';
    if (orgLabel) orgLabel.textContent = 'Organisation (leave blank if applying as an individual)';
    if (orgInput) orgInput.required = false;
  };
  if (intent || isStudio()) relaxForIndividual();
  // Picking ODDstudio here is the same person as arriving from /oddstudio. Not
  // reversed on a later change: re-imposing a required field someone has
  // already walked past is worse than accepting a blank organisation, which
  // the Worker handles anyway.
  interestSelect?.addEventListener('change', () => {
    if (isStudio()) relaxForIndividual();
  });

  // The venue rate calculator (2026-09-24) links here with ?lane=&offer=
  // after someone has priced their own event on /oddspace/venue. Open the
  // message with what they already chose, so the first reply can be about
  // the date instead of re-establishing who they are. The phrases come from
  // a fixed list (venue-lanes.ts), never from the link itself.
  const phrase = lanePhrase(params.get('lane'), params.get('offer'));
  const goal = form.querySelector<HTMLTextAreaElement>('#we-goal');
  if (goal && !goal.value && phrase) {
    goal.value = `Booking the space ${phrase}.\n\n`;
  }

  const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  let sending = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!status || sending) return;
    sending = true;
    submitBtn?.setAttribute('disabled', 'true');
    status.textContent = 'Sending…';
    const inView = keepInView(status);

    const fields = Object.fromEntries(new FormData(form));
    const studio = isStudio();
    const payload = {
      ...fields,
      // See STUDIO_OPTION above: `oddstudio` is not a product the Worker or
      // Attio recognise, so it never leaves the browser under that name.
      ...(studio ? { interest: 'oddspace', intent: 'studio' } : intent ? { intent } : {}),
      ...captureSubmitSource(),
    };
    const interest = (payload as { interest?: string }).interest;

    // One POST: the Worker writes Attio and emails partners@ itself.
    const result = await postJson(
      `${API_BASE}/api/business-enquiry`,
      payload,
      await turnstileHeaders(form),
    );
    if (result.kind === 'ok') {
      status.textContent = result.message;
      trackEvent('business_enquiry_submit', { product_interest: interest });
      form.reset();
    } else {
      status.textContent =
        result.kind === 'refused'
          ? result.message
          : failureText(result.kind, `email ${FALLBACK_EMAIL}`);
      // A lost business enquiry is the most expensive failure on the site and
      // it had no event: a broken Worker and a quiet week looked the same.
      trackEvent('business_enquiry_error', {
        product_interest: interest,
        error_kind:
          result.kind === 'refused'
            ? 'rejected'
            : result.kind === 'timeout'
              ? 'timeout'
              : 'network',
      });
    }
    inView();
    sending = false;
    submitBtn?.removeAttribute('disabled');
  });

  // Rendered disabled (WorkEnquiryForm.astro) until this handler exists.
  submitBtn?.removeAttribute('disabled');

  // See contact-form.ts — readiness flag so a test can wait for the submit
  // handler rather than race the module script that attaches it.
  form.dataset.ready = 'true';
}

export {};
