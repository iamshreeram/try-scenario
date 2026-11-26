#!/usr/bin/env node
// Strict acceptance of the shipped bank: exact ID sets, categories, counts and the per-ID answer-position formula.
// Usage: node tests/acceptance.js              (all seven files, all required)
//        node tests/acceptance.js linux k8s    (only the named files, each must be complete)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const SPEC = { linux: ['L', 20], k8s: ['K', 25], network: ['N', 20], sre: ['S', 20], scale: ['E', 15], observability: ['O', 15], agentic: ['A', 15] };
const PATTERN = [2, 0, 3, 1, 1, 3, 0, 2];
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SPEC);
const errors = [];
for (const name of names) {
  if (!SPEC[name]) { errors.push(`unknown file ${name}`); continue; }
  const [prefix, count] = SPEC[name];
  const sandbox = { window: {} };
  try { vm.runInNewContext(fs.readFileSync(path.join(ROOT, `data/${name}.js`), 'utf8'), sandbox, { timeout: 2000 }); }
  catch (e) { errors.push(`${name}: ${e.message}`); continue; }
  const qs = sandbox.window.SRE_Q || [];
  const expectedIds = Array.from({ length: count }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);
  const gotIds = qs.map((q) => q.id);
  if (JSON.stringify(gotIds) !== JSON.stringify(expectedIds)) errors.push(`${name}: ids must be exactly ${expectedIds[0]}..${expectedIds[count - 1]} in order; got [${gotIds.join(',')}]`);
  for (const q of qs) {
    const n = parseInt(String(q.id).slice(1), 10);
    if (q.answer !== PATTERN[(n - 1) % 8]) errors.push(`${q.id}: answer must be ${PATTERN[(n - 1) % 8]}, got ${q.answer}`);
    if (q.cat !== name) errors.push(`${q.id}: cat must be ${name}`);
  }
}
if (errors.length) { console.error(errors.slice(0, 50).join('\n')); console.error(`FAIL: ${errors.length} problem(s)`); process.exit(1); }
console.log(`OK acceptance: ${names.join(', ')}`);
