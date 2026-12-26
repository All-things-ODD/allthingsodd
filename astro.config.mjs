// @ts-check
import { defineConfig } from 'astro/config';

import sitemap from '@astrojs/sitemap';
import inlineStyles from './scripts/inline-styles.mjs';
import modulePreload from './scripts/module-preload.mjs';
import releasePages from './scripts/release-pages.mjs';
import securityHeaders from './scripts/security-headers.mjs';

// What several pages' scripts share, as a few files and not as seventeen of a few
// hundred bytes (2026-12-25): each had a request and a compression of its own,
// on a line that has little to spare. A group takes along what its files
// import unless a group with a higher priority has it, so the lowest layer
// has the highest number. No page asks for a group it has no use for.
/** @param {string} names */
const scripts = (names) => new RegExp(`/src/scripts/(${names})\\.ts$`);
const SHARED = [
  // Every page.
  {
    name: 'base',
    priority: 4,
    test: /vite\/preload-helper|\/src\/scripts\/(page-scope|consent|analytics|meta-pixel|api-base|utm|post-json|turnstile)\.ts$/,
  },
  // Every page with the site's own menu.
  {
    name: 'site',
    priority: 3,
    test: scripts('tuning|screen|film-file|film-frames|stage-leave|soft-nav'),
  },
  // The homepage and the pages its scenes lead to (roll.ts).
  { name: 'scene', priority: 2, test: scripts('stage-(mark|names)|full-stop') },
  // What the homepage's two stages have in common (stage-start.ts).
  {
    name: 'stage',
    priority: 1,
    test: scripts('stage-(answer|cover|extras|hint|hold|story)|cover-opening'),
  },
];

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

  vite: {
    environments: {
      client: { build: { rolldownOptions: { output: { codeSplitting: { groups: SHARED } } } } },
    },
  },

  integrations: [
    // Every page names the files its scripts import.
    modulePreload(),
    // A page's scripts hold nothing of it once it has been left.
    releasePages(),
    // Its styles stand in the page: no round trip before the first words.
    inlineStyles(),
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
      // Everything else stays in. /tickets/ is a redirect stub now (2026-12-15,
      // ODDference 2027 cancelled), like /membership/. Keep in sync with the pages that pass `noindex` to Layout.
      // /brand-book/ is `noindex` for the same reason: a working document
      // for designers, partners and agents, not a page for search (2026-09-18).
      // /impact-report-2026/ is hidden the same way (2026-10-29): `noindex`, no
      // link from any page, shared by URL only. /oddference/speakers/ is a redirect
      // stub to /oddference/ since 2026-12-15 (2027 speakers' page retired).
      // /oddtheatre/ the same way (2026-12-02): ODDfest 2027's closing night, a
      // live-but-hidden draft shared by link. School of ODD's landing page
      // is public at launch; the application and internal subpages remain hidden.
      // /pictures/ is a proposal the client has not seen yet (2026-12-25).
      // /membership/ is a redirect stub (src/pages/membership.astro), not a page.
      // Exact pathname match: endsWith('/membership/') would also drop
      // /oddspace/membership/.
      filter: (page) =>
        ![
          '/tickets/',
          '/tickets/confirmation/',
          '/brand-book/',
          '/impact-report-2026/',
          '/membership/',
          '/oddference/speakers/',
          '/oddtheatre/',
          '/pictures/',
          '/school-of-odd/companies/',
          '/school-of-odd/welcome/',
          '/school-of-odd/apply/',
        ].includes(new URL(page).pathname),
    }),
  ],
});
