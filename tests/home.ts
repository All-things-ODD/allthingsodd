import { expect, type Page } from '@playwright/test';

/*
  The homepage opens under its hero (StageCover.astro): the ODD mark at the
  centre of one line, over the stage. It stays until it is sent on by a
  scroll, a swipe, a key or its own button, and never ends by itself. While it
  is up the stage under it is inert and the cookie question waits.

  A test that is not about the hero sends it on the way a visitor in a hurry
  does, with a key. Escape, because nothing else on the page listens to it at
  that point: the menu is closed and the cookie box is not up yet. Pressed
  again until it is heard: the page's scripts may not be listening yet at the
  first one, and the mark takes a few seconds to open once they are.
*/
export async function pastTheHero(page: Page) {
  const html = page.locator('html');
  await expect(async () => {
    if (/\bstage-covered\b/.test((await html.getAttribute('class')) ?? ''))
      await page.keyboard.press('Escape');
    await expect(html).not.toHaveClass(/stage-covered/, { timeout: 6_000 });
  }).toPass({ timeout: 30_000 });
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
