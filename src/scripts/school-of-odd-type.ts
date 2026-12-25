/*
  School of ODD: Forta as solid letters, for the hero wordmark and the sign
  over the door.

  school-of-odd-glyphs.json holds only the letters the name needs, in
  three.js's typeface format. It is made from src/assets/fonts/forta-regular.ttf
  with three's TTFLoader (`new TTFLoader().parse(buffer)`, keep the glyphs of
  the name, with both an "s" and an "S"). A different name needs the file made
  again; a letter the file lacks is left out of the line.
*/
import { ExtrudeGeometry } from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import data from './school-of-odd-glyphs.json';

const font = new Font(data as unknown as ConstructorParameters<typeof Font>[0]);
const advance = data.glyphs as Record<string, { ha: number } | undefined>;

export interface Letter {
  geometry: ExtrudeGeometry;
  /** Which word it belongs to. */
  word: number;
  /** Its centre on the line, and on its own word, each centred on 0. */
  x: number;
  wx: number;
}

/**
  Solid letters for a line of text, set with the font's own spacing. A letter
  that comes twice is one geometry. `rest` is waited for after each one made.
*/
export async function setLine(
  text: string,
  size: number,
  depth: number,
  rest: () => Promise<unknown>,
  bevel = 0,
  // How finely a curve and an edge are cut.
  fine = { curveSegments: 10, bevelSegments: 3 },
  replacement?: { word: string; geometry: ExtrudeGeometry; width: number },
) {
  const made = new Map<string, ExtrudeGeometry>();
  const scale = size / data.resolution;
  const wide = (ch: string) => (advance[ch]?.ha ?? 0) * scale;
  // three.js throws on a letter the font file lacks, so those are dropped.
  const words = text.split(' ').map((w) => [...w].filter((ch) => advance[ch]).join(''));
  const widths = words.map((w) =>
    replacement && w === replacement.word
      ? replacement.width
      : [...w].reduce((sum, ch) => sum + wide(ch), 0),
  );
  const width = widths.reduce((a, b) => a + b, 0) + wide(' ') * (words.length - 1);
  const letters: Letter[] = [];
  let cursor = -width / 2;
  for (const [word, w] of words.entries()) {
    if (replacement && w === replacement.word) {
      letters.push({
        geometry: replacement.geometry,
        word,
        x: cursor + replacement.width / 2,
        wx: 0,
      });
      cursor += replacement.width + wide(' ');
      continue;
    }
    let own = -(widths[word] ?? 0) / 2;
    for (const ch of w) {
      const cw = wide(ch);
      let geometry = made.get(ch);
      if (!geometry) {
        geometry = new ExtrudeGeometry(font.generateShapes(ch, size), {
          depth,
          ...fine,
          bevelEnabled: bevel > 0,
          bevelThickness: bevel,
          bevelSize: bevel,
        });
        // Forta is one height throughout: every letter stands 1.05 of the size.
        geometry.translate(-cw / 2, -size * 0.527, -depth / 2);
        made.set(ch, geometry);
        await rest();
      }
      letters.push({ geometry, word, x: cursor + cw / 2, wx: own + cw / 2 });
      cursor += cw;
      own += cw;
    }
    cursor += wide(' ');
  }
  return { letters, width, widths };
}
