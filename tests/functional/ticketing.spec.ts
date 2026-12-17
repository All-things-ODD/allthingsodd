import { test, expect, type Page } from '@playwright/test';

// Ticketing, what is left of it (/tickets/confirmation, for people who already
// bought; the shop and checkout were removed 2026-12-15) — see
// ../../src/scripts/tickets/*.ts and
// ../../../odd-growth-os/ops/TICKETING_IMPLEMENTATION_PLAN.md. None of these
// tests touch the real Growth OS Worker or Stripe: every backend call is
// intercepted with page.route() and answered with a fixed, deterministic
// response, per the "don't couple tests to live prod/Stripe state" rule —
// the storefront's real API target (src/scripts/api-base.ts's API_BASE) is a
// live production URL, so without mocking, these tests would either hit real
// production data or silently start passing/failing based on whatever the
// Growth OS Worker happens to be serving that day.
const API_BASE = 'https://odd-field-guide.ronny-507.workers.dev';
const EVENT_SLUG = 'oddference-2027';

const CATALOG_OK = {
  ok: true,
  // copy-pin: mocked backend response; the event name as the real catalogue returns it, not page copy
  event: { slug: EVENT_SLUG, name: 'ODDference 2027', currency: 'EUR' },
  ticketTypes: [
    {
      id: 'tt_blind_bird',
      slug: 'blind-bird',
      name: 'Blind Bird',
      description: 'Full access, early price.',
      status: 'active',
      currency: 'EUR',
      displayPriceMinor: 30000,
      maxPerOrder: 6,
      admissionsPerUnit: 1,
      benefits: ['Full-day access', 'Lunch included'],
      availableToPurchase: 42,
    },
  ],
};

async function mockCatalog(page: Page, body: unknown = CATALOG_OK, status = 200) {
  await page.route(`${API_BASE}/api/tickets/catalog*`, (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }),
  );
}

/** Pre-seed granted consent and record every gtag event somewhere that
 *  survives a navigation.
 *
 *  Two reasons this is not just "accept the banner and read window.dataLayer":
 *  the confirmation page starts polling on load, so clicking the banner races
 *  `purchase` into a no-op; and `begin_checkout` is immediately followed by a
 *  real navigation to /tickets/checkout, which throws the dataLayer away
 *  before a test can read it. analytics.ts does `window.dataLayer ||= []`, so
 *  seeding the array here means the page reuses this one, push and all. */
const EVENT_LOG_KEY = '__odd_test_events';

async function grantConsentUpFront(page: Page) {
  await page.addInitScript((logKey) => {
    try {
      localStorage.setItem(
        'odd_consent_v3',
        JSON.stringify({
          necessary: true,
          preferences: true,
          statistics: true,
          marketing: true,
          decidedAt: new Date().toISOString(),
          v: 3,
        }),
      );
    } catch {
      /* ignore */
    }
    const queue: unknown[] = [];
    queue.push = function (...args: unknown[]) {
      const call = args[0] as IArguments | undefined;
      if (call && call[0] === 'event') {
        try {
          const prev = JSON.parse(sessionStorage.getItem(logKey) ?? '[]');
          prev.push({ name: String(call[1] ?? ''), params: { ...((call[2] ?? {}) as object) } });
          sessionStorage.setItem(logKey, JSON.stringify(prev));
        } catch {
          /* ignore */
        }
      }
      return Array.prototype.push.apply(this, args);
    };
    window.dataLayer = queue;
  }, EVENT_LOG_KEY);

  // Block the real tags. The queued commands are what these tests read, and
  // letting gtag.js or the Meta Pixel load would send test hits to the live
  // GA4 property and Meta (the stored consent includes marketing).
  await page.route(/googletagmanager\.com|connect\.facebook\.net|facebook\.com/, (route) =>
    route.abort(),
  );
}

/** Every `gtag('event', ...)` recorded so far, across navigations. */
async function trackedEvents(
  page: Page,
): Promise<Array<{ name: string; params: Record<string, unknown> }>> {
  return page.evaluate(
    (logKey) => JSON.parse(sessionStorage.getItem(logKey) ?? '[]'),
    EVENT_LOG_KEY,
  );
}

async function clearTrackedEvents(page: Page) {
  await page.evaluate((logKey) => sessionStorage.removeItem(logKey), EVENT_LOG_KEY);
}

async function mockOrderStatus(page: Page, body: unknown, status = 200) {
  await page.route(`${API_BASE}/api/tickets/order-status*`, (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }),
  );
}

// Same WebKit media-controls noise filter as tests/visual/pages.spec.ts.
const isWebkitMediaControlsNoise = (text: string) =>
  /Button failed to load, iconName = .*-placard/.test(text);

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !isWebkitMediaControlsNoise(msg.text())) errors.push(msg.text());
  });
  return errors;
}

test.describe('/tickets/confirmation', () => {
  test('missing order token shows a safe "not found" state with exactly one heading', async ({
    page,
  }) => {
    const errors = collectConsoleErrors(page);
    await page.goto('/tickets/confirmation');
    await page.waitForLoadState('load');

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText(/couldn't find that order/i);

    expect(errors, `console/page errors: ${errors.join('; ')}`).toEqual([]);
  });

  test('a paid order shows its confirmation code, no tickets, and exactly one heading', async ({
    page,
  }) => {
    const errors = collectConsoleErrors(page);
    // The confirmation page reads the catalog once, purely to turn ticket
    // type ids into readable names on GA4's purchase event. Cosmetic, and
    // wrapped in its own try/catch, but it is a real request and an
    // unmocked one reaches the live Worker and fails CORS from localhost.
    await mockCatalog(page);
    await mockOrderStatus(page, {
      ok: true,
      status: 'paid',
      eventId: EVENT_SLUG,
      confirmationCode: 'ODD-TEST1234',
      totalMinor: 60000,
      currency: 'EUR',
      tickets: [
        {
          ticketCode: 'TEST-TICKET-CODE-1',
          ticketTypeId: 'tt_blind_bird',
          attendeeAssigned: false,
        },
        {
          ticketCode: 'TEST-TICKET-CODE-2',
          ticketTypeId: 'tt_blind_bird',
          attendeeAssigned: false,
        },
      ],
    });
    await page.goto('/tickets/confirmation/?order_token=test-token-123');
    await page.waitForLoadState('load');

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText(/thank you for your purchase/i);
    await expect(page.locator('#tixfCode')).toHaveText('ODD-TEST1234');
    // copy-pin: no 2027 event ticket promised; public wording is "moves to spring 2028" (Ronny, 2026-12-15)
    await expect(page.locator('#tixfSuccess')).toContainText('ODDference moves to spring 2028');
    // The official ticket comes by email later — the codes stay off this page.
    await expect(page.locator('#tixfSuccess')).not.toContainText('TEST-TICKET-CODE-1');

    expect(errors, `console/page errors: ${errors.join('; ')}`).toEqual([]);
  });

  test('an expired order shows the failed state with exactly one heading', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await mockOrderStatus(page, {
      ok: true,
      status: 'expired',
      eventId: EVENT_SLUG,
      totalMinor: 30000,
      currency: 'EUR',
      tickets: [],
    });
    await page.goto('/tickets/confirmation/?order_token=test-token-expired');
    await page.waitForLoadState('load');

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText(/didn't go through/i);
    await expect(page.getByText(/expired before payment completed/i)).toBeVisible();

    expect(errors, `console/page errors: ${errors.join('; ')}`).toEqual([]);
  });

  test('is noindex', async ({ page }) => {
    await page.goto('/tickets/confirmation');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});

// GA4 ecommerce money path — added 2026-09-21 with the recommended-event
// remap (src/scripts/tickets/ecommerce.ts). `purchase` must be in major units
// and must not fire twice for one order.
test.describe('GA4 ecommerce events', () => {
  test('purchase reports real revenue once, and not again on reload', async ({ page }) => {
    await grantConsentUpFront(page);
    await mockCatalog(page);
    await mockOrderStatus(page, {
      ok: true,
      status: 'paid',
      eventId: EVENT_SLUG,
      orderId: 'ord_test_123',
      totalMinor: 60000,
      currency: 'EUR',
      tickets: [
        { ticketCode: 'T-1', ticketTypeId: 'tt_blind_bird', attendeeAssigned: false },
        { ticketCode: 'T-2', ticketTypeId: 'tt_blind_bird', attendeeAssigned: false },
      ],
    });

    await page.goto('/tickets/confirmation/?order_token=test-token-123');
    await expect(page.locator('h1')).toHaveText(/thank you for your purchase/i);

    await expect
      .poll(async () => (await trackedEvents(page)).filter((e) => e.name === 'purchase').length)
      .toBe(1);
    const purchase = (await trackedEvents(page)).find((e) => e.name === 'purchase')!;
    expect(purchase.params).toMatchObject({
      transaction_id: 'ord_test_123',
      currency: 'EUR',
      value: 600, // 60000 minor. Reporting 60000 here would be a 100x overstatement.
    });
    expect((purchase.params.items as Array<Record<string, unknown>>)[0]).toMatchObject({
      // The catalogue SLUG, and a price. This assertion used to pin the raw
      // ticket-type uuid, which is what the event sent until 2026-09-21 —
      // and GA4 joins item-level funnels on item_id, so `purchase` was the
      // one step in the funnel no ticket could be followed into. Both sides
      // now come from itemFor(), the same helper the other four steps use.
      item_id: 'blind-bird',
      item_name: 'Blind Bird',
      price: 300,
      quantity: 2,
    });

    // GA4 does not reliably de-duplicate on transaction_id, so a reload would
    // otherwise double the reported revenue for this order. Clear the log,
    // not the guard: the guard living through the reload is the point.
    await clearTrackedEvents(page);
    await page.reload();
    await expect(page.locator('h1')).toHaveText(/thank you for your purchase/i);
    await page.waitForTimeout(500);
    expect((await trackedEvents(page)).filter((e) => e.name === 'purchase')).toHaveLength(0);
  });
});
