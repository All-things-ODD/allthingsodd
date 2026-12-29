import { test, expect } from '../base';
import type { Page } from '@playwright/test';
import { SCENES, pressStill } from '../home';

/*
  What the homepage's scenes are for, counted (src/scripts/stage-measure.ts,
  2026-12-29). The rules these hold it to:

  - nothing is counted, and Google is never asked, without consent;
  - a scene is counted once, after it has stood, never as a page view and
    never while the opening covers it;
  - a way on says which scene and which kind of button, and nothing else.

  gtag.js is a stand-in, never Google's (soft-page-views.spec.ts).
*/
const TAG = `window.tagLoaded = true;`;
type Sent = [string, Record<string, string | number>];
const events = (page: Page) =>
  page.evaluate(() =>
    (window.dataLayer ?? [])
      .map((e) => [...(e as IArguments)] as [string, string, Record<string, string | number>])
      .filter((e) => e[0] === 'event')
      .map((e) => [e[1], e[2] ?? {}] as [string, Record<string, string | number>]),
  ) as Promise<Sent[]>;
const named = (all: Sent[], name: string) => all.filter(([n]) => n === name).map(([, p]) => p);

async function start(page: Page, path: string, answer: '#consentAccept' | '#consentReject') {
  await page.addInitScript(() => localStorage.setItem('oddNewsletterPopupSeen', '1'));
  const asked: string[] = [];
  page.on('request', (r) => /google|facebook/.test(r.url()) && asked.push(r.url()));
  await page.route(/googletagmanager\.com\/gtag\/js/, (r) =>
    r.fulfill({ contentType: 'text/javascript', body: TAG }),
  );
  await page.goto(path);
  await page.waitForLoadState('load');
  await page.locator(answer).click();
  return asked;
}
const sceneIs = (page: Page, id: string) =>
  expect(page.locator(`#stage-${id}:not([inert])`)).toHaveCount(1, { timeout: 20_000 });

test('a scene that has stood is counted once, and is not a page view', async ({ page }) => {
  test.setTimeout(60_000);
  const [first, second] = [SCENES[0][0], SCENES[1][0]];
  await start(page, `/#${first}`, '#consentAccept');
  await sceneIs(page, first);
  await expect.poll(async () => named(await events(page), 'scene_view').length).toBe(1);
  const views = named(await events(page), 'page_view').length;

  await page.keyboard.press('ArrowDown');
  await sceneIs(page, second);
  await expect.poll(async () => named(await events(page), 'scene_view').length).toBe(2);
  // Back to a scene already counted: nothing more.
  await page.keyboard.press('ArrowUp');
  await sceneIs(page, first);
  await page.waitForTimeout(2000);
  const all = await events(page);
  expect(named(all, 'scene_view')).toEqual([
    { scene_id: first, scene_position: 1 },
    { scene_id: second, scene_position: 2 },
  ]);
  expect(named(all, 'page_view').length, 'a change of scene is no page view').toBe(views);
});

test('a scene looked at before the answer is counted when the answer is yes', async ({ page }) => {
  const first = SCENES[0][0];
  await page.addInitScript(() => localStorage.setItem('oddNewsletterPopupSeen', '1'));
  await page.route(/googletagmanager\.com\/gtag\/js/, (r) =>
    r.fulfill({ contentType: 'text/javascript', body: TAG }),
  );
  await page.goto(`/#${first}`);
  await sceneIs(page, first);
  // Longer than a scene has to stand to be counted.
  await page.waitForTimeout(2500);
  await page.locator('#consentAccept').click();
  await expect
    .poll(async () => named(await events(page), 'scene_view'))
    .toEqual([{ scene_id: first, scene_position: 1 }]);
});

// The cookie question waits while the opening is up, so consent is given on
// a scene first and the homepage then opened again from its top.
test('nothing is counted under the opening', async ({ page }) => {
  await start(page, `/#${SCENES[0][0]}`, '#consentAccept');
  await page.goto('/about/');
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/stage-covered/);
  await page.waitForTimeout(2500);
  expect(named(await events(page), 'scene_view')).toEqual([]);
});

test('a way on says which scene and which button, and no more', async ({ page }) => {
  test.setTimeout(60_000);
  await start(page, '/#oddference', '#consentAccept');
  await sceneIs(page, 'oddference');
  // The page is left by this press: read what was queued before it goes.
  await page.evaluate(() =>
    document.addEventListener(
      'click',
      () =>
        sessionStorage.setItem(
          'picked',
          JSON.stringify([...(window.dataLayer ?? [])].map((e) => [...(e as IArguments)])),
        ),
      { capture: false },
    ),
  );
  await pressStill(page.locator('#stage-oddference .stage-cta'));
  await expect(page).toHaveURL(/\/oddference\/#interest$/, { timeout: 25_000 });
  const picked = JSON.parse(
    (await page.evaluate(() => sessionStorage.getItem('picked'))) ?? '[]',
  ) as [string, string, Record<string, string>][];
  const select = picked.filter((e) => e[0] === 'event' && e[1] === 'scene_select').map((e) => e[2]);
  expect(select).toEqual([
    { scene_id: 'oddference', scene_target: 'action', link_path: '/oddference/#interest' },
  ]);
});

test('without consent nothing is counted and Google is never asked', async ({ page }) => {
  test.setTimeout(60_000);
  const asked = await start(page, `/#${SCENES[0][0]}`, '#consentReject');
  await sceneIs(page, SCENES[0][0]);
  await page.keyboard.press('ArrowDown');
  await sceneIs(page, SCENES[1][0]);
  await page.waitForTimeout(2500);
  expect(await events(page)).toEqual([]);
  expect(asked).toEqual([]);
});
