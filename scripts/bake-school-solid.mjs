/**
 * School of ODD: the wordmark's solids, worked out here and not on the
 * visitor's phone (2026-12-26).
 *
 *   node scripts/bake-school-solid.mjs           # writes src/scripts/school-of-odd-solid.json
 *   node scripts/bake-school-solid.mjs --light   # also the room's light, in a real browser
 *
 * What the 3D library does with a letter (points, bevels, the triangles of its face, the edges that show) takes a slow phone a quarter of a second for the mark alone, while the
 * hero's film is running. None of it depends on the visitor. Kept here are the
 * two slow parts, the faces' triangles and the edges;
 * school-of-odd-solid.ts stands the solid up with them.
 *
 * Run it again when the glyphs, the mark's outline, a bevel or a size below
 * changes. school-solid.test.mjs says when it was forgotten.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { EdgesGeometry, ExtrudeGeometry, Shape, ShapeUtils, Vector2 } from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { outlines, spread } from '../src/scripts/school-of-odd-solid.ts';
import { MARK_H, MARK_PATH, MARK_W } from '../src/scripts/stage-mark.ts';

const at = (path) => new URL(`../${path}`, import.meta.url);
const SOLID = at('src/scripts/school-of-odd-solid.json');
const LIGHT = at('src/assets/school-of-odd/room-light.txt');

/** A letter's cap height is 1.05 of its size: the mark is drawn to it. */
export const CAP = 1.05;
export const DEPTH = 0.16;
export const BEVEL = 0.022;
/** How finely curves and edges are cut: for a mouse, and for a phone's small letters. */
export const GRADES = {
  fine: { curveSegments: 10, bevelSegments: 3 },
  touch: { curveSegments: 6, bevelSegments: 2 },
};

/** The other end of `list` in school-of-odd-solid.ts. */
const pack = (numbers, step) =>
  Array.from(numbers, (v, i) => {
    const d = i < step ? v : v - numbers[i - step];
    return String.fromCharCode((d < 0 ? -2 * d - 1 : 2 * d) + 35);
  }).join('');

/** How each shape is cut: a letter by its size alone, the mark to the letters' height. */
export function cutOf(data, ch, grade) {
  const cut = {
    curves: grade.curveSegments,
    steps: grade.bevelSegments,
    depth: DEPTH,
    bevel: BEVEL,
  };
  if (ch !== 'mark') {
    const { o, ha } = data.glyphs[ch];
    const size = 1 / data.resolution;
    return { ...cut, drawing: o, size, dx: (-ha * size) / 2, dy: -0.527 };
  }
  const size = CAP / MARK_H;
  return { ...cut, drawing: MARK_PATH, size, dx: (-MARK_W * size) / 2, dy: CAP / 2, turned: true };
}

/** The library's lines (x, y, z of both ends) as pairs of the solid's own points. */
function pairs(cut, lines) {
  const { at } = spread(cut);
  const out = [];
  for (let i = 0; i < lines.length; i += 3) {
    let best = 1;
    let id = 0;
    for (let k = 0; k < at.length; k += 3) {
      const far = Math.hypot(at[k] - lines[i], at[k + 1] - lines[i + 1], at[k + 2] - lines[i + 2]);
      if (far < best) [best, id] = [far, k / 3];
    }
    if (best > 1e-4) throw new Error(`an edge ends ${best} from any point of the solid`);
    out.push(id);
  }
  return out;
}

/** The library's own solids, which the baked ones must equal. */
export function library(data, ch, grade) {
  const options = { depth: DEPTH, ...grade, bevelEnabled: true };
  if (ch !== 'mark') {
    const made = new ExtrudeGeometry(new Font(data).generateShapes(ch, 1), {
      ...options,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
    });
    // Forta is one height throughout: every letter stands 1.05 of the size.
    return made.translate(-data.glyphs[ch].ha / data.resolution / 2, -0.527, -DEPTH / 2);
  }
  const unit = CAP / MARK_H;
  const made = new ExtrudeGeometry(markShape(), {
    ...options,
    depth: DEPTH / unit,
    bevelThickness: BEVEL / unit,
    bevelSize: BEVEL / unit,
  });
  // The drawing's y runs down: turned over into the scene, not mirrored.
  return made
    .scale(unit, unit, unit)
    .rotateX(Math.PI)
    .translate((-MARK_W * unit) / 2, CAP / 2, DEPTH / 2);
}

// The official outline: one closed line of curves (stage-mark.ts).
function markShape() {
  const n = (MARK_PATH.match(/-?[\d.]+/g) ?? []).map(Number);
  const shape = new Shape();
  shape.moveTo(n[0], n[1]);
  for (let i = 2; i + 5 < n.length; i += 6) shape.bezierCurveTo(...n.slice(i, i + 6));
  return shape;
}

export async function glyphs() {
  return JSON.parse(await readFile(at('scripts/school-of-odd-glyphs.json'), 'utf8'));
}

export async function bake() {
  const data = await glyphs();
  const size = 1 / data.resolution;
  const letters = {};
  const grades = {};
  for (const [ch, { ha, o }] of Object.entries(data.glyphs))
    letters[ch] = { wide: ha * size, drawing: o };
  for (const [name, grade] of Object.entries(GRADES)) {
    grades[name] = {};
    for (const ch of [...Object.keys(data.glyphs), 'mark']) {
      // The D and the O are the mark's own, but over the door, which has the fine ones.
      if (ch === ' ' || (name === 'touch' && /[DO]/.test(ch))) continue;
      const cut = cutOf(data, ch, grade);
      // As the library has them: the letters small already, the mark still as drawn.
      const scale = ch === 'mark' ? 1 : cut.size;
      const [outer, ...holes] = outlines(cut).map((r) =>
        Array.from(
          { length: r.length / 2 },
          (_, i) => new Vector2(r[i * 2] * scale, r[i * 2 + 1] * scale),
        ),
      );
      const faces = ShapeUtils.triangulateShape(outer, holes).flat();
      const lines = new EdgesGeometry(library(data, ch, grade), 35).attributes.position.array;
      grades[name][ch] = { faces: pack(faces, 3), edges: pack(pairs(cut, lines), 2) };
    }
  }
  return JSON.stringify({ unit: size, letters, grades });
}

/**
 * The room the metal letters mirror, drawn once here: its walls and lamps, and
 * the blurred copies for duller metal. On the visitor's own graphics card it
 * was four shaders and thirty million samples. It is grey, so one number per
 * point: the half float the card takes, without its last three bits (steps of
 * under a hundredth, finer than a screen shows), as the difference from
 * what its neighbours foretell, one character each. Served as text, so the
 * host packs it.
 */
async function light() {
  const { chromium } = await import('@playwright/test');
  const three = at('node_modules/three/').pathname;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route('http://bake.test/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>',
      });
    return route.fulfill({
      contentType: 'text/javascript',
      body: await readFile(three + pathname),
    });
  });
  await page.goto('http://bake.test/');
  const { w, h, list } = await page.evaluate(async () => {
    const { PMREMGenerator, WebGLRenderer } =
      await import('http://bake.test/build/three.module.js');
    const { RoomEnvironment } =
      await import('http://bake.test/examples/jsm/environments/RoomEnvironment.js');
    const renderer = new WebGLRenderer();
    const made = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04, 0.1, 100, {
      size: 128,
    });
    const all = new Uint16Array(made.width * made.height * 4);
    renderer.readRenderTargetPixels(made, 0, 0, made.width, made.height, all);
    return { w: made.width, h: made.height, list: Array.from(all.filter((_, i) => i % 4 === 0)) };
  });
  await browser.close();
  const seen = list.map((v) => (v + 4) >> 3);
  let text = '';
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const a = x ? seen[i - 1] : 0;
      const b = y ? seen[i - w] : 0;
      const c = x && y ? seen[i - w - 1] : 0;
      const d = seen[i] - Math.max(Math.min(a, b), Math.min(Math.max(a, b), a + b - c));
      text += String.fromCharCode((d < 0 ? -2 * d - 1 : 2 * d) + 35);
    }
  return text;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { format, resolveConfig } = await import('prettier');
  const style = await resolveConfig(SOLID);
  await writeFile(SOLID, await format(await bake(), { ...style, filepath: 'solid.json' }));
  if (process.argv.includes('--light')) await writeFile(LIGHT, await light());
}
