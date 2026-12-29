#!/usr/bin/env node
/**
 * A display headline does not end in a full stop (2026-12-29, Aki). This reads
 * the built pages, because that is where a headline written in a page, set by
 * a component or put together from parts can be seen at all; the content
 * schema checks the fields it knows (content.config.ts, noHeadlineStop).
 *
 * What counts as a headline: every h1, h2 and h3, and anything a component
 * marks with `role="heading"`. A question mark, an exclamation mark, an
 * ellipsis and the stops inside a headline of two sentences are left alone.
 * Legal documents are prose under numbered headings and are not checked.
 *
 *   node scripts/check-headline-stops.mjs [dist]      exits 1 on a find
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? 'dist';
const SKIP = [/^privacy\//, /^tickets\/terms\//, /^oddspace\/code-of-conduct\//, /^brand-book\//];

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith('.html')) files.push(path);
  }
};
walk(root);

const text = (html) =>
  html
    .replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const found = [];
for (const file of files) {
  const page = relative(root, file);
  if (SKIP.some((s) => s.test(page))) continue;
  const html = readFileSync(file, 'utf8');
  const heads = [
    ...html.matchAll(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/g),
    ...html.matchAll(/<(\w+)\b[^>]*role="heading"[^>]*>([\s\S]*?)<\/\1>/g),
  ];
  for (const m of heads) {
    const t = text(m[2]);
    if (/[^.]\.$/.test(t)) found.push({ page, text: t });
  }
}

if (found.length) {
  const seen = new Set();
  for (const f of found) {
    const key = `${f.page}\t${f.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    console.error(`${f.page}: "${f.text}"`);
  }
  console.error(`\n${seen.size} headline(s) end in a full stop. See brand/BRAND-GUIDE.md §3.`);
  process.exit(1);
}
console.log(`check:headlines: no headline ends in a full stop (${files.length} pages read).`);
