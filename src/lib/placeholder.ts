/**
 * A photograph's own colours, some hundred bytes in the page itself, under it
 * until it has arrived. On a slow line a fast scroll otherwise passes empty
 * black or white where the pictures will be (2026-12-25). The browser blurs it
 * by drawing it large. For photographs only: a cut-out would show it for good.
 */
import type { ImageMetadata } from 'astro';
import sharp from 'sharp';

const made = new Map<string, Promise<string>>();

const make = async (file: string) => {
  try {
    const small = await sharp(file)
      .rotate()
      .resize(12, 12, { fit: 'inside' })
      .blur(0.8)
      .webp({ quality: 30, smartSubsample: true })
      .toBuffer();
    return `background:url(data:image/webp;base64,${small.toString('base64')}) 50%/cover`;
  } catch {
    return '';
  }
};

/** The style that puts it there, or nothing where the file cannot be read. */
export function placeholder(src: unknown): Promise<string> {
  const file = (src as (ImageMetadata & { fsPath?: string }) | undefined)?.fsPath;
  if (!file) return Promise.resolve('');
  if (!made.has(file)) made.set(file, make(file));
  return made.get(file)!;
}
