// The performance budget: the build refuses a change that makes the site
// heavier or slower (concept/scroll-home, 2026-12-24, Aki: performance must
// hold whatever is changed in the front).
//
//   npx astro preview &                    # the built site on :4321
//   node scripts/perf-budget.mjs           # measure, compare, exit 1 if over
//   node scripts/perf-budget.mjs --update  # write today's numbers as the line
//   node scripts/perf-budget.mjs --base https://allthingsodd-scroll.surge.sh
//
// What it measures, per page, as a slow phone (4G, processor slowed four
// times) and as a laptop:
//   files, kB ........ everything the page asks this site for by 4 s after
//                      load, films and sound apart
//   scripts kB ....... the part of that which is JavaScript
//   first content .... when the first words or picture are painted
//   largest content .. when the biggest thing on the first screen is painted
//   jumps ............ how much the layout moves under the reader (CLS)
//   longest freeze ... the longest stretch the page could not answer a touch
//   frozen in all .... the sum of every such stretch past 50 ms
// and once per device, the longest freeze while changing from the homepage
// to a page, which is the thing people feel as a hitch.
//
// School of ODD has a 3D mark and a 3D building, drawn in software here, and
// its freezes above are mostly waits for that. So the longest step the page
// itself takes is measured on its own: script, style and layout in one go, from
// the load until the building stands ready.
//
// What it cannot measure: whether motion is smooth. CI has no graphics card,
// so 60 frames a second and 30 look the same here. The stage's own quality
// ladder (scroll-stage.ts) guards that on the visitor's device.
//
// The line lives in perf-budget.json. Weights are held to what was measured
// plus a tenth. Times vary from one machine to the next, so they get half as
// much again and a floor, and each is the better of two runs. To move a line
// on purpose, run --update and commit the file with the reason.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : (process.argv[i + 1] ?? true);
};
const BASE = arg('--base', 'http://localhost:4321');
const UPDATE = process.argv.includes('--update');
const FILE = new URL('../perf-budget.json', import.meta.url);
const RUNS = 2;
// Times on another machine: the line is stretched by this much there (CI's
// runners are not the machine the line was measured on). Weights never are.
const SLACK = Number(arg('--slack', 1));

const PAGES = [
  '/',
  '/oddfest/',
  '/oddference/',
  '/school-of-odd/',
  '/oddspace/',
  '/work-with-odd/',
  '/about/',
];
const DEVICES = {
  phone: {
    context: {
      viewport: { width: 390, height: 780 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    },
    net: { latency: 170, down: 9e6 / 8, up: 9e6 / 8 },
    cpu: 4,
  },
  laptop: {
    context: { viewport: { width: 1440, height: 900 } },
    net: { latency: 40, down: 30e6 / 8, up: 15e6 / 8 },
    cpu: 1,
  },
};
// name: [label, kind]. A weight is the same on every run; a time is not.
const METRICS = {
  files: ['files', 'weight'],
  kb: ['kB', 'weight'],
  scriptKb: ['scripts kB', 'weight'],
  fcp: ['first content ms', 'time'],
  lcp: ['largest content ms', 'time'],
  cls: ['jumps', 'shift'],
  longest: ['longest freeze ms', 'time'],
  frozen: ['frozen in all ms', 'time'],
};
// Its 3D mark is drawn in software where there is no graphics card, which is
// every machine this runs on: its times say nothing about a real device, and
// swing by seconds from run to run. Its weights are held like any other's.
const NO_TIMES = ['/school-of-odd/'];
const line = (kind, v) =>
  kind === 'weight'
    ? Math.ceil(v * 1.1)
    : kind === 'step'
      ? // A little over what was reached, and never under what counts as long.
        Math.max(50, Math.ceil((v * 1.25) / 5) * 5)
      : kind === 'shift'
        ? Math.max(0.02, Math.round(v * 1.5 * 1000) / 1000)
        : Math.max(150, Math.ceil((v * 1.5) / 10) * 10);

const watch = () => {
  window.__long = [];
  window.__fcp = 0;
  window.__lcp = 0;
  window.__cls = 0;
  const on = (type, fn) => {
    try {
      new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true });
    } catch {
      /* this browser does not report it */
    }
  };
  on('longtask', (e) => window.__long.push([e.startTime, e.duration]));
  on('paint', (e) => e.name === 'first-contentful-paint' && (window.__fcp = e.startTime));
  on('largest-contentful-paint', (e) => (window.__lcp = e.startTime));
  on('layout-shift', (e) => !e.hadRecentInput && (window.__cls += e.value));
};

const open = async (browser, device) => {
  const d = DEVICES[device];
  const context = await browser.newContext(d.context);
  // The newsletter pop-up and the consent question are not what is measured.
  await context.addInitScript(() => localStorage.setItem('oddNewsletterPopupSeen', '1'));
  await context.addInitScript(watch);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: d.net.latency,
    downloadThroughput: d.net.down,
    uploadThroughput: d.net.up,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: d.cpu });
  return { context, page, cdp };
};

const measure = async (browser, device, path) => {
  const { context, page, cdp } = await open(browser, device);
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) =>
    reqs.set(e.requestId, { type: e.type, url: e.request.url }),
  );
  cdp.on('Network.loadingFailed', (e) => reqs.delete(e.requestId));
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.bytes = e.encodedDataLength;
  });
  await page.goto(BASE + path, { waitUntil: 'load', timeout: 90_000 });
  await page.waitForTimeout(4000);
  // A weight is only a weight if it is the same on a fast machine and a slow
  // one: every file the page has asked for by now is waited for, not only
  // those that happened to arrive.
  const due = () => [...reqs.values()].filter((r) => counts(r) && r.bytes === undefined).length;
  for (let i = 0; i < 40 && due(); i++) await page.waitForTimeout(500);
  const m = await page.evaluate(() => ({
    long: window.__long,
    fcp: window.__fcp,
    lcp: window.__lcp,
    cls: window.__cls,
  }));
  await context.close();
  const done = [...reqs.values()].filter((r) => r.bytes !== undefined && counts(r));
  const sum = (list) => list.reduce((s, r) => s + r.bytes, 0);
  return {
    files: done.length,
    kb: Math.round(sum(done) / 1000),
    scriptKb: Math.round(sum(done.filter((r) => r.type === 'Script')) / 1000),
    fcp: Math.round(m.fcp),
    lcp: Math.round(m.lcp),
    cls: Math.round(m.cls * 1000) / 1000,
    longest: Math.round(Math.max(0, ...m.long.map((l) => l[1]))),
    frozen: Math.round(m.long.reduce((s, l) => s + Math.max(0, l[1] - 50), 0)),
  };
};

// Films and sound stream for as long as they play, so how much has arrived
// says nothing about the page: they are left out of its weight. So is
// anything from another site (a feed, a tag), which this build cannot change
// and a closed network does not even reach.
const counts = (r) =>
  r.url.startsWith(BASE) && r.type !== 'Media' && !/\.(mp4|webm|m4a|mp3)(\?|$)/.test(r.url);

// From the homepage's first scene to its page: the longest freeze from the
// press until the page has settled.
const change = async (browser, device) => {
  const { context, page } = await open(browser, device);
  await page.goto(`${BASE}/#oddfest`, { waitUntil: 'load', timeout: 90_000 });
  await page.addStyleTag({ content: '#consentBanner{display:none!important}' });
  await page.waitForTimeout(3000);
  const from = await page.evaluate(() => performance.now());
  // On the picture: the button opens the form, the picture the page.
  const link = page.locator('#stage-oddfest a[data-stage-link]').first();
  await link.waitFor({ timeout: 10_000 });
  const { width, height } = page.viewportSize();
  await page.mouse.click(width * 0.4, height * 0.3);
  await page.waitForURL('**/oddfest/', { timeout: 20_000 });
  await page.waitForTimeout(3000);
  // A soft change keeps the document, and with it the list of freezes; a
  // full load starts a new list, which then holds the new page's own.
  const longest = await page.evaluate(
    (t) =>
      Math.round(
        Math.max(0, ...window.__long.filter((l) => l[0] >= t || l[0] < 100).map((l) => l[1])),
      ),
    from,
  );
  await context.close();
  return longest;
};

// What the page does in one go, waits for the graphics process (Commit) left out.
const STEP =
  /^(FireAnimationFrame|FireIdleCallback|TimerFire|EvaluateScript|v8\.evaluateModule|FunctionCall|EventDispatch|UpdateLayoutTree|Layout)$/;
const school = async (browser, device) => {
  const { context, page } = await open(browser, device);
  await browser.startTracing(page, { categories: ['devtools.timeline'] });
  let events;
  try {
    // The building would give way to its still: no graphics card keeps up here.
    await page.goto(`${BASE}/school-of-odd/?tune=sod-give-up:0`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('.sod')?.dataset.markState, null, {
      timeout: 60_000,
    });
    await page.evaluate(() => {
      const s = document.querySelector('[data-sod-scene]');
      scrollTo({ top: s.offsetTop - innerHeight * 4, behavior: 'instant' });
    });
    await page.waitForFunction(
      () => /ready|poster/.test(document.querySelector('[data-sod-scene]').dataset.sceneState),
      null,
      { timeout: 60_000 },
    );
  } finally {
    events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
    await context.close();
  }
  // The page's own thread: the one that lays out.
  const own = events.find((e) => e.name === 'Layout');
  const steps = events.filter(
    (e) => e.ph === 'X' && e.pid === own.pid && e.tid === own.tid && STEP.test(e.name),
  );
  // In processor time: a neighbour on the same machine does not lengthen it.
  return Math.round(steps.reduce((most, e) => Math.max(most, e.tdur ?? e.dur), 0) / 1000);
};

const best = (a, b) => {
  const out = {};
  for (const k of Object.keys(a)) out[k] = METRICS[k][1] === 'weight' ? a[k] : Math.min(a[k], b[k]);
  return out;
};

// PW_CHROME: a Chromium of your own, where Playwright's is not installed.
// --from <file>: write the line from numbers measured elsewhere (CI prints
// them as one line starting "measured:"), because the line has to come from
// the machine that enforces it: CI's build has what a local one lacks (the
// Instagram wall's feed, a working 3D context), and weighs more for it.
const FROM = arg('--from', null);
const browser = FROM
  ? null
  : await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
// The line as it stands. A time over it is measured again, up to AGAIN times,
// before it counts: a shared machine is slow now and then, and a page that has
// really become slower is slow every time.
const AGAIN = 4;
const held = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;
const late = (device, path, m) =>
  !UPDATE &&
  !NO_TIMES.includes(path) &&
  Object.entries(m).some(
    ([k, v]) =>
      METRICS[k][1] === 'time' && v > (held?.[device]?.pages?.[path]?.[k] ?? Infinity) * SLACK,
  );
const got = FROM ? JSON.parse(readFileSync(FROM, 'utf8')) : {};
for (const device of FROM ? [] : Object.keys(DEVICES)) {
  got[device] = { pages: {}, change: Infinity };
  for (const path of PAGES) {
    let m = await measure(browser, device, path);
    for (let i = 1; i < RUNS; i++) m = best(m, await measure(browser, device, path));
    for (let i = 0; i < AGAIN && late(device, path, m); i++)
      m = best(m, await measure(browser, device, path));
    got[device].pages[path] = m;
  }
  const slow = () => !UPDATE && got[device].change > (held?.[device]?.change ?? Infinity) * SLACK;
  for (let i = 0; i < RUNS || (i < RUNS + AGAIN && slow()); i++) {
    try {
      got[device].change = Math.min(got[device].change, await change(browser, device));
    } catch (e) {
      console.error(`page change on ${device} could not be measured: ${String(e).slice(0, 160)}`);
    }
  }
  if (got[device].change === Infinity) got[device].change = null;
  got[device].school = Infinity;
  const heavy = () => !UPDATE && got[device].school > (held?.[device]?.school ?? Infinity) * SLACK;
  for (let i = 0; i < RUNS || (i < RUNS + AGAIN && heavy()); i++)
    got[device].school = Math.min(got[device].school, await school(browser, device));
}
await browser?.close();
if (!FROM) console.log(`measured: ${JSON.stringify(got)}`);

if (UPDATE) {
  const budget = { note: 'Written by scripts/perf-budget.mjs --update. See that file.' };
  for (const device of Object.keys(got)) {
    budget[device] = {
      pages: {},
      change: got[device].change === null ? null : line('time', got[device].change),
      school: line('step', got[device].school),
    };
    for (const [path, m] of Object.entries(got[device].pages)) {
      budget[device].pages[path] = Object.fromEntries(
        Object.entries(m).map(([k, v]) => [k, line(METRICS[k][1], v)]),
      );
    }
  }
  writeFileSync(FILE, `${JSON.stringify(budget, null, 2)}\n`);
}
const budget = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;

const over = [];
let table = '';
for (const device of Object.keys(got)) {
  const heads = Object.values(METRICS).map((m) => m[0]);
  table += `\n### As a ${device}\n\n| page | ${heads.join(' | ')} |\n|---|${heads.map(() => '---:').join('|')}|\n`;
  for (const [path, m] of Object.entries(got[device].pages)) {
    const cells = Object.entries(m).map(([k, v]) => {
      const set = budget?.[device]?.pages?.[path]?.[k];
      if (set === undefined) return `${v}`;
      if (METRICS[k][1] === 'time' && NO_TIMES.includes(path)) return `${v}`;
      const max = METRICS[k][1] === 'time' ? Math.round(set * SLACK) : set;
      if (v > max) over.push(`${device} ${path}: ${METRICS[k][0]} is ${v}, the line is ${max}`);
      return v > max ? `**${v}** (line ${max})` : `${v} of ${max}`;
    });
    table += `| ${path} | ${cells.join(' | ')} |\n`;
  }
  const c = got[device].change;
  const max = budget?.[device]?.change == null ? null : Math.round(budget[device].change * SLACK);
  if (c !== null && max != null && c > max)
    over.push(`${device}: the longest freeze on a change of page is ${c} ms, the line is ${max}`);
  table += `\nLongest freeze on a change of page: ${c === null ? 'not measured' : `${c} ms`}${max != null ? ` of ${max}` : ''}\n`;
  const step = got[device].school;
  const most = budget?.[device]?.school == null ? null : Math.round(budget[device].school * SLACK);
  if (most != null && step > most)
    over.push(`${device}: School of ODD's longest step is ${step} ms, the line is ${most}`);
  table += `\nSchool of ODD's longest step: ${step} ms${most != null ? ` of ${most}` : ''}\n`;
}
const verdict = !budget
  ? 'No perf-budget.json yet: nothing to compare with.'
  : over.length
    ? `Over the line in ${over.length} place(s):\n\n${over.map((o) => `- ${o}`).join('\n')}`
    : 'Inside the line everywhere.';
const report = `## Performance budget\n\n${verdict}\n${table}`;
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
process.exit(over.length && !UPDATE ? 1 : 0);
