import { test, expect } from '@playwright/test';
import { CATALOG_ROUTE, catalogBody } from '../catalog-fixture';
import { TICKET_DISPLAY_DESCRIPTIONS } from '../../src/scripts/tickets/config';

test('the ticket shop shows the approved Bird ticket copy', async ({ page }) => {
  await page.route(CATALOG_ROUTE, (route) =>
    route.fulfill({ contentType: 'application/json', body: catalogBody() }),
  );
  // The approved descriptions live in src/scripts/tickets/config.ts, which
  // overrides the catalogue's own.
  await page.goto('/tickets');
  const row = page.locator('[data-ticket-id="tt_regular"]');
  await expect(row.locator('.tix-row-name')).toHaveText('ODD Bird');
  await expect(row.locator('.tix-row-desc')).toHaveText(TICKET_DISPLAY_DESCRIPTIONS.regular);
  await expect(page.locator('[data-ticket-id="tt_early_bird"] .tix-row-desc')).toHaveText(
    TICKET_DISPLAY_DESCRIPTIONS['early-bird'],
  );
});
