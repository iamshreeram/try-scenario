#!/usr/bin/env node
// Strict acceptance of the shipped bank: exact ID sets, categories, counts, the per-ID answer-position
// formula, and sources on every NEW id.
// Usage: node tests/acceptance.js                          (all seven files, all required)
//        node tests/acceptance.js linux k8s                (only the named files, each must be complete)
//        node tests/acceptance.js --data-dir <dir> [names]  (read the bank files from <dir>; default data/)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const SPEC = { linux: ['L', 30], k8s: ['K', 30], network: ['N', 30], sre: ['S', 30], scale: ['E', 30], observability: ['O', 30], agentic: ['A', 30] };
const PATTERN = [2, 0, 3, 1, 1, 3, 0, 2];
const MAX_SOURCES = 3;

// Ids added after the 130-question set: they must carry sources. Legacy ids need none.
const NEW_RANGES = [
  ['L', 21, 30], ['K', 26, 30], ['N', 21, 30], ['S', 21, 30],
  ['E', 16, 30], ['O', 16, 30], ['A', 16, 30],
];
const NEW_IDS = new Set();
for (const [prefix, from, to] of NEW_RANGES) {
  for (let n = from; n <= to; n++) NEW_IDS.add(`${prefix}${String(n).padStart(2, '0')}`);
}

// Returns a problem string for a `sources` array, or null when it is valid (1..3 https entries).
function sourcesProblem(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SOURCES) return 'missing sources (need 1..3 entries)';
  for (let i = 0; i < value.length; i++) {
    const s = value[i];
    if (!s || typeof s !== 'object' || typeof s.title !== 'string' || s.title.trim().length === 0) return `sources[${i}] needs a non-blank title`;
    let u;
    try { u = new URL(s.url); } catch (e) { return `sources[${i}] url is not a valid URL`; }
    if (u.protocol !== 'https:') return `sources[${i}] url must use https:`;
  }
  return null;
}

function main() {
  const argv = process.argv.slice(2);
  let dataDir = path.join(ROOT, 'data');
  const names = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data-dir') dataDir = path.resolve(argv[++i]);
    else names.push(argv[i]);
  }
  const selected = names.length ? names : Object.keys(SPEC);
  const errors = [];
  for (const name of selected) {
    if (!SPEC[name]) { errors.push(`unknown file ${name}`); continue; }
    const [prefix, count] = SPEC[name];
    const sandbox = { window: {} };
    try { vm.runInNewContext(fs.readFileSync(path.join(dataDir, `${name}.js`), 'utf8'), sandbox, { timeout: 2000 }); }
    catch (e) { errors.push(`${name}: ${e.message}`); continue; }
    const qs = sandbox.window.SRE_Q || [];
    const expectedIds = Array.from({ length: count }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);
    const gotIds = qs.map((q) => q.id);
    if (JSON.stringify(gotIds) !== JSON.stringify(expectedIds)) errors.push(`${name}: ids must be exactly ${expectedIds[0]}..${expectedIds[count - 1]} in order; got [${gotIds.join(',')}]`);
    for (const q of qs) {
      const n = parseInt(String(q.id).slice(1), 10);
      if (q.answer !== PATTERN[(n - 1) % 8]) errors.push(`${q.id}: answer must be ${PATTERN[(n - 1) % 8]}, got ${q.answer}`);
      if (q.cat !== name) errors.push(`${q.id}: cat must be ${name}`);
      if (NEW_IDS.has(q.id)) {
        const problem = sourcesProblem(q.sources);
        if (problem) errors.push(`${q.id}: ${problem}`);
      } else if (q.sources !== undefined) {
        const problem = sourcesProblem(q.sources);
        if (problem) errors.push(`${q.id}: ${problem}`);
      }
    }
  }
  if (errors.length) { console.error(errors.slice(0, 50).join('\n')); console.error(`FAIL: ${errors.length} problem(s)`); process.exit(1); }
  console.log(`OK acceptance: ${selected.join(', ')}`);
}

if (require.main === module) main();
module.exports = { NEW_IDS, SPEC, PATTERN };
