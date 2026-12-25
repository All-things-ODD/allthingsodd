/**
 * Names every file a page's scripts import in the page itself (2026-12-25).
 *
 * A browser finds a script's imports only when it has the script, so on a
 * phone with a bad line they cost one more round trip after the page was
 * already drawn: 0.6 s and more in which nothing on it answers. With a
 * modulepreload for each they come side by side with the script. Only static
 * imports: what is loaded later (`import()`) is loaded later on purpose.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STATIC = /(?:\bfrom|\bimport)\s*["'](\.\.?\/[^"']+\.js)["']/g;
const SCRIPT = /<script\b[^>]*\btype="module"[^>]*\bsrc="(\/[^"?]+\.js)"/g;

export default function modulePreload() {
  return {
    name: 'module-preload',
    hooks: {
      /** @param {{ dir: URL }} options */
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        /** @type {Map<string, Promise<string[]>>} */
        const known = new Map();
        /** @param {string} url */
        const imports = (url) => {
          let list = known.get(url);
          if (!list) {
            list = readFile(path.join(root, url), 'utf8').then(
              (code) =>
                [...code.matchAll(STATIC)].map((m) =>
                  path.posix.join(path.posix.dirname(url), m[1]),
                ),
              () => [],
            );
            known.set(url, list);
          }
          return list;
        };
        for (const name of await readdir(root, { recursive: true })) {
          if (!name.endsWith('.html')) continue;
          const file = path.join(root, name);
          const html = await readFile(file, 'utf8');
          const own = [...html.matchAll(SCRIPT)].map((m) => m[1]);
          const all = new Set(own);
          for (const url of all) for (const next of await imports(url)) all.add(next);
          own.forEach((url) => all.delete(url));
          if (!all.size) continue;
          // A page that opens on a picture lets it go first: side by side with
          // the scripts it came 0.9 s later (ODDfest, 1.6 Mbit/s).
          const low = html.includes('fetchpriority="high"') ? ' fetchpriority="low"' : '';
          const links = [...all]
            .map((url) => `<link rel="modulepreload" href="${url}"${low}>`)
            .join('');
          await writeFile(
            file,
            html.replace('</head>', () => `${links}</head>`),
          );
        }
      },
    },
  };
}
