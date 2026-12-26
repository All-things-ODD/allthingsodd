import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { speculation } from './index.js';

test('the rules for fetching ahead go out under the type browsers read', async () => {
  const env = {
    ASSETS: {
      fetch: async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    },
  };
  const got = await speculation(new Request('https://x.test/speculation-rules.json'), env);
  assert.equal(got.headers.get('Content-Type'), 'application/speculationrules+json');
  assert.equal(await got.text(), '{}');
});

test('the asset store lets the script answer for them, and they are JSON', async () => {
  const at = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  assert.match(await at('../wrangler.jsonc'), /"\/speculation-rules\.json"/);
  // Every film goes by the script, or an iPhone shows none of it.
  assert.match(await at('../wrangler.jsonc'), /"\/school-of-odd\/intro\*"/);
  assert.equal(JSON.parse(await at('../public/speculation-rules.json')).prefetch.length, 1);
});
