/**
 * Lets go of a page that has been left (2026-12-25).
 *
 * src/scripts/soft-nav.ts puts one page in place of another in the same
 * document, and a browser keeps every module that has run for as long as the
 * document lives, with whatever its top level holds: `const banner =
 * document.getElementById(…)` in the consent banner's script kept the whole
 * page it was on, and so did nearly every other one. Twenty changes held
 * twenty pages. Inside a function the same lines hold nothing once they have
 * run and their listeners are gone (public/page-scope.js), so each page
 * script's own lines are put in one here. Only scripts that are run as a page's
 * own; what several of them import runs once and stays.
 */
export default function releasePages() {
  return {
    name: 'release-pages',
    hooks: {
      /** @param {{ updateConfig: (config: object) => void }} options */
      'astro:config:setup': ({ updateConfig }) => {
        updateConfig({ vite: { plugins: [wrap] } });
      },
    },
  };
}

const wrap = {
  name: 'release-pages',
  apply: 'build',
  /**
   * @this {{ parse: (code: string) => { body: { type: string, start: number, end: number }[] } }}
   * @param {string} code
   * @param {{ isEntry: boolean, facadeModuleId: string | null }} chunk
   */
  renderChunk(code, chunk) {
    if (!chunk.isEntry || !/astro&type=script/.test(chunk.facadeModuleId ?? '')) return null;
    const { body } = this.parse(code);
    if (body.some((n) => n.type.startsWith('Export'))) return null;
    const imports = body.filter((n) => n.type === 'ImportDeclaration');
    // They come first in what the bundler writes.
    const from = Math.max(0, ...imports.map((n) => n.end));
    if (!body.some((n) => n.start >= from)) return null;
    return { code: `${code.slice(0, from)}\n(() => {${code.slice(from)}\n})();\n`, map: null };
  },
};
