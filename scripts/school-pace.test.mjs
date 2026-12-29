// The 3D building's pace keeper: who is asked to give something up, and when.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = (
  await readFile(new URL('../src/scripts/school-of-odd-pace.ts', import.meta.url), 'utf8')
)
  .replace(/import \{ num \}.*\n/, 'const num = (_: string, value: number) => value;\n')
  .replace(/export const modest =[\s\S]*?;\n/, 'const modest = false;\n');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { watchPace } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

/** Plays these waits, and says after how many ms the first step was asked for. */
const asked = (waits) => {
  let at = 0;
  let when = null;
  const pace = watchPace([() => void (when ??= at)]);
  for (const wait of [16, ...waits]) pace((at += wait));
  return when;
};
const many = (wait, n) => Array(n).fill(wait);

test('a machine that keeps up is asked for nothing', () => {
  assert.equal(asked(many(16.7, 600)), null);
});
test('two pictures decoded and one spell off screen are not the pace', () => {
  assert.equal(
    asked([...many(16.7, 60), 400, 16.7, 300, ...many(16.7, 60), 60_000, ...many(16.7, 60)]),
    null,
  );
});
test('a second and a half a picture is known within twelve', () => {
  assert.ok(asked(many(1500, 40)) <= 12_000);
});
test('four seconds a picture is the pace too, not a page out of sight', () => {
  assert.ok(asked(many(4000, 20)) <= 30_000);
});
