import { test, expect } from '../base';
import { pastTheHero } from '../home';

/*
  How long the homepage's hero takes, measured in the page itself
  (concept/scroll-home, 2026-12-24).

  On CI's WebKit the mark took more than half a minute to come together in the
  tests that intercept requests and leave the cookie question unanswered, and
  nothing could say why: the only Firefox and WebKit this branch is tested in
  are CI's. So each test here asserts what a visitor would notice (the mark is
  whole within ten seconds and leaves when it is sent on) and prints the rest
  to the log as one line: what draws WebGL in that browser, whether the stage
  kept its WebGL drawing or gave the pictures back to the page's own layers
  (scroll-stage.ts), and the frames drawn in each second.
*/
declare global {
  interface Window {
    __hero?: { at: Record<string, number>; frames: number[] };
  }
}

const measure = () => {
  const hero = (window.__hero = { at: {} as Record<string, number>, frames: [] as number[] });
  const start = () => {
    const root = document.documentElement;
    const note = () => {
      const now = Math.round(performance.now());
      for (const name of ['stage-js', 'cover-drawn', 'stage-gl', 'cover-seen']) {
        const on = root.classList.contains(name);
        if (on) hero.at[name] ??= now;
        else if (name in hero.at) hero.at[`${name} off`] ??= now;
      }
      if ('cover-drawn' in hero.at && !root.classList.contains('stage-covered'))
        hero.at.left ??= now;
    };
    new MutationObserver(note).observe(root, { attributes: true, attributeFilter: ['class'] });
    const frame = (now: number) => {
      const second = Math.floor(now / 1000);
      hero.frames[second] = (hero.frames[second] ?? 0) + 1;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  if (document.documentElement) return start();
  new MutationObserver((_, self) => {
    if (!document.documentElement) return;
    self.disconnect();
    start();
  }).observe(document, { childList: true });
};

const report = () => {
  const strict = !!document
    .createElement('canvas')
    .getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  const gl = document.createElement('canvas').getContext('webgl2');
  const names = gl?.getExtension('WEBGL_debug_renderer_info');
  return {
    ...window.__hero,
    frames: [...(window.__hero?.frames ?? [])].map((n) => n ?? 0).join(' '),
    webgl: gl ? String(gl.getParameter(gl.RENDERER)) : 'none',
    drawnBy: gl && names ? String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) : 'not told',
    strict,
    films: [...document.querySelectorAll('video')]
      .map((v) => `${v.readyState}${v.paused ? 'p' : ''}`)
      .join(' '),
  };
};

for (const intercepted of [false, true])
  for (const asked of [false, true]) {
    const how = [
      intercepted ? 'requests intercepted' : 'requests left alone',
      asked ? 'the cookie question waiting' : 'the cookie question answered',
    ].join(', ');
    test(`the hero's mark is whole within ten seconds and leaves when sent on (${how})`, async ({
      page,
      context,
      browserName,
    }) => {
      test.setTimeout(90_000);
      if (intercepted)
        await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
      await context.addInitScript((answered) => {
        localStorage.setItem('oddNewsletterPopupSeen', '1');
        if (answered) localStorage.setItem('odd_analytics_consent_v1', 'denied');
      }, !asked);
      await page.addInitScript(measure);
      await page.goto('/');
      await expect(page.locator('html'))
        .toHaveClass(/cover-seen/, { timeout: 25_000 })
        .catch(() => {});
      const left = await pastTheHero(page).then(
        () => true,
        () => false,
      );
      const measured = await page.evaluate(report);
      console.log(`[hero-timing] ${browserName}, ${how}: ${JSON.stringify(measured)}`);
      expect(measured.at?.['cover-seen'], JSON.stringify(measured)).toBeLessThan(10_000);
      expect(left, JSON.stringify(measured)).toBe(true);
    });
  }
