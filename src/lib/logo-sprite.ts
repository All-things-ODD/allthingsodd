/**
 * Many small logos in one file (2026-12-29).
 *
 * A row of logos is a request per logo. On About the funders and the press
 * stand near the top since the refinement, so their fourteen files were asked
 * for in the page's first seconds and the page went over its line for files
 * (scripts/perf-budget.mjs). Here they become one SVG, each logo a `<view>`
 * in it, and the page still shows each as an `<img>` of its own:
 *
 *   <img src="/sprites/about-3f9a1c2b.svg#hs" alt="Helsingin Sanomat" …>
 *
 * so the alt text, the sizes, the lazy loading and LogoStrip's CSS (the
 * filter that makes every logo one paper-coloured shape) are what they were.
 * The fragment is not part of the request: fourteen images, one file.
 *
 * - Same origin and an image, so the site's policy needs nothing new
 *   (img-src 'self'), and no script or style comes with it.
 * - The file's name carries a hash of its contents and is cached for good
 *   (scripts/security-headers.mjs); a changed logo is a new name.
 * - Nothing is kept by hand: the sets below are read from the content, and
 *   src/pages/sprites/[sprite].svg.ts writes one file per set at build.
 *
 * To give another page's row one file: add its set to `sets()` and pass
 * `sprite` to its LogoStrip.
 */
import { createHash } from 'node:crypto';
import type { ImageMetadata } from 'astro';
import { getEntry } from 'astro:content';

export interface SpriteLogo {
  name: string;
  logo: ImageMetadata;
}
export interface LogoSprite {
  /** The file, as the page asks for it. */
  href: string;
  /** One logo in it, for an `<img src>`. */
  src: (logo: ImageMetadata) => string;
}

const files = import.meta.glob<string>('../assets/{press,partners}/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const byName = new Map(Object.entries(files).map(([path, svg]) => [path.split('/').pop()!, svg]));

/** The file a logo was read from: its name without the build's hash. */
const fileOf = (logo: ImageMetadata) => {
  const last = logo.src.split('?')[0].split('/').pop()!;
  if (byName.has(last)) return last;
  const plain = last.replace(/\.[\w-]{8}\.svg$/, '.svg');
  if (byName.has(plain)) return plain;
  throw new Error(`logo-sprite: no source SVG found for ${logo.src}`);
};
const idOf = (file: string) =>
  file
    .replace(/\.svg$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

/** The sets that are one file each, by the name of the page they are for. */
export async function sets(): Promise<Record<string, { [group: string]: SpriteLogo[] }>> {
  const site = (await getEntry('site', 'global'))?.data;
  return {
    about: {
      supportedBy: site?.supportedBy ?? [],
      press: (site?.featuredIn ?? []).filter((item) => item.pressCoverage).slice(0, 12),
    },
  };
}

// A gap between one logo and the next, so that no edge of a neighbour shows.
const GAP = 16;

function build(name: string, logos: SpriteLogo[]) {
  const seen = new Set<string>();
  let y = 0;
  const parts: string[] = [];
  for (const { logo } of logos) {
    const file = fileOf(logo);
    const id = idOf(file);
    if (seen.has(id)) continue;
    seen.add(id);
    const svg = byName.get(file)!;
    const open = svg.match(/<svg\b[^>]*>/)?.[0] ?? '';
    const box = open
      .match(/viewBox="([^"]+)"/)?.[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const [bx, by, w, h] = box ?? [0, 0, logo.width, logo.height];
    // Each logo's own ids (its clip paths) are told apart from the others'.
    const inner = svg
      .slice(svg.indexOf(open) + open.length, svg.lastIndexOf('</svg>'))
      .replace(/\bid="([^"]+)"/g, `id="${id}-$1"`)
      .replace(/url\(#([^)]+)\)/g, `url(#${id}-$1)`)
      .replace(/\b(xlink:href|href)="#([^"]+)"/g, `$1="#${id}-$2"`);
    parts.push(
      `<view id="${id}" viewBox="0 ${y} ${w} ${h}"/>` +
        `<svg x="0" y="${y}" width="${w}" height="${h}" viewBox="${bx} ${by} ${w} ${h}">${inner}</svg>`,
    );
    y += h + GAP;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${parts.join('')}</svg>`;
  const hash = createHash('sha256').update(svg).digest('hex').slice(0, 8);
  return { file: `${name}-${hash}.svg`, svg };
}

/** Every sprite of the site: its file name and its contents. */
export async function sprites() {
  return Object.entries(await sets()).map(([name, groups]) =>
    build(name, Object.values(groups).flat()),
  );
}

/** One set's logos, and the sprite to show them from. */
export async function logoSprite(name: string) {
  const groups = (await sets())[name];
  if (!groups) throw new Error(`logo-sprite: no set called ${name}`);
  const href = `/sprites/${build(name, Object.values(groups).flat()).file}`;
  const sprite: LogoSprite = { href, src: (logo) => `${href}#${idOf(fileOf(logo))}` };
  return { groups, sprite };
}
