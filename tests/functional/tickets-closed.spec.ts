import { test, expect } from '@playwright/test';
import { page as content } from '../content';

// 2026-12-15: ODDference takes 2027 off and returns in spring 2028. Nothing is on
// sale, so the ticket pages are closed and out of the sitemap.

test('/tickets is closed and /tickets/checkout cannot start a payment', async ({
  page,
  request,
}) => {
  await page.goto('/tickets');
  await expect(page.locator('a[href="/oddference/"]').first()).toBeVisible();
  await expect(page.locator('main form, [data-action="increase"]')).toHaveCount(0);

  const html = await (await request.get('/tickets/checkout/')).text();
  expect(html).toContain('http-equiv="refresh"');
  expect(html).not.toContain('stripe');
  expect(html).not.toContain('<form');
});

test('the closed ticket pages and the retired speakers page stay out of the sitemap', async ({
  request,
}) => {
  const xml = await (await request.get('/sitemap-0.xml')).text();
  for (const path of [
    '/tickets/',
    '/tickets/checkout/',
    '/tickets/confirmation/',
    '/tickets/terms/',
    '/oddference/speakers/',
  ]) {
    expect(xml, path).not.toContain(`allthingsodd.co${path}<`);
  }
});

test('the ticket terms say what happens to tickets already bought', async ({ page }) => {
  await page.goto('/tickets/terms');
  await expect(page.locator('main')).toContainText(content('ticket-terms').intro.split('. ')[0]);
});
