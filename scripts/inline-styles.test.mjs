import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bare, inlined } from './inline-styles.mjs';

const link = '<link rel="stylesheet" href="/_astro/a.css">';
test('a sheet stands in the page and says which file it was', () => {
  assert.equal(
    inlined(`<head>${link}</head>`, () => 'a{content:"$&"}'),
    '<head><style data-from="/_astro/a.css">a{content:"$&"}</style></head>',
  );
});
test('a sheet that cannot stand in a page stays a file', () => {
  for (const css of ['a{background:url(./b.png)}', '@import "b.css";', 'a{content:"</style>"}'])
    assert.equal(
      inlined(link, () => css),
      link,
    );
});
test('a script loses its comments and nothing else', () => {
  assert.equal(
    bare("// one\nvar a = 'https://x'; // two\n  /** three */\n  a();\n"),
    "var a = 'https://x'; // two\na();",
  );
});
