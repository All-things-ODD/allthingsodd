import type { Page } from '@playwright/test';
import { test } from '../base';
import { SCENES, openHome, openMenu, pressStill, worldName } from '../home';

/*
  Readings, for the log. They assert nothing.

  CI's WebKit is the only WebKit these tests have, and its results cannot be
  downloaded from here: what the page says in the log is all there is to go
  by. After the films stopped holding it still (film-file.ts, 2026-12-24),
  five tests were left red there: a push of the wheel changed no scene, and
  the ODDference and School scenes and the menu's School window were pressed
  and their pages did not open in time. Each reading below does what one of
  those tests does and writes down what the page did meanwhile: frames, the
  address, what was fetched, what the wheel sent.

  To be removed once that is understood.
*/

/** Runs in the page before its own scripts. Says what happens, as it happens. */
function watch() {
  const base = Number(sessionStorage.getItem('__read_t0')) || Date.now();
  sessionStorage.setItem('__read_t0', String(base));
  const say = (what: string) =>
    (window as unknown as { __note?: (line: string) => void }).__note?.(
      `${Date.now() - base} ${what}`,
    );
  const short = (url: string) => url.replace(location.origin, '').slice(0, 70);

  const media = ['(pointer: fine)', '(pointer: coarse)', '(hover: hover)', '(any-pointer: fine)']
    .filter((q) => matchMedia(q).matches)
    .join(' ');
  say(
    `document ${location.pathname}${location.hash}, ${media || 'no pointer'}, touch points ${navigator.maxTouchPoints}`,
  );

  let frames = 0;
  const frame = () => {
    frames++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  let beat = Date.now();
  let scene = '';
  let y = -1;
  setInterval(() => {
    const now = Date.now();
    const late = now - beat - 500;
    beat = now;
    const on = document.querySelector('[data-cap]:not([inert])')?.id ?? 'no scene';
    const at = Math.round(scrollY);
    const parts = [`frames ${frames}`];
    if (late > 200) parts.push(`late ${late}`);
    if (on !== scene) parts.push(on);
    if (at !== y) parts.push(`y ${at}`);
    frames = 0;
    scene = on;
    y = at;
    say(parts.join(', '));
  }, 500);

  // The document has no root element yet when this runs.
  let cls = '';
  new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === 'attributes') {
        const now = document.documentElement?.className ?? '';
        if (c.target === document.documentElement && now !== cls) say(`class ${(cls = now)}`);
        continue;
      }
      for (const n of c.addedNodes) {
        if (!(n instanceof HTMLLinkElement) || n.rel !== 'stylesheet') continue;
        const name = `${short(n.href)}${n.media ? ` (${n.media})` : ''}`;
        say(`stylesheet ${name}`);
        n.addEventListener('load', () => say(`loaded ${name}`));
        n.addEventListener('error', () => say(`failed ${name}`));
      }
    }
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });

  const fetch0 = window.fetch;
  window.fetch = function (this: unknown, ...a: Parameters<typeof fetch>) {
    const url = short(String(a[0] instanceof Request ? a[0].url : a[0]));
    const t = Date.now();
    say(`fetch ${url}`);
    return fetch0.apply(this, a).then(
      (r) => {
        say(`fetched ${url} ${r.status} in ${Date.now() - t}`);
        return r;
      },
      (e) => {
        say(`fetch failed ${url}`);
        throw e;
      },
    );
  } as typeof fetch;
  const text0 = Response.prototype.text;
  Response.prototype.text = function () {
    const t = Date.now();
    return text0.call(this).then((s) => {
      say(`read ${s.length} characters in ${Date.now() - t}`);
      return s;
    });
  };

  const push0 = history.pushState;
  history.pushState = function (...a) {
    say(`pushState ${short(String(a[2]))}`);
    return push0.apply(this, a);
  };
  addEventListener('pagehide', () => say('pagehide'));
  addEventListener(
    'click',
    (e) => {
      const el = e.target as Element;
      say(`click ${el.closest('a')?.getAttribute('href') ?? el.tagName}`);
    },
    true,
  );
  addEventListener(
    'wheel',
    (e) =>
      setTimeout(() =>
        say(`wheel ${e.deltaY} mode ${e.deltaMode}${e.defaultPrevented ? ' taken' : ''}`),
      ),
    { capture: true, passive: true },
  );
}

async function reading(page: Page, act: () => Promise<void>) {
  const notes: string[] = [];
  await page.exposeFunction('__note', (line: string) => void notes.push(line));
  await page.addInitScript(watch);
  await act().catch((e) => notes.push(`the test's own step failed: ${String(e).slice(0, 160)}`));
  return notes.join('; ');
}

test.describe('what the stage does in WebKit (readings)', () => {
  test.skip(
    ({ browserName }) => browserName !== 'webkit' && !process.env.READ_EVERYWHERE,
    'a reading of CI’s WebKit',
  );
  test.setTimeout(90_000);

  test('a push of the wheel', async ({ page, browserName }) => {
    const told = await reading(page, async () => {
      await openHome(page);
      await page.waitForTimeout(1000);
      await page.mouse.move(400, 300);
      for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 60);
      await page.waitForTimeout(6000);
    });
    console.log(`[stage-reading] ${browserName}, a push of the wheel: ${told}`);
  });

  for (const [id, href] of SCENES.slice(1, 3))
    test(`the ${id} scene's link`, async ({ page, browserName }) => {
      const told = await reading(page, async () => {
        await page.goto(`/#${id}`);
        await page.locator(`#stage-${id}:not([inert])`).waitFor({ state: 'attached' });
        await pressStill(page.locator(`#stage-${id} a[data-stage-link]`));
        await page
          .waitForURL((url) => url.pathname === href, { timeout: 30_000, waitUntil: 'commit' })
          .catch(() => {});
        await page.waitForTimeout(2000);
      });
      console.log(`[stage-reading] ${browserName}, the ${id} scene's link: ${told}`);
    });

  test('the menu’s School window', async ({ page, browserName }) => {
    const [, href] = SCENES[2];
    const told = await reading(page, async () => {
      await page.goto('/#odd');
      await openMenu(page);
      await worldName(page, href).click();
      await page
        .waitForURL((url) => url.pathname === href, { timeout: 30_000, waitUntil: 'commit' })
        .catch(() => {});
      await page.waitForTimeout(2000);
    });
    console.log(`[stage-reading] ${browserName}, the menu's School window: ${told}`);
  });
});
