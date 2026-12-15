// @ts-check
import { defineConfig } from 'astro/config';

import sitemap from '@astrojs/sitemap';
import securityHeaders from './scripts/security-headers.mjs';

// https://astro.build/config
export default defineConfig({
  // The production domain, cut over from odd-field-guide.surge.sh on
  // 2026-09-03 (see docs/deployment.md#domain-migration). This single value
  // is where every public absolute URL on the site comes from — canonical
  // links and og:url (Layout.astro), og:image/twitter:image (Layout.astro),
  // Organization/WebSite JSON-LD (StructuredData.astro), the Media page's
  // copyable press URL (media.astro), and the generated sitemap. Changing it
  // here changes all of them; there are no hardcoded production hostnames in
  // src/. The one place that does NOT read from it is public/robots.txt
  // (a static file Astro copies verbatim) — update its Sitemap: line too.
  site: 'https://allthingsodd.co',

  integrations: [
    // dist/_headers for Cloudflare: HSTS, CSP with inline-script hashes, etc.
    securityHeaders(),
    sitemap({
      // The two transient ticketing pages carry <meta name="robots"
      // content="noindex"> (Layout.astro's `noindex` prop) — a checkout form
      // and a per-order confirmation screen, neither of which is a page
      // anyone should land on from search. Listing them in the sitemap while
      // telling crawlers not to index them is a contradiction Search Console
      // reports as "Indexed, though blocked" / "Excluded by noindex" noise,
      // and it would follow the site onto the new domain as day-one errors.
      // 2026-12-15: ODDference returns in spring 2028, so /tickets (now a "sales are
      // closed" note) and /tickets/terms (kept for existing buyers' refunds,
      // not a landing page) are out as well.
      // Everything else — the real content pages — stays in. Keep in sync with
      // the pages that pass `noindex` to Layout.
      // /brand-book/ is `noindex` for the same reason: a working document
      // for designers, partners and agents, not a page for search (2026-09-18).
      // /impact-report-2026/ is hidden the same way (2026-10-29): `noindex`, no
      // link from any page, shared by URL only. /oddference/speakers/ the same
      // way (2026-11-25): the speakers' own page, shared with them by link.
      // /oddtheatre/ the same way (2026-12-02): ODDfest 2027's closing night, a
      // live-but-hidden draft shared by link.
      // /membership/ is a redirect stub (src/pages/membership.astro), not a page.
      // Exact pathname match: endsWith('/membership/') would also drop
      // /oddspace/membership/.
      filter: (page) =>
        ![
          '/tickets/',
          '/tickets/checkout/',
          '/tickets/confirmation/',
          '/tickets/terms/',
          '/brand-book/',
          '/impact-report-2026/',
          '/membership/',
          '/oddference/speakers/',
          '/oddtheatre/',
        ].includes(new URL(page).pathname),
    }),
  ],
});
