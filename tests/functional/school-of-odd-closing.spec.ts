import { test, expect } from '../base';
import type { Page, Route } from '@playwright/test';
import { page as content } from '../content';
import { musician } from '../school-of-odd-apply-people';
import type { SooApplication } from '../../src/scripts/school-of-odd-application-schema';

// The School of ODD round closes itself (2026-12-23). The browser's clock is
// Playwright's, the website server's is the Date header of a mocked
// build-info.json (the file only exists after a deploy), and the forms' server
// is mocked too. Wording is read from the content files, never repeated here.

test.describe.configure({ timeout: 60_000 });

const APPLY = '/school-of-odd/apply/';
const KEY = 'odd_soo_application_v1';
const copy = content('school-of-odd-apply');
const landing = content('school-of-odd');
const closed = copy.closed;
const END = Date.parse(copy.facts.closesAt);
const S = 1000;
const MIN = 60 * S;
const H = 60 * MIN;

const root = (page: Page) => page.locator('[data-soa]');
const panel = (page: Page, step: string) =>
  page.locator(`[data-soa-step="${step}"] [data-soa-view="closed"]`);
const bar = (page: Page) => page.locator('[data-soa-view="closed-bar"]');
const handIn = (page: Page) => page.locator('[data-soa-action="submit"]');
const stored = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY) as Promise<any>;

/** The true time at the start, how far the device's clock is ahead of it, and whether the clock file answers. */
async function setClock(page: Page, realTime: number, ahead = 0) {
  const clock = { mode: 'ok' as 'ok' | 'fail' | '404', asked: 0 };
  await page.clock.install({ time: realTime + ahead });
  await page.route('**/build-info.json*', async (route) => {
    clock.asked += 1;
    if (clock.mode === 'fail') return route.abort();
    const now = await page.evaluate(() => Date.now());
    return route.fulfill({
      status: clock.mode === '404' ? 404 : 200,
      headers: { date: new Date(now - ahead).toUTCString() },
      body: '',
    });
  });
  return clock;
}

type Answer = { status: number; body?: unknown } | 'lost';
interface Call {
  method: string;
  path: string;
}
/** The forms' server. `answer` may override a route, and may wait before it does. */
async function mockForms(
  page: Page,
  answer: (method: string, path: string) => Answer | undefined | Promise<Answer | undefined> = () =>
    undefined,
) {
  const calls: Call[] = [];
  await page.route('**/api/school-of-odd/**', async (route: Route) => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname.replace(/.*\/school-of-odd/, '');
    calls.push({ method, path });
    const at = new Date(END - MIN).toISOString();
    let res = await answer(method, path);
    if (res === 'lost') return route.abort();
    if (!res) {
      if (method === 'POST' && path === '/drafts')
        res = { status: 201, body: { id: 'd1', token: 't1', rev: 1, savedAt: at } };
      else if (path.endsWith('/submit'))
        res = { status: 200, body: { ref: 'SOO-27-0001', submittedAt: at } };
      else if (method === 'PUT') res = { status: 200, body: { rev: 2, savedAt: at } };
      else if (method === 'GET')
        res = { status: 200, body: { status: 'draft', application: musician(), rev: 1 } };
      else res = { status: 404, body: { error: 'not_found' } };
    }
    return route.fulfill({
      status: res.status,
      contentType: 'application/json',
      body: JSON.stringify(res.body ?? {}),
    });
  });
  return {
    calls,
    writes: () => calls.filter((c) => c.method !== 'GET').length,
    has: (method: string, end: string) =>
      calls.some((c) => c.method === method && c.path.endsWith(end)),
  };
}

const server = { id: 'd1', token: 't1', rev: 1 };
const tooLate: Answer = { status: 410, body: { error: 'applications_closed' } };

async function seed(page: Page, app: SooApplication, extra: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([key, saved]) => {
      if (!localStorage.getItem(key as string))
        localStorage.setItem(key as string, saved as string);
    },
    [KEY, JSON.stringify({ v: 1, app, step: '05', begun: true, server, updatedAt: 1, ...extra })],
  );
}

async function open(page: Page, hash = '') {
  await page.goto(`${APPLY}${hash}`);
  await expect(root(page)).toHaveClass(/soa-js/);
}

const step = (page: Page, id: string) =>
  expect(root(page)).toHaveAttribute('data-soa-active-step', id);
const shut = (page: Page) => expect(root(page)).toHaveAttribute('data-soa-closed', '');
const stillOpen = (page: Page) => expect(root(page)).not.toHaveAttribute('data-soa-closed');

/** A door that a mocked answer waits behind. */
function hold() {
  let release = () => {};
  const opened = new Promise<void>((r) => (release = r));
  return { opened, release };
}

/** Over midnight without waiting: a request on its way keeps its own time limit. */
async function strikeMidnight(page: Page) {
  await page.clock.setSystemTime(END + S);
  await page.clock.runFor(15 * S);
}

/** A canvas for a camera: no engine in CI has one. */
const fakeCamera = (page: Page) =>
  page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      const g = canvas.getContext('2d')!;
      let i = 0;
      setInterval(() => {
        g.fillStyle = `hsl(${(i++ * 9) % 360} 60% 40%)`;
        g.fillRect(0, 0, 320, 240);
      }, 50);
      const stream = canvas.captureStream(20);
      // The page asks for sound too. Without a track for it Firefox waits for the
      // opus half of the recording and hands over no data at all.
      const audio = new AudioContext();
      const tone = audio.createOscillator();
      const out = audio.createMediaStreamDestination();
      tone.connect(out);
      tone.start();
      stream.addTrack(out.stream.getAudioTracks()[0]!);
      return stream;
    };
  });

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
});

test('weeks before the deadline the page never asks for the time', async ({ page }) => {
  const clock = await setClock(page, END - 12 * 24 * H);
  await open(page);
  await page.clock.runFor(2 * MIN);
  expect(clock.asked).toBe(0);
  await expect(page.locator('[data-soa-action="start"]')).toBeVisible();
  await expect(panel(page, 'cover')).toBeHidden();
});

test('half a minute before midnight the hand-in goes through', async ({ page }) => {
  const clock = await setClock(page, END - 30 * S);
  const forms = await mockForms(page);
  await seed(page, musician());
  await open(page, '#step-05');
  await expect.poll(() => clock.asked).toBe(1);
  await stillOpen(page);
  await handIn(page).click();
  await step(page, '06');
  expect(forms.has('POST', '/submit')).toBe(true);
});

test('after closing, a new visitor reads that it is closed and cannot start', async ({ page }) => {
  await setClock(page, END + 10 * H);
  await open(page);
  await shut(page);
  await expect(panel(page, 'cover')).toContainText(closed.title);
  await expect(panel(page, 'cover')).toContainText(closed.body);
  await expect(page.getByText(closed.unfinished)).toHaveCount(2);
  await expect(panel(page, 'cover').getByText(closed.unfinished)).toBeHidden();
  await expect(panel(page, 'cover').locator('.pill:visible')).toHaveCount(0);
  await expect(page.locator('[data-soa-action="start"]')).toBeHidden();
  await expect(bar(page)).toBeHidden();
});

test('a link into the empty form lands on the closed cover', async ({ page }) => {
  await setClock(page, END + 10 * H);
  await open(page, '#step-01');
  await shut(page);
  await step(page, 'cover');
  await expect(panel(page, 'cover')).toBeVisible();
});

test('writing at midnight: same question, same words, a bar, and no more saves', async ({
  page,
}) => {
  await setClock(page, END - 30 * S);
  const forms = await mockForms(page);
  await seed(page, musician());
  await open(page, '#step-02-stories');
  const box = page.locator('[name="work.madeItHappen"]');
  await box.fill('Typed before');
  await page.clock.runFor(10 * S);
  await expect.poll(() => forms.has('PUT', '/d1')).toBe(true);
  await stillOpen(page);

  await page.clock.runFor(35 * S);
  await shut(page);
  await step(page, '02-stories');
  await expect(bar(page)).toBeInViewport();
  await expect(bar(page)).toHaveAttribute('role', 'alert');
  await expect(bar(page)).toContainText(closed.bar);
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('Typed before');

  const writes = forms.writes();
  await box.fill('Typed after');
  await page.clock.runFor(2 * MIN);
  await page.locator('[data-soa-step="02-stories"] [data-soa-action="next"]').click();
  await page.clock.runFor(2 * MIN);
  expect(forms.writes()).toBe(writes);
  expect((await stored(page)).app.work.madeItHappen).toBe('Typed after');
  await expect(page.locator('.soa-save-btn')).toBeHidden();

  // The last step: the closed text stands where the button was.
  await page.goto(`${APPLY}#step-05`);
  await shut(page);
  await expect(handIn(page)).toBeHidden();
  await expect(panel(page, '05')).toBeVisible();
});

test('a device two hours fast is not locked out early', async ({ page }) => {
  const clock = await setClock(page, END - 90 * MIN, 2 * H);
  await open(page);
  await expect.poll(() => clock.asked).toBe(1);
  await page.clock.runFor(MIN);
  await stillOpen(page);
  await expect(page.locator('[data-soa-action="start"]')).toBeVisible();
});

test('a device two hours slow closes on time', async ({ page }) => {
  await setClock(page, END + 10 * MIN, -2 * H);
  await open(page);
  await shut(page);
});

for (const mode of ['fail', '404'] as const)
  test(`no time to be had (${mode}): the page stays open and keeps asking`, async ({ page }) => {
    const clock = await setClock(page, END + H);
    clock.mode = mode;
    await open(page);
    for (let n = 1; n <= 6; n++) {
      await expect.poll(() => clock.asked).toBeGreaterThanOrEqual(n);
      await page.clock.runFor(15 * S);
    }
    await stillOpen(page);
  });

test('a device 14 hours fast and no clock file: open until the real midnight', async ({ page }) => {
  const clock = await setClock(page, END - MIN, 14 * H);
  clock.mode = 'fail';
  await open(page);
  for (let n = 1; n <= 2; n++) {
    await expect.poll(() => clock.asked).toBeGreaterThanOrEqual(n);
    await page.clock.runFor(15 * S);
  }
  await stillOpen(page);
  clock.mode = 'ok';
  await page.clock.runFor(15 * S);
  await stillOpen(page);
  await page.clock.runFor(30 * S);
  await shut(page);
});

test('no clock file all night: the device decides a whole day late', async ({ page }) => {
  const clock = await setClock(page, END + 24 * H - 2 * MIN);
  clock.mode = 'fail';
  await open(page);
  for (let n = 1; n <= 5; n++) {
    await expect.poll(() => clock.asked).toBeGreaterThanOrEqual(n);
    await page.clock.runFor(15 * S);
  }
  await stillOpen(page);
  await page.clock.runFor(MIN);
  await shut(page);
});

test('a hand-in the server refuses as late says closed, not a network fault', async ({ page }) => {
  const clock = await setClock(page, END - 30 * S);
  await mockForms(page, (_m, path) => (path.endsWith('/submit') ? tooLate : undefined));
  await seed(page, musician());
  await open(page, '#step-05');
  await expect.poll(() => clock.asked).toBe(1);
  await handIn(page).click();
  await shut(page);
  await step(page, '05');
  await expect(panel(page, '05')).toBeVisible();
  await expect(handIn(page)).toBeHidden();
  await expect(page.locator('[data-soa-submit-status]')).toBeEmpty();
  const kept = await stored(page);
  expect(kept.submitted).toBeUndefined();
  expect(kept.app.personal.fullName).toBe(musician().personal.fullName);
});

test('a hand-in sent before midnight and answered after it ends in the receipt', async ({
  page,
}) => {
  await setClock(page, END - 10 * MIN);
  const door = hold();
  const forms = await mockForms(page, async (_m, path) => {
    if (path.endsWith('/submit')) await door.opened;
    return undefined;
  });
  await seed(page, musician());
  await open(page, '#step-05');
  await handIn(page).click();
  await expect.poll(() => forms.has('POST', '/submit')).toBe(true);
  // Any sight of the closed state counts, however short.
  await page.evaluate(() => {
    const el = document.querySelector('[data-soa]')!;
    new MutationObserver(() => {
      if (el.hasAttribute('data-soa-closed')) (window as any).sawClosed = true;
    }).observe(el, { attributes: true });
  });
  await strikeMidnight(page);
  await expect(handIn(page)).toBeVisible();
  door.release();
  await step(page, '06');
  await page.clock.runFor(MIN);
  await expect(bar(page)).toBeHidden();
  expect(await page.evaluate(() => (window as any).sawClosed)).toBeUndefined();
});

test('a hand-in whose answer is lost at midnight: the page asks until the server knows', async ({
  page,
}) => {
  await setClock(page, END - 10 * MIN);
  const door = hold();
  let reads = 0;
  const forms = await mockForms(page, async (method, path) => {
    if (path.endsWith('/submit')) {
      await door.opened;
      return 'lost';
    }
    if (method !== 'GET') return undefined;
    reads += 1;
    return reads === 1
      ? 'lost'
      : { status: 200, body: { status: 'submitted', ref: 'SOO-27-0002', application: musician() } };
  });
  await seed(page, musician());
  await open(page, '#step-05');
  await handIn(page).click();
  await expect.poll(() => forms.has('POST', '/submit')).toBe(true);
  await strikeMidnight(page);
  door.release();
  await expect.poll(() => reads).toBe(1);
  await stillOpen(page);
  await page.clock.runFor(16 * S);
  await step(page, '06');
  await expect(page.locator('[data-soa-slot="ref"]')).toHaveText('SOO-27-0002');
});

test('an upload and a hand-in both on their way: nothing changes until both have settled', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit has no MediaRecorder for a canvas stream');
  await fakeCamera(page);
  await setClock(page, END - 10 * MIN);
  const upload = hold();
  const submit = hold();
  const forms = await mockForms(page, async (_m, path) => {
    if (path.includes('/video/')) {
      await upload.opened;
      return { status: 200, body: {} };
    }
    if (path.endsWith('/submit')) {
      await submit.opened;
      return tooLate;
    }
    return undefined;
  });
  await seed(page, musician());
  await open(page, '#step-04');
  const rec = (name: string) => page.locator(`[data-soa-recorder="1"] [data-soa-rec="${name}"]`);
  await rec('on').click();
  await rec('record').click();
  await rec('stop').click({ timeout: 15_000 });
  await rec('use').click({ timeout: 15_000 });
  await expect.poll(() => forms.has('PUT', '/video/1')).toBe(true);
  await page.locator('[data-soa-step="04"] [data-soa-action="next"]').click();
  await handIn(page).click();
  await expect.poll(() => forms.has('POST', '/submit')).toBe(true);
  await strikeMidnight(page);
  await stillOpen(page);
  submit.release();
  await expect(handIn(page)).toBeEnabled();
  await stillOpen(page);
  upload.release();
  await shut(page);
  expect((await stored(page)).videos['1']).toBeTruthy();
});

test('a recording that runs over midnight ends when the person ends it, and the file is theirs', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit has no MediaRecorder for a canvas stream');
  await fakeCamera(page);
  await setClock(page, END - 20 * S);
  const forms = await mockForms(page);
  await seed(page, musician());
  await open(page, '#step-04');
  const box = page.locator('[data-soa-recorder="1"]');
  const rec = (name: string) => box.locator(`[data-soa-rec="${name}"]`);
  await rec('on').click();
  await rec('record').click();
  await expect(rec('stop')).toBeVisible({ timeout: 15_000 });
  await expect(rec('save')).toBeHidden();
  await page.clock.runFor(35 * S);
  await shut(page);
  await expect(bar(page)).toBeInViewport();
  await expect(rec('stop')).toBeVisible();
  // Looking at another step does not cost the person the take either.
  await page.locator('[data-soa-step="04"] [data-soa-action="prev"]').click();
  await step(page, '03-learn');
  await page.locator('[data-soa-step="03-learn"] [data-soa-action="next"]').click();
  await step(page, '04');
  await page.waitForTimeout(1200); // real time: the encoder hands over a chunk a second
  await rec('stop').click();
  await expect(rec('save')).toBeVisible({ timeout: 10_000 });
  await expect(rec('use')).toBeHidden();
  await expect(rec('again')).toBeHidden();
  const saving = page.waitForEvent('download');
  await rec('save').click();
  const file = await saving;
  expect(file.suggestedFilename()).toMatch(/^school-of-odd-video-1\.(webm|mp4)$/);
  const bytes = await file.createReadStream().then(async (s) => {
    let n = 0;
    for await (const chunk of s) n += chunk.length;
    return n;
  });
  expect(bytes).toBeGreaterThan(1000);
  expect(forms.has('PUT', '/video/1')).toBe(false);
});

test('an upload refused as late leaves the take to download', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit has no MediaRecorder for a canvas stream');
  await fakeCamera(page);
  await setClock(page, END - 10 * MIN);
  await mockForms(page, (_m, path) => (path.includes('/video/') ? tooLate : undefined));
  await seed(page, musician());
  await open(page, '#step-04');
  const rec = (name: string) => page.locator(`[data-soa-recorder="2"] [data-soa-rec="${name}"]`);
  await rec('on').click();
  await rec('record').click();
  await rec('stop').click({ timeout: 15_000 });
  await rec('use').click({ timeout: 15_000 });
  await shut(page);
  await expect(rec('save')).toBeVisible();
  await expect(rec('retry')).toBeHidden();
});

test('a stored receipt opens as the receipt on 2 February', async ({ page }) => {
  const clock = await setClock(page, END + 34 * H);
  const forms = await mockForms(page);
  await seed(page, musician(), {
    server: undefined,
    submitted: { ref: 'SOO-27-0003', at: new Date(END - H).toISOString(), app: musician() },
  });
  await open(page);
  await expect.poll(() => clock.asked).toBe(1);
  await page.clock.runFor(MIN);
  await step(page, '06');
  await expect(page.locator('[data-soa-slot="ref"]')).toHaveText('SOO-27-0003');
  await stillOpen(page);
  await expect(bar(page)).toBeHidden();
  expect(forms.calls).toHaveLength(0);
});

test('unfinished answers on 2 February can be read and downloaded, not handed in', async ({
  page,
}) => {
  await setClock(page, END + 34 * H);
  const forms = await mockForms(page);
  // The fit check is not done: before closing that would bar the way to the review.
  const app = musician();
  app.eligibility.onePerson = false;
  await seed(page, app, { step: '00' });
  await open(page);
  await shut(page);
  const cover = panel(page, 'cover');
  await expect(cover.getByText(closed.unfinished)).toBeVisible();
  await expect(cover.getByText(closed.storage)).toBeVisible();
  await expect(page.locator('[data-soa-view="welcome-back"]')).toBeHidden();

  const saving = page.waitForEvent('download');
  await cover.getByRole('button', { name: closed.download }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe('school-of-odd-answers.txt');
  let text = '';
  for await (const chunk of await file.createReadStream()) text += chunk;
  expect(text).toContain(app.assignment.message);

  await cover.getByRole('button', { name: closed.read }).click();
  await step(page, '05');
  await expect(page.locator('[data-soa-view="review"]')).toContainText(app.personal.fullName);
  await expect(page.locator('#h-05')).toHaveText(closed.title);
  await expect(handIn(page)).toBeHidden();
  expect(forms.writes()).toBe(0);
});

test('a private link opened after closing: a draft reads as closed, a handed-in one as a receipt', async ({
  page,
}) => {
  await setClock(page, END + H);
  let ref: string | undefined;
  await mockForms(page, (method) =>
    method === 'GET'
      ? {
          status: 200,
          body: { status: ref ? 'submitted' : 'draft', ref, application: musician(), rev: 3 },
        }
      : undefined,
  );
  await open(page, '#resume=d9.t9');
  await shut(page);
  await expect(panel(page, 'cover').getByText(closed.unfinished)).toBeVisible();
  ref = 'SOO-27-0004';
  await page.evaluate(() => (location.hash = '#resume=d9.t9'));
  await step(page, '06');
  await stillOpen(page);
});

test('the landing page: no days left, four buttons say closed and still open the application', async ({
  page,
}) => {
  await setClock(page, END - 30 * S);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/school-of-odd/');
  const buttons = page.locator('[data-apply-from]');
  await expect(buttons).toHaveCount(4);
  await expect(page.locator('[data-sod-left]')).toBeVisible();
  const hrefs = await buttons.evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  await expect(buttons.first()).toHaveText(landing.bar.apply.label);

  await page.clock.fastForward(45 * S);
  await expect(buttons.first()).toHaveText(landing.closed.short);
  for (let i = 1; i < 4; i++) await expect(buttons.nth(i)).toHaveText(landing.closed.label);
  for (const button of await buttons.all())
    await expect(button).toHaveAccessibleName(landing.closed.aria);
  expect(new Set(hrefs)).toEqual(new Set([APPLY]));
  expect(await buttons.evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual(hrefs);
  await expect(page.locator('[data-sod-left]')).toHaveCount(0);
  const lines = page.locator('[data-sod-deadline]');
  await expect(lines).toHaveCount(2);
  for (const line of await lines.all()) await expect(line).toHaveText(landing.closed.line);
});

test('a slow device clock put right in an open tab does not close the page early', async ({
  page,
}) => {
  let ahead = -3 * H;
  let fail = false;
  let asked = 0;
  await page.clock.install({ time: END - 2 * H + ahead });
  await page.route('**/build-info.json*', async (route) => {
    asked += 1;
    if (fail) return route.abort();
    const now = await page.evaluate(() => Date.now());
    return route.fulfill({ headers: { date: new Date(now - ahead).toUTCString() }, body: '' });
  });
  await open(page);
  await expect.poll(() => asked).toBe(1);
  await page.clock.runFor(15 * S);
  expect(asked).toBe(1);

  ahead = 0;
  fail = true;
  await page.clock.setSystemTime(END - 2 * H);
  await page.clock.runFor(15 * S);
  await expect.poll(() => asked).toBe(2);
  await stillOpen(page);
  fail = false;
  await page.clock.runFor(15 * S);
  await expect.poll(() => asked).toBe(3);
  await page.clock.runFor(30 * S);
  await stillOpen(page);

  await strikeMidnight(page);
  await shut(page);
});

test('handed in, answer lost, page reloaded: closed after one failed read, then the receipt', async ({
  page,
}) => {
  await setClock(page, END + H);
  let reads = 0;
  await mockForms(page, (method) => {
    if (method !== 'GET') return undefined;
    reads += 1;
    if (reads === 1) return 'lost';
    if (reads === 2) return { status: 503 };
    return {
      status: 200,
      body: { status: 'submitted', ref: 'SOO-27-0005', application: musician() },
    };
  });
  await seed(page, musician());
  await open(page, '#step-05');
  await shut(page);
  expect(reads).toBe(1);
  await page.clock.runFor(16 * S);
  await expect.poll(() => reads).toBe(2);
  await shut(page);
  // The second answer has to be read before the next wait starts.
  await expect(async () => {
    await page.clock.runFor(16 * S);
    expect(reads).toBe(3);
  }).toPass();
  await step(page, '06');
  await stillOpen(page);
  await expect(page.locator('[data-soa-slot="ref"]')).toHaveText('SOO-27-0005');
});

test('pressing hand in while the closed text is held back says it is closed', async ({ page }) => {
  await setClock(page, END - 10 * MIN);
  const forms = await mockForms(page, (method, path) =>
    path.endsWith('/submit') || method === 'GET' ? 'lost' : undefined,
  );
  await seed(page, musician());
  await open(page, '#step-05');
  await handIn(page).click();
  await expect.poll(() => forms.has('POST', '/submit')).toBe(true);
  await expect(handIn(page)).toBeEnabled();
  await strikeMidnight(page);
  await expect.poll(() => forms.has('GET', '/d1')).toBe(true);
  await handIn(page).click();
  await expect(page.locator('[data-soa-submit-status]')).toHaveText(closed.title);
  await stillOpen(page);
  expect(forms.calls.filter((c) => c.path.endsWith('/submit'))).toHaveLength(1);
});

test('a camera allowed only after closing is switched off again', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((allow) => {
        (window as any).allow = () => {
          const stream = document.createElement('canvas').captureStream();
          (window as any).track = stream.getTracks()[0];
          allow(stream);
        };
      });
  });
  await setClock(page, END - 30 * S);
  await mockForms(page);
  await seed(page, musician());
  await open(page, '#step-04');
  const box = page.locator('[data-soa-recorder="1"]');
  test.skip(!(await box.isVisible()), 'this engine cannot record');
  await box.locator('[data-soa-rec="on"]').click();
  await strikeMidnight(page);
  await shut(page);
  await page.evaluate(() => (window as any).allow());
  await expect.poll(() => page.evaluate(() => (window as any).track.readyState)).toBe('ended');
  await expect(box.locator('[data-soa-rec-stage]')).toBeHidden();
});

test('a private link that cannot be read after closing says offline', async ({ page }) => {
  await setClock(page, END + H);
  await mockForms(page, (method) => (method === 'GET' ? 'lost' : undefined));
  await open(page, '#resume=d9.t9');
  await shut(page);
  await expect(page.locator('[data-soa-save-status]')).toHaveText(copy.client.status.offline);
});

test('focus moves to the closed text when its button goes, and an open dialog closes', async ({
  page,
}) => {
  await setClock(page, END - 30 * S);
  await mockForms(page);
  await seed(page, musician());
  await open(page, '#step-02-stories');
  await page.locator('.soa-save-btn').click();
  await expect(page.locator('#soa-save-dialog')).toBeVisible();
  await strikeMidnight(page);
  await shut(page);
  await expect(page.locator('#soa-save-dialog')).toBeHidden();
  await expect(bar(page).locator('p')).toBeFocused();
});

test('a hand-in refused as late moves focus to the closed text', async ({ page }) => {
  await setClock(page, END - 10 * MIN);
  await mockForms(page, (_m, path) => (path.endsWith('/submit') ? tooLate : undefined));
  await seed(page, musician());
  await open(page, '#step-05');
  await handIn(page).press('Enter');
  await shut(page);
  await expect(panel(page, '05').locator('.soa-welcome-title')).toBeFocused();
});
