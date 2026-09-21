# Legal and policy content — for review, not for publication

**Nothing in this file is published, and nothing in it is approved.** It is a
worksheet for the decisions that have to be made before the terms it covers
can go on the site, written 2026-09-21 during the launch-readiness pass.

Where a sentence below is in a quote block it is **proposed wording**, drafted
so there is something concrete to react to. Every one needs a human to accept,
change or reject it. Where a number or a term is missing, it is missing
because nobody has decided it — not because it was overlooked.

**Decision owner for everything here: Ronny Eriksson**, with legal review
where marked.

## How to read the "what the system actually does" lines

Those are facts, verified in the code this session. They are safe to build
policy on because they describe behaviour that exists. They are not policy
themselves: "an unpaid order expires after 30 minutes" is a fact; "an expired
order releases your seat" is a promise, and promises need approval.

---

## 1. Privacy and cookies — LIVE, and now accurate

Published at `/privacy/`. This is the one piece of legal content that is
complete.

Fixed this session: four storage keys the site really writes were missing from
the declaration while the page claimed the table was "the full list". All four
are now declared. The page renders from `src/scripts/consent-config.ts`, so
adding a tracker without adding an entry is the failure mode to watch for.

**No decision needed.** One thing to know: the declaration's completeness is
enforced by nothing but discipline. If someone adds storage and forgets the
entry, the page becomes false again silently.

---

## 2. Ticket terms — MISSING, and the highest priority

There is no ticket terms page. There is a ticket store.

**What the system actually does**

- Payment is recorded only from a Stripe-signature-verified webhook. The
  redirect back from Stripe never marks an order paid.
- An unpaid order holds its inventory for 30 minutes, then the reservation is
  released.
- A ticket is a 20-character code with about 100 bits of entropy, issued only
  after payment is confirmed.
- Attendee names can be assigned and reassigned by anyone holding the order
  token, with no limit and no audit trail beyond `assigned_at`.
- Prices are ex-VAT with VAT at 13.5% added at checkout.

**Decisions needed**

| Question                                                                              | Why it cannot be guessed                                                                                                     |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Are tickets refundable, and until when?                                               | A consumer-rights answer for a Finnish association selling to both consumers and businesses. Needs legal review.             |
| Are tickets transferable to another person?                                           | The system already allows unlimited reassignment, so the _technical_ answer is yes. Whether that is the _policy_ is Ronny's. |
| What happens if ODDference is postponed or cancelled?                                 | The single most important term, and the one buyers ask about for an event 19 months away.                                    |
| Invoice purchase terms: payment period, what happens on non-payment, who may invoice? | The invoice route is already offered on the checkout page.                                                                   |
| Does a ticket include ODDfest week?                                                   | `/oddference/`'s FAQ currently says this is not settled.                                                                     |

> **PROPOSED, UNAPPROVED — transfer**
> "A ticket is not tied to a name until you assign one, and you can change
> that name yourself at any time from your confirmation page. If you cannot
> come, give the ticket to someone who can."

> **PROPOSED, UNAPPROVED — postponement**
> "If we move the date, your ticket moves with it. If we cancel outright, you
> get your money back — all of it, including VAT."

Both are drafted to match how the system already behaves. Neither is a
commitment until Ronny says so.

**Where it would go:** a new `src/content/pages/ticket-terms.json` using the
existing `legal` template (the same one `/privacy/` uses) plus a two-line
route. No new schema. That is deliberately the cheap part — the wording is
the expensive part.

---

## 3. Venue rental terms — MISSING

`/oddspace/venue/` sells a room and publishes no terms for hiring it.

**Decisions needed:** cancellation windows and charges; damage liability and
any deposit; who holds the alcohol licence and who is responsible for
serving; noise limits after 22:00; smoke and haze; rigging and electrical
limits; what cleaning is included; overnight access; and — in the revenue-share
model — **what "revenue" means**: gross door, net of VAT, net of production
costs, or something else. That last one is a contract term, not a website
sentence, and two parties can read the same word three ways.

None of these should be written by anyone who has not run an event in the
room.

---

## 4. Accessibility statement — MISSING, and blocked on measurement

Not a policy problem. Nobody has measured the building.

Unknown: step-free access, door widths, lift availability and dimensions,
accessible toilets, accessible arrival and drop-off, and the emergency
evacuation procedure for someone who cannot use stairs.

`/oddspace/venue/` currently names these as things answered in an enquiry
rather than publishing numbers. **That is the correct state and it should not
change until someone has physically measured them.** An accessibility
statement containing a guess is worse than no statement: it is the one page
where being wrong strands a person at a door.

> **PROPOSED, UNAPPROVED — interim wording, if a statement is wanted before
> the survey**
> "We have not yet measured this building properly, so we are not going to
> publish numbers we cannot stand behind. Tell us what you need and we will
> go and measure it, honestly, before you commit to anything."

Separately: the _website's_ accessibility is in better shape than the
building's — focus states, keyboard navigation, reduced-motion support and
touch targets are tested. A statement could cover the site now and the
building later, and say which is which.

---

## 5. Photography and filming — MISSING

ODD photographs its own events and publishes the results, including on
`/oddfest-2026/`. There is no notice telling attendees that, and no stated way
to opt out.

**Decisions needed:** whether attendance implies consent, how someone opts
out on the day, and who to contact to have a photograph removed afterwards.

> **PROPOSED, UNAPPROVED**
> "We photograph and film our events, and we publish the results. If you
> would rather not be in them, tell someone on the door and we will keep you
> out of frame. If you find yourself in a photograph you would rather we did
> not use, email hello@oddfest.co and we will take it down."

Worth writing now: it is cheap, it is good practice, and GDPR makes the
opt-out route the part that matters.

---

## 6. Data access and deletion requests — PARTIALLY COVERED

`/privacy/` names the controller and a contact address, which is the legal
minimum. What it does not say is how a request is actually handled or how
long it takes.

**What the system actually does:** personal data lives in Attio (enquiries),
beehiiv (subscribers), D1 (ticket orders and attendees), Resend (email
delivery) and Google Workspace (the inbox). A deletion request means deleting
from all five. There is no tooling for this; it is manual.

**Decisions needed:** the response time to commit to, who owns the request,
and the retention periods for each of the five systems. Retention is the
weakest point — no period is defined anywhere for ticket orders or enquiries.

---

## 7. Processor list — MOSTLY COVERED

`/privacy/` names Google, Stripe, beehiiv, Cloudflare and, conditionally,
Behold. Verified accurate this session.

Worth adding: **Resend**, which processes the contact and enquiry emails and
is not named. Surge, which hosts the site, is also unnamed.

Neither is a decision — both are facts, and both should be added.

---

## 8. Contact routes — COVERED, with a known gap

Every contact route on the site reaches `hello@oddfest.co`. The intended
per-topic group addresses do not exist and bounce; see the runbook's email
section. This is a deliverability gap, not a legal one, but a privacy policy
that names an address which bounces would be a legal one.

---

## Priority, if only some of this gets done

1. **Ticket terms**, specifically postponement and refund. The site sells a
   ticket for an event 19 months away and says nothing about what happens if
   the date moves. This is the one gap a buyer will actually notice.
2. **Photography notice.** Cheap, no decision cost, and currently absent
   while photographs are already being published.
3. **Retention periods.** Needed to make the existing privacy page complete
   rather than merely accurate.
4. **Venue terms**, before the next paid booking rather than before launch.
5. **Accessibility statement**, after the building is measured. Not before.
