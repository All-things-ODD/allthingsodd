/**
 * The files of the field of pictures (/pictures/), made at build time.
 *
 * A width is meant for a 3:2 picture; others get the width that gives them the
 * same area, so an upright one is no sharper and no heavier than a wide one.
 * AVIF for the browsers that read it, one WebP for those that do not. Five files a
 * picture and no more: every one of them is made anew in a cold build.
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';

const AVIF = [
  [140, 45],
  [280, 45],
  [560, 48],
  [1200, 56],
] as const;
const WEBP = [[720, 70]] as const;

export interface PictureFiles {
  /** The part every address of the picture begins with. */
  base: string;
  /** [width, the rest of the address], smallest first. */
  avif: [number, string][];
  webp: [number, string][];
  /** The largest WebP: the picture itself, for whoever has no script. */
  file: string;
}

/**
 * What is known of a picture, read from a copy: Astro publishes the original
 * of every image a page has read anything of, and nobody asks for these.
 */
export const facts = (src: ImageMetadata): ImageMetadata =>
  (src as ImageMetadata & { clone?: ImageMetadata }).clone ?? src;

export async function pictureFiles(src: ImageMetadata): Promise<PictureFiles> {
  const own = facts(src);
  const even = Math.sqrt(own.width / own.height / 1.5);
  const make = async (format: 'avif' | 'webp', sizes: readonly (readonly [number, number])[]) => {
    const seen = new Set<number>();
    const out: [number, string][] = [];
    for (const [w, quality] of sizes) {
      const width = Math.min(own.width, Math.round(w * even));
      if (seen.has(width)) continue;
      seen.add(width);
      out.push([width, (await getImage({ src, width, format, quality })).src]);
    }
    return out;
  };
  const [avif, webp] = await Promise.all([make('avif', AVIF), make('webp', WEBP)]);
  const all = [...avif, ...webp].map(([, url]) => url);
  let cut = all[0].length;
  while (cut && !all.every((u) => u.startsWith(all[0].slice(0, cut)))) cut--;
  const rest = (list: [number, string][]) =>
    list.map(([w, u]) => [w, u.slice(cut)] as [number, string]);
  return {
    base: all[0].slice(0, cut),
    avif: rest(avif),
    webp: rest(webp),
    file: webp[webp.length - 1][1],
  };
}
