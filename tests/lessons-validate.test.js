const test = require('node:test');
const assert = require('node:assert');
const { validateLesson, validateAll, makeCtx } = require('./lessons-validate.js');
const { cases, wildCases } = require('./fixtures/lessons.js');

const ctx = makeCtx({ ledgerIds: new Set(['Y-01', 'Y-02', 'Y-03']) });

for (const [name, make, expected] of cases.concat(wildCases)) {
  test('lesson validator: ' + name, () => {
    const errs = validateLesson(make(), ctx);
    if (expected === null) assert.deepEqual(errs, [], 'expected PASS but got: ' + errs.join(' | '));
    else assert.ok(errs.some((m) => m.indexOf(expected) >= 0), 'expected an error containing "' + expected + '" but got: ' + errs.join(' | '));
  });
}

test('lesson validator: unknown ledger id is rejected for wild facts', () => {
  const strict = makeCtx({ ledgerIds: new Set(['Y-01']) });
  const errs = validateLesson(wildCases[0][1](), strict);
  assert.ok(errs.some((m) => m.indexOf('not found in research ledger') >= 0));
});

test('validateAll: duplicate ids, wrong track and diagram warnings are surfaced without throwing', () => {
  const a = cases[0][1]();
  const b = cases[0][1]();
  const r = validateAll([a, b], ctx);
  assert.ok(r.errors.some((m) => m.indexOf('duplicate id') >= 0));
  assert.ok(Array.isArray(r.warnings));
});

test('validateAll: diagram warnings propagate with lesson id', () => {
  const l = cases[0][1]();
  l.diagram.spec = {
    w: 640, h: 300,
    nodes: [
      { id: 'a', x: 20, y: 20, w: 120, h: 40, label: 'A', kind: 'core' },
      { id: 'b', x: 400, y: 200, w: 120, h: 40, label: 'B', kind: 'core' },
      { id: 'c', x: 400, y: 20, w: 120, h: 40, label: 'C', kind: 'core' },
      { id: 'd', x: 20, y: 200, w: 120, h: 40, label: 'D', kind: 'core' }
    ],
    edges: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }]
  };
  const r = validateAll([l], ctx);
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((m) => m.indexOf('LX01: diagram:') === 0 && /cross/.test(m)), r.warnings.join('|'));
});

test('validator CLI: zero lessons is never a success', () => {
  const { spawnSync } = require('node:child_process');
  const r = spawnSync(process.execPath, [require('path').join(__dirname, 'lessons-validate.js'), '--dir', require('path').join(__dirname, 'fixtures', 'empty-lessons-dir')], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
});

// ---- S2a: hook, check, diagram2, validator modes, corpus rules (red until S3) ----
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('node:child_process');
const idRows = require('../lessons/ids.js').ids;
const { valid: validFixture, wildValid } = require('./fixtures/lessons.js');
const CLI = path.join(__dirname, 'lessons-validate.js');
const clone2 = (o) => JSON.parse(JSON.stringify(o));

const rowOf = (id) => {
  const r = idRows.find((x) => x.id === id);
  if (!r) throw new Error('id ' + id + ' missing from lessons/ids.js');
  return r;
};
const hookOf = (n) => ('A reader question about the lesson topic. '.repeat(8)).slice(0, n).replace(/ $/, '?');

// Options: correct answer is never the longest unless opt.longest; corpus-wide rules are driven by opt.answerOf.
const mkQ = (id, j, opt, answer) => {
  const n = j + 1;
  const q = opt.sameQ && j === 0
    ? 'Question 1 shared across the whole corpus, which is accurate?'
    : 'Question ' + n + ' for ' + id + ': which statement about this lesson is accurate?';
  const correct = 'The accurate statement for ' + id + ' point ' + n + ' is this one.' +
    (opt.longest ? ' Here is the longest and most detailed option of the four choices shown.' : '');
  const wrong = (k) => 'Distractor ' + k + ' for ' + id + ' point ' + n + ' is plainly wrong and longer than the answer, by design.';
  const options = [0, 1, 2, 3].map((k) => (k === answer ? correct : wrong(k)));
  return { q, options, answer, why: 'The statement for ' + id + ' point ' + n + ' follows directly from the lesson text.' };
};

function lessonFor(row, i, opt) {
  const L = row.track === 'wild' ? wildValid() : validFixture();
  L.id = row.id; L.module = row.module; L.track = row.track; L.order = row.order;
  L.title = 'Lesson ' + row.id;
  L.hook = 'Hook for ' + row.id + ': a concrete question a reader can answer after this lesson.';
  L.check = [0, 1, 2].map((j) => mkQ(row.id, j, opt, opt.answerOf(i, j)));
  L.diagram2 = { title: 'Second view ' + row.id, alt: L.diagram.alt, spec: clone2(L.diagram.spec) };
  return L;
}

// Strict-mode base lesson for a frozen id (answers all 0, no corpus rules involved).
const withRow = (id, fn) => {
  const L = lessonFor(rowOf(id), 0, { answerOf: () => 0 });
  if (fn) fn(L);
  return L;
};

const strictCases = [
  // [name, mutate(lesson), expected substring in an error, or null if it must PASS]
  ['hook 40 chars passes', (L) => { L.hook = hookOf(40); }, null],
  ['hook 200 chars passes', (L) => { L.hook = hookOf(200); }, null],
  ['hook 39 chars rejected', (L) => { L.hook = hookOf(39); }, 'hook'],
  ['hook 201 chars rejected', (L) => { L.hook = hookOf(201); }, 'hook'],
  ['hook non-ASCII rejected', (L) => { L.hook = hookOf(60) + ' caf\u00e9'; }, 'hook'],
  ['hook with backtick rejected', (L) => { L.hook = hookOf(60) + ' `x`'; }, 'hook'],
  ['hook with angle brackets rejected', (L) => { L.hook = hookOf(60) + ' <b>x</b>'; }, 'hook'],
  ['hook missing rejected in strict', (L) => { delete L.hook; }, 'hook'],
  ['check missing rejected', (L) => { delete L.check; }, 'check'],
  ['check with 2 questions rejected', (L) => { L.check.pop(); }, 'check'],
  ['check with 4 questions rejected', (L) => { L.check.push(clone2(L.check[0])); }, 'check'],
  ['q 29 chars rejected', (L) => { L.check[0].q = 'x'.repeat(29); }, 'check'],
  ['q 30 chars passes', (L) => { L.check[0].q = 'x'.repeat(30); }, null],
  ['q 240 chars passes', (L) => { L.check[0].q = 'x'.repeat(240); }, null],
  ['q 241 chars rejected', (L) => { L.check[0].q = 'x'.repeat(241); }, 'check'],
  ['options 3 rejected', (L) => { L.check[0].options.pop(); }, 'check'],
  ['options 5 rejected', (L) => { L.check[0].options.push('Fifth option text'); }, 'check'],
  ['duplicate options rejected', (L) => { L.check[0].options[1] = L.check[0].options[0]; }, 'check'],
  ['option 2 chars rejected', (L) => { L.check[0].options[0] = 'ab'; }, 'check'],
  ['option 130 chars passes', (L) => { L.check[0].options[0] = 'y'.repeat(130); }, null],
  ['option 131 chars rejected', (L) => { L.check[0].options[0] = 'y'.repeat(131); }, 'check'],
  ['banned all of the above', (L) => { L.check[0].options[3] = 'all of the above'; }, 'check'],
  ['banned none of the above', (L) => { L.check[0].options[3] = 'none of the above'; }, 'check'],
  ['banned both', (L) => { L.check[0].options[3] = 'both'; }, 'check'],
  ['answer 4 rejected', (L) => { L.check[0].answer = 4; }, 'check'],
  ['answer -1 rejected', (L) => { L.check[0].answer = -1; }, 'check'],
  ['answer 1.5 rejected', (L) => { L.check[0].answer = 1.5; }, 'check'],
  ['answer as string rejected', (L) => { L.check[0].answer = '1'; }, 'check'],
  ['why 39 chars rejected', (L) => { L.check[0].why = 'w'.repeat(39); }, 'check'],
  ['why 40 chars passes', (L) => { L.check[0].why = 'w'.repeat(40); }, null],
  ['why 321 chars rejected', (L) => { L.check[0].why = 'w'.repeat(321); }, 'check'],
  ['diagram2 optional for old id LX01', (L) => { delete L.diagram2; }, null],
  ['diagram2 title equal to diagram title rejected', (L) => { L.diagram2.title = L.diagram.title; }, 'diagram2'],
  ['diagram2 NaN geometry rejected', (L) => { L.diagram2.spec.nodes[0].x = NaN; }, 'diagram2'],
  ['diagram2 string geometry rejected', (L) => { L.diagram2.spec.nodes[0].x = 'left'; }, 'diagram2'],
  ['diagram2 spec missing rejected', (L) => { delete L.diagram2.spec; }, 'diagram2']
];

for (const [name, mutate, expected] of strictCases) {
  test('strict validator: ' + name, () => {
    const errs = validateLesson(withRow('LX01', mutate), ctx);
    if (expected === null) assert.deepEqual(errs, [], 'expected PASS but got: ' + errs.join(' | '));
    else assert.ok(errs.some((m) => m.indexOf(expected) >= 0), 'expected an error containing "' + expected + '" but got: ' + errs.join(' | '));
  });
}

test('frozen id map holds 74 lessons (design contract)', () => {
  assert.equal(idRows.length, 74);
});

for (const id of ['SY01', 'NX01', 'DS01', 'EB08', 'EB09', 'EB10']) {
  test('strict validator: diagram2 required for new id ' + id, () => {
    const errs = validateLesson(withRow(id, (L) => { delete L.diagram2; }), ctx);
    assert.ok(errs.some((m) => m.indexOf('diagram2') >= 0), 'expected a diagram2 error but got: ' + errs.join(' | '));
  });
  test('strict validator: complete lesson for new id ' + id + ' passes', () => {
    const errs = validateLesson(withRow(id), ctx);
    assert.deepEqual(errs, [], 'expected PASS but got: ' + errs.join(' | '));
  });
}

// Command-count rules for the new tracks (sys/netx >= 3, dist >= 2, at least one read-only and unprivileged).
const changesCmd = { c: 'kubectl apply -f POD_FILE --dry-run=client', d: 'Shows what a manifest apply would change without applying it.', priv: 'none', effect: 'changes-state', caution: 'Dry run only: nothing is applied to the cluster, so this is safe in a disposable lab.' };
const cmdsFor = (spec) => {
  if (spec === 'none-read-only') return [changesCmd, Object.assign({}, changesCmd, { c: 'kubectl apply -f OTHER_FILE --dry-run=client' })];
  return validFixture().commands.slice(0, spec);
};
const cmdCountCases = [
  ['DS01', 1, 'command'], ['DS01', 2, null], ['DS01', 'none-read-only', 'read-only'],
  ['SY01', 2, 'command'], ['SY01', 3, null],
  ['NX01', 2, 'command'], ['NX01', 3, null]
];
for (const [id, spec, expected] of cmdCountCases) {
  test('strict validator: ' + id + ' commands ' + spec + (expected ? ' -> ' + expected : ' passes'), () => {
    const errs = validateLesson(withRow(id, (L) => { L.commands = cmdsFor(spec); }), ctx);
    if (expected === null) assert.deepEqual(errs, [], 'expected PASS but got: ' + errs.join(' | '));
    else assert.ok(errs.some((m) => m.indexOf(expected) >= 0), 'expected an error containing "' + expected + '" but got: ' + errs.join(' | '));
  });
}

// ---- validator CLI helpers ----
function runCli(args) {
  const r = spawnSync(process.execPath, [CLI].concat(args), { encoding: 'utf8' });
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const rmDir = (d) => fs.rmSync(d, { recursive: true, force: true });

// --local: one lesson per file, named after its frozen row file so the file-ownership check is satisfied.
const localCases = [
  // [name, mutate, expected exit status, regex that must match the output]
  ['missing hook is WARN', (L) => { delete L.hook; }, 0, /WARN.*hook/],
  ['missing check is WARN', (L) => { delete L.check; }, 0, /WARN.*check/],
  ['missing diagram2 is WARN', (L) => { delete L.diagram2; }, 0, /WARN.*diagram2/],
  ['malformed hook is ERROR', (L) => { L.hook = 'too short'; }, 1, /ERROR.*hook/],
  ['malformed check answer is ERROR', (L) => { L.check[0].answer = 7; }, 1, /ERROR.*check/],
  ['malformed diagram2 geometry is ERROR', (L) => { L.diagram2.spec.nodes[0].x = 'left'; }, 1, /ERROR.*diagram2/],
  ['fully valid lesson passes', () => {}, 0, /OK: 1 lessons validated/]
];
for (const [name, mutate, status, re] of localCases) {
  test('local validator CLI: ' + name, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lesson-local-'));
    try {
      const file = path.join(dir, rowOf('LX01').file + '.js');
      const L = withRow('LX01', mutate);
      fs.writeFileSync(file, 'window.SRE_LESSONS = ' + JSON.stringify([L], null, 1) + ';\n');
      const r = runCli(['--local', file, '--ledger', path.join(dir, 'none.md')]);
      assert.equal(r.status, status, r.out);
      assert.ok(re.test(r.out), 'output did not match ' + re + ': ' + r.out);
    } finally { rmDir(dir); }
  });
}

// ---- strict corpus rules: build a full corpus from frozen rows in a temp dir ----
function makeCorpus(opt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lesson-corpus-'));
  const byFile = {};
  idRows.forEach((row, i) => { (byFile[row.file] = byFile[row.file] || []).push(lessonFor(row, i, opt)); });
  const files = Object.keys(byFile).map((f) => {
    const file = path.join(dir, f + '.js');
    fs.writeFileSync(file, 'window.SRE_LESSONS = ' + JSON.stringify(byFile[f], null, 1) + ';\n');
    return file;
  });
  const ledger = path.join(dir, 'ledger-test.md');
  fs.writeFileSync(ledger, '| Y-01 | Public source one |\n| Y-02 | Public source two |\n| Y-03 | Public source three |\n');
  return { dir, files, ledger };
}
const balanced = (i, j) => (i + j) % 4;
const half = Math.floor(idRows.length / 2);
const corpusCases = [
  // [name, opt, expected strict exit status, regex for strict output]
  ['balanced corpus passes strict', { answerOf: balanced }, 0, /OK:/],
  ['answer-index skew (first half all 0) fails strict', { answerOf: (i, j) => (i < half ? 0 : balanced(i, j)) }, 1, /answer/i],
  ['correct-is-longest above 50 percent fails strict', { answerOf: balanced, longest: true }, 1, /longest/i],
  ['question text shared across files fails strict', { answerOf: balanced, sameQ: true }, 1, /unique|duplicate/i]
];
for (const [name, opt, status, re] of corpusCases) {
  test('strict corpus: ' + name, () => {
    const c = makeCorpus(opt);
    try {
      // Each file must pass --local on its own (no corpus rules in local mode).
      c.files.forEach((f) => {
        const r = runCli(['--local', f, '--ledger', c.ledger]);
        assert.equal(r.status, 0, 'local ' + path.basename(f) + ': ' + r.out);
      });
      const r = runCli(['--dir', c.dir, '--ledger', c.ledger, '--expect', String(idRows.length)]);
      assert.equal(r.status, status, r.out);
      assert.ok(re.test(r.out), 'strict output did not match ' + re + ': ' + r.out);
    } finally { rmDir(c.dir); }
  });
}
