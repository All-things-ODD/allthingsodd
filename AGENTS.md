# All Things ODD — project constitution

```
THIS REPOSITORY IS THE ODD PUBLIC WEBSITE.

Do not implement CRM systems, marketing automation,
cross-system integrations, commercial schemas or Growth OS
infrastructure here.

If a request requires Growth OS work:
1. identify that it belongs to ../odd-growth-os;
2. do not start implementing it in this repository;
3. tell the user the work belongs to Growth OS;
4. switch project/repository before implementation.

Website integrations must stop at a documented API boundary — see
"Growth OS integration" below.
```

Read this before making changes. It's the load-bearing context for how this repo
is meant to be worked on — not generic Astro advice (that's linked at the bottom).

## What this is

**All Things ODD** — the ODD website, at `https://allthingsodd.co`, from the
GitHub repository `ronny-sketch/allthingsodd`.

**Read this before renaming anything.** "All Things ODD" is the name of the
_website/project_: the umbrella home ODD's things live inside. It is not a
new brand and it does not replace `ODD` in public copy. ODD is still the
masterbrand; ODDfest, ODDference, ODDspace and ODDagency are still their own
product names and still get product-first page titles. The phrase belongs in
the site's own identity — `og:site_name`, the WebSite JSON-LD name, the
homepage `<title>`, this repo, this package — and essentially nowhere else in
editorial copy. Do not sweep-replace visible `ODD` with `All Things ODD`.

The project was called **ODD Field Guide** / `odd-field-guide` until
2026-09-04. That identity is retired. It survives only where it names the
retired Surge host (`odd-field-guide.surge.sh`, still published as a
backward-compatibility redirect), the Growth OS Worker's own deployed
hostname, or an explicitly historical record. `scripts/check-identity.mjs`
(run by `npm run quality`) fails the build if it reappears anywhere else.

The site itself is the production rebuild of the ODD website — "Signal &
Ember / Field Guide 005," a co-creation platform site for New Nordic Way rf
(ODDfest, ODDference, ODDspace, Work with ODD). Migrated 2026-08-19 from a
single 13MB hand-authored static
`index.html` (see `../ODD NEW WEBPAGE/` — no longer deployed as of 2026-08-20,
kept only as historical reference) into
Astro + structured content, without losing the original's visual
identity, motion, or interaction design at migration time.

**The site has kept evolving since — deliberately.** Preserve the current
approved ODD design system (`src/styles/`, `docs/design-system.md`) and
intentional design decisions as they stand today; the old hand-authored file
is historical/provenance reference for _why_ something looks the way it does,
not an unconditional visual-parity requirement. A later, deliberate redesign
(a new homepage section, a page flipped to a light theme, a component
reworked) is not a regression to "fix" back toward the old file — when in
doubt, compare against the current live site and this repo's own commit
history, not against the pre-migration single-file build.

**Do not repeat the WordPress detour.** An earlier session built a _different_
site on Next.js + headless WordPress, wired to the wrong app entirely, and it was
scrapped. WordPress is not part of this stack. There is no CMS for now:
CloudCannon was removed on 2026-10-15 before anyone used it. Content is edited
as JSON in `src/content/`, by hand or with an agent, and pushed to `main`.

**V2 (2026-08-20 → present) rebuilt the site's architecture and content
scaffold** — not a redesign, the visual identity above is unchanged — around
what ODD is actually becoming: ODDfest as a distributed/open Creative Week
platform (not a centrally booked festival), ODDference as a flagship event
built on "what can business learn from creative expertise," and a new **Work
with ODD** B2B gateway covering ODDference/Membership/Agency/Partnerships so
those don't compete for one nav slot. See `docs/architecture.md#v2` for the
full reasoning and `docs/editing.md` for what's now editable. Page content
is real, launch-ready copy across every page as of the editorial pass
following V2 — check `src/content/pages/*.json` directly for the current
state of any given field, not this file, if in doubt.

## Architecture

```
GitHub — ronny-sketch/allthingsodd (canonical repo, version history)
  → Astro (production frontend, static output)
  → Cloudflare — allthingsodd.co (production, since 2026-10-15)
  → Surge — odd-field-guide.surge.sh (legacy redirect host only)
```

- **Content** lives in `src/content/pages/*.json` (fixed pages: home,
  oddfest, oddference, oddagency, oddspace, oddspace-membership,
  oddspace-venue, oddstudio, work-with-odd, membership, about, media, contact,
  privacy, and oddfest-2026 — the ODDfest 2026 thank-you page) and
  `src/content/site/global.json` (nav, footer, social, partner/press logos —
  shared across every page). Schema: `src/content.config.ts`.
- **Design system** lives in `src/styles/` — `tokens.css` (color/space/motion
  tokens and the two font families, all with provenance comments — read them
  before adding a value), `typography.css` (the five-step type ladder — see
  `docs/design-system.md#typography`), `layout.css`, `motion.css`.
- **Brand system** lives in `brand/` (2026-09-18). `brand/BRAND-GUIDE.md` is the
  instruction manual for making a new page, campaign, sub-brand, deck or
  poster; `brand/tokens/brand-tokens.json` mirrors `src/styles/` for everything
  that is not the web; `brand/logos/build.py` generates every logo file,
  including the website's own copies in `src/assets/logos/` (never hand-edit
  those); `brand/deck/` is an isolated PowerPoint generator. The designed
  version of all of it is the brand book at `/brand-book/`. See
  `brand/README.md`, and `brand/AUDIT.md` for what the audit changed and why.
- **Components** follow `src/components/{primitives,navigation,media,sections}/`.
  Primitives are dumb and reusable (Logo, Pill, SocialIcon). Sections are
  page-specific composition (Hero, Converge, SubpageRail, AboutPanels, …).
- **Client-side interaction** (mosaic Ken Burns, custom cursor, filmstrip drift,
  magnetic buttons) lives in `src/scripts/*.ts` as small
  vanilla-JS modules, each imported via a `<script src="...">` tag from the
  component that needs it. No framework, no bundler abstraction beyond what
  Astro/Vite already does.
- **Why not a generic page composer:** this is a small bespoke brand site where
  most pages' layouts are genuinely different (home ≠ subpage ≠ about). A
  "drag-and-drop sections" composer would be over-engineering for
  content that doesn't actually recombine — though several section components
  (`FeatureGrid`, `ProgramGrid`, `ParticipateBand`, `SectionIntro`, `CaseGrid`,
  …) are deliberately reused across many pages where the content really is the
  same shape. See `docs/architecture.md`.

## Design-system rules

0. **Read `brand/BRAND-GUIDE.md` before designing anything new.** It carries the
   brand idea, the seven principles and the recipes (new page, new section,
   campaign, new sub-brand, deck, print). The rules below are the
   engineering-side half of the same system.
1. **Tokens first.** A color, spacing value, or easing curve that isn't already
   a token in `src/styles/tokens.css` needs a reason to exist as a new one-off —
   check there before writing a raw value. Font sizes have no one-offs at all:
   text takes one of the five roles in `src/styles/typography.css` (see
   `docs/design-system.md#typography`). Sizes that should grow with the
   desktop root scale (widths, tracks, logos) are written in rem, not px (see
   `docs/design-system.md#desktop-scale`).
2. **Reuse before inventing.** A new card/button/section that looks like an
   existing one should extend that component, not fork a near-duplicate.
3. **Component hierarchy:** tokens → primitives → sections → pages. Pages
   compose sections; sections compose primitives; nothing skips a layer.
4. **Motion respects `prefers-reduced-motion`, always.** Every animation in this
   codebase (CSS `@keyframes`, JS `requestAnimationFrame` loop, or autoplay
   video) has a reduced-motion branch. For video that's
   `src/scripts/autoplay-video.ts`: the poster `<img>` is a real, permanent
   sibling layer and the `<video>` only fades in over it once playback is
   _confirmed_, so reduced motion simply never starts the video (and never
   downloads it) rather than swapping DOM around. It replaced
   `reduced-motion-video.ts` in the 2026-09-02 mobile pass.
5. **An animation may never be the only thing making content visible.**
   `.reveal`'s hidden state is scoped to `html.reveal-js`, which
   `src/scripts/reveal.ts` adds itself — so a script error, a blocked bundle
   or an old browser renders plain visible content instead of a blank page.
   Any new entrance animation follows the same convention: gate the _hidden_
   half on `:global(html.reveal-js)`, and gate the `.in` half too so the
   relative specificity still resolves. See `src/styles/motion.css`.
6. **Shape means something** (2026-09-18). `--radius-pill` for things you act on
   or that label something small (buttons, tags, badges — the mark's own lobe
   shape), `--radius-panel` for surfaces floating over the page, and square for
   everything that holds content. Nested corners derive from `--radius-panel`
   with `calc()`; a new literal radius is a bug. Scrims and shadows are Ink
   (`rgb(14 9 11 / N%)`), never `#000`.
7. **Every vertical gap has one owner** (2026-09-17). Section → section is
   `layout.css`'s `section` rhythm (`--space-section`) — never redeclare section
   padding in a page. Blocks inside a section are spaced by their parent's
   `.flow`, not by their own margins; reusable components carry no outer block
   margin; no `margin-bottom` between blocks, no negative claw-back margins.
   See `docs/design-system.md#spacing`.
8. **No bullet dot, ever** (2026-10-13, Ronny). Not the U+2022 glyph in copy,
   content JSON or a component, and not a round CSS dot as a list marker. A
   list marker is the 0.5rem × 1px hairline dash (`.odsm-list li::before` in
   `src/pages/oddspace/membership.astro`); a meta separator is "·".
   `npm run check:identity` fails on the glyph. See `brand/BRAND-GUIDE.md` §3.

## Copy formatting — no dot-separated word stacks (2026-12-03)

- Never format a person's role, professional title, organisation, discipline or descriptive sentence as a string of words separated by centred dots (middle dot, bullet, bullet operator or similar glyph). **Not even in speaker cards.**
- Use grammatical English instead: "Futurist, artist and AI ethicist", not "Futurist · Artist · AI ethicist"; "Founder and CEO at Lineage Foresight", not "Founder and CEO · Lineage Foresight".
- Speaker-role `tag` fields (e.g. in `oddference.json`) are checked by the Zod content schema, so CI must reject this formatting if someone reintroduces it.
- Treat this as a global editorial preference for new/edited public copy. Existing compact metadata (dates, locations, navigation) has a separate historic design convention; do not extend that convention into speaker roles or prose.

## CMS rules

- Content lives in `src/content/`, presentation lives in `src/components/` —
  never hardcode real editorial copy into a `.astro` file's markup. The one
  documented exception is `/brand-book/` (`src/pages/brand-book.astro` +
  `src/components/brand-book/`): it documents the design system rather than
  publishing editorial content, so its copy lives in the page — and every value
  in it that can drift is read from `brand/tokens/brand-tokens.json` at build
  time instead of retyped. It is `noindex`, out of the nav and out of the
  sitemap.
- Editable copy lives in `src/content/`; implementation detail (CSS classes,
  layout variants, technical config) stays out of content on purpose — see
  `docs/design-system.md` on why raw CSS values are never content.
- The `pages` collection's eleven files are fixed — the routes in
  `src/pages/*.astro` depend on those
  exact filenames. `privacy.json` is the one generic (`legal`) template: a
  second legal document (terms of sale, a code of conduct) is a new JSON file
  plus a two-line route, not a new schema.

## Development rules

- **Inspect before modifying.** This codebase came from a careful line-by-line
  migration of the original hand-authored site — read the component/script
  you're touching fully before changing it, the reasoning is usually in a
  comment.
- **Reuse before inventing.** Check `src/components/primitives/` and
  `src/styles/` before writing new CSS or a new component from scratch.
- Minimal dependencies, minimal client JS, semantic HTML, no framework beyond
  Astro unless an interaction genuinely requires client-side state a vanilla
  script can't reasonably provide.

## Performance & accessibility requirements

- Core Web Vitals targets: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1.
- All images go through `astro:assets` (`<Image>` / `getImage()`), never a raw
  `<img src="/something.jpg">` for content that lives in `src/assets/`.
- Every interactive element needs a visible focus state and a real accessible
  name — check `src/styles/global.css`'s `:focus-visible` rules aren't being
  overridden.
- `prefers-reduced-motion` is not optional — see Design-system rules above.

## Testing requirements

- `npm run check` (Astro + TypeScript), `npm run lint` (ESLint), and
  `npm run build` must all pass before considering a change done.
- `npm test` runs the full Playwright suite against a running preview server
  (`npm run preview` first — see `docs/deployment.md#local-preview`, this
  project's dev/preview servers are managed background daemons, not
  foreground processes, so Playwright doesn't own their lifecycle). Two
  suites, twelve browser projects total:
  - `tests/visual/pages.spec.ts` — full-page screenshot regression + a
    per-route console-error check, one engine per breakpoint (mobile →
    wide). A layout/structure change that intentionally changes a page's
    appearance needs `npm run test:update-snapshots` and the new screenshots
    committed alongside it — see `docs/architecture.md#visual-regression`.
  - `tests/functional/interactions.spec.ts` — real interaction QA (nav
    clicks, mobile menu open/close/Escape, external-link attributes, 404
    routing) run across chromium, firefox, _and_ webkit — see
    `playwright.config.ts`'s `functional-*` projects. This is what actually
    catches a cross-browser interaction bug; the visual suite alone can't.
  - `tests/mobile/*.spec.ts` — mobile QA **with motion enabled**, on
    Chromium and WebKit (`mobile-motion-*` projects). Added 2026-09-02
    because every other project inherits this config's global
    `reducedMotion: 'reduce'`, under which motion.css keeps all `.reveal`
    content visible unconditionally — so no existing test could see a
    reveal, video or touch defect at all. Covers: nothing left invisible
    after a real-speed scroll, tall reveal targets, per-route/per-width
    overflow with the offending element named, the video lifecycle
    (poster-before-playback, refused autoplay, failed fetch, offscreen
    pause), mobile nav, 44px touch targets.
  - `tests/mobile-reduced/*.spec.ts` — the other half of the same contract
    (`mobile-reduced-*` projects): reduced motion suppresses motion and
    never content, and no video is even requested.
  - `tests/functional/identity-integrity.spec.ts` — the site's own name,
    added 2026-09-04. Asserts on the rendered HTML that canonical URLs and
    `og:url` are under `https://allthingsodd.co`, that `og:site_name` and
    the WebSite JSON-LD name are `All Things ODD`, that no page carries the
    retired `ODD Field Guide` identity or advertises a legacy domain as the
    current website, that the product names survive, and that the homepage's
    two 2026-09-04 content decisions hold (no `What's happening`; the
    cumulative `Already in motion` figures and their "less than two years"
    framing). Its source-side twin is `scripts/check-identity.mjs`, which
    `npm run quality` runs against tracked files with a narrow, documented
    allowlist — the rendered test cannot see a stale name in a doc or a
    config, and the source scan cannot see one composed at build time.

  **Known gap, not yet fixed:** `reducedMotion` declared on a project's
  `use` block does not reach the browser in this Playwright/engine
  combination — verified directly. The visual suite's screenshots are
  therefore captured with motion running despite this config asking for
  `reduce`, and `tests/mobile-reduced` has to call
  `page.emulateMedia({ reducedMotion: 'reduce' })` itself (it asserts the
  preference really applied before testing anything else). Relatedly, the
  visual suite is currently flaky on pages carrying WarpingText: an
  unmodified `origin/main` failed 10 of its own committed baselines on the
  same machine that failed 8 with this branch, with the failing set moving
  between runs. Treat a visual diff on those pages as unproven until it
  reproduces.

## Deployment workflow

See `docs/deployment.md`. Short version: GitHub is canonical, CI
(`.github/workflows/ci.yml`) gates `main`, and content edits are ordinary
commits to the same repo. **This build is live** at
`https://allthingsodd.co` (domain cutover 2026-09-03; before that
`odd-field-guide.surge.sh`, which is still published with the identical
build so no existing link 404s, and which forwards visitors on to the
canonical domain) — the old single-file site's own deploy path is no longer
what's serving either domain.

**Two other ODD domains are still separate old websites, and that is a
known open blocker, not the intended state.** `oddfest.co` (Vercel, GoDaddy
DNS) and `oddspace.co` (Hostinger) each still serve their own standalone
pre-All-Things-ODD site, including facts this site deliberately does not
publish. They are meant to become redirects into `allthingsodd.co`; both
need registrar/host credentials this repo does not have. See
`docs/IDENTITY_LAUNCH_MATRIX_2026-09-04.md` for the exact redirect map and
the human actions. Do not "fix" this by adding claims back to this site to
match theirs.

**Corrected 2026-08-21:** deploy is CI-automated, not manual — the `deploy`
job in `.github/workflows/ci.yml` publishes `allthingsodd.co` to Cloudflare
(`npx wrangler deploy`) and `odd-field-guide.surge.sh` (retired, kept alive) to
Surge automatically on every push to `main` that passes `checks`/`functional`
(this is what makes a content commit go live with no one running a manual
command). A prior version of this file
said deploys were manual; that was stale. Treat any push to `main` as a real
production action — it deploys automatically, there's no separate manual
step to forget.

**Hosting migration status** (full history: `../odd-growth-os/ops/DECISIONS.md`
D1/D13): production is still Surge. A Cloudflare cutover was explored while
Growth OS's Worker lived in this repo; as of the 2026-08-28 repo split that
Worker moved to `../odd-growth-os` and now deploys independently, reached
via `/api/*` (see "Growth OS integration" below). This repo no longer
contains any Cloudflare/Worker code or config — Astro is a plain static
build deploying to Surge. If a future DNS/hosting cutover changes how this
repo's own build is served, that decision and its config belong here; the
Growth OS side of it belongs in `../odd-growth-os`.

## Definition of done

A change is done when: `npm run quality` (which now includes the identity scan
and `npm run check:brand`, the brand-token drift check) and `npm test` both pass; new/changed editorial content is in
`src/content/`, not hardcoded;
and the visual result has been checked against the current live site — not
just "looks fine in isolation," and not against the old pre-migration file
(see "What this is" above on why that's provenance reference, not a
parity requirement).

## Development server

This project's `astro dev`/`astro preview` run as managed background daemons on
this machine, not foreground processes:

```
astro dev --background
```

Manage with `astro dev stop`, `astro dev status`, `astro dev logs` (same
pattern for `astro preview`).

## Growth OS integration (the API boundary — read before touching the two forms)

**Corrected 2026-09-01:** the newsletter/business-enquiry forms were the
entire contract until the 2026-08-31 ticketing pass added a second, larger
surface — `src/scripts/tickets/*.ts` (catalog fetch, checkout, order-status
polling, attendee assignment on `/tickets`, `/tickets/checkout`,
`/tickets/confirmation`) calling `../odd-growth-os/worker/src/tickets/*`'s
`/api/tickets/*` routes: `GET /api/tickets/catalog`,
`POST /api/tickets/checkout`, `GET /api/tickets/order/:id/status`, and the
attendee-assignment/check-in routes documented in
`../odd-growth-os/ops/TICKETING_IMPLEMENTATION_PLAN.md`. Same boundary
discipline as the two forms below: this repo only ever calls those routes
by URL/shape, never imports Growth OS code, and the backend (D1, Stripe,
webhook verification, inventory) lives entirely in `../odd-growth-os`.

The original two forms remain the simpler half of the same contract —
`src/components/sections/WorkEnquiryForm.astro` (via
`src/scripts/work-enquiry-form.ts`) POSTs to `/api/business-enquiry`, and
the newsletter form POSTs to `/api/newsletter`. Neither of those two files
imports any Growth OS code, and neither should ever start to — the same
now applies to every file under `src/scripts/tickets/`.

**Added 2026-09-23: the ODDspace booking enquiry.**
`src/components/sections/BookingEnquiryForm.astro` (on `/oddspace/venue`, via
`src/scripts/booking-enquiry-form.ts`) POSTs JSON to `/api/booking-enquiry`.
The payload is the ODDspace booking system build spec's contract, v0.1 of
22 Sep 2026. The Worker validates it again, writes the Notion Events Pipeline
record, and forwards it to Make once `MAKE_BOOKING_WEBHOOK_URL` is set. The
field values and rules live in `src/scripts/booking-enquiry-schema.ts`, and
the Worker keeps its own copy of them. There is no shared package, same as
`products.yml`, so a change to either copy means changing the other in the
same pull request.

**Added 2026-10-04: the ODDfest 2027 event idea form.**
`src/components/sections/CreativeWeekForm.astro` (on `/oddfest`, opened by
any link to `/oddfest/#creative-week-form`, via
`src/scripts/creative-week-form.ts`) POSTs JSON to
`/api/creative-week-submission`. Its questions come from the team's Google
Form; the values and rules live in `src/scripts/creative-week-schema.ts`, and
the Worker keeps its own copy (`../odd-growth-os/worker/src/creative-week/`),
so a change to either copy means a matching change to the other, deployed
backend first. The Worker writes a
Notion record of its own (not the Events Pipeline) and answers `delivered`,
`queued` or `emailed`; `readOutcome()` accepts nothing else as a success.
Since 2026-12-25 one host can add up to ten events in the same form: each is
its own POST under the same contract, sent one after another, so the Worker
needs no change but its rate limit must let ten through. The
dialog shell is a copy of the booking form's, not a shared component yet.

**Corrected 2026-08-28:** these are cross-origin `fetch()` calls to the
Worker's own `workers.dev` URL, not same-origin relative paths. Production
here is Surge, which has no Cloudflare zone in front of it, so a same-origin
Cloudflare Route was never actually possible until a real DNS cutover
happens — the relative-path version deployed to production 404'd on every
submission (confirmed live 2026-08-28; see `../odd-growth-os/ops/DECISIONS.md`
for the fix). Both scripts now import the target URL from
`src/scripts/api-base.ts` — that's the one file to change at DNS cutover
time (back to `''`, i.e. relative), alongside adding the Worker's
`[[routes]]` entry in `../odd-growth-os/wrangler.toml`.

As of the 2026-08-28 repo split, `/api/*` is served by an independent
Cloudflare Worker living in `../odd-growth-os` (not by this repo) — see
that repo's `AGENTS.md`/`ops/ARCHITECTURE.md` for how it works. This repo
does not know or care what's on the other side of that boundary; it only
needs the request/response shape (field names, success/error JSON) to keep
matching what `../odd-growth-os/worker/src/validate.ts` expects.

**The one real cross-repo coupling to know about:**
`WorkEnquiryForm.astro`'s hardcoded `PRODUCTS` array (UI copy, kept out of
`src/content/` on purpose) must match
`../odd-growth-os/schemas/products.yml`'s enum by hand — there's no shared
package or codegen yet (a deliberate scope decision at split time). If you
change one, check the other. Same applies, with smaller blast radius, to
any `?interest=` deep-link value in `src/content/pages/*.json` — it must be
a value `products.yml` actually defines.

**If a request needs anything beyond that boundary** — a new CRM field, a
new integration, adapter/schema changes, Growth OS operational docs — it
belongs in `../odd-growth-os`, not here. Don't start implementing it in
this repo; tell the user it belongs to Growth OS and stop.

## Ticketing architecture

**ODDference 2027 sales are closed (D1 event `closed`, 15.12.2026), and the shop and checkout were removed from this site: `/tickets/` now redirects to `/oddference/#interest`. Only `/tickets/confirmation/` and `/tickets/terms/` remain, for existing buyers. The text below describes the removed shop.**

Added 2026-08-31 (`ops/TICKETING_IMPLEMENTATION_PLAN.md` in
`../odd-growth-os` is the authoritative build record; this section is the
short version a future agent needs before touching `/tickets/*`):

```
/tickets, /tickets/checkout, /tickets/confirmation (this repo, static)
  → fetch() → ../odd-growth-os Worker's /api/tickets/* routes
      → D1 (TICKETS_DB: events, ticket_types, orders, tickets, attendees)
      → Stripe Checkout Sessions, ui_mode: 'embedded' (embedded_page)
          → Stripe-signed webhook → Worker verifies + marks the order paid
              (the *only* path that ever issues tickets — the confirmation
              page polls order status, it never trusts Stripe's redirect
              alone)
```

- **Stripe.js/API mode is fixed, not a free choice**: `stripe.js` is loaded
  from `https://js.stripe.com/dahlia/stripe.js` (see
  `src/scripts/tickets/config.ts`'s `STRIPE_JS_URL`) and mounted via
  `stripe.createEmbeddedCheckoutPage(...)` (see
  `src/scripts/tickets/stripe-loader.ts`) — the vanilla-JS "full embedded
  page" API for `ui_mode: 'embedded'`/`'embedded_page'` Checkout Sessions,
  confirmed against Stripe's own docs at build time (2026-08-31). Do not
  "correct" this to a redirect/hosted Checkout flow or to Stripe Elements —
  those are different UI modes with a different client-side API and would
  desync from what the backend actually creates
  (`../odd-growth-os/worker/src/tickets/stripe.ts`). If either side is ever
  changed, change both together and re-verify against Stripe's current
  docs, not from memory.
- **Publishable key**: `src/scripts/tickets/config.ts`'s
  `STRIPE_PUBLISHABLE_KEY` ships `null` (same inert-until-configured
  pattern as `analytics-config.ts`) — `/tickets/checkout` shows an honest
  "payment isn't connected yet" state instead of a broken Stripe.js call.
  Setting a real `pk_test_...`/`pk_live_...` here is safe (publishable
  keys are meant to be browser-visible); it must point at the same Stripe
  account/mode as the Worker's `STRIPE_SECRET_KEY`.
- **The frontend is presentation and intent only** — price, currency,
  inventory, ticket status and sale-phase are resolved authoritatively by
  the Worker/D1, never trusted from the browser. This repo's job stops at
  catalog display, cart UX, buyer input, mounting the embedded Checkout,
  and rendering whatever the Worker's order-status/confirmation responses
  say.
- **Stripe secrets never enter this repo.** `STRIPE_SECRET_KEY` /
  `STRIPE_WEBHOOK_SECRET` / `TICKET_SIGNING_SECRET` /
  `CHECKIN_API_KEY` live only as Worker secrets in `../odd-growth-os`
  (`wrangler secret put`, never `.dev.vars` beyond local test-mode values,
  never this repo). See that repo's `ops/TICKETING_IMPLEMENTATION_PLAN.md`
  "Launch checklist" before ever pointing this at live-mode keys.

## Analytics and consent

**Rebuilt 2026-09-03 — four categories, not one flag.** Full reasoning:
`docs/architecture.md#consent`. The short version a future agent needs:

- `src/scripts/consent-config.ts` is the **single source of truth** for what
  this site stores and in which category. Both the banner and the privacy
  page's cookie table render from it. **Adding any tracker, pixel or
  third-party embed means adding an entry here** — otherwise it is
  undeclared on `/privacy/` and ungated by the banner, which is the actual
  legal failure, not a styling detail.
- `src/scripts/consent.ts` is the store (read/write/subscribe/withdraw).
  Nothing else reads the stored value directly. It migrates the
  pre-2026-09-03 `odd_analytics_consent_v1` flag once, then deletes it.
- `src/scripts/analytics.ts` — GA4, gated on `statistics`.
  `GA_MEASUREMENT_ID` is a real property (`G-FCGTBXT9KS`, property
  `555204778`, stream "All things ODD") as of the 2026-09-21 launch. It
  replaced `G-9Q90CQMBK8` / property `551982005` "ODD Field Guide", which
  is kept, not deleted: GA4 properties cannot be merged, so that is the
  only place the pre-launch traffic exists, and Growth OS reads both IDs so
  the numbers stay continuous. Not to be confused with `G-40BNRGTY1T`
  (oddfest.co), a separate live site with its own GTM container.
  **2026-10-05: live ID is `G-9Q90CQMBK8`** (property `551982005`, stream
  "All things ODD webpage"). `G-FCGTBXT9KS` was combined into it ~22 Sept,
  404'd from then (zero hits 22 Sept – 5 Oct), and its stream is deleted. Check
  `curl -o /dev/null -w '%{http_code}' 'https://www.googletagmanager.com/gtag/js?id=<ID>'`
  returns 200 before ever changing the ID.
  It still ships the "inert until configured" contract: a `null` ID collapses
  the statistics category out of the banner entirely. `trackEvent()` is
  called from the two forms and the ticketing funnel and is a safe no-op
  until consent exists. Rotating the property is still a one-file change.
- **There is no `preferences` entry any more, and that is current.** This
  bullet used to describe `src/scripts/calendar-embed.ts`, the ODDspace
  Google Calendar embed gated on `preferences`. That file was deleted on
  2026-09-11 when `/oddspace` moved to a hand-kept event list, and this
  paragraph kept describing it as live until 2026-09-21. The category is
  still declared with an empty `entries` array, which collapses it out of the
  banner — so re-adding an embed means re-adding its entry, which restores
  the toggle. If you add one, the `data-src`-never-`src` pattern is the one
  to copy: it makes the gate structural rather than a race with script
  timing.
- `src/scripts/analytics.ts` also strips `order_token` and `session_id` from
  the URL it reports to GA4 (2026-09-21). Stripe returns a buyer to
  `/tickets/confirmation/?session_id=…&order_token=…`, GA4's automatic
  page_view sends the whole URL as `page_location`, and that token is a
  bearer capability rather than an identifier. The ticket events were always
  careful never to carry it, which is why the page view carrying it went
  unnoticed. Add a query parameter that is a secret and add it to
  `SECRET_QUERY_PARAMS` in the same commit.
- Withdrawal (GDPR Art. 7(3)) is the footer's "Cookie settings" button and
  the one on `/privacy/`; both clear the stored value before reopening, so
  abandoning the reopened banner fails closed.

**We deliberately do not use Cookiebot**, unlike oddfest.co — see
`docs/architecture.md#consent` for why a CMP would make this particular site
less private rather than more, and for what we gave up (auto-blocking, a
server-side consent log) and how each gap is covered. Revisit that decision
if a marketing pixel is ever added.

`tests/functional/consent.spec.ts` asserts on the **network** — that no
Google request happens before consent — because that is the thing that
would actually breach ePrivacy, and it is invisible in a screenshot. If a
change makes those tests fail, the change is wrong, not the test.

## ODDspace Instagram feed

Added 2026-09-03. Full reasoning: `docs/architecture.md#oddspace-instagram`.
The short version:

- The wall (on `/oddspace`, `/oddspace/venue` and `/oddspace/membership`)
  is **ODD's own markup fed by Behold's
  JSON feed**, not an embedded widget. Do not "simplify" it to
  `<behold-widget>` or an Instagram embed — that trades the whole design
  system for provider chrome and, in Elfsight's case, a cookie.
- **It is not in `consent-config.ts`, and that is correct**: Behold sets no
  cookie and no storage, so there is nothing to declare there. It _is_
  disclosed on `/privacy` as a processor, via a list item that renders only
  while the feed is configured (`onlyWhen` in `content.config.ts`). If the
  provider ever starts storing anything, both files change together — and
  `tests/functional/instagram-gallery.spec.ts` fails first.
- `PUBLIC_ODDSPACE_INSTAGRAM_FEED_ID` is the one switch. Unset, the section
  is not rendered at all.
  CI reads it from the repository variable `ODDSPACE_INSTAGRAM_FEED_ID`;
  setup steps and the free-plan limit are in `docs/architecture.md`.

## ODDference ticket sync

The `/oddference` ticket cards read price, status, benefits and CTA from
`GET /api/tickets/catalog` at runtime (`src/scripts/oddference-tickets.ts`),
keyed by `syncSlug` in the content. The values in `oddference.json` are the
no-JS/offline fallback, not a second source of truth — they had already
drifted once (page said €300, backend charged €250). If you edit a ticket
price in content, you are editing a fallback; change the backend.

Since 2026-09-14 ODDference prices are ex-VAT (€299 / €399 / €499 + VAT
13.5%). The catalog says so with `event.pricesIncludeTax: false` and a
per-ticket `taxRateBps`; the cards' "+ VAT 13.5%" (`priceNote` in content is
its fallback) and the storefront/checkout Subtotal + VAT rows are derived
from those. `src/scripts/tickets/money.ts`'s `previewOrder` mirrors the
Worker's rounding so the summary matches what Stripe charges, but the
Worker still computes the real total.

## Scope-creep guardrail

Before implementing a newly discovered requirement, classify it:

```
A. same task + same system (website)   → continue
B. prerequisite inside this system     → continue only if required
C. related but independent task        → record as a follow-up, don't derail
D. belongs to ../odd-growth-os         → stop here, route to that repo
```

Never implement a new independent system simply because it was discovered
while implementing a website feature.

## Git workflow rules

1. One branch = one coherent objective.
2. Never use a website branch to develop Growth OS, or vice versa.
3. Never mix unrelated dirty work.
4. Run `git status` before starting a task; if unrelated modifications
   exist, stop and classify them before continuing.
5. Don't silently stash unrelated work and continue.
6. Never deploy from a dirty tree.
7. Copy, content, an asset swap or a one-line fix: commit straight to
   `main`. Anything structural, or anything whose reasoning is worth
   keeping: a PR. Decided 2026-09-21, see
   `docs/deployment.md#pr-or-straight-to-main`.

## Shipping an edit

Anyone with write access to the repo (Ronny, Aki) ships their own edits.
When the person you are working with asks for an edit to go live, that
request is the approval: carry it all the way to live, don't stop at a
branch or a draft PR to ask again.

1. `git switch main && git pull` (and `npm ci` if `node_modules` is missing).
2. Make the edit. Copy lives in `src/content/**/*.json`, see `docs/editing.md`.
   Rewording needs no test change: specs read copy from the content files
   through `tests/content.ts` (since 2026-12-04). Keep it that way. **Never
   repeat a headline, label, question or sentence from `src/content` as a
   string in a test**: an editor rewording it would then hold the deploy
   for everyone. Read it from the content file, or find the element by a
   stable hook. `npm run check:test-copy` fails a PR that repeats copy as a quoted
   string (it does not read regex patterns, so do not hide copy in one).
   The one exception is a line whose wording is itself a decision: keep
   the literal and write `// copy-pin: <why, with the date>` above it.
   If a test's name states a rule ("does not answer an accessibility
   question with reassurance"), the rule stays: change the wording, not the
   rule. Tests that read raw HTML use `escapeHtml()` from the same helper,
   because `'` is `&#39;` and `&` is `&amp;` there.
3. `npm run quality`, the same gate CI's `checks` job runs. In CI, `lint`
   and `format:check` only warn; `npm run format` fixes the Prettier ones.
4. `git commit` and `git push origin main`. For a PR instead:
   `gh pr create --fill`, then `gh pr merge --merge` once it's green.
   Merging is the deploy.
5. `gh run watch $(gh run list --branch main --event push -L 1 --json databaseId --jq '.[0].databaseId')`.
   Green means live: about 7 minutes for a content or page edit (functional
   tests in Chromium), 12 site-wide.
6. Red means **not live**, and a later green nightly run does not deploy
   it. CI opens a `not-live` issue assigned to whoever pushed, listing the
   failing tests and what to do; a red nightly run opens one too, because
   it means the next push will not deploy. The next deploy that goes live
   closes them. Read the failing test at the line shown: after a copy
   edit it is a layout or link check, a banned phrase, or a `copy-pin:`
   line (see step 2). A failure
   on something you didn't touch that passes on re-run is a flake:
   `gh run rerun <id> --failed` (or "Re-run failed jobs" on GitHub). To deploy what main is now without
   pushing anything: GitHub -> Actions -> CI -> "Run workflow" on main
   (the Deploy button, full suite, about 12 minutes).
7. Confirm: `curl -s https://allthingsodd.co/build-info.json` shows your
   commit's SHA.

An agent that can only open a PR (ChatGPT/Codex in the browser, Claude on
the web) opens it with a clear title; the person merges it on GitHub, and
the Merge button is the deploy. Then step 5.

## Doctrine

- **No autonomous strategic outreach.** Claude may draft partner/sales
  copy; a human sends it. This repo has no CRM writes of its own (see
  "Growth OS integration" above) — that rule lives fully in
  `../odd-growth-os/CLAUDE.md` now, this is the website-side echo of it.
- **No destructive production actions without explicit approval**: DNS
  changes, force-pushing or deleting branches, secrets, the Surge account.
  A normal push or merge to `main` is not one of them. It is how an edit
  ships, see "Shipping an edit" above.
- The broader source-of-truth/MCP-control-plane/no-new-SaaS doctrine that
  used to live here pre-split now lives in `../odd-growth-os/CLAUDE.md`,
  where the systems it governs (Attio, beehiiv, Notion) actually live.

## Coding habits (added 2026-12-17)

General habits for any code change in this repo, adapted from
[forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills)
(MIT). Where a project rule above is more specific (Testing requirements, Shipping an edit, Git
workflow rules), the project rule wins: a copy edit the person asked to ship still goes all the
way to live without stopping to ask again, and rewording copy still needs no test change.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

### 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:

- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:

- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:

- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:

```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require
constant clarification.

## Further reading

- `README.md` — install/run instructions
- `docs/architecture.md` — how the system fits together, in more depth
- `brand/BRAND-GUIDE.md` — how to make something that looks like ODD: the brand
  idea, the seven principles and the recipes. Start here for anything visual.
  With `brand/AUDIT.md`, `brand/CHANGELOG.md` and the brand book at `/brand-book/`.
- `docs/design-system.md` — the token/component rules, with the reasoning
- `docs/editing.md` — what each content file controls, and how an edit goes live
- `docs/deployment.md` — how a change reaches production
- `docs/LAUNCH_RUNBOOK.md` — **the one authoritative launch sequence**: what to
  check before, the exact deploy order (Worker first, then a push to `main`),
  who watches what, how to roll back, the Stripe live-mode cutover, and the
  domain/email migration with the seven mail records on `oddfest.co` that must
  not be touched
- `docs/LAUNCH_READINESS_2026-09-21.md` — what the 2026-09-21 readiness pass
  found, fixed and measured, and every remaining blocker with its owner. Read
  this before deciding whether to launch; read the runbook when you have
  decided to
- `docs/IDENTITY_LAUNCH_MATRIX_2026-09-04.md` — the All Things ODD identity /
  domain / repository migration: what changed, what is verified, and the
  external blockers that remain
- Astro docs: https://docs.astro.build
  ([routing](https://docs.astro.build/en/guides/routing/),
  [content collections](https://docs.astro.build/en/guides/content-collections/),
  [astro:assets](https://docs.astro.build/en/guides/images/))
