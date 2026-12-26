import { expect, test } from '@playwright/test';

// ?meter: what a real phone is measured with (src/scripts/phone-meter.ts).
test('the meter goes along through the visit and finds a stop', async ({ page }) => {
  await page.goto('/?meter#oddfest');
  const meter = page.getByRole('button', { name: /^Meter/ });
  await expect(meter).toBeVisible();
  // Out of the address, or the way back here would be a whole new page.
  await expect(page).not.toHaveURL(/meter/);
  await page.goto('/oddfest/');
  await expect(meter).toBeVisible();
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const from = performance.now();
    while (performance.now() - from < 400);
  });
  // The frame after the stop is the one that tells of it.
  await page.waitForTimeout(500);
  await expect(meter).toHaveText(/^Meter [1-9]/);
  // Not a pointer's click: on a loaded machine WebKit never called it still.
  await meter.dispatchEvent('click');
  await expect(page.getByRole('complementary', { name: 'Meter' })).toContainText(
    /[3-9]\d\d ms, \/oddfest\//,
  );
});

test('nobody else gets the meter', async ({ page }) => {
  await page.goto('/oddfest/');
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: /^Meter/ })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('odd-meter'))).toBeNull();
});
