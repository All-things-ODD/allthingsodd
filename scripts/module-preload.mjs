/**
 * Names every file a page's scripts import in the page itself (2026-12-25).
 *
 * A browser finds a script's imports only when it has the script, so on a
 * phone with a bad line they cost one more round trip after the page was
 * already drawn: 0.6 s and more in which nothing on it answers. With a
 * modulepreload for each they come side by side with the script. Only static
 * imports: what is loaded later (`import()`) is loaded later on purpose. The
 * one exception is a script that comes in two makes, one for a finger and one
 * for a mouse (stage-start.ts): each is named for its own kind of machine.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STATIC = /(?:\bfrom|\bimport)\s*["'](\.\.?\/[^"']+\.js)["']/g;
const LATER = /\bimport\(\s*["'`](\.\.?\/[^"'`]+\.js)["'`]\s*\)/g;
/** The same question as TOUCH in src/scripts/screen.ts. */
const FINGER = '(hover: none) and (pointer: coarse)';
/** @type {[RegExp, string][]} */
const MAKES = [
  [/\/stage-touch\./, FINGER],
  [/\/scroll-stage\./, `not all and ${FINGER}`],
];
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
        const imports = (url, how = STATIC) => {
          const key = `${how === STATIC ? '' : 'later '}${url}`;
          let list = known.get(key);
          if (!list) {
            list = readFile(path.join(root, url), 'utf8').then(
              (code) =>
                [...code.matchAll(how)].map((m) => path.posix.join(path.posix.dirname(url), m[1])),
              () => [],
            );
            known.set(key, list);
          }
          return list;
        };
        /** A script and all it imports. @param {Iterable<string>} urls */
        const whole = async (urls) => {
          const all = new Set(urls);
          for (const url of all) for (const next of await imports(url)) all.add(next);
          return all;
        };
        for (const name of await readdir(root, { recursive: true })) {
          if (!name.endsWith('.html')) continue;
          const file = path.join(root, name);
          const html = await readFile(file, 'utf8');
          const own = [...html.matchAll(SCRIPT)].map((m) => m[1]);
          const all = await whole(own);
          /** @type {{ media: string, urls: Set<string> }[]} */
          const makes = [];
          for (const url of own)
            for (const next of await imports(url, LATER)) {
              const make = MAKES.find(([name]) => name.test(next));
              if (make) makes.push({ media: make[1], urls: await whole([next]) });
            }
          // What every make of it needs is for every machine.
          for (const url of makes[0]?.urls ?? [])
            if (makes.every((m) => m.urls.has(url))) all.add(url);
          own.forEach((url) => all.delete(url));
          if (!all.size && !makes.length) continue;
          // A page that opens on a picture lets it go first: side by side with
          // the scripts it came 0.9 s later (ODDfest, 1.6 Mbit/s).
          const low = html.includes('fetchpriority="high"') ? ' fetchpriority="low"' : '';
          /** @param {string} url */
          const link = (url, media = '') =>
            `<link rel="modulepreload" href="${url}"${media && ` media="${media}"`}${low}>`;
          const links = [
            ...[...all].map((url) => link(url)),
            ...makes.flatMap(({ media, urls }) =>
              [...urls].filter((url) => !all.has(url)).map((url) => link(url, media)),
            ),
          ].join('');
          await writeFile(
            file,
            html.replace('</head>', () => `${links}</head>`),
          );
        }
      },
    },
  };
}
