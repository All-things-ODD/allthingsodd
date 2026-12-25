# Taking the scrolling version live

Written 2026-12-25 on `concept/scroll-home`, compared with `main` at `40a5480`
(production's build). **This version is not approved for production.** January is
a wish, not a date. A push or merge to `main` deploys, so nobody merges this
branch before the decisions below are made.

This page covers what is different about this launch. The standing sequence is
`docs/LAUNCH_RUNBOOK.md`, but parts of it are out of date: it still describes
Surge as the production host (Cloudflare since 2026-10-15), the CloudCannon
content freeze (removed) and the ticket shop (closed). For hosting, trust
`docs/deployment.md`.

The Growth OS Worker needs no deploy for this launch: no form sends anything new.

## 1. To decide first

"Not named" means that nobody in this repository is recorded as the decider.

| #   | Decision                                                                                                                                                                                                                                                                               | Who                                                      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1   | Approve this version for production, and the day.                                                                                                                                                                                                                                      | Not named: name one person                               |
| 2   | Before or after 31 January 2027? School of ODD's applications close that day. Launching in the last days before it puts a new site under the busiest form.                                                                                                                             | Same person, with whoever runs School of ODD             |
| 3   | Approve the shorter homepage. Its main content goes from about 500 words to about 310, and it has no footer. The invoicing page and the ODDfest 2026 page are no longer linked from it, though they are from other pages. Privacy, cookie settings and the newsletter are in its menu. | Same person                                              |
| 4   | Approve four new entries in the cookie table on `/privacy/`: `odd-stage-seen`, `odd-stage-handoff`, `odd-slide`, `odd-held`. They are stored as necessary, without asking, and the text says they never leave the device.                                                              | Ronny (legal and factual approver in the runbook)        |
| 5   | GA4, enhanced measurement: is "Page changes based on browser history events" on? Its state is not recorded here. The site now counts these changes itself and keeps them from GA4's own counter. Switching it off removes the last way to count twice.                                 | Whoever administers GA4 property `551982005` (not named) |
| 6   | Continuous integration: this branch lets the preview publish without waiting for `checks`, and adds a performance budget job on pull requests. Put `needs: [checks]` back on `preview`, or keep it as it is?                                                                           | Ronny (code freeze owner)                                |
| 7   | Who does each check on the day, and who may roll back. The runbook gives rollback to Ronny alone. If he is away on the day, name a second person who holds the Cloudflare token.                                                                                                       | Ronny                                                    |

## 2. What stays the same

Checked by comparing the two builds, 2026-12-25:

- **Addresses.** Every page of production is there, and the redirects from
  `/membership/`, `/oddference/speakers/` and `/tickets/` lead where they did.
  Every file outside `_astro/` is there too. Names in `_astro/` carry a content
  hash and change with any deploy.
- **What search engines read.** Titles, descriptions, canonical links, main
  headings, structured data, social cards, `robots.txt` and the sitemap are
  identical, with one exception: ODDtheatre's title now has a comma where it had
  a centred dot. The site has no RSS feed, before or after.
- **Bookmarks with a hash.** Every anchor of production's subpages exists.
  `/#newsletter` opens the newsletter on the homepage. Other old homepage
  anchors open its first scene.
- **Forms.** The form tests were run against both builds with every
  request intercepted. Each build sent 57 requests, and all had the same address, content type and body as
  production's, apart from one newsletter request that the two versions of the
  test send from different pages. No real service was contacted.
- **Consent.** The same stored choice, `odd_consent_v3`: nobody is asked again.
  Nothing is requested from Google or Meta before consent.
- **Security headers.** The same on every page, with two changes. School of
  ODD's pages other than the application now have the site's common policy, and
  only the building's decoder may run WebAssembly, no longer the pages.

## 3. What changes for search and measurement

**Search.** The addresses and metadata do not move, so there is no migration and
nothing to submit again. What can move is how the homepage does: fewer words and
fewer links (decision 3). Any effect on rankings is unknown and can only be read
afterwards in Search Console, which lags about two days.

**Measurement.** Write the launch date down as an annotation in GA4: figures
before and after are not fully comparable.

- Seven pages now change places without a new document: `/`, `/oddfest/`,
  `/oddference/`, `/school-of-odd/`, `/oddspace/`, `/work-with-odd/` and
  `/about/`. Each change is one page view, with the page's own title and address,
  only with consent. Meta gets one `PageView` in the same way. See
  `docs/analytics.md`.
- Going back to one of these pages counts as a page view. In production a
  browser often brings the page back from its memory, which may not be counted.
- GA4's own 90 % scroll is reported once per document, so there will be fewer of
  them. The 25, 50 and 75 % marks are still per page.
- The homepage has no footer form and no timed newsletter popup. Its sign-ups
  arrive with the source `popup_newsletter`, not `footer_newsletter`, and
  opening it is `newsletter_popup_requested`.
- `cta_click` can shift: the homepage has other buttons than before.
- Sending events was tested with a stand-in for Google's script. Google's real
  script has not been run with the new page changes. Step 9 below is the first
  proof, so do not skip it.

## 4. Before the day

1. Bring the branch up to date with `main`, then compare again: every text,
   price or date edited on `main` since `40a5480` has to be in it.
2. Run `npm run quality` and the full `npm test`. The tests in continuous
   integration must be green on the pull request.
3. Build exactly as the deploy does and look for an error:
   `PUBLIC_LEGACY_REDIRECT=1 npm run build`. Until 2026-12-25 this failed on this
   branch while every pull request build passed. The security policy is now 1,983
   characters of the 2,000 Cloudflare takes: one more inline script breaks it.
4. Check on one real iPhone and one real Android phone: menu, films, sound on
   the homepage, a form with the keyboard open, going back. The emulated Safari
   used in the tests does not prove film and sound on a phone.
5. Check that the person doing the rollback can do it. This reads only and
   changes nothing: `npx wrangler deployments list` must show the versions of
   the Worker `allthingsodd`. **The rollback itself has not been rehearsed.**
6. Write down the version ID that is live, and the SHA in
   `https://allthingsodd.co/build-info.json`.
7. Record the last 28 days in GA4 and Search Console for comparison: page views,
   form events, clicks and impressions of the homepage.

## 5. On the day, in order

Choose a weekday morning with the people named in decision 7 at hand. The full
deploy takes about 12 minutes from the merge.

1. No other edits go to `main` until the end of this list.
2. Record the live version ID and SHA once more.
3. Merge with a merge commit, not a squash: that is what the rollback below
   undoes.
4. Wait for "Deploy to production" to turn green.
5. `curl -s https://allthingsodd.co/build-info.json` shows the merge's SHA. If it
   does not, the new version is not live.
6. Open `/` and each of the six pages it leads to in a clean browser profile.
   With the console open, look for a line that says something was refused by the
   Content Security Policy. Open School of ODD first and go to ODDspace from its
   menu or links: the Instagram wall has to be there.
7. An address that does not exist answers 404. `/membership/`, `/tickets/` and
   `https://www.allthingsodd.co/about/` lead where they should. `/robots.txt` and
   `/sitemap-index.xml` answer.
8. Sound and film ranges:
   `curl -s -o /dev/null -w '%{http_code}\n' -H 'Range: bytes=0-99' https://allthingsodd.co/audio/oddference-2026.m4a`
   says 206, and so does the same for `/video/oddfest-2026-mobile.mp4`.
9. Consent and measurement, in the network panel and in GA4's DebugView:
   - before a choice, nothing goes to Google or Meta;
   - "Accept all" on the homepage, then to ODDfest and on to About: exactly one
     `page_view` each, with the right title and address;
   - wheel or swipe through the homepage's scenes: no further `page_view`;
   - back once: one `page_view`;
   - "Cookie settings", "Reject all", then another page: nothing more is sent.

   A browser marked with `?odd-internal=1` is filtered out of the reports.

10. Send one real message through each form, with "launch check" in it, and see
    it arrive: contact, Work with ODD, newsletter (from the homepage's menu),
    ODDspace booking, ODDspace membership, ODDfest event idea. The runbook says
    where each lands and what to delete afterwards. For School of ODD's
    application, follow `docs/SCHOOL_OF_ODD_LAUNCH_BACKLOG.md`, which asks for
    an agreed test record.
11. On a real iPhone: the homepage's film and sound, one form, the way back.
12. Share the homepage and one page to yourself in a messaging app: the card has
    its picture and title.
13. Watch the inbox and GA4 Realtime for two hours, then let edits in again.

Roll back if a form does not arrive, pages stay empty or cannot be scrolled, or
something is sent without consent. A flaw in looks can wait for a fix.

## 6. Going back within minutes

Decided by the person named in decision 7.

**First, put the previous version back** (no build, no tests to wait for). From
a clone of this repository, with the Cloudflare token in `CLOUDFLARE_API_TOKEN`:

```bash
npx wrangler@4.150.0 deployments list
npx wrangler@4.150.0 rollback <the version ID you wrote down>
curl -s https://allthingsodd.co/build-info.json   # the old SHA again
```

**Then, straight away, put `main` back.** Otherwise the next edit anyone pushes
brings the new version out again:

```bash
git switch main && git pull
git revert -m 1 <the merge commit>
git push origin main                              # about 12 minutes to deploy
```

If the first command does not work, the second part alone does the same, in
about 12 minutes.

- There is no data to undo: the site keeps none, and the forms' Worker has not
  changed.
- People with a page open keep the new version until they load a page anew.
- The retired host `odd-field-guide.surge.sh` keeps the new build until the
  revert has deployed. It only forwards visitors to `allthingsodd.co`.
- To launch again later, the revert has to be reverted first. Merging the same
  branch again brings nothing back.

## 7. Afterwards

| When     | Look at                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next day | GA4: page views per page and form events against the 28 days before. Messages received against `*_submit` events. Any `*_error` event.              |
| 3 days   | Search Console: the core pages are indexed, and Google's canonical is ours.                                                                         |
| 1 week   | `node scripts/measure-cwv.mjs --base https://allthingsodd.co`. Sessions, sign-ups and enquiries against the weeks before.                           |
| 4 weeks  | Search Console: the homepage's clicks and impressions against the 28 days recorded before. If they have fallen, decision 3 is the first to look at. |

## 8. Known and left as it is

- Printing: every text comes out, but the scrolling pages leave empty sheets.
  ODDfest took 20 sheets against 9 in production, where much of the text was missing.
- Without JavaScript every page can be read, but the Menu button does nothing
  (as in production) and the homepage has no footer. It leads to six pages, and
  the rest are in their footers.
- Links with a campaign tag open as full pages on the way back, as in
  production.
