/**
 * A film's still as AVIF, for a <source> before the WebP or JPEG one. The
 * homepage stage and the page itself ask for it here, so that they name the
 * same files and the page opens on one that is already in the cache.
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';

export const avifSet = async (src: ImageMetadata, widths: number[]) =>
  (await getImage({ src, widths, sizes: '100vw', format: 'avif', quality: 65 })).srcSet.attribute;

/** The upright one a phone starts from. */
export const tallPoster = async (src?: ImageMetadata) =>
  src && (await getImage({ src, format: 'avif', quality: 65 })).src;
