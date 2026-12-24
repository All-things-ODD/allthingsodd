// The cookie declaration — the single source of truth for what this site
// stores on a visitor's device, in which consent category, and why.
//
// This file is deliberately pure data with no browser API in it, because it
// is imported from two places that cannot share a runtime: `consent.ts` (in
// the browser, to decide what a stored choice actually unlocks) and
// `src/pages/privacy.astro` (at build time, to render the declaration table).
// Cookiebot generates that table by crawling the site; we don't have a
// crawler, so the equivalent guarantee here is that the banner and the
// privacy page are rendered from this same array. A tracker added to the
// site without an entry here is a bug, and the reason the table can't
// silently drift out of date is that removing an entry also removes the
// toggle that gates it.
//
// Category names follow Cookiebot's four (necessary / preferences /
// statistics / marketing) on purpose — it is the vocabulary Finnish and EU
// guidance is written in, the one oddfest.co already uses via Cookiebot, and
// the one a visitor who has seen any other EU cookie banner will recognise.

// Four entries were missing until 2026-09-21 — odd_tickets_cart_v1,
// odd_tickets_order_token_v1, odd_submit_source_v1 and
// odd_tickets_purchase_reported_v1, all added to the site after the
// 2026-09-03 rebuild of this declaration and none of them registered here.
// That is exactly the failure the paragraph above says is a bug, and
// /privacy's claim to list everything was false for as long as it lasted.
// The purchase-report key sits under `statistics` rather than `necessary`
// because it exists only to serve GA4 — and since the same date it is only
// written once statistics consent exists (tickets/confirmation.ts).

export type ConsentCategory = 'necessary' | 'preferences' | 'statistics' | 'marketing';

/** Where a value is kept. Only `cookie` is a cookie in the legal sense, but
 *  ePrivacy Article 5(3) covers "storing information, or gaining access to
 *  information already stored, in the terminal equipment of a subscriber" —
 *  which is storage-agnostic, so localStorage and sessionStorage belong in
 *  the declaration too. Most cookie banners quietly omit them. */
export type StorageKind = 'cookie' | 'localStorage' | 'sessionStorage';

export interface StorageEntry {
  name: string;
  provider: string;
  purpose: string;
  /** Human-readable, not a duration string — "Until the tab is closed" is
   *  more use to a reader than "session". */
  retention: string;
  kind: StorageKind;
  /** Where it is set, when that is not "everywhere". Keeps the declaration
   *  honest about things like Stripe, which only ever loads on checkout. */
  scope?: string;
}

export interface CategoryDeclaration {
  id: ConsentCategory;
  label: string;
  /** Shown next to the toggle in the banner and as the row intro on the
   *  privacy page — one sentence, plain language, no legal register. */
  summary: string;
  /** Necessary cannot be switched off, and the banner renders it as a fixed
   *  "always on" row rather than a disabled checkbox, which reads as
   *  something broken. */
  alwaysOn?: boolean;
  entries: StorageEntry[];
}

/** The GA4 cookie names are `_ga` plus one per measurement ID, where the
 *  suffix is the ID with its `G-` prefix dropped. Derived rather than
 *  hardcoded so rotating the property in analytics-config.ts can't leave a
 *  wrong cookie name published on the privacy page. */
function ga4CookieNames(measurementId: string | null): string {
  if (!measurementId) return '_ga';
  return `_ga, _ga_${measurementId.replace(/^G-/, '')}`;
}

export function buildDeclaration(
  measurementId: string | null,
  metaPixelId: string | null = null,
): CategoryDeclaration[] {
  return [
    {
      id: 'necessary',
      label: 'Necessary',
      summary: 'Needed for the site to work. These are never optional and never used to track you.',
      alwaysOn: true,
      entries: [
        {
          name: 'odd_consent_v3',
          provider: 'ODD (this site)',
          purpose:
            'Remembers the choices you make in this banner so you are not asked on every page.',
          retention: 'Until you clear it or change your choices',
          kind: 'localStorage',
        },
        {
          name: 'oddNewsletterPopupSeen',
          provider: 'ODD (this site)',
          purpose:
            'Records that the newsletter invitation has already been shown, or that you already get the newsletter (you signed up, or arrived from one of its links), so it is not shown to you again.',
          retention: 'Until you clear it',
          kind: 'localStorage',
        },
        {
          name: 'odd_tickets_cart_v1',
          provider: 'ODD (this site)',
          purpose:
            'Remembers which tickets you have chosen, so your selection survives moving between the ticket page and the checkout page. Cleared once an order is complete.',
          retention: 'Until you clear it, or your order completes',
          kind: 'localStorage',
          scope: 'Only if you choose a ticket',
        },
        {
          name: 'odd_tickets_order_token_v1',
          provider: 'ODD (this site)',
          purpose:
            'Identifies your own ticket order, so the confirmation page can show it to you after you pay — including if you reload the page.',
          retention: 'Until the browser tab is closed',
          kind: 'sessionStorage',
          scope: 'Only from the ticket checkout onwards',
        },
        {
          name: 'odd_submit_source_v1',
          provider: 'ODD (this site)',
          purpose:
            'Records the page you send a form from, any campaign tags in its address and the site that linked to it, and sends them with that form, so we can tell where an enquiry came from. Written only at the moment you submit a form, never on arrival; a second form sent from the same tab reports the same source.',
          retention: 'Until the browser tab is closed',
          kind: 'sessionStorage',
          scope: 'Only when you submit a form',
        },
        {
          name: 'odd_soo_application_v1',
          provider: 'ODD (this site)',
          purpose:
            'Keeps your School of ODD application on this device while you work on it, so nothing is lost if you close the page.',
          retention: 'Until you start over or clear your browser storage.',
          kind: 'localStorage',
          scope: 'Only on the School of ODD application',
        },
        // concept/scroll-home (2026-12-24): what the homepage's stage keeps.
        // None of it leaves the device or says who you are.
        {
          name: 'odd-stage-seen',
          provider: 'ODD (this site)',
          purpose:
            'Records that the homepage has already opened once in this tab, so its opening is not played again each time you come back to it.',
          retention: 'Until the browser tab is closed',
          kind: 'sessionStorage',
          scope: 'Only on the homepage',
        },
        {
          name: 'odd-stage-handoff',
          provider: 'ODD (this site)',
          purpose:
            'Keeps the picture a film was on when you move between the homepage and one of its pages, so the film carries on from there instead of starting over. Removed as soon as the next page has read it.',
          retention: 'Until the next page opens, or the browser tab is closed',
          kind: 'sessionStorage',
          scope: 'Only when you move between the homepage and one of its pages',
        },
        {
          name: 'odd-slide',
          provider: 'ODD (this site)',
          purpose:
            'Records that this phone could not keep up with the way the homepage changes from one scene to the next, so a simpler change is used for the rest of the visit.',
          retention: 'Until the browser tab is closed',
          kind: 'sessionStorage',
          scope: 'Only on the homepage, on a phone',
        },
        {
          name: 'odd-held',
          provider: 'ODD (this site)',
          purpose:
            'Records that you have held the picture on the homepage still, so the line that says you can is not shown again.',
          retention: 'Until you clear it',
          kind: 'localStorage',
          scope: 'Only on the homepage',
        },
        {
          name: '__stripe_mid, __stripe_sid',
          provider: 'Stripe Payments Europe, Ltd.',
          purpose:
            'Fraud prevention and payment security. Set by Stripe when a payment form is opened; without them a card payment cannot be completed safely.',
          retention: '1 year (__stripe_mid) / 30 minutes (__stripe_sid)',
          kind: 'cookie',
          scope: 'Only on the ticket checkout page',
        },
      ],
    },
    {
      id: 'preferences',
      label: 'Preferences',
      summary:
        'Lets embedded content from other services load. We do not currently embed any — this category is listed so one cannot be added quietly.',
      // Emptied 2026-09-11: the Google Calendar embed on /oddspace was this
      // category's only entry, and that page now publishes a hand-kept list
      // of events instead (see src/pages/oddspace.astro). An empty entries
      // array collapses the whole category out of the banner via
      // togglableCategories() below — the same contract `statistics` has
      // when no GA4 property is configured — so a visitor is no longer asked
      // to decide about an embed that no longer exists. Re-adding an embed
      // means re-adding its entry here, which restores the toggle.
      entries: [],
    },
    {
      id: 'statistics',
      label: 'Statistics',
      summary:
        'Anonymous usage measurement, so we can see which parts of the site are actually useful.',
      // Empty when no GA4 property is configured, which collapses the whole
      // category out of the banner via togglableCategories() below — the
      // same "ships inert until configured" contract analytics-config.ts
      // has always had, now expressed once instead of in two places.
      entries: !measurementId
        ? []
        : [
            {
              name: ga4CookieNames(measurementId),
              provider: 'Google Ireland Limited (Google Analytics 4)',
              purpose:
                'Counts visits and page views and distinguishes one visitor from another, so we can see which pages people use. IP addresses are anonymised. Nothing is requested from Google at all until you accept this category.',
              retention: '2 years',
              kind: 'cookie',
            },
            {
              name: 'odd_tickets_purchase_reported_v1',
              provider: 'ODD (this site)',
              purpose:
                'Records that a completed order has already been counted, so reloading the confirmation page does not count the same purchase twice.',
              retention: 'Until the browser tab is closed',
              kind: 'sessionStorage',
              scope: 'Only on the ticket confirmation page',
            },
          ],
    },
    {
      id: 'marketing',
      label: 'Marketing',
      // Empty when no Meta Pixel is configured, which collapses the category
      // out of the banner via togglableCategories() — same contract as
      // `statistics` above.
      summary: !metaPixelId
        ? 'Advertising and cross-site tracking. We do not currently use any — this category is listed so it cannot be added quietly.'
        : 'Lets the Meta Pixel measure whether our ads lead to enquiries and ticket interest. Nothing is requested from Meta until you accept this category.',
      entries: !metaPixelId
        ? []
        : [
            {
              name: '_fbp, _fbc',
              provider: 'Meta Platforms Ireland Ltd (Meta Pixel)',
              purpose:
                'Measures whether our ads on Facebook and Instagram lead to enquiries and ticket interest. Meta receives the page you view, your IP address and browser details, and a cookie identifier it can link to your Meta account if you have one; when you send an ODDspace enquiry it is told that one was sent, never what you wrote. _fbc is only set if you arrive through a link from Facebook or Instagram that carries the fbclid click identifier, such as an ad. Nothing is requested from Meta at all until you accept this category.',
              retention: '3 months',
              kind: 'cookie',
            },
          ],
    },
  ];
}

/** Categories a visitor is actually asked about: everything that is not
 *  always-on and has at least one real entry. An empty category (marketing,
 *  today) is documented on the privacy page but never rendered as a toggle —
 *  a switch that controls nothing is worse than no switch, and the moment
 *  something is added to it the toggle appears on its own. */
export function togglableCategories(declaration: CategoryDeclaration[]): CategoryDeclaration[] {
  return declaration.filter((category) => !category.alwaysOn && category.entries.length > 0);
}
