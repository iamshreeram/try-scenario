#!/usr/bin/env node
// Anti-bias check for a bank file: the correct option must not be (tied-)longest in more than 35% of questions,
// its length rank (number of options strictly shorter: 0=shortest .. 3=longest) must be spread (each rank 15%..40% of questions),
// and why[answer] must not be boilerplate.   Usage: node tests/balance.js linux [k8s ...]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const names = process.argv.slice(2);
const errors = [];
if (!names.length) { console.error('usage: node tests/balance.js <file...>'); process.exit(2); }
for (const name of names) {
  const sb = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', `data/${name}.js`), 'utf8'), sb);
  const qs = sb.window.SRE_Q || [];
  if (!qs.length) { errors.push(`${name}: empty`); continue; }
  let longest = 0;
  const rank = [0, 0, 0, 0];
  const offenders = [];
  for (const q of qs) {
    const lens = q.options.map((o) => o.length);
    rank[lens.filter((x) => x < lens[q.answer]).length]++;
    if (lens[q.answer] === Math.max(...lens)) { longest++; offenders.push(q.id); }
    if (/this option is the correct one/i.test(q.why[q.answer])) errors.push(`${q.id}: boilerplate why[answer]`);
    q.why.forEach((w, i) => { if (i !== q.answer && /^right\b/i.test(w)) errors.push(`${q.id}: why[${i}] says Right but option ${i} is wrong`); });
    if (/^(wrong|incorrect)\b/i.test(q.why[q.answer])) errors.push(`${q.id}: why[answer] starts with Wrong`);
  }
  const cap = Math.floor(qs.length * 0.35);
  const lo = Math.floor(qs.length * 0.15), hi = Math.ceil(qs.length * 0.4);
  console.log(`${name}: correct-is-longest ${longest}/${qs.length} (cap ${cap}) rank-dist(shortest..longest)=${rank.join(',')} want each ${lo}..${hi}`);
  rank.forEach((n, r) => { if (n < lo || n > hi) errors.push(`${name}: length rank ${r} used ${n} times (want ${lo}..${hi})`); });
  if (longest > cap) errors.push(`${name}: ${longest} questions have the correct option as (tied) longest; cap is ${cap}`);
}
if (errors.length) { console.error(errors.slice(0, 40).join('\n')); process.exit(1); }
console.log('OK balance');
