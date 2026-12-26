import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, expect } from '../base';
import { suppressInterruptions } from '../mobile/helpers';

/*
  The site as Cloudflare serves it: the build's own _headers, rule by rule, on
  every answer. The preview server sends none of them, so a page can work in
  every other test and be stopped by the security policy in production.

  A page opened by a soft change (soft-nav.ts) keeps the policy of the page it
  was opened from. The School of ODD's building has to be drawn under the
  homepage's.
*/

interface Rule {
  pattern: string;
  lines: string[];
}
const parse = (file: string): Rule[] =>
  file
    .split('\n\n')
    .map((block) => {
      const [pattern = '', ...lines] = block.split('\n').filter(Boolean);
      return { pattern, lines: lines.map((l) => l.trim()) };
    })
    .filter((r) => r.pattern.startsWith('/'))
    // Cloudflare's order: that of the patterns' bytes.
    .sort((a, b) => (a.pattern < b.pattern ? -1 : 1));
const fits = (pattern: string, path: string) => {
  const [head = '', tail] = pattern.split('*');
  return tail === undefined ? path === head : path.startsWith(head) && path.endsWith(tail);
};
function headersFor(rules: Rule[], path: string) {
  const out = new Map<string, string>();
  for (const { pattern, lines } of rules) {
    if (!fits(pattern, path)) continue;
    for (const line of lines) if (line.startsWith('!')) out.delete(line.slice(1).trim());
    for (const line of lines) {
      if (line.startsWith('!')) continue;
      const at = line.indexOf(':');
      const [name, value] = [line.slice(0, at), line.slice(at + 1).trim()];
      const was = out.get(name);
      out.set(name, was ? `${was}, ${value}` : value);
    }
  }
  return out;
}

let server: Server;
let site = '';
test.beforeAll(async () => {
  const from = test.info().project.use.baseURL!;
  const rules = parse(await (await fetch(`${from}/_headers`)).text());
  expect(rules.length).toBeGreaterThan(3);
  server = createServer(async (req, res) => {
    try {
      const path = (req.url ?? '/').split('?')[0]!;
      const headers = req.headers.range ? { range: req.headers.range } : undefined;
      const got = await fetch(from + req.url, { headers });
      res.statusCode = got.status;
      for (const name of ['content-type', 'content-range', 'accept-ranges']) {
        const value = got.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      for (const [name, value] of headersFor(rules, path))
        // There is no https here to go up to.
        res.setHeader(name, value.replace(/upgrade-insecure-requests;?/, ''));
      res.end(Buffer.from(await got.arrayBuffer()));
    } catch {
      res.statusCode = 502;
      res.end();
    }
  });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => {
  server.closeAllConnections();
  server.close();
});

test('from the homepage by a soft change, the building is drawn under the real policy', async ({
  page,
}) => {
  // It is the policy that is tested, not the pace: software drawing on a busy
  // machine has taken over a minute here.
  test.setTimeout(210_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await suppressInterruptions(page);
  const stopped: string[] = [];
  page.on('console', (m) => {
    if (/content.security.policy/i.test(m.text())) stopped.push(m.text());
  });
  await page.goto(`${site}/`);
  await page.waitForLoadState('load');
  const policy = await page.evaluate(async () => {
    const res = await fetch('/');
    return res.headers.get('content-security-policy');
  });
  expect(policy).toContain("script-src 'self'");
  expect(policy).not.toContain('wasm-unsafe-eval');
  const draws = await page.evaluate(
    () =>
      !!document
        .createElement('canvas')
        .getContext('webgl2', { failIfMajorPerformanceCaveat: true }),
  );
  test.skip(!draws, 'this browser has no WebGL here: the photograph stands');

  await page.evaluate(() => {
    (window as unknown as { __same?: number }).__same = 1;
    const a = document.createElement('a');
    // Without a graphics card the building would give way to its still.
    a.href = '/school-of-odd/?tune=sod-give-up:0';
    document.querySelector('main')?.append(a);
    a.click();
  });
  await expect(page.locator('html')).toHaveAttribute('data-sod-ready', '', { timeout: 15_000 });
  await page.evaluate(() => {
    const scene = document.querySelector<HTMLElement>('[data-sod-scene]')!;
    window.scrollTo(0, scene.offsetTop + (scene.offsetHeight - window.innerHeight) * 0.3);
  });
  await expect(page.locator('[data-sod-scene]')).toHaveAttribute('data-scene-state', 'ready', {
    timeout: 150_000,
  });
  expect(
    await page.evaluate(() => (window as unknown as { __same?: number }).__same),
    'no new document was loaded',
  ).toBe(1);
  // Not one flat colour: many different ones, read in the frame they are drawn in.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((done) =>
            requestAnimationFrame(() => {
              const small = document.createElement('canvas');
              small.width = small.height = 32;
              const g = small.getContext('2d')!;
              g.drawImage(
                document.querySelector<HTMLCanvasElement>('.sod-scene canvas')!,
                0,
                0,
                32,
                32,
              );
              const px = new Uint32Array(g.getImageData(0, 0, 32, 32).data.buffer);
              done(new Set(px).size);
            }),
          ),
      ),
    )
    .toBeGreaterThan(200);
  expect(stopped).toEqual([]);
});
