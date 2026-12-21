import { test, expect } from '../base';
import { suppressInterruptions } from '../mobile/helpers';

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
    await expect(page.locator('.sod-invite a')).toHaveAttribute(
      'href',
      '/school-of-odd/apply/',
    );
  }
});
