/*
  School of ODD: Forta as solid letters, for the hero wordmark and the sign
  over the door.

  school-of-odd-solid.json holds only the letters the name needs: how each is
  drawn, and what would take a phone long to work out about it. It is made by
  scripts/bake-school-solid.mjs from scripts/school-of-odd-glyphs.json, which
  is src/assets/fonts/forta-regular.ttf through three's TTFLoader
  (`new TTFLoader().parse(buffer)`, keep the glyphs of the name, with both an
  "s" and an "S"). A different name needs both made again; a letter the file
  lacks is left out of the line.
*/
import type { BufferGeometry } from 'three';
import data from './school-of-odd-solid.json';
import { outline, standUp, type Baked, type Cut } from './school-of-odd-solid';
import { MARK_H, MARK_PATH, MARK_W } from './stage-mark';

const drawn = data.letters as Record<string, { wide: number; drawing: string } | undefined>;
// How finely a curve and an edge are cut (GRADES in the script that bakes them).
const GRADES = {
  fine: { curves: 10, steps: 3 },
  touch: { curves: 6, steps: 2 },
};
/** The words' cap height, for a size of 1: every letter of Forta stands that tall. */
export const CAP = 1.05;

export interface Letter {
  geometry: BufferGeometry;
  /** Its edges as lines, made when asked for and then kept. */
  edges: () => BufferGeometry;
  /** Which word it belongs to. */
  word: number;
  /** The official mark, standing for a word. */
  mark: boolean;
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
  {
    size,
    depth,
    bevel = 0,
    grade = 'fine',
    mark,
  }: {
    size: number;
    depth: number;
    bevel?: number;
    grade?: keyof typeof GRADES;
    /** The word the official joined mark stands for: one solid, not letters. */
    mark?: string;
  },
  rest: () => Promise<unknown>,
) {
  const made = new Map<string, Pick<Letter, 'geometry' | 'edges'>>();
  const make = async (ch: string) => {
    let solid = made.get(ch);
    if (solid) return solid;
    const baked = (data.grades[grade] as Record<string, Baked>)[ch]!;
    const scale = (ch === 'mark' ? CAP / MARK_H : data.unit) * size;
    const cut: Cut = {
      ...GRADES[grade],
      ...(bevel ? {} : { steps: 0 }),
      drawing: ch === 'mark' ? MARK_PATH : drawn[ch]!.drawing,
      size: scale,
      depth,
      bevel,
      dx: (ch === 'mark' ? -MARK_W * scale : -wide(ch)) / 2,
      dy: (ch === 'mark' ? CAP / 2 : -0.527) * size,
      turned: ch === 'mark',
    };
    let lines: BufferGeometry | undefined;
    solid = { geometry: standUp(baked, cut), edges: () => (lines ??= outline(baked, cut)) };
    made.set(ch, solid);
    await rest();
    return solid;
  };
  const wide = (ch: string) =>
    ch === 'mark' ? (MARK_W * CAP * size) / MARK_H : (drawn[ch]?.wide ?? 0) * size;
  const words = text
    .split(' ')
    .map((w) => (w === mark ? ['mark'] : [...w].filter((ch) => drawn[ch])));
  const widths = words.map((w) => w.reduce((sum, ch) => sum + wide(ch), 0));
  const width = widths.reduce((a, b) => a + b, 0) + wide(' ') * (words.length - 1);
  const letters: Letter[] = [];
  let cursor = -width / 2;
  for (const [word, w] of words.entries()) {
    let own = -(widths[word] ?? 0) / 2;
    for (const ch of w) {
      const cw = wide(ch);
      letters.push({
        ...(await make(ch)),
        word,
        mark: ch === 'mark',
        x: cursor + cw / 2,
        wx: own + cw / 2,
      });
      cursor += cw;
      own += cw;
    }
    cursor += wide(' ');
  }
  return { letters, width, widths };
}
