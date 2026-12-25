// Progressive-enhancement submit for every newsletter form on the page
// (footer + the timed popup share this one script via NewsletterForm.astro —
// see docs/architecture.md). Replaces the old bare
// `GET .../beehiiv-hosted-page` redirect with a POST to /api/newsletter on
// the Growth OS Worker (../odd-growth-os's worker/src/index.ts; see
// api-base.ts for why this is a cross-origin absolute URL, not same-origin),
// which calls beehiiv's API server-side and preserves UTM/source data the
// redirect never captured.
//
// If JS fails to load or the fetch throws, each form's own `action`/`method`
// attributes are untouched, so a native submit still falls through to the
// original beehiiv-hosted subscribe page — this never leaves a visitor with
// a dead button.
import { captureSubmitSource } from './utm';
import { API_BASE } from './api-base';
import { trackEvent } from './analytics';
import { postJson, keepInView } from './post-json';
import { turnstileHeaders } from './turnstile';

// A form with data-endpoint (see NewsletterForm.astro) is not a newsletter
// signup: it posts there, and only subscribes to the newsletter as well when
// its optional box is ticked. Footer and popup have neither and behave as before.

document.querySelectorAll<HTMLFormElement>('[data-newsletter-form]').forEach((form) => {
  const status = form.parentElement?.querySelector<HTMLElement>('.nl-status');
  const source = form.dataset.source || 'newsletter';
  const endpoint = form.dataset.endpoint;
  const optIn = endpoint
    ? document.querySelector<HTMLInputElement>(`input[data-newsletter-optin][form="${form.id}"]`)
    : null;

  const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  let sending = false;

  form.addEventListener('submit', async (e) => {
    const emailInput = form.querySelector<HTMLInputElement>('input[name="email"]');
    if (!emailInput?.value) return; // let native `required` validation handle it

    e.preventDefault();
    if (!status || sending) return;
    sending = true;
    submitBtn?.setAttribute('disabled', 'true');
    status.textContent = 'Signing up…';
    const inView = keepInView(status);

    const payload = { ...Object.fromEntries(new FormData(form)), source };
    const send = async (path: string) =>
      postJson(
        `${API_BASE}${path}`,
        { ...payload, ...captureSubmitSource() },
        await turnstileHeaders(form),
      );
    const result = await send(endpoint || '/api/newsletter');
    if (result.kind === 'ok') {
      status.textContent = result.message;
      // InterestCounter listens for this and adds the new signature.
      if (endpoint) document.dispatchEvent(new CustomEvent('odd:interest-signed'));
      let subscribed = !endpoint;
      if (endpoint && optIn?.checked) {
        const nl = await send('/api/newsletter');
        subscribed = nl.kind === 'ok';
        if (!subscribed) {
          status.textContent +=
            " We couldn't add you to the newsletter, though. You can sign up in the footer.";
        }
      }
      if (subscribed) trackEvent('newsletter_signup', { signup_source: source });
      // Subscribed: the timed popup has nothing left to ask
      // (newsletter-popup.ts's SEEN_KEY).
      if (subscribed) {
        try {
          localStorage.setItem('oddNewsletterPopupSeen', '1');
        } catch {
          // Storage blocked — the popup may show once more, nothing breaks.
        }
      }
      form.reset();
    } else {
      status.textContent =
        result.kind === 'refused'
          ? result.message
          : result.kind === 'timeout'
            ? "This is taking too long, and we can't tell whether you're signed up. Check your inbox for a welcome email before trying again."
            : "We couldn't sign you up right now. Try again shortly.";
      // The failure path had no event at all, so a beehiiv outage or a
      // rejected address looked identical to nobody trying to sign up.
      trackEvent('newsletter_error', {
        signup_source: source,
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
});

export {};
