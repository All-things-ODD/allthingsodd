# School of ODD — launch readiness backlog
>
> 22 December 2026. Working launch checklist; not a new product brief.
> Website baseline: last successful deployment 1111273; main rollback 9357cc3.
> The launch branch is reconciled to that baseline; rerun all checks for this head.
> Keep the application hidden until the release owner has verified the Worker
> and approved launch. This file complements LAUNCH_RUNBOOK.md for this
> particular programme. Growth OS operations belong in the separate private repo.

## 1. Release gate

- [x] Hardened website main PR #307: build, functional shards and production deploy passed (run 51107162154).
- [ ] Activation draft PR #308: previous build, functional shards and preview passed (run 51114447064); the reconciled branch needs a fresh full CI pass. Production deploy skipped by design.
- [ ] Main's two form-polish commits 3539731 and 6f5404d were reverted to the exact tested tree of 1111273 in 9357cc3 after Firefox and WebKit failed again in #311 (run 51163276040). Confirm the rollback CI and deployment. The polish work remains on its separate draft branch.
- [x] Confirmed current site form is schema v2: one offer, two named buyers
  (optional third), one actual market test, two answers in one required video.
  Do not use the older five-customer/written-answer selection guide unchanged.
- [x] Growth OS CURRENT_STATE records v2 deployed to production and staging
  22 Dec; PR #52 merged, migration 0015 applied and 601 backend tests.
- [ ] The newest site five-checkbox UI now sends six keys; the deployed Worker
  does not yet retain or require buildInPublic. Growth OS draft PR #56 and
  this launch PR now contain byte-identical schema copies (below the Worker
  header); Worker check and test passed. Deploy and verify the Worker first.
  This remote candidate must be reconciled with any unpushed local
  checks-and-limits/word-limits branches before deployment.
- [x] Run the non-mutating CORS contract tests against the deployed Worker:
  `npm run test:contract -- tests/contract/school-of-odd.spec.ts`.
  All four expected browser preflights and untrusted-origin rejection must pass.
  Passed 22 Dec 2026 against production (origin `https://allthingsodd.co`) and
  staging (origin `https://allthingsodd-preview.surge.sh`): the spec's four
  preflights returned 204 with the matching origin, method and headers, and the
  untrusted origin got 403 with no allow-origin header. Sent as the same
  OPTIONS requests with curl, because the cloud session's Playwright request
  client does not go through that session's network proxy. The earlier 403 on
  every request (next lines) came from a sandbox proxy, not from the Worker.
  The private one-off Growth OS runner preflight returned HTTP 403 text/plain
  for every request in both environments (including unauthenticated admin GET);
  this result is inconclusive, not a proof of CORS failure or acceptance.
  Re-run in the real release environment. For staging use:
  `CONTRACT_API_BASE=https://odd-growth-os-staging.ronny-507.workers.dev CONTRACT_ORIGIN=https://allthingsodd-preview.surge.sh npm run test:contract -- tests/contract/school-of-odd.spec.ts`.
- [ ] Run an actual application on staging, with synthetic professional details; the evening handover reports production test SOO-27-0001 exists. Delete only that verified synthetic record through the authorised owner before launch.
  Verify draft creation; online save; reload and resume on another browser;
  mandatory video URL and two customers accepted; final receipt and reference;
  one stored submitted record; same email/double click does not create duplicates.
- [ ] Verify the application is visible to both Aki and Ronny in the approved
  private admin/review interface. Confirm exact role, account and access path.
- [ ] Verify an intentionally invalid payload is rejected, and an unavailable
  service does not falsely display a successful receipt.
- [x] Growth OS CURRENT_STATE on 22 Dec reports confirmation email enabled
  in production and staging on Ronny's approval. Verify delivery and matching
  reference in real staging submission (still open).
- [ ] Confirm actual draft deletion and submitted-record anonymisation:
  the privacy notice promises unfinished drafts deleted 30 days after deadline
  and submitted applications kept until the programme ends, then anonymised.
  Growth OS PR #52 prepares an operating plan; scheduling and owner signoff
  are still required. Pseudonymised review exports are not anonymous.
- [ ] Production smoke only with an agreed identifiable synthetic test record,
  authorised by the release owner, and confirmed cleanup. A 204 OPTIONS
  response is not proof of schema acceptance, durable storage or receipt.

## 2. Website launch hardening

- [x] CI green on launch-prep PR #307, merged; resume capability stripped from GA URLs,
  Meta Pixel disabled in private application flow and regression tests pass.
- [ ] Verify a preview build on actual Chrome and mobile Safari/Android
  (not just mocked functional tests). Check hero poster/motion, fit check,
  back/next, link to video, offline/local saved state, online save, review,
  receipt, worksheet download, keyboard focus and no horizontal overflow.
- [x] Desktop activation preview: title, canonical, OG image references,
  all four landing CTAs and no broken visible images
  or horizontal overflow in the tested view. Mobile device and social-share
  rendering still need a real-device check.
- [x] Activation implementation prepared in HOLD PR #308 (not merged): promote School of ODD in shared primary nav (mobile menu
  and footer derive from the same content); remove noindex and include the
  public landing in sitemap. Aki retired the separate company page: the old
  URL redirects to the landing, with no nav link and no sitemap entry. Keep the
  application transaction and invitation-only welcome page noindex and out of sitemap. No change until
  the release gate passes. Verify desktop, mobile, footer, canonical and sitemap.
- [ ] Verify GA4 funnel with statistics consent: apply CTA, start, step, submit
  and error. Verify none of these includes names, email, application answers,
  work links, video links or draft capabilities. Marketing tags do not belong
  inside the private application form.
- [ ] Prepare campaign links using canonical slash-terminated URL. Use
  consistent utm_source, utm_medium, utm_campaign (school_of_odd_2027) and
  utm_content; no applicant data in URLs. Verify live events in GA4 Realtime.

## 3. Operations before launch

- [ ] Approve the actual dates and public facts: 25 places, deadline 31 Jan 2027,
  Tuesdays and Thursdays 15–17, intro 1–5 March, core 8 March–28 May and wrap
  31 May–4 June are provisionally displayed. Older 17:00 session and
  26 February kick-off references must not override this without a decision.
- [x] Selection workflow and communications drafts prepared in private
  Growth OS PR #52; final review/owners still require signoff.
- [ ] Confirm capacity and reviewers, private access/permissions, applicant
  inbox ownership, response time, clarification process, review calibration,
  waitlist and decision email workflow. No automatic AI score or ranking.
- [ ] Check funder acknowledgement requirements and film/image usage rights.
  The film-free fallback is implemented on this draft; the source film
  rights remain unconfirmed until the owner supplies the source list.
  The specific rights evidence and safe fallback are recorded below.
  Keep unconfirmed guests and promises hidden.
- [ ] Prepare and approve applicant communications: receipt behaviour,
  access help, technical failure response, acceptance, waitlist, rejection,
  onboarding and next-steps messages.
- [x] Exact closing instant confirmed by Aki: 1 Feb 2027 00:00 Helsinki
  (31 Jan 22:00 UTC). Frontend and Worker share the instant and have boundary
  regression tests. Worker PR #52 was deployed on 22 Dec; it
  refuses new drafts, saves and first hand-ins after cutoff while preserving
  existing receipts. The closed-state landing links still allow receipt access.
- [ ] Final copy/storytelling approval; preserve schema unless Growth OS is
  changed in lockstep. No last-minute feature expansion.
- [ ] Integrated form-polish draft #311 after the radio click fix. The previously
  failing Firefox and WebKit shards pass in run 51166506742. This launch
  candidate also separates customer value from the offer sentence, restores
  the full desktop question column and uses a typographic receipt instead of
  a decorative stain. Verify all browser checks for the combined revision.

## Asset / funder rights check

- Helsinki's [grant applicant guidance](https://avustukset.hel.fi/fi/ohjeita-hakijalle)
  encourages recipients to mention support and use the supported-by mark;
  the [brand guidelines](https://www.hel.fi/fi/paatoksenteko-ja-hallinto/tietoa-helsingista/muotoilu-ja-digitaalisuus/helsingin-brandi-ja-visuaalinen-ilme/visuaalisen-ilmeen-ohjeisto/kayta-peruselementteja)
  specify the supported-by mark in the material's language for grant recipients.
  Do not distort, animate, recolour or approximate an official mark. The current
  city name is text; obtain the official asset and check the actual award terms.
- [Helsinki 3D](https://www.hel.fi/en/decision-making/information-on-helsinki/maps-and-geospatial-data/helsinki-3d)
  identifies the mesh licence as CC BY 4.0. Credit the City, link the licence
  and indicate crop/adaptation. Confirm that the actual source is the
  2024 mesh used in the page.
- The previous hero used `intro-v2.mp4`, `intro-v2-mobile.mp4` and
  `intro-v2-poster.jpg`. The four underlying archive item identifiers are not
  present in the repository. This launch draft disables the archive hero,
  omits all five current/legacy intro media files from the build and keeps the
  existing typographic heading on solid Ink. The archived clips can be restored
  from Git history once their rights are documented. The existing social OG
  image was visually inspected: it is entirely typographic, not an archive
  frame. It still says "accelerator" and uses the undecided hero line; align
  that image with the final approved positioning before campaign use. [Prelinger Archives licensing guidance](https://www.panix.com/~footage/prelarch.html)
  states that the collection is not generally public domain and permission
  must be evaluated per item. Retrieve the edit/source list, confirm each
  item's specific public-domain dedication/permission and retain evidence;
  silence or a broad collection label is not sufficient. If the owner cannot
  confirm rights, publish the existing typographic wordmark on the ink
  background instead: remove archive poster/video references and preloads,
  remove unused archive files from the build and verify that the social OG
  image is independent of the reel (replace if not). Preserve the ticker,
  headline, CTA and remaining layout. Do not equate any previous preview
  publication with a rights determination.
- Guest/host cards remain hidden. If they return, verify photo licence,
  credit, link to licence, edits and permission for commissioned portraits.
  Confirm the actual ODDspace photo sources and permission for marketing,
  not just the presence of a photographer credit.
- Yksityisyrittäjäin Säätiö: confirm the award's current scope and permitted
  logo use/placement with the programme owner. Do not claim motives or
  programme-wide backing beyond confirmed terms.

## 4. Launch / rollback

1. Confirm the release gate and required approvals. Deploy Growth OS first.
2. Run the preflight tests, staging end-to-end, agreed production smoke;
   record evidence and the backend deploy identity.
3. Merge only the approved website activation PR. CI deploys main
   automatically; confirm deployed SHA against build-info.json.
4. Verify public nav and crawlability, CTA and receipt, then send campaign
   traffic to the slash-terminated canonical URL.
5. Monitor first actual applications, inbox, GA4 events and Worker errors.
   If applicants cannot submit or saving fails, pause paid traffic immediately,
   revert website visibility activation, retain legitimate application data,
   and coordinate a backend fix in Growth OS. Do not delete real applications
   or weaken authentication to restore the funnel.

## Decision evidence to record

| Gate | Owner | Evidence |
| --- | --- | --- |
| Worker deploy, schema, retention, admin access | Growth OS owner | |
| Real E2E and one visible record | Aki + Growth OS owner | |
| Frontend CI and preview/mobile pass | Aki | |
| Programme facts, copy, rights | Aki + Ronny | |
| Public launch and monitoring | Aki | |
