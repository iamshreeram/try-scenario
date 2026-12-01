// Exam view tests (assets/learn.js + learn.html). Spec: .ram-status/lessons-r2-a91c/DESIGN.md rev 4
// (UI contract: Exam bullet; Accessible structure / Focus rules). Synthetic dataset, real learn.html.
// Run: node --test tests/lessons-exam.test.js   (jsdom dev-only; no network)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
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
const btnWith = (scope, text) => Array.from(scope.querySelectorAll('button')).find((b) => b.textContent.includes(text));
const optBtn = (doc, prefix, n, text) => {
  const hit = [1, 2, 3, 4].map((k) => tid(doc, `${prefix}-${n}-${k}`)).find((b) => b && b.textContent.includes(text));
  assert.ok(hit, `no option "${text}" for ${prefix} ${n}`);
  return hit;
};
const examNodes = (doc) => Array.from(doc.querySelectorAll('[data-testid^="exam-"]'))
  .filter((el) => el.getAttribute('data-testid') !== 'exam-start');
async function click(el) { assert.ok(el, 'missing element'); el.click(); await tick(); }
async function open(ctx, hash) { ctx.win.location.hash = hash; await tick(); }
async function startExam(ctx, module) {
  await click(tid(ctx.doc, `module-${module}`));
  await click(tid(ctx.doc, 'exam-start'));
}
function examCount(doc) { let n = 0; while (tid(doc, `exam-q-${n + 1}`)) n++; return n; }
const promptOf = (doc, n) => tid(doc, `exam-q-${n}`).textContent;
function sampled(doc) {
  return Array.from({ length: examCount(doc) }, (_, i) => {
    const rec = RECS.find((r) => promptOf(doc, i + 1).includes(r.q));
    assert.ok(rec, `question ${i + 1} matches no dataset question`);
    return rec;
  });
}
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
const scoreText = (doc) => (tid(doc, 'exam-score') ? tid(doc, 'exam-score').textContent.trim() : null);

// ---------- tests ----------
test('exam-start is offered for the sys and core modules', async () => {
  const ctx = boot();
  for (const m of ['sys', 'core']) {
    await click(tid(ctx.doc, `module-${m}`));
    assert.ok(tid(ctx.doc, 'exam-start'), `no exam-start for module ${m}`);
  }
});

test('sys exam shows 10 questions', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  assert.equal(examCount(ctx.doc), 10);
  assert.deepEqual(ctx.errors, []);
});

test('core exam shows all 6 questions when the pool is smaller than 10', async () => {
  const ctx = boot();
  await startExam(ctx, 'core');
  assert.equal(examCount(ctx.doc), 6);
});

test('exam questions never repeat', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  const prompts = Array.from({ length: 10 }, (_, i) => promptOf(ctx.doc, i + 1));
  assert.equal(new Set(prompts).size, 10);
});

test('sys exam uses at most 2 questions per lesson while the pool allows', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  const counts = {};
  for (const r of sampled(ctx.doc)) counts[r.id] = (counts[r.id] || 0) + 1;
  for (const [id, n] of Object.entries(counts)) assert.ok(n <= 2, `${id} appears ${n} times`);
});

test('exam question behaves like a check card: disabled after answer, feedback, second click ignored', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  const opts = () => [1, 2, 3, 4].map((k) => tid(ctx.doc, `exam-opt-1-${k}`));
  assert.equal(opts().length, 4);
  assert.ok(opts().every((b) => b && !b.disabled), 'options should start enabled');
  await click(opts()[0]);
  assert.ok(opts().every((b) => b.disabled && b.getAttribute('aria-disabled') === 'true'), 'options not disabled after answer');
  assert.equal(opts().filter((b) => b.getAttribute('data-correct') === 'true').length, 1);
  const fb = tid(ctx.doc, 'exam-feedback-1');
  assert.ok(fb, 'no exam-feedback-1');
  const text = fb.textContent.trim();
  const chosenCorrect = opts()[0].getAttribute('data-correct') === 'true';
  assert.equal(text.startsWith('Correct.'), chosenCorrect, `feedback "${text.slice(0, 20)}" does not match choice`);
  assert.ok(text.startsWith('Correct.') || text.startsWith('Not quite.'));
  const snap = (x) => [x, opts().map((b) => [b.getAttribute('data-correct'), b.getAttribute('data-chosen-wrong')])];
  const before = snap(text);
  await click(opts()[1]);
  assert.deepEqual(snap(tid(ctx.doc, 'exam-feedback-1').textContent.trim()), before, 'second click changed state');
});

test('finished all-correct sys exam shows "Score: 10 / 10"', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  await answerExam(ctx, (r) => r.correct);
  assert.equal(scoreText(ctx.doc), 'Score: 10 / 10');
});

test('finished all-correct core exam shows "Score: 6 / 6"', async () => {
  const ctx = boot();
  await startExam(ctx, 'core');
  await answerExam(ctx, (r) => r.correct);
  assert.equal(scoreText(ctx.doc), 'Score: 6 / 6');
});

test('exam-review lists links only for missed lessons', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  const first = sampled(ctx.doc)[0];
  const recs = await answerExam(ctx, (r) => (r.id === first.id ? r.wrong : r.correct));
  const wrong = recs.filter((r) => r.id === first.id).length;
  assert.equal(scoreText(ctx.doc), `Score: ${10 - wrong} / 10`);
  const links = Array.from(tid(ctx.doc, 'exam-review').querySelectorAll('a'));
  const ids = links.map((a) => (a.textContent.match(/[A-Z]{2}\d{2}/) || [])[0]);
  assert.deepEqual(ids, [first.id]);
});

test('exam-review link navigates to that lesson with focus on lesson-title', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  await answerExam(ctx, (r) => r.wrong);
  const links = Array.from(tid(ctx.doc, 'exam-review').querySelectorAll('a'));
  const target = SYS.find((l) => l.id === (links[0].textContent.match(/[A-Z]{2}\d{2}/) || [])[0]);
  assert.ok(target, 'first review link does not name a sys lesson');
  await click(links[0]);
  assert.equal(examNodes(ctx.doc).length, 0, 'exam still open after review link');
  assert.ok(tid(ctx.doc, 'lesson-title'), 'no lesson-title after review link');
  assert.ok(tid(ctx.doc, 'lesson-title').textContent.includes(target.title));
  assert.equal(ctx.doc.activeElement, tid(ctx.doc, 'lesson-title'));
});

test('exam-restart gives a fresh sample and focuses exam-title', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  const a = sampled(ctx.doc).map((r) => r.q);
  await answerExam(ctx, (r) => r.correct);
  await click(tid(ctx.doc, 'exam-restart'));
  assert.equal(ctx.doc.activeElement, tid(ctx.doc, 'exam-title'));
  const b = sampled(ctx.doc).map((r) => r.q);
  assert.equal(b.length, 10);
  assert.notDeepEqual([...a].sort(), [...b].sort(), 'restart returned the same sample');
});

test('starting an exam focuses exam-title', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  assert.equal(ctx.doc.activeElement, tid(ctx.doc, 'exam-title'));
});

test('exam-close returns to the lesson view with focus on lesson-title', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  await click(tid(ctx.doc, 'exam-close'));
  assert.ok(tid(ctx.doc, 'lesson-title'), 'no lesson-title after close');
  assert.equal(ctx.doc.activeElement, tid(ctx.doc, 'lesson-title'));
  assert.equal(examNodes(ctx.doc).length, 0, 'exam elements linger after close');
});

test('hashchange while the exam is open closes it and focuses lesson-title', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  await open(ctx, '#SY03');
  assert.equal(examNodes(ctx.doc).length, 0, 'exam still open after hashchange');
  assert.ok(tid(ctx.doc, 'lesson-title').textContent.includes('Systems lesson 3'));
  assert.equal(ctx.doc.activeElement, tid(ctx.doc, 'lesson-title'));
});

test('inactive view is removed from the DOM, not hidden', async () => {
  const ctx = boot();
  await startExam(ctx, 'sys');
  assert.equal(tid(ctx.doc, 'lesson-title'), null, 'lesson-title lingers while exam is open');
  assert.ok(examNodes(ctx.doc).length > 0, 'exam elements missing while open');
  await click(tid(ctx.doc, 'exam-close'));
  assert.equal(examNodes(ctx.doc).length, 0, 'exam elements linger after close');
});
