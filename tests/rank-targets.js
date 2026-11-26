#!/usr/bin/env node
// Helper for rebalancing: node tests/rank-targets.js <file> [check]
// Prints per-question TARGET length rank of the correct option (0=strictly shortest ... 3=strictly longest) and,
// with "check", exits 1 unless every question hits its target with no length ties involving the correct option.
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const name = process.argv[2]; const check = process.argv[3] === 'check';
const PAT = [3, 1, 0, 2, 0, 3, 2, 1];
const sb = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', `data/${name}.js`), 'utf8'), sb);
let bad = 0;
sb.window.SRE_Q.forEach((q, i) => {
  const t = PAT[i % 8]; const lens = q.options.map((o) => o.length); const c = lens[q.answer];
  const rank = lens.filter((x) => x < c).length; const ties = lens.filter((x, j) => j !== q.answer && x === c).length;
  const ok = rank === t && ties === 0; if (!ok) bad++;
  console.log(`${q.id} target=${t} now=${rank}${ties ? ' TIE' : ''} lens=[${lens.join(',')}] correctIdx=${q.answer} ${ok ? 'OK' : 'FIX'}`);
});
if (check && bad) { console.error(`${bad} question(s) off target`); process.exit(1); }
if (check) console.log('OK all on target');
