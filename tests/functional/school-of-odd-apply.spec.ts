import { test, expect } from '../base';
import type { Page, Route } from '@playwright/test';
import { page as content } from '../content';
import { musician, studio, soloTrader } from '../school-of-odd-apply-people';
import {
  normalizeApplication,
  type SooApplication,
} from '../../src/scripts/school-of-odd-application-schema';

// The School of ODD application on /school-of-odd/apply/ (2026-12-17). The
// Worker routes are mocked, so these assert on what the browser stores and
// POSTs and on how the page reacts to each answer the Worker can give. The
// answers come from three made-up applicants in tests/school-of-odd-apply-people.ts;
// the wording the page shows is read from the content file, never repeated here.
// The first step asks for a name and an email and makes the server draft; every later step saves to it.

test.describe.configure({ timeout: 90_000 });

const URL = '/school-of-odd/apply/';
const KEY = 'odd_soo_application_v1';
const copy = content('school-of-odd-apply');
const client = copy.client;
const fillTokens = (text: string, vars: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

const field = (path: string) => `[data-soa-field="${path}"]`;
const control = (path: string) => `[name="${path}"]`;
const step = (id: string) => `[data-soa-step="${id}"]`;

/** Put an application into localStorage before the page script runs (only if nothing is stored yet). */
async function seed(page: Page, app: SooApplication, at = 'cover') {
  await page.addInitScript(
    ([key, saved]) => {
      if (!localStorage.getItem(key as string))
        localStorage.setItem(key as string, saved as string);
    },
    [KEY, JSON.stringify({ v: 1, app, step: at, updatedAt: Date.now() })],
  );
}

async function open(page: Page, hash = '') {
  await page.goto(`${URL}${hash}`);
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
  const banner = page.locator('[data-consent-banner]');
  if (await banner.evaluate((el) => el.classList.contains('is-visible')).catch(() => false)) {
    await page.locator('#consentReject').click();
    await expect(banner).not.toHaveClass(/is-visible/);
    // It fades out; until then it still sits over the form and takes the clicks.
    await expect(banner).toBeHidden();
  }
  await expect(page.locator('[data-soa]')).toHaveClass(/soa-js/);
}

const activeStep = (page: Page) => page.locator('[data-soa]');
const stored = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY) as Promise<any>;

/** A step slides in, and the cover turns away, for a moment; a forced click then lands beside or under them. */
const settled = (page: Page) => expect(page.locator('.is-entering, .is-turning')).toHaveCount(0);

async function next(page: Page, id: string) {
  await page.locator(`${step(id)} [data-soa-action="next"]`).click();
  await settled(page);
}

interface Api {
  drafts: Array<{ method: string; url: string; body: any; headers: Record<string, string> }>;
}

/** One handler for every School of ODD API route; `answer` can override any of them. */
async function mockApi(
  page: Page,
  answer?: (route: Route, url: string, method: string) => Promise<boolean>,
) {
  const api: Api = { drafts: [] };
  await page.route('**/api/school-of-odd/**', async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    // A video upload has a binary body: not JSON, and not worth keeping here.
    const body = /\/video\/[12]$/.test(url) ? null : (req.postDataJSON?.() ?? null);
    api.drafts.push({ method, url, body, headers: req.headers() });
    if (answer && (await answer(route, url, method))) return;
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (method === 'POST' && url.endsWith('/drafts'))
      return json(201, { id: 'd1', token: 't1', rev: 1, savedAt: new Date().toISOString() });
    if (method === 'POST' && url.endsWith('/submit'))
      return json(200, { ref: 'SOO-27-0001', submittedAt: new Date().toISOString() });
    if (method === 'PUT') return json(200, { rev: 2, savedAt: new Date().toISOString() });
    return json(404, { error: 'not_found' });
  });
  return api;
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
  });
});

const statements = (page: Page) =>
  page.locator(`${step('00')} [data-group="eligibility"] [data-soa-field]`);
const visibleCount = (page: Page) =>
  statements(page).evaluateAll((els) => els.filter((e) => !(e as HTMLElement).hidden).length);

/** Cover, then the start step with a name and an email, then step 00. */
async function startGate(page: Page, api?: Api) {
  api ??= await mockApi(page);
  await open(page);
  await expect(page.locator('.soa-rail')).toBeHidden();
  await expect(page.locator('.soa-contents-btn')).toBeHidden();
  await page.locator('[data-soa-action="start"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', 'start');
  await settled(page);
  await expect(page.locator('.soa-rail')).toBeHidden();
  await expect(page.locator('.soa-contents-btn')).toBeHidden();
  const who = musician().personal;
  await page.locator(control('personal.fullName')).fill(who.fullName);
  await page.locator(control('personal.email')).fill(who.email);
  await next(page, 'start');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '00');
  await settled(page);
  await expect(page.locator('.soa-rail')).toBeHidden();
  await expect(page.locator('.soa-contents-btn')).toBeHidden();
  return api;
}

test('the gate shows one statement at a time and says so when all five are ticked', async ({
  page,
}) => {
  await startGate(page);
  const doneLine = page.locator(`${step('00')} [data-soa-gate-done]`);
  await expect(doneLine).toBeEmpty();
  for (let n = 1; n <= 5; n++) {
    await expect.poll(() => visibleCount(page)).toBe(n);
    await statements(page)
      .nth(n - 1)
      .locator('input')
      .check({ force: true });
  }
  expect(await visibleCount(page)).toBe(5);
  await expect(doneLine).toHaveText(copy.hello.gateDone);
  await next(page, '00');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '01');
  const ticked = (await stored(page)).app.eligibility;
  expect(ticked.english).toBe(true);
  expect(ticked.buildInPublic).toBe(true);
});

test('on a narrow screen the next action does not cover the revealed fit statements', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startGate(page);
  await expect(page.locator('.soa-gate-nav')).toHaveCSS('position', 'static');
  for (let n = 0; n < 5; n++) {
    await expect.poll(() => visibleCount(page)).toBe(n + 1);
    await statements(page).nth(n).locator('input').check({ force: true });
  }
  await expect(page.locator('[data-soa-gate-done]')).toHaveText(copy.hello.gateDone);
  await next(page, '00');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '01');
});

test('the fit check keeps the next action hidden until all five statements are ticked', async ({ page }) => {
  await startGate(page);
  const gate = page.locator(step('00'));
  const nextButton = gate.locator('[data-soa-action="next"]');
  await expect(nextButton).toBeHidden();
  await expect(gate.locator('.soa-intro')).toBeHidden();
  await expect(gate.locator('.soa-facts')).toBeHidden();
  await expect(gate.locator('.soa-why')).toBeHidden();
  await expect(gate.locator('.soa-welcome')).toBeHidden();
  for (let n = 0; n < 5; n++) {
    await expect.poll(() => visibleCount(page)).toBe(n + 1);
    await statements(page).nth(n).locator('input').check({ force: true });
    if (n < 4) await expect(nextButton).toBeHidden();
  }
  await expect(nextButton).toBeVisible();
  await next(page, '00');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '01');
});

test('a draft with three ticks comes back with four statements showing', async ({ page }) => {
  const a = musician();
  a.eligibility = { ...a.eligibility, onePerson: false, buildInPublic: false };
  await seed(page, a, '00');
  await open(page, '#step-00');
  expect(await visibleCount(page)).toBe(4);
});

// One tick box stands for two stored keys, eligibility.inPerson and
// eligibility.english (2026-12-22); the Worker still stores and requires both.
test('one box answers for in person and in English, and sets both keys', async ({ page }) => {
  await startGate(page);
  await expect(page.locator(control('eligibility.english'))).toHaveCount(0);
  const box = page.locator(control('eligibility.inPerson'));
  const keys = async () => {
    const e = (await stored(page)).app.eligibility;
    return [e.inPerson, e.english];
  };
  // The box is the third statement: tick up to and including it.
  await expect(statements(page).nth(2).locator('input')).toHaveAttribute(
    'name',
    'eligibility.inPerson',
  );
  for (let n = 0; n < 3; n++) {
    await expect.poll(() => visibleCount(page)).toBe(n + 1);
    await statements(page).nth(n).locator('input').check({ force: true });
  }
  await expect.poll(keys).toEqual([true, true]);
  await box.uncheck({ force: true });
  await expect.poll(keys).toEqual([false, false]);
});

test('a draft where in person and in English disagree comes back unticked, the gate shut', async ({
  page,
}) => {
  const a = musician();
  a.eligibility = { ...a.eligibility, english: false };
  await seed(page, a, '02-work');
  await open(page, '#step-02-work');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '00');
  const box = page.locator(control('eligibility.inPerson'));
  await expect(box).not.toBeChecked();
  await expect(page.locator(`${step('00')} [data-soa-action="next"]`)).toBeHidden();
  const e = (await stored(page)).app.eligibility;
  expect([e.inPerson, e.english]).toEqual([false, false]);
  await box.check({ force: true });
  await next(page, '00');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '01');
  expect((await stored(page)).app.eligibility.english).toBe(true);
});

test('a link past step 00 with a statement unticked lands back on 00', async ({ page }) => {
  const a = musician();
  a.eligibility = { ...a.eligibility, onePerson: false };
  await seed(page, a, '00');
  await open(page, '#step-02-work');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '00');
  expect(await visibleCount(page)).toBe(5);
});

test('reduced motion leaves every revealed statement in place and visible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startGate(page);
  for (let n = 0; n < 3; n++) {
    await expect.poll(() => visibleCount(page)).toBe(n + 1);
    await statements(page).nth(n).locator('input').check({ force: true });
  }
  await expect.poll(() => visibleCount(page)).toBe(4);
  for (const el of await statements(page)
    .all()
    .then((all) => all.slice(0, 4))) {
    await expect(el).toBeVisible();
    await expect(el).toHaveCSS('opacity', '1');
    await expect(el).toHaveCSS('animation-name', 'none');
  }
});

test.describe('without script', () => {
  test.use({ javaScriptEnabled: false });
  test('all five statements are on the page', async ({ page }) => {
    await page.goto(URL);
    const boxes = page.locator('input[name^="eligibility."]');
    await expect(boxes).toHaveCount(5);
    for (const box of await boxes.all()) await expect(box).toBeAttached();
    for (const row of await statements(page).all()) await expect(row).toBeVisible();
  });
});

test('typed answers reach storage, and the registered-only fields follow the status', async ({
  page,
}) => {
  const a = musician();
  await seed(page, a, '01');
  await open(page, '#step-01');
  // Scroll a real control into the unobstructed middle of the viewport.
  // A forced click on a partially visible radio can hit the sticky bar
  // instead (Firefox/WebKit). Keep Playwright's normal hit-testing enabled.
  const checkChoice = async (name: string, value: string) => {
    const input = page.locator(`input[name="${name}"][value="${value}"]`);
    await input.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await input.check();
    await expect(input).toBeChecked();
  };
  await checkChoice('business.applyingAs', 'individual');
  await checkChoice('business.status', 'not-registered');
  await expect(page.locator(field('business.businessId'))).toBeHidden();
  await expect(page.locator(field('business.yearEstablished'))).toBeHidden();
  await expect(page.locator(field('business.teamMembers'))).toBeHidden();
  await checkChoice('business.status', 'limited-company');
  await expect(page.locator(field('business.businessId'))).toBeVisible();
  await expect(page.locator(field('business.yearEstablished'))).toBeVisible();
  await checkChoice('business.applyingAs', 'team');
  await expect(page.locator(field('business.teamMembers'))).toBeVisible();
  await expect.poll(async () => (await stored(page)).app.business.status).toBe('limited-company');
  // Storage is written after a short delay: wait for it, as for the line above.
  await expect.poll(async () => (await stored(page)).app.business.applyingAs).toBe('team');
});

test('a 51-word answer, a bad link and a blank required answer each stop the step', async ({
  page,
}) => {
  const a = musician();
  a.work.whatYouDo = Array.from({ length: 51 }, () => 'word').join(' ');
  a.work.samples[0]!.link = 'not a link';
  a.work.samples[0]!.what = '';
  await seed(page, a, '02-work');
  await open(page, '#step-02-work');
  await next(page, '02-work');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '02-work');
  await expect(page.locator('[data-soa-error="work.whatYouDo"]')).toBeVisible();
  await expect(page.locator('[data-soa-error="work.whatYouDo"]')).toHaveText(
    fillTokens(client.errors.too_long_words, { limit: 50 }),
  );
  await expect(page.locator('[data-soa-error="work.samples.0.what"]')).toHaveText(
    client.errors.required,
  );
  await expect(page.locator('[data-soa-error="work.samples.0.link"]')).toHaveText(
    client.errors.invalid_url,
  );
  await expect(page.locator(`${step('02-work')} .soa-errsum`)).toBeVisible();
});

test('skip goes on past a step that has errors', async ({ page }) => {
  const a = musician();
  a.work.samples[0]!.what = '';
  await seed(page, a, '02-work');
  await open(page, '#step-02-work');
  await next(page, '02-work');
  await page.locator('[data-soa-action="skip"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '02-stories');
});

// Ronny's test run, 2026-12-28: he pressed Continue before starring a company,
// starred one, and the message stayed; its link in the list led nowhere; and
// the card he was still typing in had no star at all.
test('starring a company answers the question at once, from an open card too, and the list of what is missing leads to a star', async ({
  page,
}) => {
  const a = musician();
  a.assignment.pickedCustomerId = '';
  await seed(page, a, '03-customers');
  await open(page, '#step-03-customers');
  const PICK = 'assignment.pickedCustomerId';
  const message = page.locator(`[data-soa-error="${PICK}"]`);
  const items = page.locator('[data-soa-repeat="assignment.customers"] [data-soa-item]');
  await next(page, '03-customers');
  await expect(message).toBeVisible();

  await page.locator(`.soa-errsum a[data-soa-focus="${PICK}"]`).click();
  await expect(items.nth(0).locator('[data-soa-pick]')).toBeFocused();

  await items.nth(0).locator('[data-soa-action="edit"]').click();
  const inCard = items.nth(0).locator('[data-soa-action="pick"]');
  await expect(inCard).toBeVisible();
  await inCard.click();
  await expect(message).toBeHidden();
  await expect(inCard).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await stored(page)).app.assignment.pickedCustomerId)
    .toBe(a.assignment.customers[0]!.id);

  await next(page, '03-customers');
  await expect(message).toBeHidden();
});

test('a star in a closed card clears the message as well', async ({ page }) => {
  const a = musician();
  a.assignment.pickedCustomerId = '';
  await seed(page, a, '03-customers');
  await open(page, '#step-03-customers');
  const message = page.locator('[data-soa-error="assignment.pickedCustomerId"]');
  await next(page, '03-customers');
  await expect(message).toBeVisible();
  await page
    .locator('[data-soa-item]:has([data-soa-pick])')
    .nth(1)
    .locator('label:has([data-soa-pick])')
    .click();
  await expect(message).toBeHidden();
});

test('moving a customer keeps the pick on that customer', async ({ page }) => {
  const a = studio();
  await seed(page, a, '03-customers');
  await open(page, '#step-03-customers');
  const items = page.locator('[data-soa-repeat="assignment.customers"] [data-soa-item]');
  await expect(items).toHaveCount(5);
  await expect(items.nth(1).locator('[data-soa-pick]')).toBeChecked();
  await items.nth(1).locator('[data-soa-action="up"]').click();
  await expect(items.nth(0).locator('[data-soa-pick]')).toBeChecked();
  await expect.poll(async () => (await stored(page)).app.assignment.customers[0].id).toBe('c2');
  expect((await stored(page)).app.assignment.pickedCustomerId).toBe('c2');
});

test('a reload offers the way back in and lands on the saved step', async ({ page }) => {
  await seed(page, soloTrader(), '03-offer');
  await open(page);
  await expect(page.locator('[data-soa-view="welcome-back"]')).toBeVisible();
  await expect(page.locator('[data-soa-action="start"]')).toBeHidden();
  await page.locator('[data-soa-action="resume"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '03-offer');
  await page.reload();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '03-offer');
});

test('a resume link restores the draft and the token leaves the address bar', async ({ page }) => {
  const a = studio();
  const api = await mockApi(page, async (route, url, method) => {
    if (method !== 'GET' || !url.endsWith('/drafts/abc123')) return false;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'abc123',
        rev: 4,
        status: 'draft',
        application: a,
        savedAt: new Date().toISOString(),
      }),
    });
    return true;
  });
  await open(page, '#resume=abc123.secrettoken');
  await expect
    .poll(async () => (await stored(page))?.app?.personal?.fullName)
    .toBe(a.personal.fullName);
  expect(page.url()).not.toContain('secrettoken');
  const get = api.drafts.find((d) => d.method === 'GET');
  expect(get?.headers.authorization).toBe('Bearer secrettoken');
});

test('a resume link opened in a tab that already has the form open still loads the draft', async ({
  page,
}) => {
  const a = studio();
  await mockApi(page, async (route, url, method) => {
    if (method !== 'GET' || !url.endsWith('/drafts/abc123')) return false;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'abc123',
        rev: 4,
        status: 'draft',
        application: a,
        savedAt: new Date().toISOString(),
      }),
    });
    return true;
  });
  await open(page);
  await page.evaluate(() => {
    location.hash = '#resume=abc123.secrettoken';
  });
  await expect
    .poll(async () => (await stored(page))?.app?.personal?.fullName)
    .toBe(a.personal.fullName);
  expect(page.url()).not.toContain('secrettoken');
});

test('a refused bot check in the link dialog says so', async ({ page }) => {
  await seed(page, soloTrader(), '01');
  await mockApi(page, async (route, url, method) => {
    if (method !== 'POST' || !url.endsWith('/drafts')) return false;
    await route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'forbidden' }),
    });
    return true;
  });
  await open(page, '#step-01');
  await page.locator('[data-soa-action="save-online"]').first().click();
  await page.locator('[data-soa-action="create-link"]').click();
  await expect(page.locator('[data-soa-dialog-status]')).toHaveText(client.dialog.botCheck);
});

test('an Edit link on the review goes back to that part of the form', async ({ page }) => {
  await seed(page, musician(), '05');
  await open(page, '#step-05');
  await page.locator('[data-soa-view="review"] .soa-edit').first().click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', 'start');
  await expect(page.locator(control('personal.fullName'))).toHaveValue(
    musician().personal.fullName,
  );
});

test('submit sends exactly the normalised application and lands on the receipt', async ({
  page,
}) => {
  const a = musician();
  await seed(page, a, '05');
  const api = await mockApi(page);
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '06');
  const sent = api.drafts.find((d) => d.url.endsWith('/submit'));
  expect(sent?.body.application).toEqual(normalizeApplication(a));
  expect(sent?.body.rev).toBe(1);
  expect(sent?.headers.authorization).toBe('Bearer t1');
  await expect(page.locator('[data-soa-slot="ref"]')).toHaveText('SOO-27-0001');
  await expect(page.locator('[data-soa-slot="firstName"]')).toHaveText(
    a.personal.fullName.split(' ')[0]!,
  );
});

test('a double click submits once', async ({ page }) => {
  await seed(page, studio(), '05');
  const api = await mockApi(page, async (route, url, method) => {
    if (method !== 'POST' || !url.endsWith('/submit')) return false;
    await new Promise((r) => setTimeout(r, 600));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ref: 'SOO-27-0002', submittedAt: new Date().toISOString() }),
    });
    return true;
  });
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').dblclick();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '06');
  expect(api.drafts.filter((d) => d.url.endsWith('/submit'))).toHaveLength(1);
  expect(api.drafts.filter((d) => d.method === 'POST' && d.url.endsWith('/drafts'))).toHaveLength(
    1,
  );
});

test('an address already used gets its own message and keeps the form', async ({ page }) => {
  await seed(page, soloTrader(), '05');
  await mockApi(page, async (route, url, method) => {
    if (method !== 'POST' || !url.endsWith('/submit')) return false;
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'duplicate_email' }),
    });
    return true;
  });
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(page.locator('[data-soa-submit-status]')).toContainText(
    fillTokens(client.submit.duplicate, { contactEmail: copy.facts.contactEmail }),
  );
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '05');
  expect((await stored(page)).submitted).toBeUndefined();
});

test('a refused bot check says so instead of blaming the connection', async ({ page }) => {
  await seed(page, soloTrader(), '05');
  await mockApi(page, async (route, url, method) => {
    if (method !== 'POST' || !url.endsWith('/submit')) return false;
    await route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'forbidden' }),
    });
    return true;
  });
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(page.locator('[data-soa-submit-status]')).toContainText(
    fillTokens(client.submit.botCheck, { contactEmail: copy.facts.contactEmail }),
  );
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '05');
  expect((await stored(page)).submitted).toBeUndefined();
});

test('a network failure says so, keeps the answers and lets the person try again', async ({
  page,
}) => {
  const a = musician();
  await seed(page, a, '05');
  await mockApi(page, async (route, url, method) => {
    if (method !== 'POST' || !url.endsWith('/drafts')) return false;
    await route.abort('failed');
    return true;
  });
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(page.locator('[data-soa-submit-status]')).toContainText(
    fillTokens(client.submit.network, { contactEmail: copy.facts.contactEmail }),
  );
  // It was Paper on Paper once the red had gone (2026-12-25).
  const [ink, ground] = await page
    .locator('[data-soa-submit-status]')
    .evaluate((el) => [
      getComputedStyle(el).color,
      getComputedStyle(el.closest('[data-soa]')!).backgroundColor,
    ]);
  expect(ink).not.toBe(ground);
  await expect(page.locator('[data-soa-action="submit"]')).toBeEnabled();
  expect((await stored(page)).app.personal.fullName).toBe(a.personal.fullName);
});

test('an incomplete application cannot be handed in and lists what is missing', async ({
  page,
}) => {
  const a = musician();
  a.why.videoLink = '';
  a.consent.commitment = false;
  await seed(page, a, '05');
  const api = await mockApi(page);
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(page.locator('[data-soa-view="missing"]')).toBeVisible();
  await expect(page.locator('[data-soa-view="missing"] li')).toHaveCount(2);
  expect(api.drafts).toHaveLength(0);
});

// ---- the start step -----------------------------------------------------------

const startStep = (page: Page) => page.locator(step('start'));

async function onStart(page: Page, api?: Api) {
  api ??= await mockApi(page);
  await open(page);
  await page.locator('[data-soa-action="start"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', 'start');
  await settled(page);
  return api;
}

test('the start step needs a name and a valid email before anything else opens', async ({
  page,
}) => {
  const api = await onStart(page);
  await next(page, 'start');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', 'start');
  await expect(page.locator('[data-soa-error="personal.fullName"]')).toHaveText(
    client.errors.required,
  );
  await expect(page.locator('[data-soa-error="personal.email"]')).toHaveText(
    client.errors.required,
  );
  await page.locator(control('personal.fullName')).fill(musician().personal.fullName);
  await page.locator(control('personal.email')).fill('not an address');
  await next(page, 'start');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', 'start');
  await expect(page.locator('[data-soa-error="personal.email"]')).toHaveText(
    client.errors.invalid_email,
  );
  expect(api.drafts).toHaveLength(0);
  await expect(startStep(page).locator('.soa-start-note a')).toHaveAttribute(
    'href',
    copy.chrome.privacyHref,
  );
});

test('continuing from the start step posts a draft that holds only the name and email', async ({
  page,
}) => {
  const api = await startGate(page);
  const who = musician().personal;
  await expect
    .poll(() => api.drafts.filter((d) => d.method === 'POST' && d.url.endsWith('/drafts')).length)
    .toBe(1);
  const post = api.drafts.find((d) => d.method === 'POST' && d.url.endsWith('/drafts'))!;
  expect(post.body.application).toEqual({
    personal: { fullName: who.fullName, email: who.email },
  });
  expect(post.headers.authorization).toBeUndefined();
  await expect.poll(async () => (await stored(page)).server?.id).toBe('d1');
});

test('after the start step every step change saves to the draft', async ({ page }) => {
  const api = await startGate(page);
  const puts = () => api.drafts.filter((d) => d.method === 'PUT');
  await expect.poll(() => puts().length).toBeGreaterThan(0);
  const before = puts().length;
  for (let n = 0; n < 5; n++) {
    await expect.poll(() => visibleCount(page)).toBe(n + 1);
    await statements(page).nth(n).locator('input').check({ force: true });
  }
  await next(page, '00');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '01');
  await expect.poll(() => puts().length).toBeGreaterThan(before);
  const last = puts().at(-1)!;
  expect(last.url.endsWith('/drafts/d1')).toBe(true);
  expect(last.headers.authorization).toBe('Bearer t1');
  expect(last.body.step).toBe('01');
  expect(last.body.rev).toBeGreaterThan(0);
  expect(last.body.application.eligibility.english).toBe(true);
});

test('a failing server does not stop the applicant from carrying on', async ({ page }) => {
  const api = await mockApi(page, async (route, url, method) => {
    if (method !== 'POST' || !url.endsWith('/drafts')) return false;
    await route.abort('failed');
    return true;
  });
  await startGate(page, api);
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '00');
  expect((await stored(page)).app.personal.email).toBe(musician().personal.email);
  expect((await stored(page)).server).toBeUndefined();
});

test('a link past the start step with no name or email lands on the start step', async ({
  page,
}) => {
  const a = musician();
  await seed(page, { ...a, personal: { ...a.personal, email: '' } }, '02-work');
  await open(page, '#step-02-work');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', 'start');
});

test('the start step comes before the fit gate, and the gate before the chapters', async ({
  page,
}) => {
  const a = musician();
  a.eligibility = { ...a.eligibility, onePerson: false };
  await seed(page, { ...a, personal: { ...a.personal, fullName: '' } }, '03-offer');
  await open(page, '#step-03-offer');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', 'start');
  await page.locator(control('personal.fullName')).fill(a.personal.fullName);
  await next(page, 'start');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '00');
  await page.goto(`${URL}#step-03-offer`);
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '00');
});

// ---- the same draft in two places (2026-12-21) ----------------------------------

/** A browser that last saw this draft at rev 3, with an older answer than the server holds. */
async function seedSynced(page: Page, app: SooApplication, rev: number, pending = false) {
  await page.addInitScript(
    ([key, saved]) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem(key as string, saved as string);
      }
    },
    [
      KEY,
      JSON.stringify({
        v: 1,
        app,
        step: '01',
        server: { id: 'd1', token: 't1', rev },
        begun: true,
        pending,
        updatedAt: Date.now() - 3_600_000,
      }),
    ],
  );
}

/** The server holds `app` at `rev`; a PUT with any other rev is stale. */
async function serverAt(page: Page, app: SooApplication, rev: number) {
  return mockApi(page, async (route, url, method) => {
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (method === 'GET' && url.endsWith('/drafts/d1')) {
      await json(200, {
        id: 'd1',
        rev,
        status: 'draft',
        application: app,
        savedAt: new Date(Date.now() - 600_000).toISOString(),
      });
      return true;
    }
    if (method === 'PUT') {
      const body = route.request().postDataJSON();
      if (body.rev !== rev) await json(409, { error: 'stale', rev });
      else await json(200, { rev: rev + 1, savedAt: new Date().toISOString() });
      return true;
    }
    return false;
  });
}

test('a resume link opened where an older copy waits brings the newer answers here', async ({
  page,
}) => {
  const here = musician();
  const there = musician();
  there.personal.city = `${here.personal.city} (later)`;
  await seedSynced(page, here, 3);
  const api = await serverAt(page, there, 7);
  await open(page, '#resume=d1.t1');
  await expect.poll(async () => (await stored(page)).app.personal.city).toBe(there.personal.city);
  expect(
    api.drafts.filter(
      (d) => d.method === 'PUT' && d.body.application.personal.city === here.personal.city,
    ),
  ).toHaveLength(0);
});

test('a save refused as stale takes the newer copy when nothing new was typed here', async ({
  page,
}) => {
  const here = musician();
  const there = musician();
  there.personal.city = `${here.personal.city} (later)`;
  await seedSynced(page, here, 3);
  await serverAt(page, there, 7);
  await open(page, '#step-01');
  await expect.poll(async () => (await stored(page)).app.personal.city).toBe(there.personal.city);
  await expect(page.locator(control('personal.city'))).toHaveValue(there.personal.city);
  await expect(page.locator('[data-soa-view="conflict"]')).toBeHidden();
});

test('two sets of unsaved answers still ask which one to keep', async ({ page }) => {
  const here = musician();
  const there = musician();
  there.personal.city = `${here.personal.city} (later)`;
  await seedSynced(page, here, 3, true);
  await serverAt(page, there, 7);
  await open(page, '#step-01');
  await expect(page.locator('[data-soa-view="conflict"]')).toBeVisible();
  expect((await stored(page)).app.personal.city).toBe(here.personal.city);
});

test('each card says whether it is complete', async ({ page }) => {
  const a = studio();
  a.assignment.customers[2]!.whyGood = '';
  await seed(page, a, '03-customers');
  await open(page, '#step-03-customers');
  const items = page.locator('[data-soa-repeat="assignment.customers"] [data-soa-item]');
  await expect(items.nth(0)).toHaveAttribute('data-done', 'true');
  await expect(items.nth(0).locator('[data-soa-item-status]')).toHaveText(client.itemStatus.ready);
  await expect(items.nth(2)).toHaveAttribute('data-done', 'false');
  await expect(items.nth(2).locator('[data-soa-item-status]')).toHaveText(
    client.itemStatus.todoOne,
  );
  await expect(items.nth(0).locator('.soa-item-actions [data-soa-action="up"]')).toBeDisabled();
});

// ---- the shorter form, schema version 2 (2026-12-21) ----------------------------

test('a draft from the longer form keeps every answer, moved into the questions asked now', async ({
  page,
}) => {
  const a = musician();
  a.personal.linkedin = 'https://linkedin.com/in/example';
  a.business.stage = 'exploring';
  a.work.changedMindWhy = 'Why it changed.';
  a.work.changedMindAfter = 'What happened next.';
  a.assignment.assumption = 'The open question.';
  a.why.tried = 'What was tried.';
  a.why.willingToChange = 'What would change.';
  await seed(page, a, '02-stories');
  await open(page, '#step-02-stories');
  await expect(page.locator(control('work.changedMind'))).toHaveValue(
    `${a.work.changedMind}\n\n${a.work.changedMindWhy}\n\n${a.work.changedMindAfter}`,
  );
  const saved = (await stored(page)).app;
  expect(saved.personal.otherLinks).toContain(a.personal.linkedin);
  expect(saved.personal.linkedin).toBe('');
  expect(saved.business.stage).toBe('');
  expect(saved.assignment.nextTest).toContain(a.assignment.assumption);
  expect(saved.why.holdingBack).toContain(a.why.tried);
  expect(saved.why.worthIt).toContain(a.why.willingToChange);
});

test('the customers list stops at two', async ({ page }) => {
  await seed(page, musician(), '03-customers');
  await open(page, '#step-03-customers');
  const board = page.locator('[data-soa-repeat="assignment.customers"]');
  await expect(board.locator('[data-soa-item]')).toHaveCount(2);
  await expect(board.locator(':scope > [data-soa-action="add"]')).toBeHidden();
});

test('a draft saved with three customers still loads and hands in all three', async ({ page }) => {
  const a = musician();
  a.assignment.customers = studio().assignment.customers.slice(0, 3);
  a.assignment.pickedCustomerId = a.assignment.customers[2]!.id;
  await seed(page, a, '03-customers');
  const api = await mockApi(page);
  await open(page, '#step-03-customers');
  const board = page.locator('[data-soa-repeat="assignment.customers"]');
  await expect(board.locator('[data-soa-item]')).toHaveCount(3);
  await expect(board.locator(':scope > [data-soa-action="add"]')).toBeHidden();
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '06');
  const sent = api.drafts.find((d) => d.url.endsWith('/submit'));
  expect(sent?.body.application.assignment.customers).toHaveLength(3);
});

test('the offer card reads as one sentence, whatever ends each answer', async ({ page }) => {
  const a = musician();
  a.assignment.offer = { ...a.assignment.offer, price: '2,500 euros.', value: 'a calmer shop.' };
  await seed(page, a, '03-offer');
  await open(page, '#step-03-offer');
  const sentence = page.locator(`${step('03-offer')} .soa-offer-sentence`);
  await expect(sentence.locator('[data-soa-slot="assignment.offer.price"]')).toHaveText(
    '2,500 euros',
  );
  await expect(sentence.locator('[data-soa-slot="assignment.offer.value"]')).toHaveText(
    'a calmer shop',
  );
  const words = ((await sentence.textContent()) ?? '').replace(/\s+/g, ' ').trim();
  expect(words).toContain(`2,500 euros, ${copy.offerCard.get} a calmer shop.`);
  expect((await stored(page)).app.assignment.offer.value).toBe(a.assignment.offer.value);
});

for (const n of [1, 2]) {
  test(`the summary counts ${n} logged step${n === 1 ? ' in the singular' : 's in the plural'}`, async ({
    page,
  }) => {
    const a = musician();
    const first = a.assignment.actions[0]!;
    a.assignment.actions = Array.from({ length: n }, () => ({ ...first }));
    await seed(page, a, '03-learn');
    await open(page, '#step-03-learn');
    await expect(page.locator('[data-soa-slot="summary.actions"]')).toHaveText(
      n === 1 ? client.summary.actionsOne : fillTokens(client.summary.actions, { n }),
    );
  });
}

test('a draft that already holds five customers keeps all five', async ({ page }) => {
  await seed(page, studio(), '03-customers');
  await open(page, '#step-03-customers');
  await expect(
    page.locator('[data-soa-repeat="assignment.customers"] [data-soa-item]'),
  ).toHaveCount(5);
  expect((await stored(page)).app.assignment.customers).toHaveLength(5);
});

test('two video questions require one link, not written answers', async ({ page }) => {
  const a = musician();
  a.why.holdingBack = '';
  a.why.worthIt = '';
  a.why.teachOthers = '';
  a.why.giveUp = '';
  a.why.videoLink = 'https://example.com/video';
  await seed(page, a, '04');
  const api = await mockApi(page);
  await open(page, '#step-04');
  await expect(page.locator('.soa-asks .soa-ask')).toHaveCount(2);
  await expect(page.locator('[data-group="why"] [data-soa-field]')).toHaveCount(1);
  await next(page, '04');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '06');
  const sent = api.drafts.find((d) => d.url.endsWith('/submit'))!;
  expect(sent.body.application.why.videoLink).toBe(a.why.videoLink);
});

test('a written answer without a video stops the hand-in', async ({
  page,
}) => {
  const a = musician();
  a.why.videoLink = '';
  await seed(page, a, '05');
  await mockApi(page);
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(page.locator('[data-soa-view="missing"] li')).toHaveCount(1);
});

test('applying alone does not ask for a team size', async ({ page }) => {
  await seed(page, studio(), '01');
  await open(page, '#step-01');
  await expect(page.locator(field('business.teamSize'))).toBeVisible();
  await page
    .locator('input[name="business.applyingAs"][value="individual"]')
    .check({ force: true });
  await expect(page.locator(field('business.teamSize'))).toBeHidden();
  await expect.poll(async () => (await stored(page)).app.business.teamSize).toBe('1');
});

// The recorder (2026-12-23). The camera is a canvas here: no engine in CI has
// one, and the point is the path from a take to a stored video to a hand-in.
test('a video recorded under each question is sent to the draft and the two stand in for the link', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit has no MediaRecorder for a canvas stream');
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const g = canvas.getContext('2d')!;
      let i = 0;
      setInterval(() => {
        g.fillStyle = `hsl(${(i++ * 9) % 360} 60% 40%)`;
        g.fillRect(0, 0, 320, 240);
      }, 50);
      return canvas.captureStream(20);
    };
  });
  const a = musician();
  a.why.videoLink = '';
  await seed(page, a, '04');
  const api = await mockApi(page, async (route, url, method) => {
    if (!/\/video\/[12]$/.test(url)) return false;
    await route.fulfill({
      status: method === 'PUT' ? 200 : 204,
      contentType: 'application/json',
      body: method === 'PUT' ? JSON.stringify({ size: 1, type: 'video/webm', uploadedAt: new Date().toISOString() }) : '',
    });
    return true;
  });
  await open(page, '#step-04');
  for (const slot of ['1', '2']) {
    const rec = page.locator(`[data-soa-recorder="${slot}"]`);
    const btn = (name: string) => rec.locator(`[data-soa-rec="${name}"]`);
    await expect(rec).toBeVisible();
    await btn('on').click();
    await btn('record').click();
    await expect(btn('stop')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    await btn('stop').click();
    await expect(rec.locator('video')).toHaveJSProperty('controls', true, { timeout: 10_000 });
    await btn('use').click();
    await expect(rec).toHaveAttribute('data-soa-rec-saved', '', { timeout: 15_000 });
    await expect(btn('remove')).toBeVisible();
    const put = api.drafts.find((d) => d.method === 'PUT' && d.url.endsWith(`/video/${slot}`))!;
    expect(put.headers['content-type']).toMatch(/^video\//);
    expect(put.headers.authorization).toBe('Bearer t1');
    if (slot === '1') {
      // One answer of two is not the whole answer: the step does not let go.
      await next(page, '04');
      await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '04');
    }
  }
  // No link, and the hand-in goes through.
  await next(page, '04');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '06');
});

test('removing one of the recorded videos brings the question back', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'no MediaRecorder in Playwright WebKit: the recorder stays hidden');
  const a = musician();
  a.why.videoLink = '';
  await page.addInitScript(
    ([key, saved]) => localStorage.setItem(key as string, saved as string),
    [
      KEY,
      JSON.stringify({
        v: 1,
        app: a,
        step: '04',
        server: { id: 'd1', token: 't1', rev: 1 },
        videos: {
          '1': { seconds: 42, size: 1, at: new Date().toISOString() },
          '2': { seconds: 51, size: 1, at: new Date().toISOString() },
        },
        updatedAt: Date.now(),
      }),
    ],
  );
  await mockApi(page, async (route, url, method) => {
    if (method === 'GET' && url.endsWith('/drafts/d1')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'd1', rev: 1, status: 'draft', application: a, savedAt: new Date().toISOString() }),
      });
      return true;
    }
    if (!url.endsWith('/video/2') || method !== 'DELETE') return false;
    await route.fulfill({ status: 204, body: '' });
    return true;
  });
  await open(page, '#step-04');
  await expect(page.locator('[data-soa-recorder="1"]')).toHaveAttribute('data-soa-rec-saved', '');
  const rec = page.locator('[data-soa-recorder="2"]');
  await expect(rec).toHaveAttribute('data-soa-rec-saved', '');
  await rec.locator('[data-soa-rec="remove"]').click();
  await expect(rec).not.toHaveAttribute('data-soa-rec-saved', '');
  // One video of two and no link: the step does not let go.
  await next(page, '04');
  await expect(activeStep(page)).toHaveAttribute('data-soa-active-step', '04');
});

test('one missing thing is counted as one thing', async ({ page }) => {
  const a = musician();
  a.consent.commitment = false;
  await seed(page, a, '05');
  await mockApi(page);
  await open(page, '#step-05');
  await page.locator('[data-soa-action="submit"]').click();
  await expect(page.locator('[data-soa-view="missing"] li')).toHaveCount(1);
  await expect(page.locator('.soa-missing-title')).toHaveText(client.review.missingTitleOne);
});

test('on a phone the contents button says Close while the list is open, and a tap outside closes it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, musician(), '05');
  await mockApi(page);
  await open(page, '#step-05');
  const button = page.locator('.soa-contents-btn');
  const rail = page.locator('#soa-rail');
  await expect(button).toHaveText(copy.chrome.contentsLabel);
  await button.click();
  await expect(rail).toHaveClass(/is-open/);
  await expect(button).toHaveText(copy.chrome.contentsClose);
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await button.click();
  await expect(rail).not.toHaveClass(/is-open/);
  await expect(button).toHaveText(copy.chrome.contentsLabel);
  await button.click();
  await expect(rail).toHaveClass(/is-open/);
  await page.locator(`${step('05')} [data-soa-action="submit"]`).dispatchEvent('pointerdown');
  await expect(rail).not.toHaveClass(/is-open/);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('the first steps can be continued while the cookie question is still open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${URL}#step-start`);
  await expect(page.locator('[data-consent-banner]')).toHaveClass(/is-visible/);
  const next = page.locator(`${step('start')} [data-soa-action="next"]`);
  if (!(await next.isVisible())) await page.locator('a[href$="#step-start"]:visible').first().click();
  await settled(page);
  // The banner lay over Back and Continue, on a page with nothing left to scroll (2026-12-25).
  await expect(async () => {
    expect(
      await next.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    ).toBe(true);
  }).toPass({ timeout: 5000 });
});
