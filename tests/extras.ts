import type { Page } from '@playwright/test';

/**
 * Opens a page and waits until its small movements are there (extras.ts): they
 * are fetched once the page has loaded and settled. `extras:2` keeps them on
 * when a slow machine's frames come late, which is what turns them off.
 */
export async function withExtras(page: Page, path: string) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    localStorage.setItem('oddNewsletterPopupSeen', '1');
    localStorage.setItem('odd_analytics_consent_v1', 'denied');
  });
  await page.goto(`${path}?tune=extras:2`);
  await extrasAreIn(page);
}
export async function extrasAreIn(page: Page) {
  await page.waitForFunction(() =>
    performance.getEntriesByType('resource').some((r) => /\/extras\.[^/]*js$/.test(r.name)),
  );
  // Fetched, and run.
  await page.waitForTimeout(150);
}

/** What an element's inline transform has been, frame by frame, since `record`. */
export async function record(page: Page, selector: string) {
  await page.evaluate((s) => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    const look = () => {
      const now = document.querySelector<HTMLElement>(s)?.style.transform ?? '';
      if (now && now !== seen.at(-1)) seen.push(now);
      setTimeout(look, 8);
    };
    look();
  }, selector);
  return () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}
