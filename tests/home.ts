import { expect, type Page } from '@playwright/test';

/*
  The homepage opens under its hero (StageCover.astro): the ODD mark and one
  line, over the stage. It lets go by itself after a few seconds, and at once
  on a key, a press or a scroll. While it is up the stage under it is inert
  and the cookie question waits.

  A test that is not about the hero lets it go the way a visitor in a hurry
  does, with a key. Escape, because nothing else on the page listens to it at
  that point: the menu is closed and the cookie box is not up yet. The wait is
  long enough for the hero to end by itself, so a key pressed before the
  page's scripts were listening costs seconds, not the test.
*/
export async function pastTheHero(page: Page) {
  const html = page.locator('html');
  if (/\bstage-covered\b/.test((await html.getAttribute('class')) ?? ''))
    await page.keyboard.press('Escape');
  await expect(html).not.toHaveClass(/stage-covered/, { timeout: 15_000 });
}

/** Opens the homepage and lets its hero go. */
export async function openHome(page: Page) {
  await page.goto('/');
  await pastTheHero(page);
}

/** The homepage's scenes and the page each one is about. */
export const SCENES = [
  ['oddfest', '/oddfest/'],
  ['oddference', '/oddference/'],
  ['school-of-odd', '/school-of-odd/'],
  ['oddspace', '/oddspace/'],
  ['work-with-odd', '/work-with-odd/'],
  ['odd', '/about/'],
] as const;
