// Storage and wiring tests (sre-learn-checks / sre-learn-exams, learn.html, assets/learn.js).
// Spec: .ram-status/lessons-r2-a91c/DESIGN.md rev 4 (Storage formats, NORMALIZATION, learn.html loads, Corner cases).
// Run: node --test tests/lessons-storage.test.js   (jsdom dev-only; no network)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const CHECKS = 'sre-learn-checks';
const EXAMS = 'sre-learn-exams';
const LINEAR = {
  w: 640, h: 240,
  nodes: [
    { id: 'a', x: 20, y: 90, w: 120, h: 60, label: 'Client', kind: 'actor' },
    { id: 'b', x: 260, y: 90, w: 120, h: 60, label: 'Kernel', kind: 'core' },
    { id: 'c', x: 500, y: 90, w: 120, h: 60, label: 'Server', kind: 'store' },
  ],
  edges: [{ from: 'a', to: 'b', label: 'read' }, { from: 'b', to: 'c', label: 'send' }],
};
const ALT = 'Three boxes in a row show a request moving left to right through the stack for this lesson example.';

// ---------- synthetic dataset: core 2 lessons x 3 checks, sys 6 lessons x 3 checks ----------
function checksFor(id) {
  return [1, 2, 3].map((n) => {
    const tag = `${id}-${n}`;
    return {
      q: `${id} check ${n}: which hop is slow when a request waits on the disk for this lesson?`,
      options: [`${tag} option one`, `${tag} option two`, `${tag} option three`, `${tag} option four`],
      answer: n % 4,
      why: `The disk wait is the blocking hop for ${id} check ${n}, so the marked option names that step.`,
    };
  });
}
function lesson(id, module, track, order, title) {
  return {
    id, module, track, order, title, level: 'core', minutes: 5,
    hook: `Pager goes off for ${id} and the first question is which hop is slow.`,
    analogy: {
      uses: ['process', 'syscall'],
      story: 'A process asks the kernel for work, and each hop in Packet City can slow it down.',
      limits: 'The city is a map, not a machine: real kernels share memory in ways no street layout shows.',
    },
    bigIdea: 'Every request is a chain of hops. Measure each hop before you guess which one is slow.',
    diagram: { title: 'Request path', alt: ALT, spec: LINEAR },
    flow: [
      { t: 'Ask', d: 'The client asks the kernel for a file through a system call.' },
      { t: 'Wait', d: 'The process may sleep while the disk answers the read request.' },
    ],
    useCase: {
      title: 'Latency spike',
      scenario: 'At 09:00 an orders service sees p99 latency climb. The team walks the path one hop at a time and records each result.',
      walkthrough: [{ say: 'Write down the three findings before changing anything.' }],
    },
    commands: [], pitfalls: ['Reading only the average hides the slow hop.'], recap: ['Measure before you guess.'],
    practice: [], sources: [{ title: 'Public reference', url: 'https://example.com/reference' }], tags: ['sre'],
    check: checksFor(id),
  };
}
const CORE = [lesson('ST01', 'core', 'start', 1, 'Welcome to Packet City'), lesson('LX01', 'core', 'linux', 1, 'Processes and system calls')];
const SYS = ['SY01', 'SY02', 'SY03', 'SY04', 'SY05', 'SY06'].map((id, i) => lesson(id, 'sys', 'sys', i + 1, `Systems lesson ${i + 1}`));
const RECS = [...CORE, ...SYS].flatMap((l) => l.check.map((c) => ({
  id: l.id, title: l.title, q: c.q, correct: c.options[c.answer], wrong: c.options[(c.answer + 1) % 4],
})));

// ---------- harness ----------
function boot({ storage = {}, failGet = false, failSet = false } = {}) {
  const html = read('learn.html').replace(/<script[^>]*\bsrc=[^>]*><\/script>/g, '');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message)));
  const win = new JSDOM(html, { url: 'http://localhost/learn.html', runScripts: 'dangerously', virtualConsole: vc }).window;
  win.addEventListener('error', (e) => errors.push(String(e.message)));
  for (const [k, v] of Object.entries(storage)) win.localStorage.setItem(k, v);
  if (failGet) win.Storage.prototype.getItem = () => { throw new Error('denied'); };
  if (failSet) win.Storage.prototype.setItem = () => { throw new Error('quota'); };
  win.SRE_LESSONS = [...CORE, ...SYS];
  for (const rel of ['assets/diagram.js', 'lessons/glossary.js', 'lessons/ids.js', 'assets/learn.js']) win.eval(read(rel));
  return { win, doc: win.document, errors };
}
const tid = (doc, id) => doc.querySelector(`[data-testid="${id}"]`);
const passedCount = (doc) => doc.querySelectorAll('[data-quiz="passed"]').length;
const optBtn = (doc, prefix, n, text) => {
  const hit = [1, 2, 3, 4].map((k) => tid(doc, `${prefix}-${n}-${k}`)).find((b) => b && b.textContent.includes(text));
  assert.ok(hit, `no option "${text}" for ${prefix} ${n}`);
  return hit;
};
async function click(el) { assert.ok(el, 'missing element'); el.click(); await tick(); }
async function open(ctx, hash) { ctx.win.location.hash = hash; await tick(); }
async function startExam(ctx, module) {
  await click(tid(ctx.doc, `module-${module}`));
  await click(tid(ctx.doc, 'exam-start'));
}
function examCount(doc) { let n = 0; while (tid(doc, `exam-q-${n + 1}`)) n++; return n; }
const promptOf = (doc, n) => tid(doc, `exam-q-${n}`).textContent;
async function answerExam(ctx, pick) {
  const out = [];
  const n = examCount(ctx.doc);
  for (let i = 1; i <= n; i++) {
    const rec = RECS.find((r) => promptOf(ctx.doc, i).includes(r.q));
    await click(optBtn(ctx.doc, 'exam-opt', i, pick(rec)));
    out.push(rec);
  }
  return out;
}
async function answerCheck(ctx, id, pick) {
  for (let n = 1; n <= 3; n++) {
    const q = tid(ctx.doc, `check-q-${n}`);
    const rec = RECS.find((r) => r.id === id && q.textContent.includes(r.q));
    assert.ok(rec, `check ${n} of ${id} matches no dataset question`);
    await click(optBtn(ctx.doc, 'check-opt', n, pick(rec)));
  }
}
const stored = (win, key) => {
  const raw = win.localStorage.getItem(key);
  try { return JSON.parse(raw); } catch (e) { return { __raw: raw }; }
};
// Best-score text shown for a module exam (display format not pinned by the design: accepts "best ... 7" or "7 / 10").
const shownBest = (doc, n) => new RegExp(`best[^\\n]{0,40}\\b${n}\\b|\\b${n}\\s*/\\s*10\\b`, 'i').test(doc.body.textContent);

// ---------- checks storage ----------
const BAD_CHECKS = [
  'null', '[1,2]', '"ST01"', '{"ZZ99":{"best":2}}', '{"ST01":{"best":{"x":1}}}', '{"ST01":{"best":-1}}',
  '{"ST01":{"best":1.5}}', '{"ST01":{"best":"2"}}', '{"ST01":{"best":4}}', '{"ST01":2}', '{"ST01":[2]}',
  '{"ST01":{"best":null}}', 'NaN', '{"ST01":{"best":NaN}}', '{bad json', '[',
];

test('garbage sre-learn-checks values are ignored (no passed lesson, no errors)', () => {
  for (const raw of BAD_CHECKS) {
    const ctx = boot({ storage: { [CHECKS]: raw } });
    assert.equal(passedCount(ctx.doc), 0, `accepted garbage ${raw}`);
    assert.deepEqual(ctx.errors, [], `errors for ${raw}`);
  }
});

test('valid sre-learn-checks best 2 or 3 marks the lesson passed (control)', () => {
  for (const best of [2, 3]) {
    const ctx = boot({ storage: { [CHECKS]: JSON.stringify({ ST01: { best } }) } });
    assert.equal(passedCount(ctx.doc), 1, `best ${best} not shown as passed`);
  }
});

test('best never decreases for checks: lower later score keeps stored best 3', async () => {
  const ctx = boot({ storage: { [CHECKS]: JSON.stringify({ ST01: { best: 3 } }) } });
  await open(ctx, '#ST01');
  await answerCheck(ctx, 'ST01', (r) => r.wrong);
  assert.equal(stored(ctx.win, CHECKS).ST01.best, 3);
  assert.equal(passedCount(ctx.doc), 1);
});

test('in-session check: all-correct then lower retry still stores best 3', async () => {
  const ctx = boot();
  await open(ctx, '#ST01');
  await answerCheck(ctx, 'ST01', (r) => r.correct);
  assert.equal(stored(ctx.win, CHECKS).ST01.best, 3);
  await click(tid(ctx.doc, 'check-retry'));
  await answerCheck(ctx, 'ST01', (r) => r.wrong);
  assert.equal(stored(ctx.win, CHECKS).ST01.best, 3);
});

test('checks best persists across a re-boot with the same storage', async () => {
  const first = boot();
  await open(first, '#ST01');
  await answerCheck(first, 'ST01', (r) => r.correct);
  const raw = first.win.localStorage.getItem(CHECKS);
  const second = boot({ storage: { [CHECKS]: raw } });
  assert.equal(passedCount(second.doc), 1, 'passed flag lost after re-boot');
});

test('throwing setItem: new best stays visible even with an older stored value', async () => {
  const ctx = boot({ storage: { [CHECKS]: JSON.stringify({ ST01: { best: 1 } }) }, failSet: true });
  await open(ctx, '#ST01');
  await answerCheck(ctx, 'ST01', (r) => r.correct);
  assert.equal(tid(ctx.doc, 'check-score').textContent.trim(), 'Score: 3 / 3');
  assert.equal(passedCount(ctx.doc), 1, 'new passed state not visible');
  assert.deepEqual(ctx.errors, []);
});

test('throwing getItem: never throws and the new best stays visible', async () => {
  const ctx = boot({ storage: { [CHECKS]: JSON.stringify({ ST01: { best: 1 } }) }, failGet: true });
  await open(ctx, '#ST01');
  await answerCheck(ctx, 'ST01', (r) => r.correct);
  assert.equal(tid(ctx.doc, 'check-score').textContent.trim(), 'Score: 3 / 3');
  assert.equal(passedCount(ctx.doc), 1, 'new passed state not visible');
  assert.deepEqual(ctx.errors, []);
});

// ---------- exams storage ----------
const BAD_EXAMS = [
  'null', '[7]', '"sys"', '{"zz":5}', '{"sys":{"best":5}}', '{"sys":"7"}', '{"sys":-1}', '{"sys":7.5}',
  '{"sys":11}', '{"sys":NaN}', '{"sys":[7]}', '{"sys":null}', '{"sys":1e400}', '{bad',
];

test('garbage sre-learn-exams values are ignored (not kept after an all-wrong exam)', async () => {
  for (const raw of BAD_EXAMS) {
    const ctx = boot({ storage: { [EXAMS]: raw } });
    await startExam(ctx, 'sys');
    await answerExam(ctx, (r) => r.wrong);
    const v = stored(ctx.win, EXAMS);
    assert.ok(v.sys === undefined || v.sys === 0, `kept garbage ${raw} as ${JSON.stringify(v)}`);
    assert.deepEqual(ctx.errors, [], `errors for ${raw}`);
  }
});

test('core exam score above the exam size (7 of 6) is ignored', async () => {
  const ctx = boot({ storage: { [EXAMS]: '{"core":7}' } });
  await startExam(ctx, 'core');
  await answerExam(ctx, (r) => r.wrong);
  const v = stored(ctx.win, EXAMS);
  assert.ok(v.core === undefined || v.core === 0, `kept core:7 as ${JSON.stringify(v)}`);
});

test('numeric sre-learn-exams score is accepted and shown for its module', async () => {
  const ctx = boot({ storage: { [EXAMS]: '{"sys":7}' } });
  await click(tid(ctx.doc, 'module-sys'));
  assert.ok(shownBest(ctx.doc, 7), 'stored best 7 for sys is not shown');
});

test('numeric sre-learn-exams score 7 is kept when a later exam scores lower', async () => {
  const ctx = boot({ storage: { [EXAMS]: '{"sys":7}' } });
  await startExam(ctx, 'sys');
  await answerExam(ctx, (r) => r.wrong);
  assert.equal(stored(ctx.win, EXAMS).sys, 7);
});

test('exam score is written to storage as a number', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  await answerExam(ctx, (r) => r.correct);
  const v = stored(ctx.win, EXAMS).sys;
  assert.equal(typeof v, 'number');
  assert.equal(v, 10);
});

test('exam best never decreases within a session', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  await answerExam(ctx, (r) => r.correct);
  await click(tid(ctx.doc, 'exam-restart'));
  await answerExam(ctx, (r) => r.wrong);
  assert.equal(stored(ctx.win, EXAMS).sys, 10);
});

test('exam best persists across a re-boot with the same storage', async () => {
  const first = boot();
  await startExam(first, 'sys');
  await answerExam(first, (r) => r.correct);
  const raw = first.win.localStorage.getItem(EXAMS);
  const second = boot({ storage: { [EXAMS]: raw } });
  await click(tid(second.doc, 'module-sys'));
  assert.ok(shownBest(second.doc, 10), 'stored exam best 10 lost after re-boot');
});

test('throwing setItem: exam score stays visible in memory', async () => {
  const ctx = boot({ storage: { [EXAMS]: '{"sys":4}' }, failSet: true });
  await startExam(ctx, 'sys');
  await answerExam(ctx, (r) => r.correct);
  assert.equal(tid(ctx.doc, 'exam-score').textContent.trim(), 'Score: 10 / 10');
  assert.deepEqual(ctx.errors, []);
});

test('throwing getItem: exam runs and scores without throwing', async () => {
  const ctx = boot({ storage: { [EXAMS]: '{"sys":4}' }, failGet: true });
  await startExam(ctx, 'sys');
  await answerExam(ctx, (r) => r.correct);
  assert.equal(tid(ctx.doc, 'exam-score').textContent.trim(), 'Score: 10 / 10');
  assert.deepEqual(ctx.errors, []);
});

test('corrupt JSON in both keys is ignored: no passed lesson, exam still starts', async () => {
  const ctx = boot({ storage: { [CHECKS]: '{bad', [EXAMS]: '[' } });
  assert.equal(passedCount(ctx.doc), 0);
  await startExam(ctx, 'sys');
  assert.equal(examCount(ctx.doc), 10);
  assert.deepEqual(ctx.errors, []);
});

// ---------- wiring (learn.html and assets/learn.js) ----------
test('learn.html has no reference to the removed hooks script', () => {
  assert.ok(!read('learn.html').includes('lessons/hooks.js'));
});

test('learn.html loads ebpf2, sys-a, sys-b, net-a, net-b, net-c, dist-a, dist-b, dist-c in order after ebpf.js', () => {
  const srcs = Array.from(read('learn.html').matchAll(/<script[^>]*\bsrc="([^"]+)"/g)).map((m) => path.basename(m[1]));
  const i = srcs.indexOf('ebpf.js');
  assert.ok(i >= 0, 'ebpf.js not loaded');
  const want = ['ebpf2.js', 'sys-a.js', 'sys-b.js', 'net-a.js', 'net-b.js', 'net-c.js', 'dist-a.js', 'dist-b.js', 'dist-c.js'];
  assert.deepEqual(srcs.slice(i + 1, i + 1 + want.length), want);
});

test('assets/learn.js is the last script loaded by learn.html', () => {
  const srcs = Array.from(read('learn.html').matchAll(/<script[^>]*\bsrc="([^"]+)"/g)).map((m) => m[1]);
  assert.equal(srcs[srcs.length - 1], 'assets/learn.js');
});

test('assets/learn.js uses no innerHTML, insertAdjacentHTML, outerHTML, document.write or eval', () => {
  const src = read('assets/learn.js');
  const banned = [/\binnerHTML\b/, /\binsertAdjacentHTML\b/, /\bouterHTML\b/, /document\.write/, /\beval\s*\(/];
  for (const re of banned) assert.ok(!re.test(src), `learn.js matches ${re}`);
});
