import { test, expect } from '@playwright/test';
import { page as content } from '../content';

// The two ODDspace conversion journeys (2026-09-11): /oddspace/membership and
// /oddspace/venue. Both were asked for so that someone can decide, or plan an
// event, without having to write to us first — and both are only allowed to
// do that with facts this site can actually stand behind.
//
// What these tests guard is therefore two things at once: that the pages
// still carry the commercial facts a visitor came for, and that they still
// refuse to publish the venue specifications nobody has verified. The second
// half matters more. The internal rental guide carries capacities marked
// "TBD — confirm before publishing externally" and, as of 2026-09-11, three
// mutually contradictory price lists; the obvious "improvement" to the venue
// page is to paste those in, and it would turn an honest sales page into a
// set of claims ODD cannot keep on the day of somebody's event.

const MEMBERSHIP = '/oddspace/membership/';
const VENUE = '/oddspace/venue/';
const SPACE = '/oddspace/';

const space = content('oddspace');
const venue = content('oddspace-venue');
const membership = content('oddspace-membership');
// Rate card lanes and rates are picked by their ids; the words on screen come from content.
const lane = (id: string) => venue.rateCard.lanes.find((l: any) => l.id === id);
const rate = (laneId: string, id: string) => lane(laneId).rates.find((r: any) => r.id === id).label;
// Cards are found by where they link, not by their position.
const roomCards = space.spaces.filter((s: any) => s.href.startsWith('/oddspace/venue/?room='));
const studioButton = (slug: string) =>
  content(slug).spaces.find((s: any) => s.href === '/oddstudio/').goLabel;

test('the membership page carries the price and the studio carve-out', async ({ page }) => {
  await page.goto(MEMBERSHIP);
  const body = (await page.locator('body').textContent()) ?? '';

  // The flat rate, and the two numbers the studio add-on is made of.
  expect(body).toContain('€150');
  expect(body).toContain('€100');
  expect(body).toContain('€250');
  expect(body).toContain('24/7');

  // The carve-out itself — the thing a member otherwise learns from an
  // invoice. Same defect /oddstudio exists to prevent.
  expect(body).toContain(membership.notIncluded.headline);
  // copy-pin: the page must say the studio is not included
  expect(body).toMatch(/not included/i);
  expect(body).toContain('ODDstudio');
});

test('the membership page says what membership does NOT get you', async ({ page }) => {
  await page.goto(MEMBERSHIP);
  const exclusions = page.locator('.odsm-list-block--out');
  await expect(exclusions).toHaveCount(1);
  const text = (await exclusions.textContent()) ?? '';
  // A shared space is not a private office, and saying so here is cheaper
  // than saying it to a disappointed member in week two.
  for (const item of membership.notIncluded.items) expect(text).toContain(item);
  // copy-pin: the page must say a member gets no private office or reserved desk
  expect(text).toMatch(/private office|fixed, reserved desk/i);
});

// Rewritten 2026-09-24. This used to assert the opposite — that the page
// published the member rates and said everything else was "quoted per event"
// — which was right for as long as three internal price lists disagreed with
// each other. Ronny set one list on 2026-09-24, so the page now publishes it.
// What the tests below guard is that publishing it did not cost the page its
// honesty: the numbers are all there, they are all marked + VAT, and the
// "every price is negotiable" line is still on the page, because it is the
// actual policy and not a disclaimer.
test('the venue page publishes the whole rate card', async ({ page }) => {
  await page.goto(VENUE);
  const body = (await page.locator('body').textContent()) ?? '';

  // Creative org (promoters included), company (half/full). Members came off
  // the card on 2026-09-24: it is the guest rate card, and every number on it
  // is a starting price.
  for (const price of ['€300', '€750', '€1,200']) {
    expect(body, `the rate card lost ${price}`).toContain(price);
  }
  await expect(page.locator('.vrc')).not.toContainText(/ODDspace member/);
  await expect(page.locator('.vrc-row-price').first()).toContainText(/^from /);
  // The revenue-share threshold, which is the part a creative org or a
  // promoter actually decides on.
  expect(body).toContain('€350');
  // Promoters were folded into creative organisations on 2026-09-24: no
  // separate €400 / €450 promoter rate.
  expect(body).not.toContain('€450');
  // A published price without its VAT treatment is not a published price.
  expect(body).toMatch(/\+ VAT 25\.5%/);
  // You do not have to be a member to book, which is the single most common
  // wrong assumption about this space.
  expect(body).toContain(venue.intro);
  // copy-pin: the page must say you do not have to be a member to book
  expect(body).toMatch(
    /do not need to be a member|don't need to be a member|No membership needed/i,
  );
});

test('the rate card prices a selection and carries it into the enquiry', async ({ page }) => {
  await page.goto(VENUE);
  const card = page.locator('.vrc');
  await expect(card).toHaveCount(1);

  // Company, full day: €1,200 + the house technician is not offered on a
  // package that already includes staff, so the figure is the rate itself.
  await card.getByRole('radio', { name: lane('company').name }).check();
  await card.getByRole('radio', { name: rate('company', 'full') }).check();
  await expect(card.locator('.vrc-estimate-figure')).toHaveText('€1,200');
  await expect(card.locator('.vrc-estimate-vat')).toContainText('€1,506');

  // Creative organisation, flat fee, with the technician: €300 + €200.
  await card.getByRole('radio', { name: lane('creative').name }).check();
  await card.getByRole('radio', { name: rate('creative', 'flat') }).check();
  await card.getByRole('checkbox', { name: lane('creative').addOns[0].label }).check();
  await expect(card.locator('.vrc-estimate-figure')).toHaveText('€500');
  // €500 × 1.255 is €627.50 exactly. Float maths used to print €628 here
  // and €125 (not €125.50) for a €100 half day.
  await expect(card.locator('.vrc-estimate-vat')).toContainText('€627.50 incl. VAT');

  // The revenue share has no price of its own; whatever is added to it is
  // only what is payable upfront, and the figure has to say so.
  await card.getByRole('radio', { name: rate('creative', 'share') }).check();
  await expect(card.locator('.vrc-estimate-figure')).toHaveText('€200 upfront');
  await expect(card.locator('.vrc-estimate-vat')).toHaveText('+ VAT 25.5% · €251 incl. VAT');

  // And the choice travels to the form, so the first reply is about the date.
  const href = await card.locator('.vrc-cta a').getAttribute('href');
  expect(href).toContain('lane=creative');
  expect(href).toContain('offer=share');
  // Since the booking enquiry went live, the rate card's button opens it on
  // this page rather than sending people to the Work with ODD form.
  expect(href).toContain('#booking-form');
  expect(href).toMatch(/^\/oddspace\/venue\/\?/);
});

// Money to the cent, never to the euro (2026-09-28). The two documented
// examples, the empty states, and a fractional net, which the schema allows
// (`price: z.number()`) even though every published rate is whole euros.
test('the rate card rounds VAT to the cent', async ({ page }) => {
  await page.goto(VENUE);
  const card = page.locator('.vrc');
  const figure = card.locator('.vrc-estimate-figure');
  const vat = card.locator('.vrc-estimate-vat');

  // Company, half day: €750 net is €941.25 gross, to the cent. (Members
  // came off the card on 2026-09-24; their €100 half day was the old example.)
  await card.getByRole('radio', { name: lane('company').name }).check();
  await card.getByRole('radio', { name: rate('company', 'half') }).check();
  await expect(figure).toHaveText('€750');
  await expect(vat).toHaveText('+ VAT 25.5% · €941.25 incl. VAT');

  // Revenue share with nothing added: no money, and no VAT line.
  await card.getByRole('radio', { name: lane('creative').name }).check();
  await card.getByRole('radio', { name: rate('creative', 'share') }).check();
  await expect(figure).toHaveText('€0 upfront');
  await expect(vat).toHaveText('');

  // A fractional net keeps its cents, and VAT rounds half-up once:
  // €99.99 × 1.255 = €125.48745 → €125.49.
  await card.getByRole('radio', { name: lane('company').name }).check();
  await card.locator('.vrc-panel[data-lane="company"] input[value="half"]').evaluate((input) => {
    input.dataset.price = '99.99';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(figure).toHaveText('€99.99');
  await expect(vat).toHaveText('+ VAT 25.5% · €125.49 incl. VAT');
});

test('the enquiry form opens with the choice already written in', async ({ page }) => {
  await page.goto('/work-with-odd/?interest=oddspace&intent=event&lane=creative&offer=share');
  await expect(page.locator('#we-goal')).toHaveValue(
    /as a creative organisation, the revenue share, nothing upfront/i,
  );
});

test('a made-up lane in the link writes nothing into the form', async ({ page }) => {
  // The message lands in front of a human at ODD as though we had asked for
  // it, so it is composed from a fixed list here, never echoed from the URL.
  await page.goto(
    '/work-with-odd/?interest=oddspace&intent=event&lane=%3Cimg+src%3Dx%3E&offer=free+for+me',
  );
  await expect(page.locator('#we-goal')).toHaveValue('');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('every lane and every price is still on the page', async ({ page }) => {
    await page.goto(VENUE);
    const body = (await page.locator('body').textContent()) ?? '';
    // The script is what turns the card into a picker. If it never runs, the
    // visitor gets the whole card instead of an empty box — which is the
    // point of rendering every lane server-side.
    for (const { name } of venue.rateCard.lanes) {
      expect(body, `${name} disappeared without JS`).toContain(name);
    }
    for (const price of ['€300', '€750', '€1,200']) {
      expect(body, `${price} disappeared without JS`).toContain(price);
    }
    // The estimate line is the one thing that needs the script, and it stays
    // hidden rather than showing an empty "Roughly".
    await expect(page.locator('.vrc-estimate')).toBeHidden();
  });
});

test('the venue page does not invent capacities, dimensions or AV specifications', async ({
  page,
}) => {
  await page.goto(VENUE);
  const body = (await page.locator('body').textContent()) ?? '';

  // None of the internal draft's unconfirmed numbers may appear as a
  // published capacity. These are the exact figures in the rental guide that
  // it marks as TBD.
  for (const invented of ['150 standing', '200 standing', '80 seated', '120 seated', '~500 sqm']) {
    expect(body).not.toContain(invented);
  }
  // The page has to say instead that it answers these per enquiry.
  const askUs = page.locator('.odsv-ask-inner');
  await expect(askUs).toHaveCount(1);
  const askText = (await askUs.textContent()) ?? '';
  expect(askText).toMatch(/capacit/i);
  expect(askText).toMatch(/AV|sound/i);
  expect(askText).toMatch(/accessib/i);
});

test('both pages keep the unverified-accessibility answer rather than reassuring', async ({
  page,
}) => {
  for (const route of [MEMBERSHIP, VENUE]) {
    await page.goto(route);
    const body = (await page.locator('body').textContent()) ?? '';
    // The rule is the honest answer, not the reassurance, so the wording is pinned.
    expect(body, `${route} dropped the honest accessibility answer`).toMatch(
      /still verifying the building's accessibility details/i,
    );
  }
});

test('ODDspace shows only the two starting event prices', async ({ page }) => {
  await page.goto(SPACE);
  // Just the "from" rates here (2026-09-24); the venue page carries the
  // full guest card.
  const rates = page.locator('.odds-rates-list');
  await expect(rates).toContainText('€300');
  await expect(rates).toContainText('€750');
  await expect(rates).not.toContainText(/member/i);
});

test('ODDspace routes visitors into both journeys', async ({ page }) => {
  await page.goto(SPACE);
  // Membership CTAs lead to the page that answers the question; event CTAs
  // open the venue page's Get a quote form (2026-09-24).
  await expect(page.locator('a[href*="/oddspace/membership"]').first()).toBeVisible();
  await expect(page.locator('a[href*="/oddspace/venue"]').first()).toBeVisible();
});

test('ODDspace event links: browse the venue first, or go straight to a quote', async ({
  page,
}) => {
  await page.goto(SPACE);
  await expect(page.locator('a[href*="intent=event"]')).toHaveCount(0);
  // "Organise an event" is a first look, so it lands on the venue page with
  // the enquiry closed: people want to see the rooms and the rates before
  // they are asked anything (2026-10-23). The links that say they enquire
  // or quote still open the form.
  await expect(page.getByRole('link', { name: space.secondaryCta.label }).first()).toHaveAttribute(
    'href',
    '/oddspace/venue/',
  );
  await expect(
    page.getByRole('link', { name: space.eventEnquiry.cta.label }).first(),
  ).toHaveAttribute('href', '/oddspace/venue/#booking-form');
  // Each event room's own button opens the same form with that room ticked.
  expect(roomCards.length).toBeGreaterThan(0);
  for (const { goLabel, href } of roomCards) {
    await expect(page.getByRole('link', { name: goLabel }).first()).toHaveAttribute('href', href);
  }
});

test('Organise an event lands on the venue page with the enquiry closed', async ({
  page,
  context,
}) => {
  // Keep the newsletter popup's timer and the cookie banner out of the way
  // of the click, as booking-enquiry.spec.ts does.
  await context.addInitScript(() => localStorage.setItem('oddNewsletterPopupSeen', '1'));
  await page.goto(SPACE);
  await page.getByRole('button', { name: 'Reject all' }).click();
  await expect(page.locator('[data-consent-banner]')).not.toHaveClass(/is-visible/);
  await page.getByRole('link', { name: space.secondaryCta.label }).first().click();
  await expect(page).toHaveURL(/\/oddspace\/venue\/$/);
  await expect(page.locator('#bookingEnquiryForm')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('the ODDstudio card links to the studio page from both ODDspace pages', async ({ page }) => {
  for (const route of [SPACE, VENUE]) {
    await page.goto(route);
    await expect(
      page
        .getByRole('link', { name: studioButton(route === SPACE ? 'oddspace' : 'oddspace-venue') })
        .first(),
      `${route} lost its ODDstudio button`,
    ).toHaveAttribute('href', '/oddstudio/');
  }
});

// 2026-12-25: a room's own button carries the room into the enquiry, so the
// visitor does not pick it twice. A made-up room ticks nothing.
test('a room button opens the enquiry with that room ticked', async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem('oddNewsletterPopupSeen', '1'));
  const ticked = page.locator('input[name="spaces"]:checked');
  for (const { href } of roomCards) {
    await page.goto(href);
    await expect(page.locator('#bk-dialog')).toBeVisible();
    await expect(ticked).toHaveCount(1);
    await expect(ticked).toHaveValue(new URL(href, 'http://x').searchParams.get('room')!);
  }
  await page.goto('/oddspace/venue/?room=ballroom#booking-form');
  await expect(page.locator('#bk-dialog')).toBeVisible();
  await expect(ticked).toHaveCount(0);

  // The same from a card on the venue page itself.
  const card = venue.spaces.find((s: any) => s.href?.includes('room=auditorium'));
  await page.goto(VENUE);
  await page.getByRole('button', { name: 'Reject all' }).click();
  await expect(page.locator('#bookingEnquiryForm')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('link', { name: card.goLabel }).click();
  await expect(page.locator('#bk-dialog')).toBeVisible();
  await expect(ticked).toHaveValue('auditorium');
});
