import { test, expect } from '../base';

const SCHOOL = '/school-of-odd/';
const COMPANIES = '/school-of-odd/companies/';
const APPLY = '/school-of-odd/apply/';
const WELCOME = '/school-of-odd/welcome/';

test('School of ODD is reachable through all shared navigation surfaces', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator(`.nav-links a[href="${SCHOOL}"]`)).toHaveCount(1);
  await expect(page.locator(`#menuOverlay a[href="${SCHOOL}"]`)).toHaveCount(1);
  await expect(page.locator(`.foot-nav a[href="${SCHOOL}"]`)).toHaveCount(1);
  // All three derive from global.json, so the public welcome page is not
  // accidentally advertised to non-participants.
  await expect(page.locator(`.nav-links a[href="${WELCOME}"]`)).toHaveCount(0);
  await expect(page.locator(`#menuOverlay a[href="${WELCOME}"]`)).toHaveCount(0);
  await expect(page.locator(`.foot-nav a[href="${WELCOME}"]`)).toHaveCount(0);
});

test('public School of ODD pages are indexable while the application and welcome are not', async ({
  request,
}) => {
  for (const route of [SCHOOL, APPLY, WELCOME]) {
    const response = await request.get(route);
    expect(response.ok(), route).toBe(true);
    const html = await response.text();
    const robots = /<meta\b[^>]*name=["']robots["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1];
    if (route === SCHOOL) {
      expect(robots ?? '', route).not.toContain('noindex');
    } else {
      expect(robots, route).toContain('noindex');
    }
    expect(html, `${route} canonical`).toContain(`https://allthingsodd.co${route}`);
  }
});

test('only public School of ODD discovery pages appear in the generated sitemap', async ({
  request,
}) => {
  const response = await request.get('/sitemap-0.xml');
  expect(response.ok()).toBe(true);
  const xml = await response.text();
  const loc = (path: string) => `<loc>https://allthingsodd.co${path}</loc>`;
  expect(xml).toContain(loc(SCHOOL));
  expect(xml).not.toContain(loc(COMPANIES));
  expect(xml).not.toContain(loc(APPLY));
  expect(xml).not.toContain(loc(WELCOME));
});

test('retired company URL redirects to the School landing and is not advertised', async ({
  page,
  request,
}) => {
  const response = await request.get(COMPANIES);
  expect(response.ok()).toBe(true);
  const html = await response.text();
  expect(html).toContain(
    '<link rel="canonical" href="https://allthingsodd.co/school-of-odd/"',
  );
  await page.goto(COMPANIES);
  await expect(page).toHaveURL(/\/school-of-odd\/$/);
  await expect(page.locator(`a[href="${COMPANIES}"]`)).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator(`a[href="${COMPANIES}"]`)).toHaveCount(0);
});
