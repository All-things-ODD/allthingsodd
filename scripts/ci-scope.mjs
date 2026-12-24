#!/usr/bin/env node
import { readFileSync } from 'node:fs';
// How much of the Playwright matrix does this change actually need?
//
// Every push used to run all 838 tests across seven browser/device projects on
// one runner: ~21 minutes, whether you rewrote the layout or fixed a typo (see
// docs/deployment.md#ci-history, run 35586219666). The matrix isn't wrong — it
// is just priced for site-wide change and charged for every change.
//
// So: read the changed paths and pick a tier. Anything that can alter *every*
// page — a layout, a global stylesheet, a shared component, a client script,
// build config, the test suite itself — still pays full price. A page, a
// content entry or an asset touches one route, so one engine is enough
// (Chromium; the cross-engine sweep still runs nightly and on any site-wide
// change). Docs never reach the browser at all.
//
// `src/components/` was site-wide in the first version of this file, on the
// reasoning that you cannot tell which page a component reaches without
// resolving the import graph. That reasoning does not survive contact with
// what the tiers actually do: **neither tier narrows by route**. The fast tier
// runs every test on every page and drops only the non-Chromium engines. So
// the real question a component edit asks is "can this break webkit but not
// chromium?", not "which page did I just touch?".
//
// That risk is real — components carry scoped <style> — but it is the same
// risk `src/pages/` already takes, and those pages carry <style> blocks too.
// Global CSS (`src/styles/`) and layouts stay site-wide, which is where
// cross-cutting rendering actually lives. A component-only engine regression
// now surfaces at the nightly sweep instead of pre-merge: up to a day live,
// against ~4 minutes saved on every component edit. Reversible in one line if
// that trade turns out wrong.

const SITE_WIDE = [
  /^src\/layouts\//,
  /^src\/styles\//,
  /^src\/scripts\//,
  /^src\/content\.config\.ts$/,
  /^tests\//,
  /^scripts\//,
  /^playwright\.config\.ts$/,
  /^astro\.config\.mjs$/,
  /^tsconfig\.json$/,
  /^package(-lock)?\.json$/,
  /^\.github\//,
];

// Never rendered into the site, so no browser can regress from them alone.
// `brand/` is NOT here: it feeds /brand-book/ and the token drift check.
const DOCS_ONLY = [/^docs\//, /^\.claude\//, /^[^/]+\.md$/];

// Copy and content entries. Most of Aki's edits land here. From 2026-10-05
// they skipped the browser suite on the premise that no test asserts copy.
// Wrong: the functional specs pin approved wording (editorial-integrity,
// booking-enquiry, oddfest-2026, oddspace-conversion …). On 23–24.10 copy
// edits went live untested, broke six of those, and the red only surfaced
// on 25.10 when the next code push (#181) was blocked by them, along with
// every push after it for two days. So content now runs the functional
// specs in Chromium: a copy edit that breaks a pinned line is held on its
// own push, and the not-live issue goes to whoever made it. Layout and
// other engines still wait for the nightly sweep.
//
// 2026-12-04: the specs no longer repeat wording. They read it from
// src/content (tests/content.ts), and scripts/check-test-copy.mjs keeps it
// that way, so rewording a sentence does not fail them. The tier stays as
// it is: a longer line can still push a page sideways at 320px, a link can
// point nowhere, a banned phrase can come back, and a `copy-pin:` line can
// be locked on purpose. Three minutes of Chromium before the edit is live
// is what catches those. What changed is that a copy edit no longer needs
// a test edit, and a test edit is what sent it to the full matrix.
const CONTENT_ONLY = [/^src\/content\//];

// `mobile` is NOT in this list although it is a visual project: it is
// `devices['iPhone 13']`, which is WebKit. With only Chromium's OS packages
// installed it fails at browser start (libevent missing — PR #78, 2026-09-21).
// The nightly full run still covers it.
const CHROMIUM_ONLY =
  '--project=functional-chromium --project=mobile-motion-chromium ' +
  '--project=mobile-reduced-chromium --project=tablet ' +
  '--project=laptop --project=desktop --project=wide';

// Installing an engine this run will never launch costs ~30s on every shard.
const ALL_ENGINES = 'chromium webkit firefox';

// How the chosen projects are cut into runners. Each entry is one job in the
// workflow's matrix: a name for the job and the arguments `playwright test`
// gets.
//
// Until 2026-12-24 every tier ran `--shard=N/10` over all its projects at
// once. Playwright cuts shards by test count, in project order, and knows
// nothing of what a test costs. In the full tier shard 6 got 175
// functional-webkit tests and nothing else, among them the slowest files that
// engine has. It took 631-908 s while the other nine took 257-613 s (runs
// 51573212843, 51474786709, 51467805388, 51426215095), so one runner in ten
// set the wall time of every site-wide pull request.
//
// So the full tier is cut per engine, and each engine gets shards roughly in
// proportion to its cost. Estimated from the old shards' times (minutes of
// tests at two workers, setup not counted; most old shards mixed two
// projects, so these are not exact):
//
//   desktop Chromium   ~8   -> 2 shards
//   desktop Firefox    ~9   -> 3
//   desktop WebKit     ~20  -> 6
//   phone, Chromium    ~9   -> 2
//   phone, WebKit      ~12  -> 3
//
// Inside a group the cut is still by test count, so its shards differ. When
// one grows slow, raise its group's number here: nothing else needs to
// change. The repository is public, so the minutes are free; what is limited
// is how many jobs run at once (20 on GitHub's free plan), which sixteen plus
// `checks` and `preview` stay under.
//
// Every project in playwright.config.ts must be in exactly one group, or it
// would stop running in CI without anyone being told. The self-test below
// reads the config and fails if one is missing or listed twice.
const FULL_GROUPS = [
  {
    name: 'chromium',
    shards: 2,
    projects: ['tablet', 'laptop', 'desktop', 'wide', 'functional-chromium'],
  },
  { name: 'firefox', shards: 3, projects: ['functional-firefox'] },
  // `mobile` is devices['iPhone 13'], which is WebKit: see CHROMIUM_ONLY.
  { name: 'webkit', shards: 6, projects: ['mobile', 'functional-webkit'] },
  {
    name: 'phone-chromium',
    shards: 2,
    projects: ['mobile-motion-chromium', 'mobile-reduced-chromium'],
  },
  { name: 'phone-webkit', shards: 3, projects: ['mobile-motion-webkit', 'mobile-reduced-webkit'] },
];

// The reduced tiers run one engine, so test count is a fair measure of cost
// and plain shards do.
const PLAIN_SHARDS = 10;

const cut = (name, projects, shards) =>
  Array.from({ length: shards }, (_, i) => ({
    name: `${name ? `${name} ` : ''}${i + 1}/${shards}`,
    args: `${projects} --shard=${i + 1}/${shards}`.trim(),
  }));

const FULL_MATRIX = FULL_GROUPS.flatMap((g) =>
  cut(g.name, g.projects.map((p) => `--project=${p}`).join(' '), g.shards),
);

export function scope(files) {
  // No file list means we can't tell what changed (first push on a branch, a
  // force push, the nightly run) — assume the worst and run everything.
  if (!files.length)
    return { mode: 'full', projects: '', browsers: ALL_ENGINES, matrix: FULL_MATRIX };
  // The functional job is skipped for docs. One entry all the same: an empty
  // matrix is an error in a workflow, skipped or not.
  if (files.every((f) => DOCS_ONLY.some((r) => r.test(f))))
    return { mode: 'docs', projects: '', browsers: 'chromium', matrix: cut('', '', 1) };
  if (files.every((f) => [...DOCS_ONLY, ...CONTENT_ONLY].some((r) => r.test(f)))) {
    const projects = '--project=functional-chromium';
    return {
      mode: 'content',
      projects,
      browsers: 'chromium',
      matrix: cut('', projects, PLAIN_SHARDS),
    };
  }
  if (files.some((f) => SITE_WIDE.some((r) => r.test(f))))
    return { mode: 'full', projects: '', browsers: ALL_ENGINES, matrix: FULL_MATRIX };
  return {
    mode: 'fast',
    projects: CHROMIUM_ONLY,
    browsers: 'chromium',
    matrix: cut('', CHROMIUM_ONLY, PLAIN_SHARDS),
  };
}

function selfTest() {
  const eq = (files, expected) => {
    const got = scope(files).mode;
    if (got !== expected) {
      throw new Error(`scope(${JSON.stringify(files)}) = ${got}, expected ${expected}`);
    }
  };
  eq([], 'full');
  eq(['docs/deployment.md'], 'docs');
  eq(['README.md', 'docs/architecture.md'], 'docs');
  eq(['src/pages/index.astro'], 'fast');
  eq(['src/content/events/oddfest-2026.md'], 'content');
  eq(['src/content/pages/index.json', 'docs/editing.md'], 'content');
  // Copy plus a component (Aki's #111) still gets the browser suite.
  eq(['src/content/pages/index.json', 'src/components/sections/BuiltAround.astro'], 'fast');
  eq(['src/content.config.ts'], 'full'); // the schema itself is site-wide
  eq(['src/assets/hero.jpg', 'public/favicon.svg'], 'fast');
  eq(['brand/BRAND-GUIDE.md'], 'fast'); // renders at /brand-book/
  eq(['src/layouts/Layout.astro'], 'full');
  eq(['src/components/Header.astro'], 'fast'); // engines, not routes — see the header
  eq(['src/styles/global.css'], 'full');
  eq(['package-lock.json'], 'full');
  eq(['.github/workflows/ci.yml'], 'full');
  eq(['playwright.config.ts'], 'full');
  // A docs file rides along with a page edit: the page still decides.
  eq(['docs/editing.md', 'src/pages/about.astro'], 'fast');
  // A component edit alongside global CSS is still site-wide.
  eq(['src/components/Header.astro', 'src/styles/global.css'], 'full');
  // One site-wide file in a big change outranks everything else.
  eq(['src/pages/about.astro', 'src/styles/global.css'], 'full');
  // The browser install list must never be narrower than the engines the
  // chosen projects will launch, or the run fails at browser start.
  const engines = (files) => scope(files).browsers;
  if (engines(['src/styles/global.css']) !== ALL_ENGINES)
    throw new Error('full tier must install all engines');
  if (engines(['src/pages/index.astro']) !== 'chromium')
    throw new Error('fast tier should install chromium only');
  if (/--project=mobile(\s|$)/.test(scope(['src/pages/index.astro']).projects))
    throw new Error('fast tier must not run the WebKit `mobile` project');
  if (engines([]) !== ALL_ENGINES) throw new Error('unknown diff must install all engines');
  if (scope(['src/content/pages/oddspace.json']).projects !== '--project=functional-chromium')
    throw new Error('content tier must run the functional specs: layout, links, wording rules');

  // The full tier names its projects one by one, so a project added to
  // playwright.config.ts and not to FULL_GROUPS would never run in CI.
  // `contract` is the one that must not: it calls the live Worker.
  const config = readFileSync(new URL('../playwright.config.ts', import.meta.url), 'utf8');
  const configured = [...config.matchAll(/^\s*(?:\{ )?name: '([a-z-]+)'/gm)]
    .map((m) => m[1])
    .filter((name) => name !== 'contract')
    .sort();
  const grouped = FULL_GROUPS.flatMap((g) => g.projects).sort();
  if (configured.length < 12)
    throw new Error('could not read the projects in playwright.config.ts');
  if (JSON.stringify(configured) !== JSON.stringify(grouped))
    throw new Error(
      `FULL_GROUPS must hold every project in playwright.config.ts once.\n` +
        `  config: ${configured.join(' ')}\n  groups: ${grouped.join(' ')}`,
    );
  const full = scope(['src/styles/global.css']).matrix;
  if (full.length !== FULL_GROUPS.reduce((n, g) => n + g.shards, 0))
    throw new Error('full tier: one runner per shard of every group');
  if (new Set(full.map((j) => j.name)).size !== full.length)
    throw new Error('full tier: two runners share a name, and so an artifact name');
  if (full.length + 2 > 20)
    throw new Error('more than 20 jobs at once queue behind each other on this plan');
  // Each reduced tier still cuts the projects it chose, and nothing else.
  for (const files of [['src/pages/index.astro'], ['src/content/pages/oddspace.json']]) {
    const s = scope(files);
    if (s.matrix.length !== PLAIN_SHARDS || !s.matrix.every((j) => j.args.startsWith(s.projects)))
      throw new Error(`${s.mode} tier: every runner must be limited to the tier's projects`);
  }
  if (scope(['docs/deployment.md']).matrix.length !== 1)
    throw new Error('docs tier: the matrix must not be empty');
  console.log('ci-scope self-test: all cases pass');
}

if (process.argv[2] === '--self-test') {
  selfTest();
} else {
  const files = readFileSync(0, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const { mode, projects, browsers, matrix } = scope(files);
  console.log(`mode=${mode}`);
  console.log(`projects=${projects}`);
  console.log(`browsers=${browsers}`);
  console.log(`matrix=${JSON.stringify(matrix)}`);
}
