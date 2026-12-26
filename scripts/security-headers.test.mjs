// node --test scripts/security-headers.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { headersFile, inlineScriptHashes, videoSizes } from './security-headers.mjs';

const sha = (s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

test('hashes each executable inline script once, and nothing else', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'headers-'));
  await mkdir(join(dir, 'about'));
  await writeFile(
    join(dir, 'index.html'),
    '<!-- an inline <script> in prose --><script type="module">a()</script><script>b()</script>' +
      '<script type="application/ld+json">{"x":1}</script><script src="/x.js"></script>',
  );
  await writeFile(join(dir, 'about', 'index.html'), '<script type="module">a()</script>');
  assert.deepEqual(await inlineScriptHashes(dir), [sha('a()'), sha('b()')].sort());
});

test('puts the hashes in script-src and frames nowhere', () => {
  const file = headersFile([sha('a()')]);
  assert.match(file, new RegExp(`script-src 'self' [^;]*${sha('a()').replace(/[+/]/g, '\\$&')}`));
  assert.match(file, /frame-ancestors 'none'/);
  assert.match(file, /Strict-Transport-Security: max-age=31536000/);
});

test('lets WebAssembly run in the School building worker only, never on a page', () => {
  const lines = headersFile([sha('a()')]).split('\n');
  const policies = lines.filter((l) => l.includes('Content-Security-Policy:'));
  const worker = lines.indexOf('/_astro/school-of-odd-unpack*');
  assert.equal(lines[worker + 1], '  ! Content-Security-Policy');
  assert.deepEqual(
    policies.filter((l) => l.includes('wasm-unsafe-eval')),
    [lines[worker + 2]],
  );
  // The file is a script of this origin, which is what a page may start.
  assert.match(policies[0], /script-src 'self'/);
  assert.doesNotMatch(policies[0], /worker-src|child-src/);
  const at = lines.indexOf('/school-of-odd/apply/*');
  assert.equal(lines[at + 1], '  ! Content-Security-Policy');
  assert.match(lines[at + 3], /script-src 'self' [^;]*'sha256-/);
  assert.doesNotMatch(lines.join('\n'), /connect-src [^;]*blob:/);
  assert.doesNotMatch(lines[at + 3], /stripe|behold/);
});

test('refuses a policy longer than Cloudflare accepts', () => {
  assert.throws(() => headersFile(Array(40).fill(sha('x'))), /over 2000/);
});

test('no page that is changed without a new document has a policy of its own', () => {
  // soft-nav.ts: the next page keeps the policy of the one it was opened from.
  // How long a film is kept is no policy: only the blocks that set one count.
  const patterns = headersFile([])
    .split(/\n(?=\/)/)
    .filter((block) => /-Policy:/.test(block))
    .map((block) => block.split('\n')[0]);
  assert.deepEqual(
    patterns.filter((p) => p.startsWith('/school-of-odd')),
    ['/school-of-odd/apply/*'],
  );
});

test("stamps each film and sound with its size for the video Worker's ranges", async () => {
  const dir = await mkdtemp(join(tmpdir(), 'headers-'));
  await mkdir(join(dir, 'video'));
  await writeFile(join(dir, 'video', 'a.mp4'), Buffer.alloc(1234));
  await mkdir(join(dir, 'audio'));
  await writeFile(join(dir, 'audio', 'a.m4a'), Buffer.alloc(56));
  await mkdir(join(dir, 'school-of-odd'));
  await writeFile(join(dir, 'school-of-odd', 'intro-v3.mp4'), Buffer.alloc(78));
  await writeFile(join(dir, 'school-of-odd', 'boot.js'), 'x');
  const videos = await videoSizes(dir);
  assert.deepEqual(videos, [
    ['/video/a.mp4', 1234],
    ['/audio/a.m4a', 56],
    ['/school-of-odd/intro-v3.mp4', 78],
  ]);
  assert.match(headersFile([], videos), /\n\/video\/a\.mp4\n {2}X-Asset-Size: 1234\n/);
});

test('opens the camera and microphone on the application form only', () => {
  const lines = headersFile(["'sha256-abc'"]).split('\n');
  const at = lines.indexOf('/school-of-odd/apply/*');
  assert.equal(lines[at + 2], '  ! Permissions-Policy');
  assert.match(lines[at + 4], /camera=\(self\), microphone=\(self\)/);
  const site = lines.slice(0, lines.indexOf('')).find((l) => l.includes('Permissions-Policy'));
  assert.match(site, /camera=\(\), microphone=\(\)/);
  assert.match(lines[at + 3], /media-src 'self' blob:/);
  assert.doesNotMatch(
    lines.find((l) => l.includes('Content-Security-Policy')),
    /media-src/,
  );
});
