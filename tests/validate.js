#!/usr/bin/env node
// Data validator for question banks. Usage:
//   node tests/validate.js                 -> validate whatever exists (structure only)
//   node tests/validate.js --expect 130    -> also require exactly 130 questions + distribution checks
//   node tests/validate.js data/linux.js   -> validate specific file(s)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ALL = ['linux', 'k8s', 'network', 'sre', 'scale', 'observability', 'agentic'];
const CATS = { linux: 'L', k8s: 'K', network: 'N', sre: 'S', scale: 'E', observability: 'O', agentic: 'A' };
const FILE_CAT = { linux: 'linux', k8s: 'k8s', network: 'network', sre: 'sre', scale: 'scale', observability: 'observability', agentic: 'agentic' };
const EXPECT_PER_FILE = { linux: 20, k8s: 25, network: 20, sre: 20, scale: 15, observability: 15, agentic: 15 };
const KINDS = ['ok', 'bad', 'check', 'cmd'];
const DIFFS = ['hard', 'expert'];
const COMPANIES = ['Apple-style', 'Yahoo-style', 'General'];

const args = process.argv.slice(2);
let expect = null;
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--expect') expect = parseInt(args[++i], 10);
  else files.push(args[i]);
}
const targets = files.length ? files : ALL.map((f) => `data/${f}.js`);

const errors = [];
const err = (m) => errors.push(m);
const all = [];

for (const rel of targets) {
  const abs = path.resolve(ROOT, rel);
  const base = path.basename(rel, '.js');
  let src;
  try { src = fs.readFileSync(abs, 'utf8'); } catch (e) { err(`${rel}: cannot read`); continue; }
  const sandbox = { window: {} };
  try { vm.runInNewContext(src, sandbox, { timeout: 2000 }); } catch (e) { err(`${rel}: does not evaluate: ${e.message}`); continue; }
  const qs = sandbox.window.SRE_Q || [];
  if (!Array.isArray(qs)) { err(`${rel}: window.SRE_Q is not an array`); continue; }
  if (expect !== null && EXPECT_PER_FILE[base] !== undefined && qs.length !== EXPECT_PER_FILE[base])
    err(`${rel}: expected ${EXPECT_PER_FILE[base]} questions, got ${qs.length}`);
  qs.forEach((q, idx) => {
    const w = `${rel}#${idx} (${q && q.id})`;
    const str = (v, min) => typeof v === 'string' && v.trim().length >= min;
    if (!q || typeof q !== 'object') return err(`${w}: not an object`);
    const prefix = CATS[base];
    if (!/^[A-Z]\d{2}$/.test(q.id || '') || (prefix && q.id[0] !== prefix)) err(`${w}: bad id (want ${prefix}NN)`);
    if (FILE_CAT[base] && q.cat !== FILE_CAT[base]) err(`${w}: cat must be "${FILE_CAT[base]}"`);
    if (!DIFFS.includes(q.difficulty)) err(`${w}: difficulty must be one of ${DIFFS}`);
    if (!COMPANIES.includes(q.company)) err(`${w}: company must be one of ${COMPANIES}`);
    if (!str(q.title, 8)) err(`${w}: title too short`);
    if (!str(q.scenario, 80)) err(`${w}: scenario must be >=80 chars`);
    if (!str(q.question, 15) || !/\?\s*$/.test(q.question)) err(`${w}: question must end with ?`);
    if (!Array.isArray(q.options) || q.options.length !== 4 || !q.options.every((o) => str(o, 5))) err(`${w}: need exactly 4 options (>=5 chars)`);
    else if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4) err(`${w}: duplicate options`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) err(`${w}: answer must be int 0..3`);
    if (!Array.isArray(q.why) || q.why.length !== 4 || !q.why.every((o) => str(o, 20))) err(`${w}: why must have 4 entries (>=20 chars), aligned with options`);
    if (!str(q.explanation, 400)) err(`${w}: explanation must be >=400 chars`);
    if (!Array.isArray(q.commands) || q.commands.length < 2 || !q.commands.every((c) => str(c, 2))) err(`${w}: commands needs >=2 entries`);
    if (!Array.isArray(q.tags) || q.tags.length < 2) err(`${w}: tags needs >=2 entries`);
    const f = q.flow;
    if (!f || !str(f.title, 5) || !Array.isArray(f.steps) || f.steps.length < 4 || f.steps.length > 8) err(`${w}: flow needs title and 4..8 steps`);
    else f.steps.forEach((s, i) => {
      if (!str(s.t, 3) || s.t.length > 48) err(`${w}: flow.steps[${i}].t must be 3..48 chars`);
      if (!str(s.d, 10)) err(`${w}: flow.steps[${i}].d too short`);
      if (!KINDS.includes(s.k)) err(`${w}: flow.steps[${i}].k must be one of ${KINDS}`);
    });
    all.push(q);
  });
}

const ids = new Set();
for (const q of all) { if (ids.has(q.id)) err(`duplicate id ${q.id}`); ids.add(q.id); }

if (expect !== null) {
  if (all.length !== expect) err(`expected ${expect} questions total, got ${all.length}`);
  const dist = [0, 0, 0, 0];
  let longest = 0;
  for (const q of all) {
    if (Number.isInteger(q.answer)) dist[q.answer]++;
    if (Array.isArray(q.options) && q.options.length === 4) {
      const lens = q.options.map((o) => o.length);
      if (lens[q.answer] === Math.max(...lens)) longest++;
    }
  }
  const lo = Math.floor(expect * 0.18), hi = Math.ceil(expect * 0.32);
  dist.forEach((n, i) => { if (n < lo || n > hi) err(`answer position ${i} used ${n} times (want ${lo}..${hi})`); });
  if (longest > expect * 0.45) err(`correct option is the longest in ${longest}/${expect} questions (max ${Math.floor(expect * 0.45)})`);
  console.log(`answer distribution: ${dist.join(',')}; correct-is-longest: ${longest}`);
}

if (errors.length) {
  console.error(errors.slice(0, 60).join('\n'));
  if (errors.length > 60) console.error(`... and ${errors.length - 60} more`);
  console.error(`FAIL: ${errors.length} problem(s)`);
  process.exit(1);
}
console.log(`OK: ${all.length} questions validated across ${targets.length} file(s)`);
