// A script gets a knob's value from its own call and not from the styles
// (src/scripts/tuning.ts), so the two have to say the same.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../src/', import.meta.url);
const css = readFileSync(new URL('styles/tuning.css', root), 'utf8').replace(/\/\*[^]*?\*\//g, '');
const inMs = (v) => {
  const m = /^(-?[\d._]+)(ms|s)?$/.exec(v.trim());
  return m ? Number(m[1].replaceAll('_', '')) * (m[2] === 's' ? 1000 : 1) : NaN;
};
const file = new Map(
  [...css.matchAll(/(--tune-[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]),
);

test('every knob a script asks for has the value of tuning.css', () => {
  let seen = 0;
  for (const f of readdirSync(root, { recursive: true })) {
    if (!/\.(ts|astro)$/.test(f)) continue;
    const text = readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8');
    for (const [, name, or] of text.matchAll(
      /\b(?:ms|num)\(\s*'(--tune-[a-z0-9-]+)',\s*([^),]+?)\s*,?\s*\)/g,
    )) {
      seen++;
      assert.ok(file.has(name), `${f} asks for ${name}, which is not in tuning.css`);
      assert.equal(inMs(or), inMs(file.get(name)), `${name} in ${f} and in tuning.css`);
    }
  }
  assert.ok(seen > 40, `only ${seen} calls found: has the way they are written changed?`);
  // Asked for by a name put together from the scene's (stage-story.ts).
  for (const [name, v] of file)
    if (name.startsWith('--tune-enter-')) assert.equal(inMs(v), 0, name);
});
