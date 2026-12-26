import { test, expect } from '@playwright/test';
import { page as content } from '../content';
import { OLD_HOME } from '../home';

const home = content('index');
const oddference = content('oddference');
const questions = oddference.faq.map((item: any) => item.question);

// Guards the specific editorial facts that drifted between merged branches
// and shipped to production anyway, because nothing compared the rendered
// page to the copy that was approved for it.
//
// Every assertion here corresponds to a real defect found live on
// main @ 3a656fe during the 2026-09-03 final integration pass — none of them
// is a hypothetical. See docs/FINAL_IMPLEMENTATION_MATRIX_2026-09-03.md.

test('home tells the story in the order the copy master specifies', async ({ page }) => {
  test.fixme(true, OLD_HOME);
  await page.goto('/');

  // Source order, not merely "the section exists somewhere" — the two are
  // exactly what a visual snapshot cannot tell apart once a section moves.
  const order = await page.evaluate(
    (copy) => {
      // The body: the head has the page's styles in it, which spell every name.
    const html = document.body.innerHTML;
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
  test.fixme(true, OLD_HOME);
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
  // concept/scroll-home: "how it works" is the page's row of steps now
  // (RollSteps), found by the attribute its steps carry, which no stylesheet
  // spells this way. The order asked for is the same.
  const order = await page.evaluate(() => {
    // The body: the head has the page's styles in it, which spell every name.
    const html = document.body.innerHTML;
    return {
      hero: html.indexOf('oddfest-hero'),
      howItWorks: html.indexOf('data-roll="step"'),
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
  test.fixme(true, OLD_HOME);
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

test('ODDference shows its approved seven-question FAQ after the sign-up', async ({ page }) => {
  await page.goto('/oddference');

  const faq = page.locator('#faq');
  await expect(faq.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible();
  await expect(faq.locator('details')).toHaveCount(7);

  await expect(faq.locator('summary')).toHaveText(questions);

  const positions = await page.evaluate(() => ({
    interest: document.getElementById('interest')?.getBoundingClientRect().top,
    faq: document.getElementById('faq')?.getBoundingClientRect().top,
  }));
  expect(positions.faq).toBeGreaterThan(positions.interest ?? Infinity);

  const firstItem = faq.locator('details').first();
  await expect(firstItem).not.toHaveAttribute('open', '');
  await firstItem.locator('summary').click();
  await expect(firstItem).toHaveAttribute('open', '');
  await expect(firstItem).toContainText(oddference.faq[0].answer);
});

test('ODDference shows the 2026 speaker banner before the sign-up, has no themes block, and omits the former session list', async ({
  page,
}) => {
  await page.goto('/oddference');
  await expect(page.locator('.oddc-past-sub')).toHaveCount(1);
  await expect(page.locator('.oddc-sessions-sub')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'What was on stage.' })).toHaveCount(0);
  // The three themes ("The questions shaping ODDference") were removed 2026-12-17.
  await expect(page.locator('.oddc-reasons')).toHaveCount(0);
  const pastBeforeInterest = await page.evaluate(() => {
    const past = document.querySelector('.oddc-past-sub');
    const interest = document.querySelector('#interest');
    if (!past || !interest) return null;
    return !!(past.compareDocumentPosition(interest) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(pastBeforeInterest).toBe(true);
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
    return (
      Math.abs(lists[0].getBoundingClientRect().width - lists[1].getBoundingClientRect().width) < 1
    );
  });
  expect(equalLoop).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(logos.locator('.oddc-past-logo-track')).toHaveCSS('animation-name', 'none');
  await expect(logos.locator('.oddc-past-logo-list[aria-hidden="true"]')).toBeHidden();
  await expect(logos).toHaveCSS('overflow-x', 'auto');
});

test('ODDference archive photos are monochrome', async ({ page }) => {
  await page.goto('/oddference');
  const past = page.locator('.oddc-past-card img').first();
  await expect(past).toBeVisible();
  expect(await past.evaluate((img) => getComputedStyle(img).filter)).toContain('grayscale(1)');
  await expect(page.getByRole('heading', { name: oddference.concept.headline })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: oddference.interest.headline, level: 2 }),
  ).toBeVisible();
  await expect(page.locator('#faq summary')).toContainText(questions);
});

test('ODDference places the aftermovie after the sign-up and before the FAQ', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/oddference');
  const order = await page.evaluate(() => {
    const interest = document.querySelector('#interest');
    const film = document.querySelector('.aftermovie-feature');
    const faq = document.querySelector('#faq');
    if (!interest || !film || !faq) return null;
    return {
      aftermovieAfterInterest: !!(
        interest.compareDocumentPosition(film) & Node.DOCUMENT_POSITION_FOLLOWING
      ),
      aftermovieBeforeFaq: !!(film.compareDocumentPosition(faq) & Node.DOCUMENT_POSITION_FOLLOWING),
    };
  });
  expect(order).toEqual({ aftermovieAfterInterest: true, aftermovieBeforeFaq: true });
});

test('ODDference 2028 asks for one thing: sign up your interest', async ({ page }) => {
  await page.goto('/oddference');
  const links = page.locator('header.oddfest-hero a');
  await expect(links).toHaveCount(1);
  await expect(links.first()).toHaveText(oddference.primaryCta.label);
  await expect(links.first()).toHaveAttribute('href', '#interest');
  const form = page.locator('#interest form[data-source="oddference_2028_interest"]');
  await expect(form).toHaveCount(1);
  await expect(form.locator('input[type="email"]')).toHaveCount(1);
  await expect(form).toHaveAttribute('data-endpoint', '/api/interest');
  // The newsletter is an extra, never the default: unticked and not required.
  const optIn = page.getByLabel('Also send me the ODD newsletter');
  await expect(optIn).toHaveCount(1);
  await expect(optIn).not.toBeChecked();
  await expect(optIn).not.toHaveAttribute('required', /.*/);
  await expect(page.locator('#tickets')).toHaveCount(0);
  await expect(page.locator('.spk-card')).toHaveCount(0);
});

test('/tickets and the 2027 speakers page end at ODDference, and the home page sells nothing for 2027', async ({
  page,
}) => {
  await page.goto('/tickets/');
  await page.waitForURL(/\/oddference\/#interest$/);
  await page.goto('/oddference/speakers/');
  await page.waitForURL(/\/oddference\/$/);
  await page.goto('/');
  await expect(page.locator('main')).not.toContainText(/Tanssin|22–23/);
});

test('ODDference interest form posts to /api/interest, and to the newsletter only when ticked', async ({
  page,
}) => {
  const posted: string[] = [];
  // The Worker's live count: one per stored signup.
  await page.route('**/api/interest/count*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        ok: true,
        count: posted.filter((p) => p === '/api/interest').length,
      }),
    }),
  );
  await page.route('**/api/{interest,newsletter}', async (route) => {
    posted.push(new URL(route.request().url()).pathname);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ ok: true, message: 'ok' }),
    });
  });
  const submit = async (tick: boolean) => {
    await page.goto('/oddference');
    const form = page.locator('#interest form');
    await form.locator('input[type="email"]').fill('test@example.com');
    if (tick) await page.getByLabel('Also send me the ODD newsletter').check();
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('#interest .nl-status')).toContainText('ok');
  };
  await submit(false);
  expect(posted).toEqual(['/api/interest']);
  // A signup adds one to the counter, and a reload keeps it (the count is
  // the Worker's, not this tab's).
  const plusOne = String(oddference.interest.counter.signed + 1);
  await expect(page.locator('[data-ic-n]')).toHaveText(plusOne);
  await page.reload();
  await page.locator('[data-interest-counter]').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-ic-n]')).toHaveText(plusOne);
  posted.length = 0;
  await submit(true);
  await expect.poll(() => posted).toEqual(['/api/interest', '/api/newsletter']);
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
