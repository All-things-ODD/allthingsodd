/**
 * Every page comes with its own styles in it (2026-12-26). As files they were
 * a round trip of their own between the page and its first words: on a slow
 * phone line (1.6 Mbit/s, 150 ms) the homepage's first picture came at 1.25 s,
 * and at 0.6 s with the styles in the page. The same goes for page-scope.js,
 * which has to run before anything else.
 *
 * Each block says which file it was (`data-from`), so that soft-nav.ts, which
 * puts one page in place of another, still knows the ones it has. The files
 * stay in the build for pages that were open when a new version went up.
 * Inline styles are allowed by the policy as it is, and the script's hash is
 * counted with the others, so this comes before security-headers.mjs.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHEET = /<link rel="stylesheet" href="(\/_astro\/[^"?]+\.css)">/g;
const SCOPE = '<script src="/page-scope.js"></script>';

/** A script without the lines that are only a comment. @param {string} code */
export const bare = (code) =>
  code
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//') && !/^\/\*\*.*\*\/$/.test(line))
    .join('\n');

/**
 * @param {string} html
 * @param {(url: string) => string} read what a file of the build has in it
 */
export const inlined = (html, read) =>
  html
    .replace(SCOPE, () => `<script data-scope>${bare(read('/page-scope.js'))}</script>`)
    .replace(SHEET, (link, url) => {
      const css = read(url);
      // Nothing in a sheet may end the block it stands in, and an address from
      // the file's own folder would mean another place from the page's.
      if (/<\/style/i.test(css) || /url\(["']?\.{1,2}\//.test(css) || css.includes('@import'))
        return link;
      return `<style data-from="${url}">${css}</style>`;
    });

export default function inlineStyles() {
  return {
    name: 'inline-styles',
    hooks: {
      /** @param {{ dir: URL }} options */
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        /** @type {Map<string, string>} */
        const files = new Map();
        const names = await readdir(root, { recursive: true });
        for (const name of names)
          if (name === 'page-scope.js' || /^_astro[\\/][^\\/]+\.css$/.test(name))
            files.set(
              `/${name.split(path.sep).join('/')}`,
              await readFile(path.join(root, name), 'utf8'),
            );
        const read = (/** @type {string} */ url) => {
          const text = files.get(url);
          if (text === undefined) throw new Error(`inline-styles: no ${url} in the build`);
          return text;
        };
        for (const name of names) {
          if (!name.endsWith('.html')) continue;
          const file = path.join(root, name);
          const html = await readFile(file, 'utf8');
          const next = inlined(html, read);
          if (next !== html) await writeFile(file, next);
        }
      },
    },
  };
}
