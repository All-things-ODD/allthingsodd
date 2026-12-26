# Design system

> **The brand system built on top of this lives in `brand/`** (2026-09-18):
> `brand/BRAND-GUIDE.md` (how to make a new page, campaign, sub-brand, deck or
> poster), `brand/tokens/brand-tokens.json` (these values, machine-readable, held
> equal to `src/styles/` by `npm run check:brand`), `brand/logos/` (the generator
> for every logo file, including `src/assets/logos/`), `brand/deck/` (the
> PowerPoint system), and the designed brand book at `/brand-book/`. This file
> stays the engineering-side reference: what the tokens are and why.

Every value in this system traces back to something real: the "Signal & Ember"
palette was measured from a K-means census of 1,478 real ODDfest Flickr
photos, not picked from a swatch book. Read the comment block at the top of
`src/styles/tokens.css` before changing a color — it explains what each one
means and why it's used where it is.

## Hierarchy

```
tokens (src/styles/*.css)
  ↓
primitives (src/components/primitives/*.astro — Logo, Pill, SocialIcon)
  ↓
sections (src/components/{navigation,media,sections}/*.astro)
  ↓
pages (src/pages/*.astro)
```

New work reuses a layer before inventing at it. A new CTA button is a `<Pill
variant="...">`, not a new button component. A new headline size is a
`--text-*` role from `typography.css`, not a new `clamp()`.

## Color

- `--color-ink` / `--color-bg` — the near-black ground (rose-tinted, not print
  black — see the token file's comment).
- `--color-paper` (+ `-80`/`-60`/`-40`/`-20`/`-12`/`-06`/`-03` opacity steps) —
  the one light neutral, used only for the specific "daytime" moments the
  original design reserved it for (menu overlay, What's-on band, opening
  line band, Ways-to-participate cards).
- `--color-signal` / `--color-signal-bright` / `--color-signal-deep` —
  business/ODDference accent: the archive value, its reading as text on Ink
  (4.8:1), and the deepened fill that can carry Paper text (4.8:1 — plain Signal
  under Paper is 3.3:1 and fails AA, which is why the consent and legal buttons
  use `-deep`).
- `--color-amber` / `--color-amber-bright` — creative/ODDfest accent, and its
  reading as text on Ink.
- `--color-heat` — what anything pressable warms to on hover or press. Ember
  Bright on Ink; plain Amber under `.theme-light`, where Ember Bright measures
  3.2:1 on Paper. Never write `--color-amber-bright` into a hover rule.
- `--color-clay-read` — clay at a contrast-corrected reading for small text,
  flipping with the theme (the footer's legal line).
- `--color-backstage`, `--color-clay`, `--color-indigo`,
  `--color-ultraviolet` — secondary surface, muted text, hero scrim tint, and
  a single rare accent used once (ODDfest page only) — see the token comment
  for why that one is a literal value, not meant to spread.

**Don't add a new color without provenance.** If a design needs a new accent,
it should trace back to the same photo-archive study the rest of the palette
came from, or be explicitly called out as a deliberate, documented departure.

**Check contrast before shipping a new opacity value.** Several of the
archive-measured opacity steps (`--color-paper-40`, and the light-band
description text in the since-removed `WhatsOn` component) originally fell
just under WCAG AA's 4.5:1 for the text
they're used on — found by actually computing contrast on the composited
(alpha-blended) color, not the token's face value, since a translucent color
reads differently depending on what's behind it. Both were nudged up just
enough to clear 4.5:1, with the reasoning left as a comment at the point of
change — same pattern the original design already used once for
`.foot-bottom`'s reading of `--color-clay`. Do the same check (composite
the actual rgba against its real background, not eyeball it) before adding a
new low-opacity text color.

## Typography

Two faces: `--font-display` (Forta — the expressive, display face) and
`--font-body` (Gabarito — the functional, reading face). Three kinds of text —
display, body, UI — set on **one five-step ladder** for the entire site,
defined in `src/styles/typography.css` (2026-09-13; it replaced a ten-role
scale that components had drifted away from with dozens of local sizes).

| Role    | Shorthand        | Face         | Size                                            | Line-height | Tracking   | For                                                                |
| ------- | ---------------- | ------------ | ----------------------------------------------- | ----------- | ---------- | ------------------------------------------------------------------ |
| Hero    | `--text-hero`    | Forta 400    | `clamp(3.25rem, 6vw, 5.25rem)`                  | `0.98`      | `-0.02em`  | Rare, genuinely dominant page statements                           |
| Display | `--text-display` | Forta 400    | `clamp(2.125rem, 4vw, 3.25rem)`                 | `1.04`      | `-0.015em` | Page titles, major editorial statements, headline figures          |
| Heading | `--text-heading` | Forta 400    | `clamp(1.5rem, 2.4vw, 2rem)`                    | `1.12`      | `-0.01em`  | Section, card, column, list, FAQ and pricing titles                |
| Body    | `--text-body`    | Gabarito 400 | `clamp(1rem, calc(0.96rem + 0.2vw), 1.0625rem)` | `1.55`      | normal     | Every sentence a visitor is meant to read, and every form field    |
| Small   | `--text-small`   | Gabarito     | `0.875rem`                                      | `1.4`       | normal     | Eyebrows, metadata, dates, labels, buttons, helper and status text |

The size, line-height and tracking of each step also exist on their own
(`--font-size-*`, `--line-height-*`, `--tracking-*`), plus two tracking values
for uppercase Small: `--tracking-eyebrow` (0.16em) and `--tracking-caps`
(0.05em).

### Rules

- **These are the only five font sizes.** There is no body-large, caption,
  utility or heading-small. Hierarchy inside a role comes from weight, colour,
  measure, position, spacing and capitalisation — never from a near-identical
  sixth size. If larger type exposes a cramped component, fix its spacing or
  layout; don't shrink that one component's text.
- **Use the shorthand with its tracking:**

  ```css
  font: var(--text-heading);
  letter-spacing: var(--tracking-heading);
  ```

  `font` resets weight to 400, so emphasis goes after it (`font-weight: 600`).

- **Reading copy is Body — including inside cards.** Small is for supporting
  information only. Nothing on the site is set below 14px.
- **Only the display steps are fluid.** At a given root size Body moves one
  pixel across the whole range (16px → 17px) and Small doesn't move. The
  desktop scale below raises the root itself between 1024px and 1440px (Body
  reaches 21.25px and Small 17.5px from 1440px). Don't add breakpoint-specific
  sizes; the tokens already work at every width.
- **Body's 1rem floor is the iOS no-zoom guarantee.** Every input, select and
  textarea uses Body, so no component needs its own `font-size: 16px` mobile
  override — and a smaller desktop override on a field is a bug (one in the
  newsletter popup silently re-enabled zoom-on-focus before this pass).
- **Heading level is semantics, the role is design.** Pick `h2`/`h3` by
  document structure, then pick the role by what the text is.
- **Wrapping:** `h1`–`h4` get `text-wrap: balance` and `p`/`li`/`dd` get
  `text-wrap: pretty` globally, from `typography.css`. Balance never changes a
  heading's line count, which WarpingText's measured replacement relies on.
- **Measure:** running prose holds to `--measure-prose` (52ch, roughly 65
  characters of Body a line); short centred editorial intros can sit
  narrower. Paragraph spacing is margin or gap, never extra line-height.
- **No bullet dot** (U+2022), as a glyph or as a round CSS dot. List items
  take the 0.5rem × 1px hairline dash in `--color-paper-40` (see
  `.odsm-list` in `src/pages/oddspace/membership.astro`); items of meta are
  separated by "·". `npm run check:identity` fails on the glyph.

### Reuse patterns that are not new sizes

- **Forta at the Small size** for the footer nav (one step quieter than the
  header, and it keeps the footer's top row on one line from 1440px up; between
  1024px and 1440px the newsletter field drops to its own row),
  ODDference's reason numbers and the cookie-table header row.
- **Forta at the Body size** for compact, brand-voiced UI: primary nav links,
  the SubpageRail/SubpageTicker word beats, Media's resource-row titles,
  price figures in the ODDspace and ODDstudio rate lists, the order total and
  stepper count on `/tickets`, the ticket label on `/tickets/confirmation`,
  consent category names, legal subsection (`h3`) labels, the cell
  labels in Home's "Why ODD" grid on phones, ODDference's session-highlight
  titles, and speaker names in `PersonGrid`'s photo cards (from 1024px; see
  exception 7). The nav, rail
  and ticker words keep their own small literal tracking (0.01–0.02em).
  `font-family: var(--font-display); font-size: var(--font-size-body);`
- **Gabarito 600 at the Body size** for run-in titles that sit directly on
  their own paragraph: Timeline rows, About's "Ways of working", Work with
  ODD's "When ODD is useful".

Emphasis without size: `SectionIntro`'s `lead` prop (ODDference's premise)
keeps Body and sets it in `--color-paper-80` on a wider measure; ODDstudio's
"not included" paragraph uses full `--color-paper`. `BuiltAround` (Home's
"Why ODD") splits its Hero headline at the first sentence end and sets the
premise in `--color-paper-40` and the point in full `--color-paper` — one
size, two weights of ink.

### Component mapping

| Role    | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hero    | `HeroCentered` title when it carries a photograph (Work with ODD, ODDagency), above 640px; the `BuiltAround` headline (Home's "Why ODD"), above 560px                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Display | `PageIntro`, `SplitHero`, plain `HeroCentered` (About), `SpaceHero` and `FullbleedVideoHero frame="space"` h1s; `SectionIntro` headlines; `ProofGrid` figures; mobile menu links; 404 and ticketing page titles                                                                                                                                                                                                                                                                                                                                                                           |
| Heading | Home hero line under the logo; `.section-head h2` and every closing-ask h2; `Converge` column titles; `ProgramGrid`, `FeatureGrid`, `CaseGrid`, `OddfestExamples`, `SpaceShowcase`, `PersonGrid`'s plain (photo-less) cards and `ParticipateBand` titles; CaseGrid figures, Timeline years and PathwayList numbers; the Work-with-ODD band; pricing tier names and prices; FAQ questions; programme, pathway, audience and archive-year titles; the filmstrip heading and captions; the LogoStrip label; legal section h2s; the Contact aside and Media section h2s; the newsletter popup |
| Body    | All explanatory paragraphs, card descriptions, intros, FAQ answers, benefit lists, legal prose, notices, form fields, dropdown menu links                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Small   | `.eyebrow` and every label/meta/category/date line, `Pill` and the site's other button styles, form labels, status and helper notes, footer contact and legal line, stat labels, rate-list notes, cookie table                                                                                                                                                                                                                                                                                                                                                                            |

Eyebrows are Small at 600, uppercase, `--tracking-eyebrow` (the `.eyebrow`
class). Buttons and CTA labels are Small at 600, uppercase, `--tracking-caps`.

### Documented exceptions

1. **Mobile menu on short viewports.** Links are Display, and step down to
   Heading below 560px of viewport height so seven links and both bars fit —
   or below 710px from 1300px wide, where the desktop scale makes the stack
   taller.
   The step is to the next role, not to a height-scaled size.
2. **`FullbleedVideoHero frame="space"` on short viewports.** The h1 steps from
   Display to Heading below 620px of height, for the same reason.
3. **`HeroCentered`** takes Hero only with a photograph and only above 640px:
   on phones Hero's 3.25rem floor is wider than a column for one long word,
   so the title steps to Display. Its plain variant is laid out like
   `PageIntro` and takes Display at every width.
4. **Icon glyphs.** The Instagram tile badge and the ticket stepper's +/− use
   `line-height: 1` so the glyph centres in its box; the ticket sheet's ×
   close glyph uses the Heading size. None of them is text.
5. **Cookie table storage keys** on `/privacy` use the platform monospace at
   the Small size — the only deliberate third family on the site.
6. **`BuiltAround`** (Home's "Why ODD") takes Hero above 560px and steps to
   Display below it, for the same reason as `HeroCentered`: at Hero's 3.25rem
   floor its two sentences set as a column of one- and two-word lines.
7. **`PersonGrid` photo-card names** (ODDference's speakers) are Forta at
   Body from 1024px and Forta at Small below it. The grid is a fixed 5 × 2
   (2 × 5 up to 720px), so between 721px and 1023px a card is 117–157px wide,
   and "Jääskeläinen" at Body does not fit it. The step is to the next reuse
   size, not a new one. Below 357px even Small does not fit a two-column
   card, and the name wraps inside it (`overflow-wrap: break-word`).
8. **Poster type** (`PosterWord.astro`, 2026-12-03, `/oddtheatre` only). A
   name or a short heading drawn wall to wall, the way a club poster sets a name: an SVG whose
   one `<text>` is fitted to the full width with `textLength`, stretched to a
   height the caller sets (`--pw-h`). It is a graphic, not text at a size, so
   it has no `font-size` in CSS and adds no step to the ladder. It is always
   `aria-hidden`; the same words are real text beside it (a `.sr-only` label
   or a real heading). Use it for a name or a heading of three words or
   fewer, never for a sentence, and not on another page without asking: the five roles are still
   how ODD sets type, and this is the one page where the brief was a club
   night's own site. The same page's round ticket stamp sets its word on a
   ring the same way (an SVG `<text>` on a path, with an SVG `font-size`
   attribute in viewBox units): also a graphic, also `aria-hidden` with a
   `.sr-only` label, and covered by this exception.

Known gap, pre-existing and tracked separately: the ticket-flow buttons on
`/tickets`, `/tickets/checkout` and `/tickets/confirmation` are written as raw
`class="pill"` markup, which Pill.astro's scoped styles never reach, so they
still render in the browser's default button font and size.

## Desktop scale

A 13–14" laptop reports roughly 1440 CSS px. At 100% browser zoom the site
read small there, and at 125% it read right, so the root size in `global.css`
ramps between the two (2026-09-14):

```css
html {
  font-size: clamp(100%, calc(38.4615% + 0.9615vw), 125%);
}
```

With the default 16px browser font size that is exactly 16px up to 1024px,
rising linearly to 125% (20px) at 1440px, and held there on wider screens. It
changes what `1rem` is, not the roles.

Body and Small grow across the whole ramp. The display steps are already
viewport-fluid below their caps, so they only start to grow where they used to
stop at those caps — Display from about 1300px, Heading from 1330px, Hero from
1400px — and reach 125% of them at about 1625px, 1670px and 1750px.

- **Anything that should grow with the page is in rem:** the type ladder,
  the spacing tokens, both container widths, `--nav-h`'s fallback, grid track
  minimums, logo and mark sizes. At 1440px a page renders the way the same
  laptop showed it at 125% zoom.
- **What must not grow stays in px:** media-query breakpoints (they describe
  the viewport) and the custom cursor, which browser zoom enlarged and this
  deliberately doesn't.
- **Phones and portrait tablets are untouched** — at 1024px and below the
  clamp resolves to exactly 100%. Landscape tablets are wider (iPad 1080px,
  iPad Air 1180px, iPad Pro 12.9" 1366px) and get part of the ramp, so check
  them as you would a small laptop.
- **Percentages, not px,** so a visitor's own browser font-size setting still
  sets the base. The `vw` term doesn't follow that setting, so a larger default
  moves the ramp to wider screens (a 20px default ramps from 1280px to 1800px)
  rather than multiplying with it.
- **Browser zoom is partly absorbed inside the ramp.** Zoom shrinks the CSS
  viewport, which lowers the `vw` term: on a 1440px laptop 125% zoom enlarges
  text only about 8% and 200% zoom about 1.6×, reaching 2× at around 250–300%.
  Outside the ramp zoom behaves normally, text is never smaller than it was
  before the scale at any zoom level, and WCAG 1.4.4 is still met.
- A new px width in desktop layout (a `minmax(260px, …)` track, a
  `max-width: 480px` panel) won't grow with the type inside it: write it in
  rem (px ÷ 16).
- `SubpageRail` sets its beat in rem and keeps its animation duration fixed,
  so the drift speeds up with the root just as it did under 125% zoom.
  Rescaling the duration by the root would jump both rails on every window
  resize, because the root changes continuously with width.

## Spacing

Rebuilt 2026-09-17. Before, every `<section>` padded 6rem top and bottom
(240px between two sections at 1440px), a dozen pages redeclared that with
their own mobile override, and components added outer margins that later
blocks clawed back with negative margins. The rule now is **one owner per
gap, and every gap is explainable**.

### Scale and rhythm tokens

`--space-1` through `--space-32` (0.25rem base) are the fixed steps.
`tokens.css` adds four fluid rhythm tokens on top (px at 390 / 1024 / 1440):

| Token             | 390 | 1024 | 1440 | For                                            |
| ----------------- | --- | ---- | ---- | ---------------------------------------------- |
| `--space-grid`    | 16  | 22   | 30   | Row gap between repeated cards and items       |
| `--space-content` | 24  | 29   | 38   | A heading or intro → what it introduces        |
| `--space-group`   | 32  | 39   | 51   | One content group → the next, inside a section |
| `--space-section` | 48  | 64   | 80   | The gap between two sections                   |

They are fluid so the space between things shrinks on a phone faster than the
things do. No component needs a mobile override for them.

### The hierarchy

Inside a component = tight · inside a section = moderate · between sections =
generous.

| Relationship                                      | Value                                    |
| ------------------------------------------------- | ---------------------------------------- |
| Eyebrow → heading                                 | `--space-3`                              |
| Label/meta → value                                | `--space-2`                              |
| Heading-role title → its body (cards, rows)       | `--space-3`                              |
| Display/Hero headline → body                      | `--space-5`                              |
| Paragraph → paragraph                             | `--space-4`                              |
| Body → text link / → button row                   | `--space-5` / `--space-6`                |
| Heading or intro → grid, list, form, closing line | `--space-content` (the `.flow` step)     |
| Lede directly under a `.section-head`             | `--space-4`                              |
| Grid rows                                         | `--space-grid`                           |
| Group → group inside a section                    | `--space-group`                          |
| Section → section                                 | `--space-section`, owned by `layout.css` |

Horizontal spacing (column gaps, gutters) and hairline 1–3px grid gaps are
not part of this system.

### Who owns what

1. **Between sections: `layout.css`.** `section` pads half of
   `--space-section` on each side, so two neighbours add up to one gap and
   neither knows what sits next to it. Pages never redeclare section padding.
   A section-level block with an **edge** instead of padding (a hero, a
   full-bleed `PhotoBreak`) contributes its half as `margin-block` outside the
   edge. A section with **its own ground** (ODDfest's "How to join") pads a
   whole `--space-section` inside and keeps the outer half as margin. When two
   `<section>`s are one idea (Home's "Already in motion" intro + figures), the
   joint gets one owner: the upper drops its end padding, the lower pads
   `--space-content`.
2. **Hero, page intros and the footer.** A page intro pads one
   `--space-section` under the nav — the nav is `position: sticky`, so it
   already occupies its own height and `--nav-h` is never added on top. The
   footer's top rule is an edge: the footer takes its half as margin above
   the rule. Hero → first content is one `--space-section`
   (`SubpageFrame`'s `.oddf-center` pads the hero side's half).
3. **Inside a section: the parent, via `.flow`.** A container whose children
   are separate blocks (heading, lede, grid, closing line) gets `class="flow"`;
   each child sits `--space-content` below the one before. Children carry no
   outer margin. A block that belongs to the one above replaces the step with a
   tighter one by setting `margin-block-start` itself (a lede takes
   `--space-4`; a later group takes `--space-group`) — a replacement, never an
   addition.
4. **Reusable components carry no outer block margin.** `FeatureGrid`,
   `AudienceList`, `FAQList`, `PricingGrid` and the rest are placed by their
   caller's `.flow`. Their internal spacing stays inside them.
5. **`.section-head` owns only its rule** (`--space-4` above the line). The
   space from the line to what follows is the parent's flow, so every
   `.section-head` sits in a `.flow` container.

### Pitfalls

- **Astro scopes styles with an attribute selector**, so any margin a child
  declares (0,2,0) beats `.flow > * + *` (0,1,0). Centre flow children with
  `margin-inline: auto`, never `margin: 0 auto` — the shorthand zeroes the flow
  step.
- **There is no global margin reset.** A `<p>`/`<ul>` that ends a flow
  container needs `margin-block-end: 0`, or the browser's 1em comes back.
- `margin-bottom` is never used for the space between blocks, and a negative
  margin that claws back someone else's space is always a bug.
- `.flow > * + *` also spaces a block that follows an `.sr-only` or absolutely
  positioned sibling.
- In-page anchors clear the sticky nav through one site-wide
  `html { scroll-padding-top: var(--nav-h) }` in `global.css`; don't add
  per-target `scroll-margin` on top.

## Layout

`.wrap` (73.75rem contained, 1180px at the default root) and `.wrap-wide`
(80rem / 1280px, wider gutters) are the two container widths the entire site
uses; `.bleed` breaks a contained element to full viewport width (used by the
news filmstrip and program grid). Both containers set only inline margin and
padding. An element that is also a `.wrap` sets `padding-block`, never a
`padding` shorthand: `padding: 3rem 0` zeroes the container's side gutter,
which is how the footer ran to the screen edges until 2026-09-14.

## Motion

`src/styles/motion.css` defines the shared `.reveal` scroll-fade hook and the
marquee keyframes. Two motion mechanisms exist in this codebase and both
respect `prefers-reduced-motion` without exception:

1. **CSS `@keyframes`**, gated with `@media (prefers-reduced-motion:
no-preference)` around the animation declaration itself (not just a
   reduced-motion override after it — the animation simply never attaches
   under reduced motion).
2. **JS `requestAnimationFrame` loops** (mosaic Ken Burns, hero tilt, filmstrip
   drift, the custom cursor) — each checks
   `window.matchMedia('(prefers-reduced-motion: reduce)')` before starting and
   either no-ops or falls back to a static equivalent. Autoplaying video gets
   the same treatment via `src/scripts/autoplay-video.ts`, which keeps the
   poster `<img>` as a permanent sibling layer and only fades the `<video>`
   in over it once real playback is confirmed — so reduced motion never
   starts (or even downloads) the video, and a refused autoplay anywhere
   leaves a photograph rather than an empty frame. Since 2026-10-04 it plays
   a video only while it is on screen (it loads 200px early), restarts it
   when reduced motion is switched off again, pauses every preview while a
   full film plays (`film-player.ts`), and shows a pause button
   (`VideoToggle.astro`) once a loop is running: a loop that never ends
   needs a way to stop it (WCAG 2.2.2).

Anything new that moves needs the same treatment.

## Shape

Two corner values, and they mean something (2026-09-18):

- `--radius-pill` (999px) — things you act on or that label something small:
  buttons, tags, badges, status chips. It is the mark's own lobe shape.
- `--radius-panel` (10px) — surfaces that float over the page: the nav dropdown,
  the newsletter modal, the consent banner, the ticket sheet. A corner nested
  inside one derives from it (`calc(var(--radius-panel) - 4px)`), never a new
  literal.
- **Square (0)** — everything that holds content: photographs, cards, grids,
  bands, tables, ask boxes.

Scrims and shadows are Ink (`rgb(14 9 11 / N%)`), never `#000`: the palette's
premise is that the dark is rose-tinted, and a pure-black scrim over a
photograph is a different colour from the page it sits on.

## Buttons (why CloudCannon doesn't get raw CSS)

`Pill.astro` has exactly three variants — `outline`, `solid`, `ticket` — and a
`magnetic` boolean. That's the entire vocabulary of buttons this site has. An
editor picks a variant; they can't set `font-size: 63px` or
`border-radius: 13px` because those aren't real inputs CloudCannon exposes
(see `cloudcannon.config.yml`) — the design system defines the language,
CloudCannon lets editors compose inside it, not around it.

If a real new button shape is needed, it's added here — as a fourth named
variant with the same reasoning documented on it — not as an arbitrary style
override somewhere else.
