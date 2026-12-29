import { statSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from '../base';
import { page as content } from '../content';
import { SCENES, openHome, openMenu, pastTheHero, pressStill, stands, worldName } from '../home';

/*
  The homepage as the stage (concept/scroll-home): the hero, the scenes and the
  menu of worlds. What these guard is what went wrong while it was being made:

  - the hero left by itself before anybody had read it;
  - a scene's button opened another scene's page (2026-12-23, Aki: pressed
    ODDference, got ODDfest);
  - a world in the menu opened another world's page;
  - the way home from a page led to the hero instead of the scene it came from.

  Copy is read from the content files, never repeated here.
*/

const home = content('index');
const PAGE_OF = Object.fromEntries(SCENES);
// The menu's worlds: every scene but the closing one, which is ODD itself.
const WORLDS = SCENES.filter(([id]) => id !== 'odd');

test.beforeEach(async ({ context }) => {
  // The cookie question and the timed newsletter popup have their own specs.
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
});

const covered = /stage-covered/;
/** One scene's words are on screen, and it is this one. */
async function sceneIs(page: Page, id: string, timeout?: number) {
  await expect(page.locator(`#stage-${id}:not([inert])`)).toHaveCount(1, { timeout });
  await expect(page.locator('[data-cap]:not([inert])')).toHaveCount(1, { timeout });
}

test('the homepage opens under its hero, which stays until it is sent on', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const hero = page.locator('[data-stage-cover]');
  await expect(html).toHaveClass(covered);

  // What ODD is, in one line round the mark, and one way on.
  await expect(hero.locator('.arrive-what')).toHaveText(home.opening.headline);
  const on = hero.getByRole('button', { name: home.opening.primaryCta.label });
  await expect(on).toBeVisible();

  // It never ends by itself: longer than the six seconds after which the
  // page shows itself anyway when its script has not come.
  await page.waitForTimeout(7_000);
  await expect(html).toHaveClass(covered);
  // A press that is not on its button is not a decision to move on.
  await page.mouse.click(40, 300);
  await page.waitForTimeout(1_000);
  await expect(html).toHaveClass(covered);

  await on.click();
  await expect(html).not.toHaveClass(covered, { timeout: 10_000 });
  // It opens onto the first scene.
  await sceneIs(page, SCENES[0][0]);
  await expect(page.locator(`#stage-${SCENES[0][0]} a[data-stage-link]`)).toBeVisible();
});

for (const key of ['Enter', 'ArrowDown']) {
  test(`the ${key} key sends the hero on`, async ({ page }) => {
    await page.goto('/');
    const html = page.locator('html');
    await expect(html).toHaveClass(covered);
    // Pressed until it is heard: the page's script may not be listening yet.
    await expect(async () => {
      if (covered.test((await html.getAttribute('class')) ?? '')) await page.keyboard.press(key);
      await expect(html).not.toHaveClass(covered, { timeout: 6_000 });
    }).toPass({ timeout: 30_000 });
    await sceneIs(page, SCENES[0][0]);
  });
}

for (const [id, href] of SCENES) {
  test(`the ${id} scene has an address of its own and leads to its own page`, async ({ page }) => {
    // /#oddspace is the stage on ODDspace, with no hero in the way: it is what
    // the way home from every page links to.
    await page.goto(`/#${id}`);
    await expect(page.locator('html')).not.toHaveClass(covered);
    await sceneIs(page, id);

    const link = page.locator(`#stage-${id} a[data-stage-link]`);
    // Two buttons name a form on the page: the button opens that, the picture
    // round it the page.
    const form = {
      oddfest: '#creative-week-form',
      'work-with-odd': '#enquiry-form',
      oddference: '#interest',
    }[id as string];
    // ODDspace's button is the membership page; its picture is ODDspace.
    const own = (await link.getAttribute('data-page')) ?? '';
    if (own) expect(own).toBe(href);
    else await expect(link).toHaveAttribute('href', href + (form ?? ''));
    if (form || own) {
      const { width, height } = page.viewportSize()!;
      await stands(link);
      await page.mouse.click(width * 0.4, height * 0.3);
    } else await pressStill(link);
    // The page's own way of changing gives the browser's four seconds to be
    // ready (soft-nav.ts), after the scene has stepped aside, and then the
    // browser opens the page its own way. Pressed the moment the stage has
    // loaded, with every request passing through the test runner, that has
    // taken more than ten seconds on CI (the School, whose page fetches the
    // most): the long way round, and still a way. A page that never opens
    // fails here all the same.
    test.setTimeout(60_000);
    await expect(page).toHaveURL(new RegExp(`${href.replace(/\/$/, '')}/?$`), { timeout: 20_000 });
    await expect(page.locator('h1').first()).toBeVisible();
  });
}

test('“Submit an event idea” opens the form, and closing it is ODDfest’s page', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/#oddfest');
  await sceneIs(page, 'oddfest');
  await pressStill(page.locator('#stage-oddfest .stage-cta'));
  const dialog = page.locator('.cw dialog');
  await expect(dialog).toBeVisible({ timeout: 25_000 });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/oddfest\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/#oddfest$/);
});

test('“Start a conversation” lands on the enquiry form', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/#work-with-odd');
  await sceneIs(page, 'work-with-odd');
  await pressStill(page.locator('#stage-work-with-odd .stage-cta'));
  await expect(page).toHaveURL(/\/work-with-odd\/#enquiry-form$/, { timeout: 25_000 });
  await expect(page.locator('#workEnquiryForm')).toBeInViewport();
});

test('ODDspace offers its rooms beside the membership', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/#oddspace');
  await sceneIs(page, 'oddspace');
  await pressStill(page.locator('#stage-oddspace .stage-also'));
  await expect(page).toHaveURL(/\/oddspace\/venue\/$/, { timeout: 25_000 });
});

// Every button goes where it says (2026-12-29). "Become a member" opened
// ODDspace's own page, and "Sign up your interest" the top of ODDference's,
// where the same button had to be found and pressed again.
test('“Become a member” opens the membership page', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/#oddspace');
  await sceneIs(page, 'oddspace');
  await pressStill(page.locator('#stage-oddspace .stage-cta'));
  await expect(page).toHaveURL(/\/oddspace\/membership\/$/, { timeout: 25_000 });
  await expect(page.locator('h1').first()).toBeVisible();
});

test('ODDference’s button lands on the sign-up itself, and its second one on the page', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/#oddference');
  await sceneIs(page, 'oddference');
  await pressStill(page.locator('#stage-oddference .stage-cta'));
  await expect(page).toHaveURL(/\/oddference\/#interest$/, { timeout: 25_000 });
  await expect(page.locator('#interest')).toBeInViewport();
  await page.goto('/#oddference');
  await sceneIs(page, 'oddference');
  await pressStill(page.locator('#stage-oddference .stage-also'));
  await expect(page).toHaveURL(/\/oddference\/$/, { timeout: 25_000 });
});

test('School of ODD’s scene leads to the application as well as to the programme', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/#school-of-odd');
  await sceneIs(page, 'school-of-odd');
  const apply = page.locator('#stage-school-of-odd .stage-also');
  // Gone by itself the day after the deadline (until.ts): nothing to press then.
  test.skip(!(await apply.isVisible()), 'applications are closed');
  await pressStill(apply);
  await expect(page).toHaveURL(/\/school-of-odd\/apply\/$/, { timeout: 25_000 });
});

// What matters most right now is one press from the opening (index.json,
// `stage.campaign`): nobody waits for the mark or passes five scenes for it.
test('the opening leads straight to the campaign, before it has been sent on', async ({ page }) => {
  const campaign = home.stage.campaign;
  test.skip(!campaign, 'no campaign is set');
  test.setTimeout(60_000);
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(covered);
  const now = page.locator('[data-campaign]');
  test.skip(!(await now.isVisible()), 'the campaign’s day has passed');
  await expect(now).toHaveAttribute('href', campaign.href);
  await pressStill(now);
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 25_000 }).toBe(campaign.href);
});

// The stage ends (2026-12-29): the last scene is ODD itself with the ways on,
// and the round does not start again by itself.
test('the last scene is the end, holds the ways on, and leads back to the start', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const last = SCENES[SCENES.length - 1][0];
  await page.goto(`/#${last}`);
  await sceneIs(page, last);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(1200);
  await sceneIs(page, last);
  await expect(page).toHaveURL(new RegExp(`/#${last}$`));
  const ways = page.locator(`#stage-${last} .stage-ways :is(a, button)`);
  for (const link of home.stage.finale.links) {
    const way = ways.filter({ hasText: link.label });
    // The newsletter is a button that opens the popup: no footer here to link to.
    if (link.newsletter) await expect(way).toHaveAttribute('data-newsletter-open', '');
    else await expect(way).toHaveAttribute('href', link.href);
  }
  // The picture is not a link there: a press beside the links opens nothing.
  const { width, height } = page.viewportSize()!;
  await page.mouse.click(width * 0.5, height * 0.25);
  await page.waitForTimeout(800);
  await expect(page).toHaveURL(new RegExp(`/#${last}$`));
  await pressStill(page.locator('[data-stage-again]'));
  await sceneIs(page, SCENES[0][0], 20_000);
});

test('the last scene’s newsletter button opens the popup', async ({ page }) => {
  const last = SCENES[SCENES.length - 1][0];
  await page.goto(`/#${last}`);
  await sceneIs(page, last);
  await pressStill(page.locator(`#stage-${last} [data-newsletter-open]`));
  await expect(page.locator('#newsletterPopupForm')).toBeVisible();
});

// A press is a click or a hold, never both (stage-hold.ts). Pressed for long
// enough to hold the picture, the scene's button used not to open its page at
// all, and pressed a little less it opened the window to the next scene and
// then the page, which cut the window off (2026-12-24, Aki: something
// flashed). The button is a button however long the press takes.
test('a slow press on a scene’s button still opens its page', async ({ page }) => {
  // With motion: only then can a press hold the picture at all.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const [id, href] = SCENES[1];
  await page.goto(`/#${id}`);
  await sceneIs(page, id);
  const pill = page.locator(`#stage-${id} .stage-cta`);
  await stands(pill);
  const box = (await pill.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  test.setTimeout(60_000);
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe(href);
});

test('the arrow keys move one scene at a time, and the address follows', async ({ page }) => {
  test.setTimeout(60_000);
  await openHome(page);
  await sceneIs(page, SCENES[0][0]);
  await page.keyboard.press('ArrowDown');
  await sceneIs(page, SCENES[1][0]);
  // At rest the address is the scene's own, ready to be shared.
  await expect(page).toHaveURL(new RegExp(`#${SCENES[1][0]}$`));
  await page.keyboard.press('ArrowDown');
  await sceneIs(page, SCENES[2][0]);
  await page.keyboard.press('ArrowUp');
  await sceneIs(page, SCENES[1][0]);
});

// WebKit on Linux holds the whole page, up to twenty seconds, at the first
// pause() of a looping film that does not fit its 2 MB buffer with room to
// spare. It is given the School's phone cut for that (film-file.ts).
test('the School of ODD film for WebKit on Linux fits its buffer', async ({
  page,
  browserName,
}) => {
  const { src, mobileSrc } = content('school-of-odd').film;
  expect(statSync(`public${mobileSrc}`).size).toBeLessThan(1024 * 1024);
  test.skip(browserName !== 'webkit' || process.platform !== 'linux', 'only that browser');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#school-of-odd');
  const film = page
    .locator(`#stage-school-of-odd, [data-stage]`)
    .locator(`video[data-src="${src}"]`);
  await expect(film.first()).toHaveAttribute('src', new RegExp(`${mobileSrc}$`), {
    timeout: 20_000,
  });
});

// A press is answered where it is heard (2026-12-25). The words used to change
// two frames after the key, which on a machine that draws a frame in seconds
// was a press nobody saw answered.
test('a key changes the scene without waiting for a frame to be drawn', async ({ page }) => {
  // Nothing moves: the change is there or it is not.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/#${SCENES[0][0]}`);
  await sceneIs(page, SCENES[0][0]);
  const live = await page.evaluate(() => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    );
    return document.querySelector('[data-cap]:not([inert])')?.id;
  });
  expect(live).toBe(`stage-${SCENES[1][0]}`);
});

// The School's 3D used to set itself up once in a document, so opening it a
// second time loaded a whole new page, a seam nobody asked for (2026-12-25).
test('School of ODD opens a second time without a new page load', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/#school-of-odd');
  await page.evaluate(() => ((window as unknown as { here: number }).here = 1));
  for (let visit = 0; visit < 2; visit++) {
    // The stage is running and stands here: until it is, no scene is inert.
    await expect(page.locator('html')).toHaveClass(/stage-js/, { timeout: 20_000 });
    await expect(page.locator('[data-cap]:not([inert])')).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator('#stage-school-of-odd:not([inert])')).toHaveCount(1);
    // And on screen: Firefox had it a screen or two above the window.
    await expect(page.locator('#stage-school-of-odd')).toBeInViewport({ ratio: 0.9 });
    await pressStill(page.locator('#stage-school-of-odd [data-stage-link]'));
    await expect
      .poll(() => new URL(page.url()).pathname, { timeout: 20_000 })
      .toBe('/school-of-odd/');
    await expect(page.locator('html[data-sod-ready] .sod h1').first()).toBeVisible({
      timeout: 20_000,
    });
    expect(await page.evaluate(() => (window as unknown as { here?: number }).here)).toBe(1);
    await page.goBack();
  }
});

// The loop goes both ways from the hero too (2026-12-25, Aki): up from the
// start is the last scene, and on from there is the first.
test('nothing comes before the hero: back from it stays, and on from it is the first scene', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/stage-covered/);
  await expect(page.locator('[data-cover-on]')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(1500);
  await expect(page.locator('html')).toHaveClass(/stage-covered/);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('html')).not.toHaveClass(/stage-covered/, { timeout: 20_000 });
  await sceneIs(page, SCENES[0][0]);
});

// On a slow line the styles of a scene's page stood behind every picture the
// stage was still loading: the press waited its whole four seconds for them
// and the page then opened as a new document (measured at 1.5 Mbit/s,
// 2026-12-24). They come in the page itself now (scripts/inline-styles.mjs),
// and one that both pages have is there only once.
test('a scene’s page is fetched ahead with its styles in it', async ({ page }) => {
  await page.goto(`/#${SCENES[0][0]}`);
  const ahead = page.locator('head style[data-from][media="not all"]');
  await expect.poll(() => ahead.count()).toBeGreaterThan(0);
  await expect(page.locator('head link[rel="stylesheet"]')).toHaveCount(0);
  const from = await page
    .locator('head style[data-from]')
    .evaluateAll((all) => all.map((s) => s.getAttribute('data-from')));
  expect(new Set(from).size).toBe(from.length);
});

test('one push of the wheel is one scene', async ({ page }) => {
  await openHome(page);
  await sceneIs(page, SCENES[0][0]);
  await page.mouse.move(400, 300);
  // A push of a wheel or a trackpad comes as a run of small steps, each on
  // the heels of the last: sent together, and not each one once the page has
  // drawn the one before, which is seconds apart where drawing is slow.
  await Promise.all(Array.from({ length: 6 }, () => page.mouse.wheel(0, 60)));
  await sceneIs(page, SCENES[1][0]);
  await expect(page).toHaveURL(new RegExp(`#${SCENES[1][0]}$`));
});

// The change is in the hand (2026-12-25): a push the other way while it is
// still going turns it round where it is. It used to be dropped, and the scene
// nobody wanted any more arrived first.
test('a push back turns a change round halfway', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`/#${SCENES[1][0]}`);
  await sceneIs(page, SCENES[1][0]);
  // Both pushes in one go, from inside the page: over the wire the second could
  // come after the first has landed, and there would be nothing to turn.
  const furthest = await page.evaluate(async () => {
    const from = scrollY;
    const at = document.querySelector('[data-cap]:not([inert]) [data-stage-link]')!;
    for (const deltaY of [100, -100])
      at.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
    let most = 0;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 40));
      most = Math.max(most, Math.abs(scrollY - from) / innerHeight);
    }
    return most;
  });
  expect(furthest).toBeLessThan(0.5);
  await sceneIs(page, SCENES[1][0]);
  await expect(page).toHaveURL(new RegExp(`#${SCENES[1][0]}$`));
});

// A name answers the mouse (stage-answer.ts), and is the official wordmark
// again as soon as the mouse is still.
test('a scene’s name answers the hand and then stands as it was', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`/#${SCENES[0][0]}`);
  await sceneIs(page, SCENES[0][0]);
  const name = page.locator(`#stage-${SCENES[0][0]} [data-stage-logo]`);
  await stands(name);
  const box = (await name.boundingBox())!;
  const moved = () =>
    name.evaluate(
      (el) =>
        [...el.querySelectorAll<SVGElement>('.say-bit')].filter((bit) => bit.style.transform)
          .length,
    );
  await expect
    .poll(async () => {
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 4 });
      await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 4 });
      return moved();
    })
    .toBeGreaterThan(0);
  await expect.poll(moved).toBe(0);
});

// The scenes' pictures are drawn by WebGL where the machine has graphics
// hardware and keeps up, and by the page's own layers where it has not
// (scroll-stage.ts, `--tune-stage-gl` in tuning.css). The machine that runs
// the tests may have none, so the tests above take whichever way it gets.
// These ask for each by the knob, the way `?tune` does for a person.
for (const [way, tune, gl] of [
  ['WebGL', 'stage-gl:2', true],
  ['the page’s own layers', 'stage-gl:0', false],
] as const) {
  test(`drawn by ${way}, the stage opens, changes scene and leads to a page`, async ({ page }) => {
    await page.goto(`/?tune=${tune}`);
    const webgl2 = await page.evaluate(
      () => !!document.createElement('canvas').getContext('webgl2'),
    );
    test.skip(gl && !webgl2, 'this engine has no WebGL2 to draw with');
    await pastTheHero(page);
    const html = page.locator('html');
    if (gl) await expect(html).toHaveClass(/stage-gl/);
    else await expect(html).not.toHaveClass(/stage-gl/);
    await sceneIs(page, SCENES[0][0]);
    await page.keyboard.press('ArrowDown');
    await sceneIs(page, SCENES[1][0]);
    await pressStill(page.locator(`#stage-${SCENES[1][0]} a[data-stage-link]`));
    // The knob's values go along to the next page, as they do for a person.
    await expect.poll(() => new URL(page.url()).pathname).toBe(SCENES[1][1]);
    await expect(page.locator('h1').first()).toBeVisible();
  });
}

test('the mark on a scene’s page leads back to that scene', async ({ page }) => {
  for (const id of ['oddference', 'oddspace']) {
    await page.goto(PAGE_OF[id]);
    await page.locator('nav .mark').click();
    await expect(page).toHaveURL(`/#${id}`);
    await expect(page.locator('html')).not.toHaveClass(covered);
    await sceneIs(page, id);
  }
});

test('the focus goes on with the scene, and its name is said once it has settled', async ({
  page,
  browserName,
}) => {
  const ids = SCENES.map(([id]) => id);
  const link = (id: string) => page.locator(`#stage-${id} a[data-stage-link]`);
  const says = page.locator('[data-scene-says]');
  await page.goto(`/#${ids[1]}`);
  await sceneIs(page, ids[1]);
  // Nothing is said of the scene the page opens on.
  await page.waitForTimeout(1_500);
  await expect(says).toBeEmpty();
  const heard = await says.evaluateHandle((el) => {
    const all: string[] = [];
    new MutationObserver(() => all.push(el.textContent ?? '')).observe(el, { childList: true });
    return all;
  });

  await link(ids[1]).focus();
  await page.keyboard.press('ArrowDown');
  await expect(link(ids[2])).toBeFocused();
  await sceneIs(page, ids[2]);
  const name = (i: number) => page.locator('[data-jump]').nth(i).textContent();
  await expect(says).toHaveText((await name(2))!.trim());

  // Two at once: only the one it ends on. And a focus that was not in the
  // scene is left where it is.
  await page.locator('#menuToggle').focus();
  await page.keyboard.press('ArrowDown');
  await sceneIs(page, ids[3]);
  await page.keyboard.press('ArrowDown');
  await sceneIs(page, ids[4]);
  await expect(says).toHaveText((await name(4))!.trim(), { timeout: 15_000 });
  await expect(page.locator('#menuToggle')).toBeFocused();
  // CI's WebKit draws a change in seconds, so there the one between may settle.
  if (browserName !== 'chromium') return;
  expect(await heard.jsonValue()).toEqual([(await name(2))!.trim(), (await name(4))!.trim()]);
});

for (const [id, href] of WORLDS) {
  test(`the menu’s ${id} window leads to its own page`, async ({ page }) => {
    // From the closing scene, which is no world: every window comes in.
    await page.goto('/#odd');
    await openMenu(page);
    await worldName(page, href).click();
    // The long way round is a way here too (see the scenes' links above).
    test.setTimeout(60_000);
    await expect(page).toHaveURL(new RegExp(`${href.replace(/\/$/, '')}/?$`), { timeout: 20_000 });
    // Not every page has the menu (School of ODD carries its own header).
    await expect(page.locator('#menuOverlay.is-open')).toHaveCount(0);
  });
}

test('a press while the menu’s windows are coming in goes to the window that will stand there', async ({
  page,
}) => {
  // The menu opens as the scene you are on, whole, and the other windows slide
  // in over it. A press in that second used to go to whichever window was
  // passing under the pointer (2026-12-23, Aki). It goes to the window whose
  // place it is, so what you aim at is what you get, however early.
  await page.goto(`/#${WORLDS[0][0]}`);
  await openMenu(page);
  const [, target] = WORLDS[2];
  const y = await page.locator(`#menuOverlay a.world[href="${target}"]`).evaluate((el) => {
    const at = Number(el.style.getPropertyValue('--at'));
    const size = Number(el.style.getPropertyValue('--size'));
    return ((at + size / 2) / 100) * innerHeight;
  });
  await page.mouse.click(page.viewportSize()!.width * 0.6, y);
  test.setTimeout(60_000);
  await expect(page).toHaveURL(new RegExp(`${target.replace(/\/$/, '')}/?$`), { timeout: 20_000 });
});

test('the menu opens over the hero too, and every world is still its own', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(covered);
  await openMenu(page);
  // Nothing was on screen behind it but the hero, so no window is "where you
  // are": none of them covers the screen.
  for (const [, href] of WORLDS) await expect(worldName(page, href)).toBeVisible();
  const [, last] = WORLDS[WORLDS.length - 1];
  await worldName(page, last).click();
  await expect(page).toHaveURL(new RegExp(`${last.replace(/\/$/, '')}/?$`));
});

test('the menu holds the focus, keeps the stage behind it out of reach and gives the focus back', async ({
  page,
}) => {
  await page.goto('/#oddspace');
  const toggle = page.locator('#menuToggle');
  await toggle.focus();
  await openMenu(page);
  await expect(page.locator('#menuClose')).toBeFocused();
  await expect(page.locator('main')).toHaveAttribute('inert', '');

  // Enter on a world, at once: a key is for the link it is on, wherever the
  // windows are on their way to.
  const [, href] = WORLDS[1];
  await page.locator(`#menuOverlay a.world[href="${href}"]`).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${href.replace(/\/$/, '')}/?$`));

  await page.goto('/#oddspace');
  await openMenu(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menuOverlay')).not.toHaveClass(/is-open/);
  await expect(toggle).toBeFocused();
  await expect(page.locator('main')).not.toHaveAttribute('inert', '');
});

// The homepage has no footer, so what a footer holds besides its links is at
// the foot of the menu: the privacy notice, the way to withdraw consent (GDPR
// Article 7(3)) and the newsletter.
test.describe('the foot of the menu', () => {
  test('leads to the privacy notice', async ({ page }) => {
    await openHome(page);
    await openMenu(page);
    const privacy = page.locator('#menuOverlay .menu-legal a[href="/privacy/"]');
    await expect(privacy).toBeVisible();
    await privacy.click();
    await expect(page).toHaveURL(/\/privacy\/?$/);
  });

  test('opens the newsletter signup on request, and closing it returns to the Menu button', async ({
    page,
  }) => {
    await openHome(page);
    const popup = page.locator('#newsletterPopup');
    await expect(popup).toBeHidden();
    await openMenu(page);
    await page.locator('#menuOverlay [data-newsletter-open]').click();

    await expect(popup).toBeVisible();
    await expect(page.locator('#menuOverlay')).not.toHaveClass(/is-open/);
    await expect(page.locator('#newsletterPopupClose')).toBeFocused();
    await expect(popup.locator('input[name="email"]')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(popup).toBeHidden();
    await expect(page.locator('#menuToggle')).toBeFocused();

    // Asked for, it opens as often as it is asked for.
    await openMenu(page);
    await page.locator('#menuOverlay [data-newsletter-open]').click();
    await expect(popup).toBeVisible();
  });

  test('does not put the timed newsletter popup over the stage', async ({ page, context }) => {
    // A returning visitor who has not seen the popup yet: on any other page it
    // would come after fifteen seconds (newsletter-popup.spec.ts).
    test.setTimeout(60_000);
    await context.addInitScript(() => localStorage.removeItem('oddNewsletterPopupSeen'));
    await openHome(page);
    await page.waitForTimeout(17_000);
    await expect(page.locator('#newsletterPopup')).toBeHidden();
  });
});

test('the films can be paused, and a key on the hero lands on the scene', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.locator('[data-cover-on]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#stage-oddfest [data-stage-link]')).toBeFocused({ timeout: 15_000 });
  const still = page.locator('[data-stage-still]');
  await still.click();
  await expect(still).toHaveAccessibleName(/^Play/);
  await expect
    .poll(() => page.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.paused)))
    .toBe(true);
  await expect(page).toHaveURL(/\/(#oddfest)?$/);
});

// 2026-12-25, Aki: "Videot ovat pysähtyneet etusivulla", and only the play
// button started them. A laptop's stage never looked after its films again once
// something else had stopped them; a phone's did.
test('a film stopped by anything but the pause button goes on by itself', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', "Linux's WebKit is given no wide films (film-file.ts)");
  await openHome(page);
  const film = page.locator('#stage-oddfest video, .stage-layer video').first();
  const stands = () => film.evaluate((v: HTMLVideoElement) => v.paused);
  await expect.poll(stands, { timeout: 20_000 }).toBe(false);
  await film.evaluate((v: HTMLVideoElement) => v.pause());
  await expect.poll(stands, { timeout: 5_000 }).toBe(false);
  // The visitor's own button still means what it says.
  await page.locator('[data-stage-still]').click();
  await expect.poll(stands).toBe(true);
  await page.waitForTimeout(2500);
  expect(await stands()).toBe(true);
});

test('a film the browser will not start by itself is drawn instead', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'needs a browser here that decodes H.264 with WebCodecs');
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException('saving power', 'NotAllowedError'));
  });
  await openHome(page);
  await expect(page.locator('.film-frames[data-frames="showing"]').first()).toBeAttached({
    timeout: 20_000,
  });
});
