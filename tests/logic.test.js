// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const L = require('../assets/logic.js');

const Q = [
  { id: 'L01', cat: 'linux', difficulty: 'hard', company: 'Apple-style', title: 'Deleted file holds space', question: 'Why?', tags: ['disk', 'lsof'], answer: 1, options: ['a', 'b', 'c', 'd'] },
  { id: 'K01', cat: 'k8s', difficulty: 'expert', company: 'Yahoo-style', title: 'CrashLoop', question: 'Why?', tags: ['pod'], answer: 3, options: ['a', 'b', 'c', 'd'] },
  { id: 'N01', cat: 'network', difficulty: 'hard', company: 'General', title: 'TIME_WAIT pile', question: 'Why?', tags: ['tcp'], answer: 0, options: ['a', 'b', 'c', 'd'] },
];

test('grade: correct and incorrect', () => {
  assert.deepStrictEqual(L.grade(Q[0], 1), { correct: true, correctIndex: 1 });
  assert.deepStrictEqual(L.grade(Q[0], 0), { correct: false, correctIndex: 1 });
});
test('grade: invalid choice is never correct', () => {
  assert.strictEqual(L.grade(Q[0], -1).correct, false);
  assert.strictEqual(L.grade(Q[0], 9).correct, false);
  assert.strictEqual(L.grade(Q[0], undefined).correct, false);
  assert.strictEqual(L.grade(Q[0], null).correct, false);
});
test('filter: by category, difficulty, company', () => {
  assert.deepStrictEqual(L.filter(Q, { cat: 'k8s' }).map((q) => q.id), ['K01']);
  assert.deepStrictEqual(L.filter(Q, { difficulty: 'hard' }).map((q) => q.id), ['L01', 'N01']);
  assert.deepStrictEqual(L.filter(Q, { company: 'Yahoo-style' }).map((q) => q.id), ['K01']);
  assert.strictEqual(L.filter(Q, { cat: 'all' }).length, 3);
  assert.strictEqual(L.filter(Q, {}).length, 3);
});
test('filter: search is case-insensitive over title/tags/question', () => {
  assert.deepStrictEqual(L.filter(Q, { search: 'LSOF' }).map((q) => q.id), ['L01']);
  assert.deepStrictEqual(L.filter(Q, { search: 'time_wait' }).map((q) => q.id), ['N01']);
  assert.deepStrictEqual(L.filter(Q, { search: 'zzz' }), []);
});
test('filter: onlyIds restricts; empty list yields empty', () => {
  assert.deepStrictEqual(L.filter(Q, { onlyIds: ['N01'] }).map((q) => q.id), ['N01']);
  assert.deepStrictEqual(L.filter(Q, { onlyIds: [] }), []);
});
test('filter: empty/null input does not throw', () => {
  assert.deepStrictEqual(L.filter([], { cat: 'k8s' }), []);
  assert.deepStrictEqual(L.filter(null, {}), []);
});
test('shuffle: deterministic per seed, permutation, non-mutating', () => {
  const a = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const copy = a.slice();
  const s1 = L.shuffle(a, 42), s2 = L.shuffle(a, 42), s3 = L.shuffle(a, 43);
  assert.deepStrictEqual(a, copy);
  assert.deepStrictEqual(s1, s2);
  assert.deepStrictEqual(s1.slice().sort((x, y) => x - y), copy);
  assert.notDeepStrictEqual(s1, s3);
  assert.deepStrictEqual(L.shuffle([], 1), []);
});
test('summarize: totals and per-category breakdown', () => {
  const progress = { L01: { choice: 1, correct: true }, K01: { choice: 0, correct: false } };
  const s = L.summarize(progress, Q);
  assert.strictEqual(s.total, 3);
  assert.strictEqual(s.answered, 2);
  assert.strictEqual(s.correct, 1);
  assert.strictEqual(s.pct, 50);
  assert.deepStrictEqual(s.byCat.linux, { total: 1, answered: 1, correct: 1 });
  assert.deepStrictEqual(s.byCat.k8s, { total: 1, answered: 1, correct: 0 });
  assert.deepStrictEqual(s.byCat.network, { total: 1, answered: 0, correct: 0 });
});
test('summarize: empty progress gives 0 pct, not NaN; ignores unknown ids', () => {
  assert.strictEqual(L.summarize({}, Q).pct, 0);
  assert.strictEqual(L.summarize({ ZZZ: { choice: 0, correct: true } }, Q).answered, 0);
  assert.strictEqual(L.summarize({}, []).pct, 0);
});
test('nextUnanswered: wraps around, -1 when all answered', () => {
  const progress = { L01: { choice: 1, correct: true } };
  assert.strictEqual(L.nextUnanswered(Q, progress, 0), 1);
  assert.strictEqual(L.nextUnanswered(Q, { L01: {}, K01: {} }, 1), 2);
  assert.strictEqual(L.nextUnanswered(Q, { L01: {} , K01: {} }, 2), 2);
  assert.strictEqual(L.nextUnanswered(Q, { L01: {}, K01: {}, N01: {} }, 0), -1);
  assert.strictEqual(L.nextUnanswered([], {}, 0), -1);
});
test('missedIds: ids answered incorrectly, in question order', () => {
  const progress = { N01: { choice: 2, correct: false }, L01: { choice: 1, correct: true }, K01: { choice: 0, correct: false } };
  assert.deepStrictEqual(L.missedIds(progress, Q), ['K01', 'N01']);
  assert.deepStrictEqual(L.missedIds({}, Q), []);
});

test('normalizeProgress: rejects non-objects (null, array, string, number)', () => {
  for (const bad of [null, undefined, [], 'x', 5, true]) assert.deepStrictEqual(L.normalizeProgress(bad, Q), {});
});
test('normalizeProgress: drops unknown ids and invalid choices', () => {
  const raw = { ZZZ: { choice: 0 }, L01: { choice: 9 }, K01: { choice: -1 }, N01: { choice: '1' }, X: null };
  assert.deepStrictEqual(L.normalizeProgress(raw, Q), {});
});
test('normalizeProgress: recomputes correct from current bank, ignoring stored flag', () => {
  const raw = { L01: { choice: 1, correct: false }, K01: { choice: 0, correct: true }, N01: { choice: 0 } };
  const out = L.normalizeProgress(raw, Q);
  assert.deepStrictEqual(out, { L01: { choice: 1, correct: true }, K01: { choice: 0, correct: false }, N01: { choice: 0, correct: true } });
});
