// Astro integration: writes dist/_headers, which Cloudflare's static assets
// (wrangler.jsonc) attach to every response. Surge ignores the file.
//
// The Content-Security-Policy allows inline scripts by SHA-256 only, so an
// inline script that this build did not produce runs nowhere. The hashes are
// computed from the HTML being deployed, which is why they cannot go stale.
// Inline STYLES stay allowed: 200+ style="" attributes carry layout values,
// and injected CSS cannot run code.
//
// It also stamps each film with its size (X-Asset-Size): the asset store does
// not tell worker/video-range.js how long a file is, and a range answer needs it.

import { createHash } from 'node:crypto';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every origin outside the site that a page loads from or talks to. A new
// third party goes in here first, or browsers will refuse it.
// Stripe: docs.stripe.com/security/guide#content-security-policy (Stripe.js,
// embedded Checkout, Link). GA4: Google's tag platform CSP guide. Turnstile:
// challenges.cloudflare.com. Meta Pixel: fbevents.js from connect.facebook.net,
// hits to www.facebook.com/tr (img-src already allows https:). Forms API: *.ronny-507.workers.dev (production
// and staging Workers). Instagram wall: feeds.behold.so plus images (https:).
const POLICY = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    'https://www.googletagmanager.com',
    'https://js.stripe.com',
    'https://*.js.stripe.com',
    'https://checkout.stripe.com',
    'https://challenges.cloudflare.com',
    'https://connect.facebook.net',
  ],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:', 'https:'],
  // No font-src or media-src: both fall back to default-src 'self', and the
  // line below has no characters to spare.
  'connect-src': [
    "'self'",
    'https://*.ronny-507.workers.dev',
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.googletagmanager.com',
    'https://*.g.doubleclick.net',
    'https://*.google.com',
    'https://www.facebook.com',
    'https://connect.facebook.net',
    'https://api.stripe.com',
    'https://checkout.stripe.com',
    'https://link.com',
    'https://*.link.com',
    'https://feeds.behold.so',
    'https://challenges.cloudflare.com',
  ],
  'frame-src': [
    'https://js.stripe.com',
    'https://*.js.stripe.com',
    'https://hooks.stripe.com',
    'https://checkout.stripe.com',
    'https://link.com',
    'https://*.link.com',
    'https://challenges.cloudflare.com',
  ],
  'form-action': ["'self'", 'https://oddfest.beehiiv.com'],
  'base-uri': ["'self'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'upgrade-insecure-requests': [],
};

// The School of ODD's application has a policy line of its own: the form plays
// back a video answer the applicant has just recorded (2026-12-23), a blob: URL
// in a <video>, so media-src names it, and it loads nothing from the shop's or
// the Instagram wall's origins. The School's front page has the site's policy
// (2026-12-25): a page opened from it by soft-nav.ts keeps the policy it came
// with, and ODDspace's Instagram wall was refused there.
const SCHOOL = { 'media-src': ["'self'", 'blob:'] };
// The 3D building there is unpacked by a WebAssembly decoder. No page may run
// WebAssembly: the decoder is a worker, and a worker goes by the headers of its
// own file (src/scripts/school-of-odd-unpack.ts), whichever page started it.
// 'wasm-unsafe-eval' allows WebAssembly only, not eval.
const UNPACK_POLICY =
  "  Content-Security-Policy: default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'self'";
const NOT_ON_SCHOOL = /stripe\.com|link\.com|behold\.so/;

function policyLine(scriptHashes, extra = {}, drop = /^$/) {
  const all = { ...POLICY };
  for (const name of Object.keys(extra)) all[name] ??= [];
  const policy = Object.entries(all)
    .map(([name, values]) =>
      [
        name,
        ...[...values, ...(extra[name] ?? [])].filter((v) => !drop.test(v)),
        ...(name === 'script-src' ? scriptHashes : []),
      ].join(' '),
    )
    .join('; ');
  return `  Content-Security-Policy: ${policy}`;
}

const HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  // Not for safety: the page a pointer rests on is fetched before the press
  // (public/speculation-rules.json; Chromium, the others ignore it).
  'Speculation-Rules': '"/speculation-rules.json"',
};

// Cloudflare's own limit for one line of _headers.
// ponytail: one site-wide policy, so every inline script costs ~52 characters
// of it. The build is at 1,983 characters, the deploy's (PUBLIC_LEGACY_REDIRECT)
// and a pull request's alike since 2026-12-25: the next inline script or origin
// fails both. The fix is fewer inline scripts or a per-page <meta> policy.
const MAX_LINE = 2000;
/** A day, and another month while the browser looks for a newer one. */
const FILMS = 'public, max-age=86400, stale-while-revalidate=2592000';

async function htmlFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith('.html'))
    .map((e) => join(e.parentPath, e.name));
}

/** SHA-256 sources for every executable inline script in the build. */
export async function inlineScriptHashes(dir) {
  const hashes = new Set();
  for (const file of await htmlFiles(dir)) {
    // Comments first: one in <head> mentions "<script>" in its prose.
    const html = (await readFile(file, 'utf8')).replace(/<!--[\s\S]*?-->/g, '');
    for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/\ssrc=/.test(attrs)) continue;
      // Data blocks (JSON-LD) are not scripts and CSP does not apply to them.
      if (/type="application\/(ld\+)?json"/.test(attrs)) continue;
      hashes.add(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);
    }
  }
  return [...hashes].sort();
}

/** [url path, bytes] for every file under dist/video and dist/audio. */
export async function videoSizes(dir) {
  const found = [];
  for (const kind of ['video', 'audio', 'school-of-odd']) {
    const entries = await readdir(join(dir, kind), { withFileTypes: true }).catch(() => []);
    for (const e of entries)
      if (e.isFile() && (kind !== 'school-of-odd' || /^intro.*\.mp4$/.test(e.name)))
        found.push([`/${kind}/${e.name}`, (await stat(join(dir, kind, e.name))).size]);
  }
  return found;
}

export function headersFile(scriptHashes, videos = []) {
  const lines = [
    '/*',
    ...Object.entries(HEADERS).map(([k, v]) => `  ${k}: ${v}`),
    policyLine(scriptHashes),
    '',
    // Cloudflare runs matching rules in byte order of their patterns, so /*
    // always runs first, and a rule's "!" runs before its own headers: this
    // removes the site-wide policy, then sets the page's own.
    // The application form records a video answer in the page, so this one
    // address may ask for the camera and microphone. Everywhere else they
    // stay switched off.
    '/school-of-odd/apply/*',
    '  ! Content-Security-Policy',
    '  ! Permissions-Policy',
    policyLine(scriptHashes, SCHOOL, NOT_ON_SCHOOL),
    '  Permissions-Policy: camera=(self), microphone=(self), geolocation=(), browsing-topics=()',
    '',
    // Content-hashed file names: safe to cache for a year.
    '/_astro/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    // The logo sprites carry a hash of their contents in their names too
    // (src/lib/logo-sprite.ts).
    '/sprites/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    // After /* and /_astro/* in Cloudflare's order, like the pages above.
    // Films and sound: a phone asks for one in many pieces, and asked the server
    // about every piece whether it had changed. A new cut gets a new name.
    ...['/video/*', '/audio/*', '/school-of-odd/intro*'].flatMap((path) => [
      path,
      `  Cache-Control: ${FILMS}`,
      '',
    ]),
    '/_astro/school-of-odd-unpack*',
    '  ! Content-Security-Policy',
    UNPACK_POLICY,
    '',
    ...videos.flatMap(([path, size]) => [path, `  X-Asset-Size: ${size}`, '']),
  ];
  const long = lines.find((l) => l.length > MAX_LINE);
  if (long) throw new Error(`_headers line is ${long.length} characters, over ${MAX_LINE}`);
  return lines.join('\n');
}

export default function securityHeaders() {
  return {
    name: 'security-headers',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const out = fileURLToPath(dir);
        const hashes = await inlineScriptHashes(out);
        const videos = await videoSizes(out);
        await writeFile(join(out, '_headers'), headersFile(hashes, videos));
        logger.info(
          `_headers written, ${hashes.length} inline script hashes, ${videos.length} film sizes`,
        );
      },
    },
  };
}
