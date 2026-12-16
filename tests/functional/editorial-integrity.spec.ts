import { test, expect } from '@playwright/test';
import { page as content } from '../content';

const home = content('index');
const oddference = content('oddference');
const speakers = content('oddference-speakers').lineup.speakers;
// The text a speaker card shows on its back: the public bio, else the hub bio.
const bio = (s: any) => s.publicBio ?? s.body;
const questions = oddference.faq.map((item: any) => item.question);

// Guards the specific editorial facts that drifted between merged branches
// and shipped to production anyway, because nothing compared the rendered
// page to the copy that was approved for it.
//
// Every assertion here corresponds to a real defect found live on
// main @ 3a656fe during the 2026-09-03 final integration pass — none of them
// is a hypothetical. See docs/FINAL_IMPLEMENTATION_MATRIX_2026-09-03.md.

test('home tells the story in the order the copy master specifies', async ({ page }) => {
  await page.goto('/');

  // Source order, not merely "the section exists somewhere" — the two are
  // exactly what a visual snapshot cannot tell apart once a section moves.
  const order = await page.evaluate(
    (copy) => {
      const html = document.documentElement.innerHTML;
      return {
        whyOdd: html.indexOf(copy.whyOdd),
        whatWeDo: html.indexOf('What we do'),
        proof: html.indexOf('home-proof'),
        audience: html.indexOf('Who ODD is for'),
        featuredIn: html.indexOf('Featured in'),
        workWithOdd: html.indexOf('wwo-band'),
        video: html.indexOf('video-and-pictures'),
        participate: html.indexOf(copy.participate),
      };
    },
    { whyOdd: home.whatOddIs.eyebrow, participate: home.participateTitle },
  );

  for (const [name, index] of Object.entries(order)) {
    expect(index, `home section "${name}" is missing`).toBeGreaterThan(-1);
  }

  // 2026-11-18: the audience/product pathways now come before "Why ODD".
  // The hero already states the purpose; visitors should first learn whom
  // ODD serves and what it does, then encounter the deeper mission.
  // Keep the Work with ODD band immediately below the programme cards.
  //
  // "What's happening" was removed on 2026-09-04 (see
  // identity-integrity.spec.ts), and must not drift back in.
  expect(order.audience).toBeLessThan(order.whatWeDo);
  expect(order.whatWeDo).toBeLessThan(order.workWithOdd);
  expect(order.workWithOdd).toBeLessThan(order.whyOdd);
  // The mission is followed by evidence, then by logos.
  expect(order.whyOdd).toBeLessThan(order.proof);
  expect(order.proof).toBeLessThan(order.featuredIn);
  // The video is the break between the argument and the ask. Asserted so a
  // later pass can't quietly move the page's only moving image above the
  // proof, where it would interrupt the case rather than close it.
  expect(order.featuredIn).toBeLessThan(order.video);
  expect(order.video).toBeLessThan(order.participate);
});

test('every audience split on home puts creatives before business', async ({ page }) => {
  await page.goto('/');

  // A sitewide editorial rule from the 2026-09-11 reorg, and the kind that
  // silently regresses: both of these sections take their order from content
  // (Converge's `creativeFirst`, index.json's `participate` array), so a
  // reordered JSON array is all it would take.
  // The participate band's headings come from content; each side is found by
  // where its cards point, so rewording "For creatives" cannot break the test.
  const sideOf = (href: string) =>
    home.participate.find((item: any) => item.href.startsWith(href)).audience;
  const splits = await page.evaluate(() => {
    const first = document.querySelector('.converge-col--creative');
    const second = document.querySelector('.converge-col--business');
    return {
      convergeCreativeFirst: !!(
        first &&
        second &&
        first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
      ),
      participateHeads: [...document.querySelectorAll('.participate-group-head')].map((h) =>
        h.textContent?.trim(),
      ),
    };
  });

  expect(splits.convergeCreativeFirst, 'the audience section puts business before creatives').toBe(
    true,
  );
  expect(
    splits.participateHeads,
    'the participate band must put creatives before business',
  ).toEqual([sideOf('/oddfest/'), sideOf('/oddference/')]);
});

test('ODDfest tells its story in the order Ronny asked for', async ({ page }) => {
  await page.goto('/oddfest');

  // Aki's 2026-10-13 order: hero, what it is + how it works (one compact
  // block), how to join, Highlights (the 2026 look-back moved in here from
  // the top), FAQ. It replaced the 2026-09-11 rebuild order, which opened
  // with the look-back. Source order, not "the section exists" — the two
  // are exactly what a screenshot cannot tell apart once a section moves.
  // See oddfest.astro's own comments for why each one sits where it does.
  const order = await page.evaluate(() => {
    const html = document.documentElement.innerHTML;
    return {
      hero: html.indexOf('oddfest-hero'),
      howItWorks: html.indexOf('oddf-layer'),
      join: html.indexOf('id="join"'),
      lookBack: html.indexOf('oddf-lookback'),
      faq: html.indexOf('Practical / FAQ'),
    };
  });

  for (const [name, index] of Object.entries(order)) {
    expect(index, `ODDfest section "${name}" is missing`).toBeGreaterThan(-1);
  }

  expect(order.hero).toBeLessThan(order.howItWorks);
  expect(order.howItWorks).toBeLessThan(order.join);
  expect(order.join).toBeLessThan(order.lookBack);
  expect(order.lookBack).toBeLessThan(order.faq);
});

test('ODDfest no longer promises an unbuilt shared platform', async ({ request }) => {
  // The "shared platform" block described 2027 programme/discovery features
  // that were neither built nor confirmed, and was deleted on 2026-09-11.
  // This asserts it stays deleted rather than drifting back in as copy — the
  // same rule that keeps `examples` and `programme` empty until they are real.
  const body = await (await request.get('/oddfest')).text();
  expect(body, '/oddfest advertises a platform that does not exist yet').not.toContain(
    'The shared platform',
  );
});

test('the participation band uses the approved final wording', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: home.participateTitle })).toBeVisible();
});

test('no page still carries the superseded participation wording', async ({ page, request }) => {
  for (const route of ['/', '/about', '/oddspace', '/oddfest']) {
    const body = await (await request.get(route)).text();
    expect(body, `${route} still contains the pre-rewrite line`).not.toContain(
      'The way in is by participation',
    );
  }
  await page.goto('/');
});

test('ODDspace does not answer an accessibility question with reassurance', async ({ request }) => {
  const main = await (await request.get('/oddspace')).text();
  // Raw HTML: a straight apostrophe renders as &#39;.
  expect(main).not.toMatch(/we(?:'|&#39;)ll make sure it works/);
  expect(main).not.toContain('we’ll make sure it works');

  // The practical accessibility answer now lives on the pages where a visitor
  // actually needs it: membership and venue booking.
  for (const route of ['/oddspace/membership', '/oddspace/venue']) {
    const body = await (await request.get(route)).text();
    // copy-pin: the honest accessibility answer, not reassurance
    expect(body).toMatch(/We are still verifying the building(?:'|&#39;)s accessibility details/);
  }
});

// "The contact form names the site it actually belongs to" used to live here,
// asserting a hidden #cf-subject field. The subject is now built server-side by
// the Growth OS Worker (../odd-growth-os's worker/src/index.ts), because the
// recipient is chosen there too — so the assertion moved with the behaviour, to
// that repo's worker/src/index.test.ts ("… — allthingsodd.co contact form").
// What this site still owns is sending the right topic, covered by
// contact-routing.spec.ts. The rule it protects is unchanged: the old oddfest.co
// site still has its own forms, and the two must be tellable apart in the inbox.

test('nothing user-facing still advertises the retired production domain', async ({ request }) => {
  // hello@oddfest.co / ronny@oddfest.co are canonical email infrastructure
  // and stay (a separate, unapproved migration); the *site* naming itself
  // oddfest.co after the cutover is what was stale.
  for (const route of ['/', '/about', '/oddspace', '/contact']) {
    const body = await (await request.get(route)).text();
    const nonEmail = body.replace(/[\w.-]+@oddfest\.co/g, '');
    expect(nonEmail, `${route} still refers to oddfest.co outside an email address`).not.toContain(
      'oddfest.co',
    );
  }
});

test('ODDference shows its approved eight-question FAQ after tickets and partnerships', async ({
  page,
}) => {
  await page.goto('/oddference');

  const faq = page.locator('#faq');
  await expect(faq.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible();
  await expect(faq.locator('details')).toHaveCount(8);

  await expect(faq.locator('summary')).toHaveText(questions);

  const positions = await page.evaluate(() => ({
    tickets: document.getElementById('tickets')?.getBoundingClientRect().top,
    faq: document.getElementById('faq')?.getBoundingClientRect().top,
  }));
  expect(positions.faq).toBeGreaterThan(positions.tickets ?? Infinity);

  const firstItem = faq.locator('details').first();
  await expect(firstItem).not.toHaveAttribute('open', '');
  await firstItem.locator('summary').click();
  await expect(firstItem).toHaveAttribute('open', '');
  await expect(firstItem).toContainText(oddference.faq[0].answer);
});

test('ODDference shows the 2026 speaker banner after its three themes and omits the former session list', async ({
  page,
}) => {
  await page.goto('/oddference');
  await expect(page.locator('.oddc-past-sub')).toHaveCount(1);
  await expect(page.locator('.oddc-sessions-sub')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'What was on stage.' })).toHaveCount(0);
  const order = await page.evaluate(() => {
    const themes = document.querySelector('.oddc-reasons');
    const past = document.querySelector('.oddc-past-sub');
    const tickets = document.querySelector('#tickets');
    if (!themes || !past || !tickets) return null;
    return {
      themesBeforePast: !!(themes.compareDocumentPosition(past) & Node.DOCUMENT_POSITION_FOLLOWING),
      pastBeforeTickets: !!(
        past.compareDocumentPosition(tickets) & Node.DOCUMENT_POSITION_FOLLOWING
      ),
    };
  });
  expect(order).toEqual({ themesBeforePast: true, pastBeforeTickets: true });
});

test('ODDference speaker bios render without mirrored flips on narrow mobile screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/oddference');
  const ada = speakers.find((s: any) => s.link.href.includes('adahparris.com'));
  const card = page
    .locator('.spk-card')
    .filter({ has: page.locator('.spk-name', { hasText: ada.title }) });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.spk-front .spk-name')).toBeVisible();
  await expect(card.locator('.spk-front .spk-hook')).toHaveCount(0);
  await expect(card.locator('.spk-back .spk-hook')).not.toBeVisible();
  await card.locator('.spk-open').click();
  await expect(card.locator('.spk-back .spk-hook')).toBeVisible();
  await expect(card.locator('.spk-bio')).toBeVisible();
  await expect(card.getByRole('link', { name: /adahparris\.com/ })).toBeVisible();
  const geometry = await card.evaluate((element) => {
    const front = element.querySelector<HTMLElement>('.spk-front')!;
    const back = element.querySelector<HTMLElement>('.spk-back')!;
    const flip = element.querySelector<HTMLElement>('.spk-flip')!;
    return {
      frontBottom: front.getBoundingClientRect().bottom,
      bioTop: back.getBoundingClientRect().top,
      flipTransform: getComputedStyle(flip).transform,
      backTransform: getComputedStyle(back).transform,
      fullHeight: element.getBoundingClientRect().height,
      frontHeight: front.getBoundingClientRect().height,
    };
  });
  expect(geometry.flipTransform).toBe('none');
  expect(geometry.backTransform).toBe('none');
  expect(geometry.fullHeight).toBeGreaterThan(0);
  await card.locator('.spk-close').click();
  await expect(card.locator('.spk-front .spk-name')).toBeVisible();
  await expect(card.locator('.spk-back .spk-hook')).not.toBeVisible();
});

test('ODDference speakers have public relevance hooks and mobile-readable biographies', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/oddference');
  const hooks = page.locator('.spk-card .spk-hook');
  await expect(hooks).toHaveCount(speakers.length);
  await expect(hooks.first()).toHaveText(speakers[0].publicHook);
  await expect(hooks.nth(1)).toHaveText(speakers[1].publicHook);
  await expect(page.locator('.spk-card .spk-bio')).toHaveCount(speakers.length);
  await expect(page.locator('.spk-card .spk-bio').first()).toContainText(bio(speakers[0]));
  await expect(page.locator('.spk-card .spk-bio').last()).toContainText(bio(speakers[speakers.length - 1]));

  const first = page.locator('.spk-card').first();
  await expect(first.locator('.spk-front .spk-hook')).toHaveCount(0);
  await expect(first.locator('.spk-back .spk-hook')).not.toBeVisible();
  await first.locator('.spk-open').click();
  await expect(first.locator('.spk-back .spk-hook')).toBeVisible();
  expect(
    await first.locator('.spk-back').evaluate((element) => getComputedStyle(element).transform),
  ).toBe('none');
});

test('ODDference rolls historical organisation logos directly under the past speakers in the opposite direction', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/oddference');
  const banner = page.locator('.oddc-past-sub');
  const logos = banner.locator('.oddc-past + .oddc-past-logos');
  await expect(logos).toHaveCount(1);
  await expect(banner.getByRole('heading', { level: 2 })).toHaveCount(1);
  await expect(logos.getByRole('heading')).toHaveCount(0);
  const items = oddference.speakerOrganisations.items;
  const originals = logos.locator('.oddc-past-logo-list:not([aria-hidden]) img');
  await expect(originals).toHaveCount(items.length);
  for (const [index, item] of items.entries()) {
    await expect(originals.nth(index)).toHaveAttribute('alt', item.name);
  }
  const copies = logos.locator('.oddc-past-logo-list[aria-hidden="true"] img');
  await expect(copies).toHaveCount(items.length);
  await expect(logos.locator('.oddc-past-logo-track')).toHaveCSS('animation-name', 'marquee-right');
  await expect(logos.locator('.oddc-past-logo-track')).toHaveCSS('animation-direction', 'normal');
  await expect(banner.locator('.oddc-past-track')).toHaveCSS('animation-direction', 'reverse');
  const equalLoop = await logos.locator('.oddc-past-logo-list').evaluateAll((lists) => {
    return Math.abs(lists[0].getBoundingClientRect().width - lists[1].getBoundingClientRect().width) < 1;
  });
  expect(equalLoop).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(logos.locator('.oddc-past-logo-track')).toHaveCSS('animation-name', 'none');
  await expect(logos.locator('.oddc-past-logo-list[aria-hidden="true"]')).toBeHidden();
  await expect(logos).toHaveCSS('overflow-x', 'auto');
});

test('ODDference archive photos are monochrome and outdated ticket copy is removed', async ({
  page,
}) => {
  await page.goto('/oddference');
  const past = page.locator('.oddc-past-card img').first();
  await expect(past).toBeVisible();
  expect(await past.evaluate((img) => getComputedStyle(img).filter)).toContain('grayscale(1)');
  const current = page.locator('.spk-front.has-photo img').first();
  expect(await current.evaluate((img) => getComputedStyle(img).filter)).not.toContain(
    'grayscale(1)',
  );
  await expect(page.getByRole('heading', { name: oddference.concept.headline })).toBeVisible();
  await expect(page.getByRole('heading', { name: oddference.ticketsHeading })).toBeVisible();
  await expect(page.locator('#faq summary')).toContainText(questions);
});

test('ODDference public speaker positioning follows the submitted speaker bios', async ({
  page,
}) => {
  await page.goto('/oddference');
  const cards = page.locator('.spk-card');
  await expect(cards).toHaveCount(speakers.length);
  expect(speakers).toHaveLength(8);
  for (const i of speakers.map((_: any, index: number) => index)) {
    await expect(cards.nth(i).locator('.spk-hook')).toHaveText(speakers[i].publicHook);
    await expect(cards.nth(i).locator('.spk-bio')).toContainText(bio(speakers[i]));
  }
});

test('ODDference speaker website links open their destinations on desktop and mobile', async ({ page, context }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/oddference');
  // Exercise the real consent choice so the banner does not intercept the
  // link on a small viewport. Do not remove the overlay or force the click.
  await page.locator('#consentReject').click();
  await expect(page.locator('#consentBanner')).not.toBeVisible();
  const cards = page.locator('.spk-card');
  for (let i = 0; i < speakers.length; i++) {
    const card = cards.nth(i);
    const destination = new URL(speakers[i].link.href).href;
    // Intercept the external request, not the click. A real user click must
    // open a new tab at the configured destination without relying on third-party uptime.
    await context.route(destination, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Speaker website</title>' }));
    const link = card.locator('.spk-link');
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    // The full biography can exceed the viewport. Keep the reverse open
    // while scrolling the native link into view, as keyboard focus does.
    await card.focus();
    await link.scrollIntoViewIfNeeded();
    await link.hover();
    await expect
      .poll(async () => {
        return link.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return hit === element || element.contains(hit);
        });
      }, { message: `${speakers[i].title}: visible speaker link receives pointer events` })
      .toBe(true);
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      link.click(),
    ]);
    await popup.waitForURL(destination);
    await popup.close();
    await context.unroute(destination);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/oddference');
  const first = cards.first();
  const destination = new URL(speakers[0].link.href).href;
  await context.route(destination, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Speaker website</title>' }));
  await first.locator('.spk-open').click();
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    first.locator('.spk-link').click(),
  ]);
  await popup.waitForURL(destination);
  await popup.close();
  await context.unroute(destination);
});

test('ODDference speaker names keep every word intact inside the portrait', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 641, 834, 1199, 1200, 1366, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/oddference');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const names = page.locator('.spk-name');
    await expect(names).toHaveCount(speakers.length);
    for (let index = 0; index < speakers.length; index++) {
      const name = names.nth(index);
      await expect(name).toHaveText(speakers[index].title);
      const issues = await name.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return Array.from(element.querySelectorAll('span'))
          .filter((word) => {
            const rect = word.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(word);
            const lines = Array.from(range.getClientRects());
            return (
              lines.length !== 1 ||
              rect.left < bounds.left - 1 ||
              rect.right > bounds.right + 1 ||
              lines.some((line) => line.right > bounds.right + 1 || line.left < bounds.left - 1)
            );
          })
          .map((word) => word.textContent);
      });
      expect(issues, `${speakers[index].title} at ${width}px`).toEqual([]);
    }
  }
});

test('ODDference speaker biographies and links fit inside the actual card at every width', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 834, 1200, 1366, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/oddference');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const cards = page.locator('.spk-card');
    await expect(cards).toHaveCount(speakers.length);
    // Compare the rendered face AND each text line to the outer clipping
    // boundary. A scrollHeight check alone misses a wider inner grid track.
    const problems = await cards.evaluateAll((elements) => {
      const issues: string[] = [];
      const tolerance = 2;
      for (const card of elements) {
        const element = card as HTMLElement;
        const back = element.querySelector<HTMLElement>('.spk-back')!;
        const open = element.querySelector<HTMLButtonElement>('.spk-open')!;
        const close = element.querySelector<HTMLButtonElement>('.spk-close')!;
        const name = element.querySelector('.spk-name')?.textContent?.trim() ?? 'Speaker';
        const stacked = getComputedStyle(open).display !== 'none';
        if (stacked) open.click();
        else element.focus({ preventScroll: true });

        const outer = element.getBoundingClientRect();
        const face = back.getBoundingClientRect();
        const style = getComputedStyle(back);
        const left = face.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
        const right = face.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
        const top = face.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth);
        const bottom = face.bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth);
        if (
          Math.abs(face.left - outer.left) > tolerance ||
          Math.abs(face.right - outer.right) > tolerance ||
          face.bottom > outer.bottom + tolerance ||
          face.top < outer.top - tolerance ||
          back.scrollWidth - back.clientWidth > tolerance ||
          back.scrollHeight - back.clientHeight > tolerance
        ) {
          issues.push(`${name}: face or content overflows card`);
        }
        for (const part of back.querySelectorAll('.spk-back-name, .spk-hook, .spk-bio, .spk-link')) {
          const range = document.createRange();
          range.selectNodeContents(part);
          const lines = Array.from(range.getClientRects());
          if (
            lines.length === 0 ||
            lines.some(
              (line) =>
                line.left < left - tolerance ||
                line.right > right + tolerance ||
                line.top < top - tolerance ||
                line.bottom > bottom + tolerance,
            )
          ) {
            issues.push(`${name}: ${part.className} crosses the padded card boundary`);
          }
        }
        if (stacked) close.click();
        else element.blur();
      }
      return issues;
    });
    expect(problems, `Speaker cards at ${width}px`).toEqual([]);
  }
});

test('ODDference portrait framing is independent of the height of long biographies', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 834, 1200, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/oddference');
    const photos = page.locator('.spk-photo');
    await expect(photos).toHaveCount(speakers.length);
    const issues = await photos.evaluateAll((elements) => {
      const problems: string[] = [];
      for (const photo of elements) {
        const card = photo.closest('.spk-card')!;
        const front = photo.closest('.spk-front')!;
        const img = photo.querySelector('img')!;
        const bounds = photo.getBoundingClientRect();
        const face = front.getBoundingClientRect();
        const name = card.querySelector('.spk-name')?.textContent?.trim() ?? 'Speaker';
        if (
          Math.abs(bounds.width - face.width) > 2 ||
          Math.abs(bounds.top - face.top) > 2 ||
          Math.abs(bounds.height - Math.min(face.height, face.width * 1.5)) > 2 ||
          getComputedStyle(img).objectFit !== 'cover' ||
          getComputedStyle(photo).overflow !== 'hidden'
        ) {
          problems.push(name);
        }
      }
      return problems;
    });
    expect(issues, `Portrait framing at ${width}px`).toEqual([]);
  }
});

test('ODDference keeps speaker questions on the reverse and places the aftermovie after tickets', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/oddference');
  const cards = page.locator('.spk-card');
  await expect(cards).toHaveCount(speakers.length);
  await expect(cards.locator('.spk-front .spk-hook')).toHaveCount(0);
  await expect(cards.locator('.spk-back .spk-hook')).toHaveCount(speakers.length);
  await expect(cards.first().locator('.spk-front .spk-name')).toBeVisible();
  const order = await page.evaluate(() => {
    const tickets = document.querySelector('#tickets');
    const film = document.querySelector('.aftermovie-feature');
    const faq = document.querySelector('#faq');
    if (!tickets || !film || !faq) return null;
    return {
      aftermovieAfterTickets: !!(
        tickets.compareDocumentPosition(film) & Node.DOCUMENT_POSITION_FOLLOWING
      ),
      aftermovieBeforeFaq: !!(film.compareDocumentPosition(faq) & Node.DOCUMENT_POSITION_FOLLOWING),
    };
  });
  expect(order).toEqual({ aftermovieAfterTickets: true, aftermovieBeforeFaq: true });
});

test('Work with ODD uses a collaborative invitation in its contact section', async ({ page }) => {
  await page.goto('/work-with-odd');
  await expect(
    page.getByRole('heading', { name: content('work-with-odd').contact.title }),
  ).toBeVisible();
  await expect(page.getByText('What are you trying to make happen?', { exact: true })).toHaveCount(
    0,
  );
});
