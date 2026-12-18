// Prints the CHANGELOG.md section of a version (used as GitHub Release notes,
// which the app displays in its update dialog).
// Usage: node scripts/release-notes.mjs 2.1.0
import { readFileSync } from 'node:fs';

const version = process.argv[2];
const text = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf-8');
const lines = text.split(/\r?\n/);
const start = lines.findIndex((l) => new RegExp(`^##\\s*\\[?v?${version.replace(/\./g, '\\.')}\\]?`).test(l));
if (start < 0) {
  console.log(`Version ${version}`);
  process.exit(0);
}
const out = [];
for (let i = start + 1; i < lines.length; i++) {
  if (/^##\s/.test(lines[i])) break;
  out.push(lines[i]);
}
console.log(out.join('\n').trim() || `Version ${version}`);
