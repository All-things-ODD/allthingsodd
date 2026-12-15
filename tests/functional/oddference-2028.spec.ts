import { test, expect } from '@playwright/test';
import { page as content } from '../content';

// 2026-12-15: ODDference takes 2027 off and returns in spring 2028. Nothing is on
// sale, no date or venue is promised, and the only way in is the list.
const oddference = content('oddference');

test('/oddference says it returns in spring 2028 and sells nothing', async ({ page }) => {
  await page.goto('/oddference');
  await expect(page.locator('h1')).toContainText(oddference.title);
  await expect(page.locator('#returns')).toContainText(oddference.returns.ticketHolder);
  await expect(page.locator('#returns form')).toHaveCount(1);
  await expect(page.locator('a[href^="/tickets"], .pricing-card')).toHaveCount(0);
  const title = await page.title();
  expect(title).toBe(oddference.seo.title);
  expect(title).not.toContain('2027');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    oddference.seo.description,
  );
});

test('/oddference JSON-LD is a postponed event with no offers', async ({ request }) => {
  const html = await (await request.get('/oddference/')).text();
  const blocks = [
    ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
  ].map((m) => JSON.parse(m[1]));
  const event = blocks
    .flatMap((b) => (Array.isArray(b['@graph']) ? b['@graph'] : [b]))
    .find((n: any) => String(n['@type']).includes('Event'));
  expect(event, 'an Event node').toBeTruthy();
  expect(event.eventStatus).toBe('https://schema.org/EventPostponed');
  expect(event.previousStartDate).toBeTruthy();
  expect(event.offers).toBeUndefined();
});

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
