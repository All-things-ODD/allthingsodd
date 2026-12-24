# School of ODD — launch readiness backlog

> 22 December 2026. Working launch checklist; not a new product brief.
> Website baseline: main b6ddcc3424cb87ee35a08169f3c5c69b0ba35048.
> Keep the application hidden until the release owner has verified the Worker
> and approved launch. This file complements LAUNCH_RUNBOOK.md for this
> particular programme. Growth OS operations belong in the separate private repo.

## 1. Release gate

- [x] Latest website CI passed build, functional shards and production deploy (run 51086550863).
- [x] Confirmed current site form is schema v2: one offer, two named buyers
      (optional third), one actual market test, two answers in one required video.
      Do not use the older five-customer/written-answer selection guide unchanged.
- [ ] Verify the production Worker is deployed with matching v2 schema.
- [ ] Run the non-mutating CORS contract tests against the deployed Worker:
      `npm run test:contract -- tests/contract/school-of-odd.spec.ts`.
      All four expected browser preflights and untrusted-origin rejection must pass.
- [ ] Run an actual application on staging, with synthetic professional details.
      Verify draft creation; online save; reload and resume on another browser;
      mandatory video URL and two customers accepted; final receipt and reference;
      one stored submitted record; same email/double click does not create duplicates.
- [ ] Verify the application is visible to both Aki and Ronny in the approved
      private admin/review interface. Confirm exact role, account and access path.
- [ ] Verify an intentionally invalid payload is rejected, and an unavailable
      service does not falsely display a successful receipt.
- [ ] Decide whether there is an email receipt. Current frontend promises an
      on-screen copy, reference and later decision email, not an instant email.
      If instant email is a requirement, implement and verify it in Growth OS.
- [ ] Confirm actual draft deletion and submitted-record anonymisation:
      the privacy notice promises unfinished drafts deleted 30 days after deadline
      and submitted applications kept until the programme ends, then anonymised.
- [ ] Production smoke only with an agreed identifiable synthetic test record,
      authorised by the release owner, and confirmed cleanup. A 204 OPTIONS
      response is not proof of schema acceptance, durable storage or receipt.

## 2. Website launch hardening

- [ ] CI green on the launch-prep PR; resume capability stripped from GA URLs,
      Meta Pixel disabled in private application flow and regression tests pass.
- [ ] Verify a preview build on actual Chrome and mobile Safari/Android
      (not just mocked functional tests). Check hero poster/motion, fit check,
      back/next, link to video, offline/local saved state, online save, review,
      receipt, worksheet download, keyboard focus and no horizontal overflow.
- [ ] Check title, canonical, Open Graph preview image, social-share preview,
      all CTA anchors and contacts; no stale dates or duplicate customer count.
- [ ] Launch visibility: promote School of ODD in shared primary nav (mobile menu
      and footer derive from the same content); remove noindex and include the
      public landing and company page in sitemap. Keep the application transaction
      and invitation-only welcome page noindex and out of sitemap. No change until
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
- [ ] Update selection method to schema v2, including human review of videos
      and equal treatment of candidates irrespective of production quality.
- [ ] Confirm capacity and reviewers, private access/permissions, applicant
      inbox ownership, response time, clarification process, review calibration,
      waitlist and decision email workflow. No automatic AI score or ranking.
- [ ] Check funder acknowledgement requirements and film/image usage rights
      against the current assets; keep unconfirmed guests and promises hidden.
- [ ] Prepare and approve applicant communications: receipt behaviour,
      access help, technical failure response, acceptance, waitlist, rejection,
      onboarding and next-steps messages.
- [ ] Final copy/storytelling approval; preserve schema unless Growth OS is
      changed in lockstep. No last-minute feature expansion.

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

| Gate                                           | Owner                 | Evidence |
| ---------------------------------------------- | --------------------- | -------- |
| Worker deploy, schema, retention, admin access | Growth OS owner       |          |
| Real E2E and one visible record                | Aki + Growth OS owner |          |
| Frontend CI and preview/mobile pass            | Aki                   |          |
| Programme facts, copy, rights                  | Aki + Ronny           |          |
| Public launch and monitoring                   | Aki                   |          |
