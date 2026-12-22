import { test, expect } from '../base';
import { suppressInterruptions } from '../mobile/helpers';
import { page as content } from '../content';

test('programme overview reveals three weekly assignments per phase', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suppressInterruptions(page);
  await page.goto('/school-of-odd/');
  const phases = page.locator('#programme details.sod-module');
  await expect(phases).toHaveCount(4);
  await expect(page.locator('.sod-module-weeks:visible')).toHaveCount(0);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const phase of await phases.all()) {
      const summary = phase.locator('summary');
      await summary.click();
      await expect(phase).toHaveAttribute('open', '');
      await expect(phase.locator('article:visible')).toHaveCount(3);
      await summary.click();
      await expect(phase.locator('article:visible')).toHaveCount(0);
    }
    await expect(page.locator('.sod-invite a')).toHaveAttribute('href', '/school-of-odd/apply/');
  }
});

test('the official ODD mark is part of the hero and header lockup in still mode', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suppressInterruptions(page);
  await page.goto('/school-of-odd/');
  const hero = page.locator('.sod-title');
  const header = page.locator('.sod-mark');
  const path = hero.locator('svg path');
  await expect(hero).toBeVisible();
  await expect(path).toHaveCount(1);
  await expect(header.locator('svg path')).toHaveAttribute('d', (await path.getAttribute('d'))!);
  await expect(header).toHaveAttribute('aria-label', (await hero.getAttribute('aria-label'))!);
});

test('application deadline is displayed as closed at midnight Helsinki time while existing applicants can still return', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2027-01-31T22:00:00.000Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suppressInterruptions(page);
  await page.goto('/school-of-odd/');
  const hud = content('school-of-odd').hud;
  await expect(page.locator('[data-sod-deadline-label]')).toHaveText(hud.closed);
  await expect(page.locator('[data-sod-deadline-cta]')).toHaveText(hud.closed);
  await expect(page.locator('[data-sod-left]')).toBeHidden();
  const links = page.locator('[data-apply-from]');
  await expect(links).toHaveCount(4);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('href', '/school-of-odd/apply/');
    await expect(link).toHaveAttribute('aria-label', hud.closedLinkLabel);
  }
});

test('the rights-safe hero ships without archive footage or posters', async ({ page, request }) => {
  test.skip(
    Boolean(content('school-of-odd').film),
    'The release has an explicitly configured film.',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suppressInterruptions(page);
  await page.goto('/school-of-odd/');
  await expect(page.locator('.sod-title')).toBeVisible();
  await expect(page.locator('.sod-hero video, .sod-hero [data-video-poster]')).toHaveCount(0);
  for (const asset of [
    'intro.mp4',
    'intro-poster.jpg',
    'intro-v2.mp4',
    'intro-v2-mobile.mp4',
    'intro-v2-poster.jpg',
  ]) {
    expect((await request.get(`/school-of-odd/${asset}`)).ok(), asset).toBe(false);
  }
});
