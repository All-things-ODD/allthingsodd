import { test, expect } from '../base';
import { page as content } from '../content';
import { suppressInterruptions } from '../mobile/helpers';

test('scroll homepage has a stable document heading, scene headings and a school menu link', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suppressInterruptions(page);
  await page.goto('/#oddference');
  const copy = content('index');
  await expect(page).toHaveTitle(copy.seo.title);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText(copy.opening.headline);
  await expect(page.locator('[data-cap]:not([aria-hidden="true"]) h2[data-stage-logo]')).toHaveCount(
    6,
  );
  await page.locator('#menuToggle').click();
  await expect(page.locator('#menuOverlay a[data-world="school-of-odd"]')).toHaveAttribute(
    'href',
    '/school-of-odd/',
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('#menuToggle')).toHaveAttribute('aria-expanded', 'false');
});
