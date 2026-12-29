import { test, expect } from '../base';
import { site } from '../content';

/*
  About's funders and press logos are one file (src/lib/logo-sprite.ts,
  2026-12-29). Moved up the page for the evidence they are, their fourteen
  files put the page over its line for requests. One file now, and what each
  logo was is still there: an image of its own, its organisation's name, its
  own picture.

  The last of these is the one a browser could get wrong without anybody
  noticing: an <img> that points at a part of an SVG ("file.svg#name") shows
  that part only if the browser honours the fragment. So the pictures
  themselves are compared, in every engine this runs in.
*/
test.beforeEach(async ({ context, page }) => {
  await context.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('the funders and the press are fetched as one file, once', async ({ page, browserName }) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.endsWith('.svg') && /\/(sprites|_astro)\//.test(path)) asked.push(path);
  });
  await page.goto('/about/');
  const rows = page.locator('.logo-strip-section');
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) await row.scrollIntoViewIfNeeded();
  const logos = page.locator('.logo-strip-section img');
  await expect
    .poll(() =>
      page
        .locator('.logo-strip-row img')
        .evaluateAll((all) => all.every((i) => (i as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
  const files = new Set(
    await logos.evaluateAll((all) => all.map((i) => new URL((i as HTMLImageElement).src).pathname)),
  );
  expect([...files], 'every logo comes from the same file').toHaveLength(1);
  expect([...files][0]).toMatch(/^\/sprites\/about-[0-9a-f]{8}\.svg$/);
  // Chromium asks once for all of them. Firefox reports a request for every
  // image, since each address ends in a different "#name" (seen in CI,
  // 2026-12-29: fourteen for the one file); whether those reach the network or
  // are answered from its cache this test cannot tell, so it holds Firefox
  // only to the one file above. The page's budget for files is measured in
  // Chromium (scripts/perf-budget.mjs).
  const sprites = asked.filter((path) => path.startsWith('/sprites/'));
  expect(new Set(sprites).size).toBe(1);
  if (browserName === 'chromium') expect(sprites, 'and it is asked for once').toHaveLength(1);
});

test('every funder is still named, and the press is still read out', async ({ page }) => {
  await page.goto('/about/');
  const funders = page.locator('.logo-strip-row img');
  const names: string[] = site.supportedBy.map((s: { name: string }) => s.name);
  expect(names.length).toBeGreaterThan(0);
  await expect(funders).toHaveCount(names.length);
  for (const name of names)
    await expect(
      page.locator('.logo-strip-row').getByRole('img', { name, exact: true }),
    ).toHaveCount(1);
  // The moving row is drawn twice for its loop and so hidden from a screen
  // reader, which gets the outlets as a sentence instead.
  const press: string[] = site.featuredIn
    .filter((p: { pressCoverage?: boolean }) => p.pressCoverage)
    .slice(0, 12)
    .map((p: { name: string }) => p.name);
  await expect(page.locator('.logo-strip-section .sr-only')).toHaveText(press.join(', '));
});

test('each logo shows its own picture, at its own proportions', async ({ page }) => {
  await page.goto('/about/');
  const funders = page.locator('.logo-strip-row img');
  await funders.first().scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      funders.evaluateAll((all) =>
        all.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth),
      ),
    )
    .toBeTruthy();
  const count = await funders.count();
  const shots: Buffer[] = [];
  for (let i = 0; i < count; i++) {
    const logo = funders.nth(i);
    // As wide for its height as the file it was read from says.
    const drawn = await logo.evaluate((img: HTMLImageElement) => {
      const r = img.getBoundingClientRect();
      return { ratio: r.width / r.height, meant: img.width / img.height };
    });
    expect(Math.abs(drawn.ratio - drawn.meant), `logo ${i}'s proportions`).toBeLessThan(0.03);
    const seen = await logo.screenshot();
    // Not an empty box: hidden, the same box looks different.
    await logo.evaluate((img) => (img.style.opacity = '0'));
    const empty = await logo.screenshot();
    await logo.evaluate((img) => (img.style.opacity = ''));
    expect(seen.equals(empty), `logo ${i} draws nothing`).toBe(false);
    shots.push(seen);
  }
  // And not the same part of the file five times over.
  const different = new Set(shots.map((s) => s.toString('base64')));
  expect(different.size, 'every funder has a picture of its own').toBe(count);
});
