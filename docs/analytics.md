# Analytics

What this site measures, what each event is for, and the traps that have
already cost real data. Written 2026-09-21, after an audit found the GA4
setup collecting steadily and reporting almost nothing usable.

## The property

|                |                                                                         |
| -------------- | ----------------------------------------------------------------------- |
| Measurement ID | `G-9Q90CQMBK8`                                                          |
| Property       | `551982005`                                                             |
| Stream         | "All things ODD webpage" (`15519249031`), URL `https://allthingsodd.co` |

**2026-10-05: back on property `551982005`.** Around 2026-09-22 the launch
tag `G-FCGTBXT9KS` was combined into Google tag `G-9Q90CQMBK8`. Its own
gtag.js then returned 404, so nothing was recorded 22 Sept – 5 Oct. Its
stream was deleted from `555204778` on 5 Oct, and the old stream was renamed
and repointed at allthingsodd.co. Text below that calls `555204778` the live
property predates this.

The ID lives in exactly one place, `src/scripts/analytics-config.ts`. It is
host-independent, which is why the 2026-09-03 move from
`odd-field-guide.surge.sh` to `allthingsodd.co` needed no code change.

### The other two properties, and why

This site reported to the pre-launch property `551982005` (stream
`G-9Q90CQMBK8`) from 2026-08-28 until the 2026-09-21 launch. That property
is **not deleted**. GA4 properties cannot be merged and a measurement-ID
change starts history at zero, so it is the only place those ~2,000
sessions exist. Growth OS reads both property IDs, so allthingsodd.co's
numbers stay continuous across the cutover instead of dropping to zero on
launch day. `GA4_PROPERTY_ID` in that repo is a comma-separated list.

Property `527983299` (`G-40BNRGTY1T`) is **oddfest.co**, a genuinely
separate live site with its own Google Tag Manager container and Cookiebot.
It is out of scope here and deliberately out of Growth OS: folding it in
would merge two different sites into one session count.

**Nothing loads before consent.** `gtag.js` is not requested at all until a
visitor accepts the `statistics` category. This is stricter than Consent
Mode, which still pings Google from a page the visitor never agreed to, and
it is deliberate: ODD is a Finnish association and GA4's cookies are not
"strictly necessary". See `analytics.ts` for the full reasoning.

A consequence worth knowing when reading any number below: **GA4 sees only
consenting visitors.** Session counts are a floor, not a total.

## Events

### Page views and changes of page without a new document

A full load sends one `page_view` through `config`, as always. Seven pages (`/`,
`/oddfest/`, `/oddference/`, `/school-of-odd/`, `/oddspace/`, `/work-with-odd/`,
`/about/`) also change places without a new document (`src/scripts/soft-nav.ts`).
Each such change sends one `page_view` from `trackPageView()`, with the new
page's title and address and, as `page_referrer`, the page it was opened from.

- **Never twice.** GA4's enhanced measurement can count pages by itself from the
  browser's history. `public/page-scope.js` changes the address with the
  browser's own `pushState`, taken before gtag.js wraps it, and `soft-nav.ts`
  stops `popstate` and `hashchange` for those changes before gtag.js hears them.
  A scene of the homepage (`/#oddspace`) is not a page view.
- **The rest of the visit.** On these seven pages the address and title are
  given with `set`, not `config`, so what GA4 reports by itself carries the page
  it happened on. The tags' own listeners and clocks outlive the page.
- **Withdrawal.** With consent taken back and a tag already running, the next
  page opens as a new document, which starts without it.
- **Enhanced measurement's own 90 % scroll** is counted once per document, not
  once per page. Our 25, 50 and 75 % marks are per page.
- Tests: `tests/functional/soft-page-views.spec.ts`, with a stand-in for gtag.js.

Everything goes through `trackEvent()` in `src/scripts/analytics.ts`. It is
a no-op without consent, so callers never check.

### Ticket funnel

These use GA4's **recommended** names, not names of our own. That is the
entire reason the funnel works. GA4's Ecommerce reports — revenue, items,
purchase journey, monetisation — key off these exact names and off the
`items` / `value` / `currency` parameter shape. Until 2026-09-21 this site
sent `ticket_page_viewed`, `checkout_started`, `payment_succeeded` and
similar. GA4 accepted all of them and built nothing from any of them.

| Event              | Fired when                         | Carries                            |
| ------------------ | ---------------------------------- | ---------------------------------- |
| `view_item_list`   | The catalog resolves on `/tickets` | Active ticket types                |
| `add_to_cart`      | A stepper goes up                  | The change, `value`, `items`       |
| `remove_from_cart` | A stepper goes down                | The change, `value`, `items`       |
| `begin_checkout`   | Leaving for `/tickets/checkout`    | Cart total, `items`                |
| `add_payment_info` | Stripe's form mounts               | Order total, `items`               |
| `purchase`         | The webhook confirms payment       | `transaction_id`, `value`, `items` |

`purchase`'s `items` carry the catalogue **slug** as `item_id`, plus `price`,
exactly as the four steps above them do. Until 2026-09-21 it sent the raw
ticket-type uuid and no price, so GA4 — which joins item-level funnels on
`item_id` — could not follow a single ticket from a list view through to a
sale, and every item-level revenue column was empty while the event-level
`value` looked correct. Both sides now come from `itemFor()`, so there is one
shape rather than two.

The mapping lives in `src/scripts/tickets/ecommerce.ts`.

### Forms

| Event                     | Fired when                                    | Carries                                            |
| ------------------------- | --------------------------------------------- | -------------------------------------------------- |
| `newsletter_signup`       | beehiiv accepts a signup                      | `signup_source`                                    |
| `newsletter_error`        | beehiiv refuses, or the request throws        | `signup_source`, `error_kind`                      |
| `contact_submit`          | `/api/contact` accepts a message              | `contact_topic`                                    |
| `contact_error`           | `/api/contact` refuses, or the request throws | `contact_topic`, `error_kind`                      |
| `business_enquiry_submit` | A Work with ODD enquiry reaches Attio         | `product_interest`                                 |
| `business_enquiry_error`  | The enquiry is refused, or the request throws | `product_interest`, `error_kind`                   |
| `booking_enquiry_open`    | The enquiry dialog is first opened on a page  | `entry` (hero/sticky/final/rate-card/link/history) |
| `booking_enquiry_submit`  | `/api/booking-enquiry` accepts an enquiry     | `space`, `event_type`, `queued`                    |
| `booking_enquiry_error`   | The enquiry is refused, or the request throws | `space`, `event_type`, `error_kind`                |
| `creative_week_open`      | The event idea dialog is first opened         | `entry` (hero/join/host/sticky/link/history)       |
| `creative_week_submit`    | `/api/creative-week-submission` accepts it    | `event_kind`, `outcome`                            |
| `creative_week_error`     | The idea is refused, or the request throws    | `event_kind`, `error_kind`                         |
| `cta_click`               | A `mailto:`, `?interest=` or `/tickets` link  | `cta_id`, `cta_intent`, `cta_location`             |
| `scene_view`              | A homepage scene has stood whole for 1.2 s    | `scene_id`, `scene_position`                       |
| `scene_select`            | A way on chosen from a scene or the opening   | `scene_id`, `scene_target`, `link_path`            |

The School of ODD application (2026-12-23) reports its own four:

| Event                        | Fired when                                  | Carries |
| ---------------------------- | ------------------------------------------- | ------- |
| `school_of_odd_apply_start`  | Get started is pressed on the cover         | —       |
| `school_of_odd_apply_step`   | A step of the form is shown                 | `step`  |
| `school_of_odd_apply_submit` | The Worker accepts the hand-in              | —       |
| `school_of_odd_apply_error`  | A hand-in is refused, or the request throws | `code`  |

No answer, name or address is ever a parameter: `step` is the step's id and
`code` is the Worker's error word (`duplicate_email`, `bot_check` and so on).

`error_kind` is `network` when the fetch threw and `rejected` when the
backend answered with `ok: false`. The booking form (2026-09-23) adds `invalid` (the
Worker's 400 with field errors) and `rate_limited` (429), and `queued: true`
on a submit means the Worker answered 202: Notion was unreachable and the
enquiry is waiting in its retry queue. The ODDfest event idea form
(2026-10-04) uses the same four `error_kind` values, and its `outcome` is the
Worker's own word: `delivered` (in Notion), `queued` (waiting in the retry
queue) or `emailed` (no queue; the team was emailed the whole idea). The distinction is the whole point: one is
the visitor's connection, the other is ours, and before 2026-09-21 neither
was reported at all — a broken Worker and a quiet week produced identical
numbers.

`cta_click` is one event rather than the four the launch brief asked for
(`partner_cta_click`, `oddspace_membership_click`,
`oddspace_venue_enquiry_click`, `email_click`). They are the same question,
and `cta_id` answers it: the product enum from the `?interest=` deep link,
`email` for a `mailto:`, or `tickets` for any link to `/tickets` (2026-10-07).
One delegated listener in `analytics.ts` covers every
CTA on the site and keeps covering the next one without a code change.
`external_social_click` is deliberately absent — GA4's enhanced measurement
already reports outbound http(s) clicks with `link_domain`/`link_url`, and a
second event would double-count them. `cta_location` is the pathname only,
never the full URL.

Both are custom names, kept as-is because Growth OS already reads them.

### Engagement (2026-10-07)

| Event                        | Fired when                                                                                                          | Carries                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `scroll`                     | The page bottom passes 25, 50 and 75 %                                                                              | `percent_scrolled` (enhanced measurement adds 90)                  |
| `video_start`                | A full film is opened (`film-player.ts`)                                                                            | `video_title`, `video_url`, `video_provider`                       |
| `video_progress`             | The film passes 25, 50 and 75 %                                                                                     | the above, `video_percent`, `video_duration`, `video_current_time` |
| `video_complete`             | The film ends                                                                                                       | the same                                                           |
| `newsletter_popup_shown`     | The timed popup opens                                                                                               | —                                                                  |
| `newsletter_popup_requested` | The popup is opened from the menu's Newsletter (concept/scroll-home: the homepage has no footer and no timed popup) | —                                                                  |
| `newsletter_popup_closed`    | It is closed, by button, backdrop or Escape                                                                         | —                                                                  |

The video names are GA4's own, so the films sit in the same Video reports a
YouTube embed would. Enhanced measurement's video tracking only sees YouTube;
the films are self-hosted `.mp4`. The muted autoplay previews are not
measured: nobody chose to watch them. Time on page needs no event: GA4's
`user_engagement` already reports it as engagement time per page.

## Custom definitions

GA4 receives every parameter above but reports only the ones registered in
**Admin → Custom definitions** (event scope). Unregistered, `cta_click` is a
count with no answer to "which button". Registration is not retroactive.
Register these:

`cta_id`, `cta_intent`, `cta_location`, `signup_source`, `error_kind`,
`contact_topic`, `product_interest`, `entry`, `space`, `event_type`,
`queued`, `event_kind`, `outcome`, `event_slug`, `percent_scrolled`,
`video_percent`

`video_title`, `video_url`, `video_provider` and the `link_*`/`form_*`
parameters are built-in dimensions already.

Registered on `551982005` on 2026-12-24, so they count from that day on:
`cta_id` ("CTA id"), `cta_location` ("CTA location"), `step` ("School of ODD
form step") and `code` ("Form error code"). The rest of the list above is
still unregistered.

## Four traps, all of which have already bitten

**1. Never send `source`, `medium` or `campaign` as event parameters.**
GA4 reads them as traffic-source attribution and rewrites the session,
and every later event in that session inherits it. The newsletter form
sent `source: 'footer_newsletter'` and on 2026-09-20, 22 of 24
ticket-funnel events in the property were attributed to a "source" called
`footer_newsletter`. `trackEvent()` now drops these keys and warns.

**2. Monetary values are major units.** Everything else in the ticket
stack is minor units. Mixing them reports €45 as €4,500. Use `toMajor()`.

**3. `add_to_cart` carries the change, not the new total.** A stepper
going 2 → 1 is one removal. Sending the absolute quantity counts a cart
several times over.

**4. `purchase` must be de-duplicated.** GA4 does not reliably do it on
`transaction_id`. A visitor reloading the confirmation page would double
the revenue, so `firstReportOf()` guards it.

## What must never be sent

| Never                                       | Why                                                                                                                  |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A name, an email address, a phone number    | Against GA4's own terms, and against `/privacy`                                                                      |
| The body of a contact message or an enquiry | Free text is unbounded; treat every field a visitor types as PII                                                     |
| `order_token`                               | A bearer capability, not an identifier: it authorises reading an order's buyer details and reassigning its attendees |
| A full ticket code                          | The QR credential                                                                                                    |
| A Stripe session id, or any payment detail  |                                                                                                                      |
| An Attio record id                          |                                                                                                                      |

The order token is the one that actually happened. Stripe returns a buyer to
`/tickets/confirmation/?session_id=…&order_token=…`; GA4's automatic
`page_view` sends the full URL as `page_location` and the next navigation
sends it again as `page_referrer`. Every ticket **event** was written
carefully to keep the token out — `ecommerce.ts` hashes it rather than
passing it through — and that care is exactly what made the page view easy to
miss: the events were clean and the page view was not, on every purchase.

Two independent fixes, both shipped 2026-09-21 and both tested in
`tests/functional/analytics-privacy.spec.ts`:

1. `analytics.ts` passes `page_location` and `page_referrer` explicitly, with
   `SECRET_QUERY_PARAMS` stripped. One place, every page, and the next secret
   query parameter is covered before anyone adds it. UTM parameters survive —
   stripping the whole query string would destroy every campaign report.
2. `tickets/confirmation.ts` removes the token from the address bar with
   `history.replaceState` once it has been persisted, which also keeps it out
   of browser history and out of the Referer header of anything linked from
   that page. It only scrubs if the write succeeded: a buyer opening the link
   in a fresh tab has the token nowhere else, and losing their order to
   protect their token would be the worse bug.

## Attribution, and why almost everything says "direct"

As of 2026-09-21, about 1,892 of 1,982 sessions are `(direct)/(none)` and
there are **zero** social referrals — despite ODD posting steadily. Not one
of 11 ticket orders carries a `utm_source`, although submit-time source capture
(`src/scripts/utm.ts`) works and has stored the column all along. It is not
first-touch: it reads the address of the page the form is sent from (see the
file's header), so tagged links need to land on the page with the form.

The cause is untagged links. In-app browsers on Instagram, LinkedIn and
TikTok strip referrers, so an untagged link from a post is indistinguishable
from someone typing the URL. No amount of analytics configuration fixes
this, and connecting a social platform's own API would not either: it would
report what happened _on_ the platform, never which visit or ticket it led
to.

The fix is a convention, applied by whoever posts the link:

```
https://allthingsodd.co/tickets/?utm_source=instagram&utm_medium=social&utm_campaign=oddference-2027
```

- `utm_source` — the platform: `instagram`, `linkedin`, `tiktok`, `newsletter`
- `utm_medium` — `social`, `email`, `paid`, `partner`
- `utm_campaign` — what is being sold: `oddference-2027`, `oddspace`

Lowercase, no spaces. The values become the labels in every report, so
inconsistency costs more than absence.

Both GA4 and the ticket database pick these up automatically. The order
attribution view (`v_intel_ticket_attribution` in Growth OS) is what turns
them into "this channel sold this many tickets".

## Our own visits

GA4's "Internal Traffic" data filter is **active** since 2026-12-24 and drops
every event whose `traffic_type` is `internal`. Two things set that mark:

- the property's IP rules (Google tag settings, "Define internal traffic"),
  which stop matching whenever a network hands out a new address;
- the browser itself: open any page once with `?odd-internal=1` and that
  browser is internal on every network from then on. `?odd-internal=0` turns
  it off. Do it once per browser and per phone. See `isInternal()` in
  `src/scripts/analytics.ts`.

Filtered events are gone for good, so do not switch it on in a browser whose
visits should count.

## Test safety

No test may write into the live property, and two have. `tests/base.ts`
exports a `test` with an auto-use fixture that aborts every Google origin;
import `test` from there rather than from `@playwright/test` in any spec that
can reach a consent decision. Aborting the **loader** is the right level:
`/g/collect` only ever comes from `gtag.js`, so nothing can be sent, while an
aborted request still fires `page.on('request')` — which is what lets
`consent.spec.ts` keep asserting that no Google request was even attempted
before consent.

The two incidents, both on 2026-09-21: `consent.spec.ts` submitted the
newsletter form with consent granted and put 18 real `newsletter_signup`
events into the key-event count; and `mobile/interaction.spec.ts` tapped
"Accept all" with no block at all, on two projects, inflating users and
sessions on every full run. Both were fixed per file by remembering.
Playwright has no global `route` setting, so the fixture is the only way to
make it structural.

## Verifying a change

Functional tests live in `tests/functional/consent.spec.ts` and cover: no
request before consent, the `dataLayer` command shape, and that a signup
cannot rewrite its own traffic source. They need a running preview:

```bash
npm run build && npx astro preview --port 4399
PLAYWRIGHT_BASE_URL=http://localhost:4399 npx playwright test tests/functional/consent.spec.ts --project=functional-chromium
```

For live checks, GA4's DebugView is the only reliable view of parameters.
Realtime shows event names but silently hides malformed `items` arrays.

## Configured, for the record

All done 2026-09-21, none of it visible from the code:

|                         |                                                         |
| ----------------------- | ------------------------------------------------------- |
| Search Console property | `https://allthingsodd.co/`, auto-verified as site owner |
| Sitemap                 | `sitemap-index.xml` submitted                           |
| Key events              | `purchase` only on `551982005` (2026-10-07 check)       |
| Key events, 2026-12-24  | `school_of_odd_apply_submit` added                      |
| Event-data retention    | 14 months, raised from GA4's 2-month default            |

The Search Console property auto-verified with no new file, because
`google181860bcd4b9963d.html` in `public/` was already serving on the
domain. It reads zero for about two days: Search Console lags, and it does
not backfill, which is why the three-week gap after the domain cutover cost
data that cannot be recovered.

Retention matters more than it looks. Two months is the default and it
silently caps every Exploration and every event-level analysis, while
standard reports carry on looking fine because they are pre-aggregated.
Nobody notices until they try to compare against last season.

## Still outstanding

**The UTM convention above is the only one that changes what you can
learn**, and it is a habit rather than a setting. Until posted links carry
tags, social stays invisible no matter what is connected.

Two smaller ones:

1. **An OAuth token is in this project's sibling repo's git history and has
   not been rotated.** See `../odd-growth-os/ops/RUNBOOK.md`, "Leaked OAuth
   token". It does not affect this site, but it covers the credentials that
   read GA4 and Search Console.
2. **`NOTION_API_KEY` is unset** in Growth OS, so the revenue tracker runs
   on an old snapshot.
3. **Key events and custom definitions on `551982005`** (2026-10-07). The
   three key events above were set on `555204778`, which is gone. Mark
   `newsletter_signup`, `business_enquiry_submit`, `booking_enquiry_submit`,
   `creative_week_submit` and `contact_submit`, and register the parameters
   under "Custom definitions".

## Meta Pixel

Added 2026-12-15 so ODD can measure ads (ODDspace first). Pixel ID
`4054801224792163`, in `src/scripts/analytics-config.ts` as `META_PIXEL_ID`
(`null` switches it off: no load, no banner toggle, no mention on `/privacy/`).

- **Gate:** the `marketing` consent category, default off. `src/scripts/meta-pixel.ts`
  loads nothing, not even `fbevents.js`, until marketing consent exists.
  Statistics consent never implies it.
- **Returning visitors:** the stored choice moved from `odd_consent_v2` to
  `odd_consent_v3` on 2026-12-15. v2's "Accept all" stored `marketing: true`
  from 2026-09-03, when marketing was unused, so every v2 choice is ignored and
  deleted: all returning visitors see the banner again, marketing off by
  default. A v1 "granted" (pre-2026-09-03) is discarded the same way; a v1
  "denied" is kept as a refusal. Any future change to what a category covers
  does the same: bump the key and `v` in `consent.ts`.
- **Never on a secret URL:** the pixel sends the full page URL, so it does not
  load at all on a page whose query string has a parameter in
  `SECRET_QUERY_PARAMS` (`analytics.ts`: `order_token`, `session_id`), i.e. the
  ticket confirmation page. GA4 strips those instead; Meta has no such hook.
- **Events, and only these:** `PageView` on load and on a change of page without a
  new document (once, from `soft-nav.ts`), and `Lead` on a successful ODDspace enquiry, with a fixed
  `content_name`: `oddspace-booking-enquiry` (`booking-enquiry-form.ts`) or
  `oddspace-membership-enquiry` (`membership-form.ts`). Nothing the visitor
  types is ever a parameter. No Conversions API. `fbq.disablePushState` is set
  before `fbevents.js` loads, so the hash the enquiry dialogs push sends no
  extra `PageView`.
- **Automatic events are off in code** (`autoConfig` false). Checked in Events
  Manager on 15.12.2026 for dataset 4054801224792163: "Automatic website
  matching: Off" (automatic advanced matching) and "Automatic events: Off".
  Keep both off: turning either on makes the privacy page's "never what you
  wrote in a form" untrue.
- **Never on a page reached from a secret URL:** `meta-pixel.ts` also skips the
  pixel when `document.referrer` carries `order_token` or `session_id`
  (`fbevents.js` sends the referrer; the confirmation page leaves the token in
  the address bar when session storage is blocked).
- **CSP:** `scripts/security-headers.mjs` allows `connect.facebook.net`
  (script, connect) and `www.facebook.com` (connect; the `/tr` image is covered
  by `img-src https:`).
- **Declared** in `consent-config.ts` (`_fbp`, `_fbc`) and on `/privacy/`.
- **Tests:** `tests/functional/meta-pixel.spec.ts` (no Meta request without
  marketing consent, after an old v2 "Accept all", after withdrawal, or on a
  token URL), plus the Lead tests at the end of `booking-enquiry.spec.ts` and
  `membership-form.spec.ts`. `tests/base.ts` aborts Meta's origins so tests
  never reach Meta; a spec that imports `test` from `@playwright/test` instead
  (`ticketing.spec.ts`) must block them itself.

## Homepage scenes (2026-12-29)

`src/scripts/stage-measure.ts`. Both events go through `trackEvent`, so
nothing is sent before consent to statistics, and neither is a page view: a
scene sends no address.

- `scene_view` is sent once per scene and document, after the scene has stood
  whole for 1.2 seconds with the opening gone and the tab in view. A scene that
  is only passed on the way to another is not counted.
- `scene_select` is sent when a way on is pressed. `scene_target` is `page`
  (the picture), `action` (the scene's button), `more` (a second button or one
  of the last scene's links) or `campaign` (the opening's shortcut).
  `link_path` is a path on this site or another site's host name, never a
  query string.

To read them in GA4, register `scene_id`, `scene_position` and `scene_target`
as event-scoped custom dimensions (Admin, Custom definitions). That is a
change in the GA4 property and has not been made from this repository.
