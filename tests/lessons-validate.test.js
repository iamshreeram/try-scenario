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
