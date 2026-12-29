# Editing the site's content

Everything here is a JSON field in `src/content/`. There is no CMS for now:
CloudCannon was set up but never used, and removed on 2026-10-15. When a
visual editor is needed, pick one then.

## How an edit goes live

1. Change the JSON file in `src/content/` (by hand, in GitHub's editor, or with
   an agent). The schema in `src/content.config.ts` says what each field may
   hold; a wrong shape fails the build, not the live site.
2. Run `npm run format` before committing if you can. CI only warns about
   formatting; it does not hold an edit for it.
3. Commit to `main` (or open a PR). A text-only change runs the functional
   browser tests in Chromium and is live on allthingsodd.co in about seven
   minutes — see [deployment.md](deployment.md). Pull first: someone else
   may have pushed.

   Rewording a sentence needs no test change: the tests read the copy from
   these same files (since 2026-12-04). An edit can still be held, and CI
   then opens a `not-live` issue naming the test, for three reasons:
   - the new text breaks a layout (too long for its place on a phone) or a
     link;
   - it brings back wording a test bans. A test whose name states a rule
     (no reassurance about accessibility, no invented capacities) keeps
     the rule: change the wording instead;
   - the line is locked on purpose. The test has a `copy-pin:` comment
     saying why. If the reason no longer holds, change the test and the
     copy in one push.

## What you can edit

**Pages** (Home, ODDfest, ODDference, ODDagency, ODDspace, Work with ODD,
Membership, About, Media, Contact) — ten fixed pages, can't be added to or deleted
(their filenames are wired to real URLs). Within each page, every section
below is a real editable field — headlines, intro paragraphs, eyebrow labels,
and every repeatable list (features, cases, speakers, programme items, FAQ,
tickets, …) is an array: add an item by copying a neighbour. A few
high-level notes:

- SEO title/description/social image — what shows in a browser tab, a Google
  result, and the preview card when the page is shared on social media, on
  every page.
- **Home**: hero proposition + two buttons, "Why ODD" (headline, body, and
  up to four short labels for the grid around its photo), the two-ways-in
  business/creative section (audience explanation only, as of 2026-08-30 —
  see below), the platform grid (not fixed at four cards), the "Already in
  motion" proof module (its editorial intro plus the four cumulative
  figures — see below), a case/story teaser (optional), and the participate
  band (2-5 CTAs, each can carry an "audience" tag — see below).
  - 2026-09-04: the homepage's "What's happening" activity list was removed
    outright, along with its editing fields. It is not hidden and there is
    nothing to re-enable — a running list of current activity only stays
    true if someone maintains it weekly, and nobody owned that. ODDspace's
    own calendar on `/oddspace` is unaffected and is still the place where
    live activity is published — as a hand-kept list since 2026-09-11,
    not the calendar embed this line originally referred to.
  - 2026-09-04: "Already in motion" now carries ODD's **cumulative** totals
    across its whole first two years (5,000+ participants, 500+
    collaborators, 100+ partners, €400K+ into the creative and cultural
    industries), not ODDfest 2025's figures alone. If you change a number
    here, change the intro paragraph above it too — they state the same
    facts twice, deliberately, and one of them going stale is the failure
    mode. `srValue` on a shortened number is what a screen reader says
    instead of the abbreviation ("More than €400,000").
  - 2026-09-14: both of "Already in motion"'s links are buttons now. The one
    under the figures (`proof.cta`, with `proof.ctaLead` as the line above
    it) goes to the ODDfest 2026 thank-you page instead of the 2025 Impact
    Report, so the old `reportNote` scope caveat is gone with it. About
    links both the report and the thank-you page under the same figures.
  - 2026-08-30 homepage revision: the separate "For organisations / Work
    with ODD." teaser section (and its `workWithOdd` field) was removed —
    the platform grid immediately above it already includes a Work with ODD
    card, so the section only duplicated it. The real Work with ODD page is
    unaffected. The business/creative section's small per-track destination
    buttons (ODDference/Work with ODD/ODDfest/ODDspace links) were removed
    for the same reason — those destinations now live only in the platform
    grid. Each participate-band item can carry an "audience" value
    (Business/Creative/Stay in touch, or leave blank) to group it under a
    label instead of one flat row — set it to match how a new CTA should
    group, or leave it empty for an ungrouped card.
- **ODDfest**: hero (headline — "Hero video/image" → sub — meta and two
  buttons, over the aftermovie; since 2026-09-14 the eyebrow is not shown in
  the hero and there is no support line, the same as ODDference),
  what it is, the two look-back buttons under it, how it works (who does
  what, then the four numbered steps), how to join, programme (optional —
  empty until a real 2027 programme exists), highlights (`examples` — real, named Creative Week and ODDfest 2026
  events, each card with an optional photo and `external` for
  a partner's own page), "On the programme" (`programmeHighlights` — grouped
  lines of names that actually took part), the "Want your event in the next
  one?" band (`hostCta`), the partner route, FAQ. The last three were added
  2026-09-14.
  Rebuilt 2026-09-11; the bullet here previously listed a set of fields
  (who can take part / what ODD provides / organiser ownership / open call /
  for partners / previous edition) that had already been consolidated away
  in the V2 rebuild and no longer existed. The "what has happened before"
  section was removed on 2026-09-14. One rule on this page in particular:
  the deleted "shared platform" block must not come back until there is a
  platform to describe.
- **School of ODD** (`school-of-odd.json`, added 2026-12-09) at
  `/school-of-odd/`: the twelve-week programme, live but hidden (noindex, not
  in the nav or sitemap), shared by link. Programme facts are from the
  application the City of Helsinki approved on 9.12.2026; change a number only
  when the plan itself changes. The page has its own header and footer, no
  site nav (rebuilt 2026-12-16 after labs.griflan.com). Top to bottom: `bar`
  is the header (`bar.apply` links to the application, `/school-of-odd/apply/`); `film` the hero film; `ticker` the strip under it, where `{deadline}`
  becomes `deadline` (so does the one in `steps.cta.line`), and `deadlineIso`
  is the date the "days left" count runs to (`hud.dayLeft`/`hud.daysLeft`; `hud.tilt` is the pill
  that asks iPhones to use the tilt sensor, shown only there; `hud.calmNote`, `hud.move` and
  `hud.hold` are the note and the two pills under Reduce Motion, where the page holds still until
  the visitor asks for motion with `?motion`);
  `brief` the sentence that appears as you scroll; `backers` the funders, the
  host and the people (`backers.people`: add a face only once that person has
  said yes, and a portrait needs its credit entry); `steps` the numbered
  cards and the apply line; `space` the ODDspace part and the closing door
  scene (`space.beats` are its lines in order, `space.scene` the building's
  alt text and address); `foot` the footer. `notes` are the open questions,
  each starting with "⚑": not shown on the page, delete one when it is
  answered.
- **School of ODD application** (`school-of-odd-apply.json`, added 2026-12-17)
  at `/school-of-odd/apply/`: "Assignment Zero", the form behind Apply now.
  Live but hidden like the page it belongs to (noindex, not in the sitemap).
  Every fact (`facts`: batch, deadline, places, schedule, season, selection,
  contact address) is written once there and filled into the page, the notices
  and the script's messages, so a changed date is one edit. `fields` holds each
  question (`label`, optional `short` for lists and error summaries, `hint`,
  `placeholder`); `options` the choices; `steps` each step's heading and
  intro; `client` everything the script says (errors, save status, submit
  messages, dialogs, the review and print views). Keep `{n}`, `{limit}`,
  `{firstName}` and the like in a line that has them. A new question needs the
  schema (`src/scripts/school-of-odd-application-schema.ts`) and the Worker's
  copy of it changed together, backend first; reword freely, but do not add or
  drop a field here alone. The Worker routes under `/api/school-of-odd/` must be
  live before this merges, or Save online and Hand in show the network message.
  Answers live in the browser's localStorage until the person hands in or saves
  a resume link (declared in `consent-config.ts`; `privacy.json` has the
  applications paragraph and its retention lines, a draft until Ronny OKs it).
  `notes` are the open questions, not shown on the page.
- **ODDtheatre** (`oddtheatre.json`, added 2026-12-02) at `/oddtheatre/`:
  ODDfest 2027's closing night, live but hidden (noindex, not in the nav or
  sitemap), shared by link. The copy is a draft: every "⚑" in the JSON is
  shown on the page as a "Draft note" (`DraftNote.astro`), so delete the ⚑
  and its words only when the question is answered. "Walk the house" is
  `house.stops` (four, with a photo each); the tickets are static dummies
  and never reach checkout. Photos live in `src/assets/oddtheatre/`, with
  their photographers in `photo-credits.json`. Rebuilt 2026-12-03 as a club
  night's page: each stop is a full-screen room named by its `label`, so
  keep a label to one short word or two; `marquee` is the list of short
  phrases in the two moving bands; the wall-size words (the name,
  `house.heading`, each room, `why.heading`, `policy.heading`,
  `tickets.heading`) are drawn to fit the width, so a longer heading gets
  narrower letters, not a second line (`policy.heading` breaks at its comma).
  Keep `tickets.heading` to one short word: it also goes three times round
  the ticket stamp in the corner. `house.note` says in the lobby, before the rooms,
  where the room photographs are really from; change it when the photos are
  from Tanssin talo.
- **ODDference** (restructured 2026-09-11, cut down 2026-09-17 — seven
  sections, in this order): the hero, the premise, the heading + three
  reasons to come, past speakers, session highlights, tickets & partnership,
  FAQ. "Who it's for" was deleted on 2026-09-17; the audience list lives on
  in the FAQ answer.
  - _Past speakers_ is ten people, laid out 5 × 2 on desktop and 2 × 5 on
    phones — keep it at ten. _Session highlights_ is five.
  - _Past speakers_ and _session highlights_ are both records of ODDference
    **2026**, not promises about 2027. Don't add a name or a session title
    that wasn't really there, and don't rewrite a session title into
    marketing copy — they're quoted from the event's own run sheet.
  - _Tickets_ now lists the whole ladder, not just the tier on sale. Price,
    status, benefits and button come from the ticket backend at page load;
    what's in the content is the fallback if that request fails. That
    includes `priceNote` ("+ VAT 13.5%" — prices are ex-VAT). Two fields
    are yours: `badgeLabel` (the badge on the tier currently on sale — now
    "Available until 1 Nov 2026") and `locked: true` (dims a tier and
    removes its button while leaving its price readable).
  - _FAQ_: a lot about 2027 genuinely isn't decided — dates, venues, the
    programme, exactly what a ticket covers beyond ODDference itself. Say
    that in the answer rather than filling it in.
  - "What changes in 2027" was removed in the same pass. Its one real fact
    (ODDference runs alongside ODDfest week) is now in the FAQ.
- **ODDagency**: what it is, capabilities (+ types of project, shown in the
  same section), how a project works, cases (optional — hidden until real
  cases exist). 2026-08-31: removed the separate `features`/`whyOdd` fields
  (the first repeated "what it is," the second had drifted into internal
  language that had no place staying public) — don't re-add them without
  checking that reasoning first.
- **ODDspace**: what it is, the four spaces (each with its own button),
  the single membership tier (no invented pricing), the "studio is not
  included" callout, event-space rental rates, how joining works, location,
  the bigger picture, the "what's happening" events list, the "Life at
  ODDspace" photo wall, FAQ.
  - 2026-09-14: all photography replaced with people-and-activity shots from
    the ODDspace Drive folder (ODDstudio's photo kept), and the photo wall
    (`gallery`) added under the events list. Add, remove or reorder wall
    photos freely, portrait or landscape — it arranges them by shape and
    can't be left with gaps. Give every photo alt text that describes what
    is in it, without naming people.
  - 2026-09-11: cut from eleven sections to seven at Ronny's request.
    "Co-creative, not just coworking", "Who it's for", "The network is
    bigger than the room" and the (empty) proof numbers were removed along
    with their editing fields — the first three restated what "what is
    ODDspace" and "why ODDspace" already say, and the fourth had been
    rendering nothing since 2026-09-02. The Google Calendar embed was
    replaced by `events`, a hand-kept list: **nothing syncs it from the
    booking calendar**, so when a date moves or an event is cancelled it
    has to be changed here, and only things a stranger can actually turn
    up to or book belong on it.
  - 2026-10-15: `events` renders as two tables side by side, Upcoming and
    Past. Each row is `title`, `date` (display text, e.g. "Sat 17 Oct"),
    optional `time`, `note` and `href`, and `endsOn` (YYYY-MM-DD, the last
    day). A row moves to Past by itself once `endsOn` is over, at the next
    deploy; a row with no `endsOn` (the weekly things) stays at the top of
    Upcoming. Order in the file doesn't matter.
  - 2026-10-22: `availability` (optional, here and in `oddspace-venue.json`)
    is the words around the live room-availability grid: `eyebrow`,
    `headline`, optional `note` and `cta`. The grid itself is not content.
    It reads `/oddspace/availability.json`, the booking calendar reduced to
    room + time per day (see `docs/deployment.md`), so a booking shows up
    within a few minutes of going on the calendar (two minutes' cache since
    2026-11-11), under the room its
    `location` names ("Teollisuuskatu 9D, Helsinki — Galleria"); an event
    with no room in its location shows as "ODDspace". Event names never
    reach the site this way: `events` above stays the only place they
    appear.
- **ODDspace membership** (`/oddspace/membership`, new 2026-09-11) and
  **ODDspace as a venue** (`/oddspace/venue`, same date): the two pages that
  let somebody decide, or plan an event, without having to write to us
  first. Both live in `src/content/pages/oddspace-membership.json` and
  `oddspace-venue.json`. The editing
  side was deliberately deferred in the September review, so these two are
  edited in the repo for now, unlike every other page above.
  - 2026-11-11: `booking.liveAvailability` in `oddspace-venue.json` (true
    by default) shows the booking calendar inside the enquiry's "When" step:
    the rooms are chosen first, then a month for those rooms with free,
    partly booked, booked and on-hold days, and start hours inside a
    booking greyed out. Set it to `false` and the plain date field comes
    back, with no code change: the switch to use if the calendar ever
    misbehaves. The form also falls back on its own whenever the feed does
    not load.
  - The membership page's "what's not included" list is the reason it
    exists. Do not quietly trim it to make the page read better: the studio
    carve-out and the absence of a private desk are what a member would
    otherwise find out after paying.
  - The venue page publishes only what the site already stands behind —
    the two member rates — and names capacities, dimensions, AV,
    accessibility, load-in, catering and non-member pricing as things we
    answer per enquiry (`askUs`). **Do not fill those in from the internal
    rental guide.** Its capacities are marked "TBD — confirm before
    publishing externally" and its prices contradict two other internal
    lists. When a number is genuinely confirmed, move it into the page and
    take it out of `askUs`.
- **Work with ODD** (moved into the "Info" nav dropdown 2026-08-30, route
  unchanged; it was publicly labelled "Work with us" there until 2026-09-11,
  and now leads that dropdown under its real name): hero (eyebrow/title/intro/primary
  button/photo), "what we do" intro, why ODD (3 reasons), the four pathways
  — ODDference/ODDnetwork/Event partnership/ODDagency (`pathways`, each with
  a number/stage/title/body/CTA — shown as a compact progression list, not a
  funnel: any card can be the starting point), "What we've built with our
  partners" (`casesIntro` heading + `cases`; since 2026-09-14 a case here can
  carry a photo, its own link label and `external` for an off-site link —
  hidden while empty), a page-specific curated logo list ("Organisations
  we've worked with" — `logos`, deliberately separate from the sitewide
  Partner logos, also hidden until curated), the contact intro above the
  embedded enquiry form.
- **Membership** (public label "ODDnetwork"): what it is, who it's for, what
  participation may involve (`includes`), tiers (optional and empty by
  default — the whole section hides itself until pricing exists), the
  closing CTA. 2026-08-31: removed the separate `whyJoin`/`rhythm` fields,
  which repeated the same "ongoing relationship" idea `includes` already
  covers, and the generic team-photo PhotoBreak (it wasn't real ODDnetwork
  proof) — don't re-add them without checking that reasoning first.
- **About**: an opening headline + intro + the deeper "why ODD exists" case
  (as separate paragraphs), Story/timeline (with the New Nordic Way rf legal
  note underneath it), "How we make it happen" (the Events/Spaces/
  Relationships & projects pillars, plus a short ways-of-working principles
  list), the 2025–2026 figures with their two buttons, the photo wall, and
  the participate band.
  - 2026-09-14: "What we have learned" was removed. The figures are now the
    homepage's cumulative four (`impact.items` — change a number in both
    places, never add an unverified one), with the 2025 Impact Report and
    the ODDfest 2026 thank-you page as `impact.ctas`; the old 2025-only
    snapshot and the empty 2026 one are gone. The ODDfest 2026 launch group
    photo (`launchPhoto`) now follows the opening argument, and a photo wall
    (`gallery` — ODDfest 2025 and 2026 from Flickr, host events, ODDspace)
    sits under the figures. Same wall rules as ODDspace's: any number of
    photos, any orientation, real alt text, no names.
  - 2026-09-11: the "Why now" section and its editing field were removed
    outright. Its headline read as strategy-deck writing rather than
    something that helps an outsider understand ODD; its one real fact is
    now inside the opening argument, which is three paragraphs instead of
    five.
  - 2026-09-14: "What we have learned" and its editing field were removed
    outright.
- **Media**: a full press kit — accreditation callout, key facts, ODDfest
  highlights (optional — a stats grid, same "leave it out rather than invent
  numbers" rule as everywhere else), the shared "Featured in" press logo
  strip (edited under Global — same list shown on the homepage), boilerplate,
  press releases, info packs, assets & photos (with a photo-credit usage
  note), a named press contact, and social media.
- **Contact**: eyebrow/title/intro text above the contact form. The access
  keys that actually make it send live under Global — see
  [Contact form setup](#contact-form-setup) below for those and for where
  each topic's message goes.

A field marked optional (`.optional()`) in `src/content.config.ts` can be left
out of the page's JSON entirely — the page renders correctly without it. This
is deliberate: several V2 sections (proof numbers, a case teaser, speakers,
membership tiers) should stay absent rather than be filled with invented
numbers, names or prices until real content exists.

**Global** (one entry, applies everywhere): top navigation links, footer
links, social media links, contact emails, footer address, the newsletter
sign-up link, the "Pre-register" button's destination, and the **Partners**
and **Featured in** press logo lists — each is one shared list, so an edit
here updates every page that shows it (Featured in appears on both Home and
Media from the same list, by design — see docs/architecture.md). Also here,
as of 2026-08-30: **Supported by** (a short list of confirmed foundation/
supporter logos, shown as a small quiet row in the footer — leave empty
until a logo is genuinely confirmed as a funder/supporter, not just a
partner; the footer shows nothing while this is empty) and **the grouped
logo wall** (Partners/Media/Supported by/Collaborators — a prepared but
hidden future homepage section; toggle its "visible" field on only once
every logo in every group has been confirmed for that specific category).
Navigation links can be grouped: give a link "children" (see the real example
already set up on "Info", which as of 2026-08-30 renders as a pill-styled
dropdown on the right side of the header, not inline with the other nav
links — see Nav.astro) and it becomes a hover dropdown on desktop, and
flattens into plain, direct links in both the footer and the mobile menu
(as of 2026-08-30, the mobile menu no longer shows a grouped "Info" heading —
About/Media/Contact are direct tappable items, same as every other nav link).

Newsletter sign-up itself lives in exactly two places as of 2026-08-30: the
footer (persistent, on every page) and a timed popup that appears ~15
seconds after a visitor first arrives, once per browser session — it is no
longer in the header or the mobile menu. Both reuse the same sign-up
mechanism, so there's nothing extra to configure beyond the newsletter
sign-up link above.

### The homepage's scenes (`index.json`, `stage`)

Since 2026-12-29 the homepage's order, buttons and seasonal shortcut are
content, so what matters most this month can lead without a code change.

- `order`: the scenes, first to last. Put the initiative with the nearest
  deadline early. `odd` stays last: it is the closing scene.
- `campaign`: the one shortcut on the opening, above the fold and before the
  mark has finished. `panel` names the scene whose deadline it follows; in
  `label`, `{deadline}` is filled from that page's own date. The day after
  the deadline it disappears by itself. Remove the block to have none.
- `panels.<id>`: a scene's small line (`eyebrow`), its statement, its button
  (`cta`, and `ctaHref` when the button goes somewhere other than the
  scene's page) and its second buttons (`also`). `{price}` and `{deadline}`
  are read from the page the scene is about, never typed here. An `also`
  with `untilDeadline` goes when the deadline has passed.
- `finale`: the closing scene's ways on, and the words for the way back to
  the first scene.

No headline in here ends in a full stop: the build refuses one.

## Photo credits

The footer no longer names photographers (removed 2026-10-05); the photo
bank card on the home page still credits its own picture. The names are kept as a
record and are not page content: they live in `src/components/sections/photo-credits.json`, keyed by the
image's file name without its extension (`oddfest-card`, `07-54584147091`).

Adding a new photo therefore needs one line there too — the photographer's
name as the archive gives it (Flickr title or tag, or the Drive folder's
owner), or `null` when the archive names nobody (ODDspace's own house and
phone photos, speakers' supplied portraits, frames from a film). `npm run
quality` fails with `check:credits` until the entry exists, so a new photo
can't go live uncredited by accident.

## Contact form setup

The Contact page's form and the Work with ODD enquiry form both post to the
Growth OS Worker (`../odd-growth-os`, `/api/contact` and
`/api/business-enquiry`), which emails the right team via Resend. Work with ODD
enquiries are written to Attio **and** emailed.

**Every message currently goes to `hello@oddfest.co`.** The design routes each
topic to its own Google Group — `partners@`, `space@`, `fest@` — but those three
groups do not exist yet: a real test message to each came back "the email
account that you tried to reach does not exist" (2026-09-21). A bounce loses the
message, so everything goes to the shared inbox until someone creates them in
Google Workspace admin. The subject line names the topic either way, so a
message can still be triaged and forwarded.

| Topic on the form         | Goes to today      | Once the groups exist |
| ------------------------- | ------------------ | --------------------- |
| Something else / not sure | `hello@oddfest.co` | `hello@oddfest.co`    |
| Partnerships & ODDference | `hello@oddfest.co` | `partners@oddfest.co` |
| ODDspace                  | `hello@oddfest.co` | `space@oddfest.co`    |
| ODDfest                   | `hello@oddfest.co` | `fest@oddfest.co`     |

Nothing on this site needs configuring. The recipient list, the Resend API key
and the sender address all live on the Worker — see that repo's
`ops/RUNBOOK.md`.

## Links with a query string need a trailing slash

If a link carries anything after a `?` — `?topic=`, `?interest=`,
`?intent=` — put a `/` before the `?`:

- **Right:** `/contact/?topic=oddfest_2027_event`
- **Wrong:** `/contact?topic=oddfest_2027_event`

This is not style. Surge answers `/contact` with a redirect to `/contact/`,
and that redirect **throws the query string away**. The wrong form still
loads the page, so it looks fine when you click it — but the form arrives
with nothing preselected, and a contact message can go to the wrong inbox.
Found live on 2026-09-13, when eighteen links across the site had been doing
exactly this. `tests/functional/query-string-links.spec.ts` now fails the
build if one comes back.

## What you can't edit here (and why)

- **Layout, spacing, colors, fonts, animation.** These come from the design
  system (`src/styles/`) and the components that read this content — not from
  content fields. See `docs/design-system.md` for why: this keeps every
  page visually coherent and keeps a content edit from ever being able to
  break the layout.
- **Which pages exist, or their URLs.** Ten pages, fixed filenames
  (the routes in `src/pages/*.astro` depend on the filenames).
- **New button/card shapes, custom CSS.** The button and card vocabulary
  (`Pill` variants, program card, feature card, CTA) is fixed by design; a
  genuinely new shape is a code change, not a content edit.

If something feels like it should be editable and isn't, that's worth raising
— it likely means either a field is missing from the content schema
(a quick fix) or it's implementation detail nobody should need to touch
(worth confirming which, rather than assuming).

## Publishing

Every push to `main` that passes CI deploys itself — see
[deployment.md](deployment.md).
