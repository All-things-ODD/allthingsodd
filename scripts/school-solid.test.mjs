// The wordmark's baked solids, against what three.js makes of the same shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { EdgesGeometry } from 'three';
import { GRADES, bake, cutOf, glyphs, library } from './bake-school-solid.mjs';
import { outline, standUp } from '../src/scripts/school-of-odd-solid.ts';

const kept = await readFile(
  new URL('../src/scripts/school-of-odd-solid.json', import.meta.url),
  'utf8',
);
const { grades } = JSON.parse(kept);
const data = await glyphs();

const same = (is, want, by, what) => {
  assert.equal(is.length, want.length, `${what}: how many`);
  let worst = 0;
  for (let i = 0; i < is.length; i++) worst = Math.max(worst, Math.abs(is[i] - want[i]));
  assert.ok(worst < by, `${what}: off by ${worst}`);
};

test('is what the script makes today', async () => {
  assert.deepEqual(
    JSON.parse(kept),
    JSON.parse(await bake()),
    'run node scripts/bake-school-solid.mjs',
  );
});

for (const [name, grade] of Object.entries(GRADES))
  for (const [ch, baked] of Object.entries(grades[name]))
    test(`${ch}, ${name}`, () => {
      const cut = cutOf(data, ch, grade);
      const is = standUp(baked, cut);
      const want = library(data, ch, grade);
      same(is.attributes.position.array, want.attributes.position.array, 1e-6, 'points');
      // Of a triangle too thin to see, the way it faces is rounding.
      const [p, a, b] = [is, is, want].map((g, i) => g.attributes[i ? 'normal' : 'position'].array);
      for (let i = 0; i < p.length; i += 9) {
        const [ux, uy, uz, vx, vy, vz] = [3, 4, 5, 6, 7, 8].map((k) => p[i + k] - p[i + (k % 3)]);
        const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
        if (area > 1e-7) same(a.subarray(i, i + 9), b.subarray(i, i + 9), 5e-3, `normal ${i}`);
      }
      assert.deepEqual(is.groups, want.groups);
      want.computeBoundingSphere();
      assert.ok(Math.abs(is.boundingSphere.radius - want.boundingSphere.radius) < 1e-5);
      const lines = new EdgesGeometry(want, 35).attributes.position.array;
      same(outline(baked, cut).attributes.position.array, lines, 1e-4, 'edges');
    });
