#!/usr/bin/env node
// Fails when source files contain colours that bypass the tokens:
// hex literals, rgb()/hsl() literals, or Tailwind palette classes (bg-slate-50, text-[#fff] …).
// Usage: node check-hardcoded-colors.mjs <dir> [--report]   (--report lists hits but exits 0)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const [dir = '.', flag] = process.argv.slice(2);
// fixtures hold demo records (invoice numbers like «#1042» look like hex colours); tests likewise.
const SKIP_DIRS = new Set(['node_modules', 'dist', 'Generated', 'fixtures']);
const SKIP_FILES = new Set(['tokens.css', 'Tokens.swift']);
const EXTS = new Set(['.ts', '.tsx', '.css', '.html', '.swift']);

const PALETTE =
  '(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}|white|black';
const PATTERNS = [
  [/#[0-9a-fA-F]{3,8}\b(?![\w-])/g, 'hex colour'],
  [/\b(?:rgba?|hsla?)\(\s*\d/g, 'rgb/hsl literal'],
  [new RegExp(`\\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|divide|shadow|accent|caret|placeholder)-(?:${PALETTE})\\b`, 'g'), 'Tailwind palette class'],
  [/\bColor\(\s*red:/g, 'SwiftUI literal colour'],
  [/\.(?:white|black|red|orange|green|blue|gray)\b(?=[\s,)])/g, 'SwiftUI system colour'],
];

function* walk(d) {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) {
      if (!SKIP_DIRS.has(name)) yield* walk(p);
    } else if (EXTS.has(extname(name)) && !SKIP_FILES.has(name) && !/\.test\.[jt]sx?$/.test(name)) {
      yield p;
    }
  }
}

const hits = [];
for (const file of walk(dir)) {
  const swift = file.endsWith('.swift');
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const [re, kind] of PATTERNS) {
        if (!swift && kind.startsWith('SwiftUI')) continue;
        if (swift && kind === 'Tailwind palette class') continue;
        for (const m of line.matchAll(re)) hits.push(`${relative(process.cwd(), file)}:${i + 1}  ${kind}: ${m[0]}`);
      }
    });
}

if (hits.length) {
  console.log(hits.join('\n'));
  console.log(`\n${hits.length} hard-coded colour(s). Use a token from packages/design-tokens/tokens.json instead.`);
  if (flag !== '--report') process.exit(1);
} else {
  console.log('No hard-coded colours.');
}
