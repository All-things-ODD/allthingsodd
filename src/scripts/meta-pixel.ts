// Meta Pixel loader + Lead helper. Same contract as analytics.ts (GA4): no
// request to Meta at all, not even for fbevents.js, until the visitor has
// accepted the `marketing` category. What it is called and why is declared in
// consent-config.ts's `marketing` category.
//
// Only two things are ever sent: PageView on load, and `Lead` when an ODDspace
// enquiry is successfully submitted (trackLead). A page put in without a new
// document has its PageView from soft-nav.ts, once, and disablePushState keeps
// that change and the dialogs' hash changes from sending another.
import { META_PIXEL_ID } from './analytics-config';
import { hasSecretFragment, SECRET_QUERY_PARAMS } from './analytics';
import { hasConsent, onConsentChange } from './consent';

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean };
    _fbq?: Window['fbq'];
  }
}

let loaded = false;

function loadPixel(): void {
  if (loaded || !META_PIXEL_ID) return;
  // The pixel sends the full page URL, query string included, and unlike GA4
  // (analytics.ts) it is not rewritten here. A page whose URL carries a ticket
  // order_token or Stripe session_id therefore gets no pixel at all, nor does a
  // page reached from one (referrer, below). The confirmation page scrubs those
  // parameters from the address bar as soon as it starts, which can happen
  // before this runs, so that page is skipped by path as well.
  const current = new URL(window.location.href);
  if (SECRET_QUERY_PARAMS.some((param) => current.searchParams.has(param))) return;
  if (hasSecretFragment(current)) return;
  if (current.pathname.startsWith('/tickets/confirmation')) return;
  // Unlike GA4, the pixel controls its own URL and form-page collection.
  // Keep the private application flow free of it, even after the resume
  // script has removed the bearer link from the address bar.
  if (current.pathname.replace(/\/$/, '') === '/school-of-odd/apply') return;
  // fbevents.js also sends document.referrer. If the confirmation page could not
  // scrub its URL (no session storage), the next page's referrer is that full
  // token URL.
  if (document.referrer) {
    try {
      const referred = new URL(document.referrer, window.location.origin);
      if (SECRET_QUERY_PARAMS.some((param) => referred.searchParams.has(param))) return;
      if (hasSecretFragment(referred)) return;
    } catch {
      // Unparsable: no parameter to read, so nothing to refuse on.
    }
  }
  loaded = true;
  // Meta's own stub, unrolled. Calls queue as `arguments` objects until
  // fbevents.js arrives and replays them; same constraint as gtag (see
  // analytics.ts) — a rest-parameter array is not what the library reads.
  type Stub = NonNullable<Window['fbq']> & { callMethod?: (...args: unknown[]) => void };
  const fbq = function () {
    // fbevents.js adds callMethod once it has loaded.
    // eslint-disable-next-line prefer-rest-params
    if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments as unknown as unknown[]);
    // eslint-disable-next-line prefer-rest-params
    else fbq.queue!.push(arguments);
  } as unknown as Stub & { push: unknown; version: string; disablePushState: boolean };
  fbq.push = fbq;
  fbq.version = '2.0';
  fbq.queue = [];
  fbq.loaded = true;
  // Meta's script otherwise sends a PageView on every history.pushState,
  // including the hash the enquiry dialogs push when they open.
  fbq.disablePushState = true;
  window.fbq = window._fbq = fbq;
  // Off before init: Meta's automatic button-click and page-metadata events
  // are not part of what the visitor consented to or what /privacy declares.
  window.fbq('set', 'autoConfig', false, META_PIXEL_ID);
  window.fbq('init', META_PIXEL_ID);
  window.fbq('track', 'PageView');
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(script);
}

/** Expires the pixel's first-party cookies: host-only and on the registrable
 *  domain, where fbevents.js sets them. */
function clearPixelCookies(): void {
  const root = `.${window.location.hostname.split('.').slice(-2).join('.')}`;
  for (const name of ['_fbp', '_fbc']) {
    for (const domain of ['', `; domain=${root}`]) {
      document.cookie = `${name}=; path=/; max-age=0${domain}`;
    }
  }
}

/** Called once per page load from ConsentBanner.astro. Subscribing (not
 *  reading storage once) makes an in-banner Accept start the pixel on the
 *  same page view. fbevents.js cannot be unloaded, so withdrawal revokes its
 *  consent, deletes the cookies it set, and takes full effect on the next load
 *  (the stored value is cleared first); trackLead re-checks consent on every
 *  call. */
export function initMetaPixel(): void {
  onConsentChange((state) => {
    if (state.marketing) return loadPixel();
    window.fbq?.('consent', 'revoke');
    clearPixelCookies();
  });
}

/** `Lead` on a successful enquiry. `contentName` must be a fixed label, never
 *  anything the visitor typed. No-op without marketing consent. */
export function trackLead(contentName: string): void {
  if (typeof window.fbq !== 'function' || !hasConsent('marketing')) return;
  window.fbq('track', 'Lead', { content_name: contentName });
}
