// Lessons UI tests for S2b: module buttons, hook, diagram-2, check card.
// Authoritative spec: .ram-status/lessons-r2-a91c/DESIGN.md rev 4, 'UI contract' and 'Corner cases'.
// Red until S4 (assets/learn.js, learn.html, learn.css) lands. Synthetic dataset only: 4 lessons.
// Run: node --test tests/lessons-quiz.test.js   (jsdom is a dev-only dependency; no network)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const REAL_IDS = require(path.join(ROOT, 'lessons/ids.js'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const tick = () => new Promise((r) => setTimeout(r, 40));

// ---------- synthetic dataset ----------
const LIMITS = 'The city is a map, not a machine, so real hosts can differ from this picture in timing and limits.';
const BIG = 'Every request is a chain of hops, and any one hop can be the slow one.';
const ALT = 'Three boxes in a row show a request moving left to right through the stack for this lesson example.';
const SCENARIO = 'At 09:00 an orders service on one node sees p99 latency climb from 80 ms to 900 ms. CPU looks flat, so the team walks the path one hop at a time.';
const HOOK = 'The pager fires at 03:00 and the dashboard shows p99 latency at 900 ms on a single node.';
const SPEC = () => ({
  w: 640, h: 240,
  nodes: [
    { id: 'a', x: 20, y: 90, w: 120, h: 60, label: 'Client', kind: 'actor' },
    { id: 'b', x: 260, y: 90, w: 120, h: 60, label: 'Kernel', kind: 'core' },
    { id: 'c', x: 500, y: 90, w: 120, h: 60, label: 'Server', kind: 'store' },
  ],
  edges: [{ from: 'a', to: 'b', label: 'read' }, { from: 'b', to: 'c', label: 'send' }],
});
const FLOW = () => [
  { t: 'Ask', d: 'The client asks the kernel for a file through a system call.' },
  { t: 'Check', d: 'The kernel checks permissions and finds the open file record.' },
  { t: 'Wait', d: 'The process may sleep while the disk answers the read request.' },
  { t: 'Return', d: 'The data is copied back and the process continues its work.' },
];
function lesson(id, o) {
  return Object.assign({
    id, module: 'core', track: 'start', order: 1, title: `Synthetic ${id}`, level: 'starter', minutes: 4,
    analogy: {
      uses: ['machine', 'process'],
      story: 'The City and A business are the two words to remember here. Each request crosses Packet City in order, and every step can slow down or fail.',
      limits: LIMITS,
    },
    bigIdea: BIG,
    diagram: { title: 'Request path', alt: ALT, spec: SPEC() },
    flow: FLOW(),
    useCase: { title: 'Latency spike', scenario: SCENARIO, walkthrough: [{ say: 'Start with the process list to see which business is busy.' }] },
    commands: [], pitfalls: ['Reading only the average hides the one slow hop.'], recap: ['Measure before you guess.'],
    practice: [], sources: [{ title: 'Public reference', url: 'https://example.com/reference' }], tags: ['sre'],
  }, o);
}
const Q = (q, options, answer, why) => ({ q, options, answer, why });
const SYN_CHECKS = {
  QA01: [
    Q('The pager says p99 latency jumped on one node. Which first step fits best?',
      ['Restart every service on the cluster now', 'Read the process list for busy or waiting processes', 'Delete old log files to free disk space', 'Double the replica count without reading anything'], 1,
      'The process list is read-only and shows which process is busy or waiting, so it guides the next step. Restarting or deleting first can destroy evidence and cause an outage.'),
    Q('The process list shows several processes in state D while CPU stays low. What does that most likely point to?',
      ['A clock that drifted by one second', 'A missing DNS record for the API host', 'Processes waiting on disk or other I/O', 'A certificate that expires next year'], 2,
      'State D means a process is in uninterruptible sleep, usually waiting on storage or another I/O reply. Clock drift and DNS problems do not put processes in state D.'),
    Q('Disk I/O is suspected. Which command is the best next read-only check?',
      ['Read recent kernel messages for disk or I/O errors', 'Turn off the monitoring agent to cut noise', 'Rotate the TLS certificate on the node', 'Add CPU cores to the node'], 0,
      'Kernel messages can show disk or I/O errors that explain state D waits. Turning off monitoring hides evidence, and certificates or CPU count do not address a storage wait.'),
  ],
  QC01: [
    Q('A VM run queue is high and CPU steal is rising. Which reading fits best?',
      ['The disk is full and writes are blocked', 'The DNS cache has expired for the API', 'The kernel has no swap configured', 'The hypervisor is taking CPU time the guest wants'], 3,
      'Steal time counts CPU the hypervisor gave to another tenant while this guest was ready to run. Disk, DNS and swap settings do not add steal time to the guest CPU counter.'),
    Q('Steal time is high on one VM only. What is the best next step?',
      ['Raise the pod memory limit to 64 GB', 'Ask the platform team about host contention and compare other VMs', 'Reboot the guest without reading any counters', 'Delete the run queue metrics'], 1,
      'High steal on one guest points at the shared host, so the platform team can check contention and other guests can be compared. A reboot or memory change does not show the host cause.'),
    Q('vmstat shows r far above the CPU count. What does that tell you?',
      ['Several runnable tasks are waiting for CPU time', 'The disk has failed completely', 'The network card has dropped packets', 'The TLS handshake is slow'], 0,
      'The r column counts runnable tasks, and a value above the CPU count means tasks queue for CPU. It does not prove the disk or network is at fault, so check those separately.'),
  ],
  QD01: [
    Q('fsync latency spikes during a flush. Which is the best first question?',
      ['Did someone change the wallpaper on the node?', 'Did the DNS TTL change last week?', 'Is the workload waiting for the storage write to be durable?', 'Is the TLS certificate in the trust store?'], 2,
      'fsync waits until data reaches stable storage, so the latency sits in the write path. The other questions are unrelated to durable writes and would not explain fsync time.'),
    Q('Which command shows block device queue and latency counters without changing anything?',
      ['iostat -x 1 3', 'Reformat the data disk to clear errors', 'Delete the application cache directory', 'Restart the node to reset the queue'], 0,
      'iostat -x 1 3 prints device queue and latency counters for three short samples and changes nothing. Reformatting, deleting and restarting all change state.'),
    Q('Queue depth is pinned at the device limit and await keeps rising. What does that suggest?',
      ['The application has too few threads to send requests', 'The device is saturated and requests wait in its queue', 'The DNS resolver is caching the wrong address', 'The host clock is one second ahead'], 1,
      'When queue depth sits at the limit, extra requests wait in line, so await rises. Thread count or DNS would not show up as device queue depth, and a small clock offset does not change I/O wait.'),
  ],
};
const SYN_LESSONS = [
  lesson('QA01', { order: 1, title: 'Synthetic lesson with hook', tags: ['quiz'],
    hook: HOOK, diagram2: { title: 'When it breaks', alt: ALT, spec: SPEC() }, check: SYN_CHECKS.QA01 }),
  lesson('QB01', { order: 2, title: 'Synthetic lesson without extras' }),
  lesson('QC01', { module: 'sys', track: 'sys', order: 1, title: 'Synthetic sys lesson C', check: SYN_CHECKS.QC01 }),
  lesson('QD01', { module: 'sys', track: 'sys', order: 2, title: 'Synthetic sys lesson D', check: SYN_CHECKS.QD01 }),
];
const TITLE = Object.fromEntries(SYN_LESSONS.map((l) => [l.id, l.title]));
const TOTAL = SYN_LESSONS.length;                                  // lessons in SRE_LESSONS
const WITH_CHECK = SYN_LESSONS.filter((l) => l.check).length;      // lessons that carry a check
const SYN_IDS = SYN_LESSONS.map((l) => ({ id: l.id, module: l.module, track: l.track, order: l.order, file: 'synthetic' }));

// ---------- harness: learn.html with inline scripts; synthetic ids override LESSON_IDS.ids ----------
function boot(opts = {}) {
  const { hash = '', storage = {} } = opts;
  let html = read('learn.html').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/gi, '');
  const scripts = ['assets/diagram.js', 'lessons/glossary.js', 'lessons/ids.js'].map((f) => read(f));
  scripts.push(`window.LESSON_IDS = Object.assign({}, window.LESSON_IDS, { ids: ${JSON.stringify(SYN_IDS)} });`);
  scripts.push(read('assets/learn.js'));
  const inline = scripts.map((s) => `<script>${s.replace(/<\/script/gi, '<\\/script')}</script>`).join('\n');
  html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${inline}\n</body>`) : html + inline;
  const errors = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost/learn.html' + hash, runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window) {
      window.SRE_Q = [];
      window.SRE_LESSONS = clone(SYN_LESSONS);
      window.addEventListener('error', (e) => errors.push(String(e.message)));
      for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
    },
  });
  const { window, document } = dom.window;
  return { dom, window, document, errors };
}
const $ = (t, id) => t.document.querySelector(`[data-testid="${id}"]`);
const txt = (t, id) => $(t, id).textContent.trim();
const open = (t, id) => $(t, `lesson-item-${id}`).click();
const isShown = (el) => { for (let n = el; n; n = n.parentElement) if (n.hidden) return false; return true; };
const shownItems = (t) => [...t.document.querySelectorAll('[data-testid^="lesson-item-"]')]
  .filter(isShown).map((el) => el.getAttribute('data-testid').replace('lesson-item-', '')).sort();
const answer = (t, q, k) => $(t, `check-opt-${q}-${k}`).click();
const correctK = (t, q) => [1, 2, 3, 4].find((k) => $(t, `check-opt-${q}-${k}`).getAttribute('data-correct') === 'true');
const wrongK = (k) => [1, 2, 3, 4].find((x) => x !== k);
// Display order is deterministic, so a probe render (answer K=1 everywhere) reveals each correct position.
function positionsFor(id, n) {
  const t = boot({ hash: '#' + id });
  const pos = [];
  for (let q = 1; q <= n; q++) { answer(t, q, 1); pos.push(correctK(t, q)); }
  return pos;
}

// =====================================================================
// MODULES
// =====================================================================
test('QUIZ five module buttons carry aria-pressed, name, description and lesson count', () => {
  const t = boot();
  assert.strictEqual(t.document.querySelectorAll('[data-testid^="module-"]').length, 5, 'exactly five module buttons');
  const counts = { core: 2, ebpf: 0, sys: 2, netx: 0, dist: 0 };
  for (const mod of REAL_IDS.MODULES) {
    const btn = $(t, `module-${mod.id}`);
    assert.ok(btn, `module-${mod.id} missing`);
    assert.strictEqual(btn.getAttribute('aria-pressed'), mod.id === 'core' ? 'true' : 'false', `aria-pressed ${mod.id}`);
    assert.ok(btn.textContent.includes(mod.name), `name for ${mod.id}`);
    assert.ok(btn.textContent.includes(mod.desc), `description for ${mod.id}`);
    assert.match(btn.textContent, new RegExp(`\\b${counts[mod.id]} lessons?\\b`), `lesson count for ${mod.id}`);
  }
});
test('QUIZ selecting the sys module lists only its lessons', () => {
  const t = boot();
  assert.deepStrictEqual(shownItems(t), ['QA01', 'QB01']);
  $(t, 'module-sys').click();
  assert.strictEqual($(t, 'module-sys').getAttribute('aria-pressed'), 'true');
  assert.deepStrictEqual(shownItems(t), ['QC01', 'QD01']);
});
test('QUIZ deep link #QC01 switches to the sys module and opens that lesson', () => {
  const t = boot({ hash: '#QC01' });
  assert.strictEqual($(t, 'module-sys').getAttribute('aria-pressed'), 'true');
  assert.strictEqual(txt(t, 'lesson-title'), TITLE.QC01);
});

// =====================================================================
// PROGRESS
// =====================================================================
test('QUIZ progress reads N / TOTAL done and quiz-progress counts passed quizzes', () => {
  const t = boot();
  assert.match(txt(t, 'progress'), new RegExp(`^0\\s*/\\s*${TOTAL}\\s+done$`));
  assert.match(txt(t, 'quiz-progress'), new RegExp(`^0\\s*/\\s*${WITH_CHECK}\\s+quizzes passed$`));
  const passed = boot({ storage: { 'sre-learn-checks': JSON.stringify({ QA01: { best: 2 }, QB01: { best: 3 } }) } });
  assert.match(txt(passed, 'quiz-progress'), new RegExp(`^1\\s*/\\s*${WITH_CHECK}\\s+quizzes passed$`),
    'QB01 has no check, so it cannot count as a passed quiz');
});

// =====================================================================
// HOOK and DIAGRAM-2
// =====================================================================
test('QUIZ hook shows the Pager goes off label only when the lesson has a hook', () => {
  const a = boot({ hash: '#QA01' });
  assert.ok($(a, 'hook'), 'hook element should exist for QA01');
  assert.ok(txt(a, 'hook').includes('Pager goes off'), 'label "Pager goes off"');
  assert.ok(txt(a, 'hook').includes(HOOK), 'hook text');
  assert.strictEqual($(boot({ hash: '#QB01' }), 'hook'), null, 'no hook element without a hook');
});
test('QUIZ diagram-2 is titled When it breaks and exists only when the lesson has diagram2', () => {
  const a = boot({ hash: '#QA01' });
  assert.ok($(a, 'diagram-2'), 'diagram-2 should exist for QA01');
  assert.ok(txt(a, 'diagram-2').includes('When it breaks'), 'title "When it breaks"');
  assert.ok($(a, 'diagram-2').querySelector('svg'), 'diagram-2 should contain an SVG');
  assert.strictEqual($(boot({ hash: '#QB01' }), 'diagram-2'), null, 'no diagram-2 without diagram2');
});

// =====================================================================
// CHECK CARD
// =====================================================================
test('QUIZ check card has a fieldset with legend per question and four option buttons', () => {
  const t = boot({ hash: '#QA01' });
  assert.ok($(t, 'check'), 'check card');
  assert.strictEqual(txt(t, 'check-title'), 'Check yourself');
  SYN_CHECKS.QA01.forEach((item, i) => {
    const q = i + 1;
    const fs = $(t, `check-q-${q}`);
    assert.ok(fs, `check-q-${q} missing`);
    assert.strictEqual(fs.tagName, 'FIELDSET');
    assert.strictEqual(fs.querySelector('legend').textContent.trim(), item.q, `legend ${q}`);
    const buttons = [1, 2, 3, 4].map((k) => $(t, `check-opt-${q}-${k}`));
    buttons.forEach((b) => assert.ok(b && b.tagName === 'BUTTON' && fs.contains(b), `option button in question ${q}`));
    assert.deepStrictEqual(buttons.map((b) => b.textContent.trim()).sort(), [...item.options].sort(), `options ${q}`);
  });
});
test('QUIZ answering locks the question and shows Correct or Not quite with the why text', () => {
  const [p1] = positionsFor('QA01', 1);
  const right = boot({ hash: '#QA01' });
  answer(right, 1, p1);
  assert.ok(txt(right, 'check-feedback-1').startsWith('Correct.'));
  assert.strictEqual($(right, `check-opt-1-${p1}`).hasAttribute('data-chosen-wrong'), false);

  const k = wrongK(p1);
  const wrong = boot({ hash: '#QA01' });
  answer(wrong, 1, k);
  for (let j = 1; j <= 4; j++) {
    const b = $(wrong, `check-opt-1-${j}`);
    assert.strictEqual(b.disabled, true, `option ${j} disabled`);
    assert.strictEqual(b.getAttribute('aria-disabled'), 'true', `option ${j} aria-disabled`);
  }
  assert.strictEqual($(wrong, `check-opt-1-${p1}`).getAttribute('data-correct'), 'true');
  assert.strictEqual($(wrong, `check-opt-1-${k}`).getAttribute('data-chosen-wrong'), 'true');
  const fb = txt(wrong, 'check-feedback-1');
  assert.ok(fb.startsWith('Not quite.'), `feedback "${fb.slice(0, 20)}"`);
  assert.ok(fb.includes(SYN_CHECKS.QA01[0].why), 'why text in feedback');
  assert.ok(fb.includes(SYN_CHECKS.QA01[0].options[SYN_CHECKS.QA01[0].answer]), 'correct option text in feedback');
});
test('QUIZ a second click on an answered question is ignored', () => {
  const [p1] = positionsFor('QA01', 1);
  const t = boot({ hash: '#QA01' });
  answer(t, 1, wrongK(p1));
  const feedback = txt(t, 'check-feedback-1');
  const score = txt(t, 'check-score');
  answer(t, 1, p1);
  assert.strictEqual(txt(t, 'check-feedback-1'), feedback, 'feedback unchanged');
  assert.strictEqual(txt(t, 'check-score'), score, 'score unchanged');
  assert.strictEqual([1, 2, 3, 4].filter((k) => $(t, `check-opt-1-${k}`).getAttribute('data-correct') === 'true').length, 1);
});
test('QUIZ score reads Answered A of 3, then Score X / 3 with Passed at two or more', () => {
  const pos = positionsFor('QA01', 3);
  const t = boot({ hash: '#QA01' });
  assert.strictEqual(txt(t, 'check-score'), 'Answered 0 of 3');
  assert.strictEqual(txt(t, 'check-status'), '');
  answer(t, 1, pos[0]);
  assert.strictEqual(txt(t, 'check-score'), 'Answered 1 of 3');
  assert.strictEqual(txt(t, 'check-status'), '', 'no status until all answered');
  answer(t, 2, pos[1]);
  assert.strictEqual(txt(t, 'check-score'), 'Answered 2 of 3');
  answer(t, 3, wrongK(pos[2]));
  assert.strictEqual(txt(t, 'check-score'), 'Score: 2 / 3');
  assert.strictEqual(txt(t, 'check-status'), 'Passed');
});
test('QUIZ score below two shows Not passed yet - retry', () => {
  const pos = positionsFor('QA01', 3);
  const t = boot({ hash: '#QA01' });
  answer(t, 1, pos[0]);
  answer(t, 2, wrongK(pos[1]));
  answer(t, 3, wrongK(pos[2]));
  assert.strictEqual(txt(t, 'check-score'), 'Score: 1 / 3');
  assert.strictEqual(txt(t, 'check-status'), 'Not passed yet - retry');
});
test('QUIZ retry is enabled only after all answered, resets the attempt and focuses check-title', () => {
  const pos = positionsFor('QA01', 3);
  const t = boot({ hash: '#QA01' });
  assert.strictEqual($(t, 'check-retry').disabled, true, 'disabled before answering');
  answer(t, 1, pos[0]);
  answer(t, 2, pos[1]);
  assert.strictEqual($(t, 'check-retry').disabled, true, 'still disabled with 2 of 3');
  answer(t, 3, pos[2]);
  assert.strictEqual($(t, 'check-retry').disabled, false, 'enabled after 3 of 3');
  $(t, 'check-retry').click();
  assert.strictEqual(t.document.activeElement, $(t, 'check-title'), 'focus on check-title');
  assert.strictEqual(txt(t, 'check-score'), 'Answered 0 of 3');
  assert.strictEqual(txt(t, 'check-status'), '');
  assert.strictEqual($(t, 'check-retry').disabled, true);
  for (let q = 1; q <= 3; q++) {
    assert.strictEqual($(t, `check-feedback-${q}`), null, `feedback ${q} cleared`);
    for (let k = 1; k <= 4; k++) {
      const b = $(t, `check-opt-${q}-${k}`);
      assert.strictEqual(b.disabled, false, `option ${q}-${k} enabled after retry`);
      assert.strictEqual(b.hasAttribute('data-correct'), false, `no data-correct ${q}-${k} after retry`);
    }
  }
});
test('QUIZ after answering focus moves to that question feedback region', () => {
  const [p1] = positionsFor('QA01', 1);
  const t = boot({ hash: '#QA01' });
  answer(t, 1, p1);
  const fb = $(t, 'check-feedback-1');
  assert.strictEqual(t.document.activeElement, fb, 'focus on feedback');
  assert.strictEqual(fb.getAttribute('tabindex'), '-1');
  assert.strictEqual(fb.getAttribute('role'), 'status');
  assert.ok($(t, 'check-q-1').contains(fb), 'feedback inside the fieldset');
});
test('QUIZ display order is identical across re-renders and correct positions vary', () => {
  const orderOf = (t) => [1, 2, 3].map((q) => [1, 2, 3, 4].map((k) => txt(t, `check-opt-${q}-${k}`)));
  const first = boot({ hash: '#QA01' });
  const before = orderOf(first);
  open(first, 'QB01');
  open(first, 'QA01');
  assert.deepStrictEqual(orderOf(first), before, 'same order after re-render');
  assert.deepStrictEqual(orderOf(boot({ hash: '#QA01' })), before, 'same order on a fresh load');
  const positions = [...positionsFor('QA01', 3), ...positionsFor('QC01', 3), ...positionsFor('QD01', 3)];
  assert.ok(new Set(positions).size >= 2, `correct positions should vary, got ${positions}`);
});
test('QUIZ answer index 3 question marks options[3] as correct wherever it is displayed', () => {
  assert.strictEqual(SYN_CHECKS.QC01[0].answer, 3, 'fixture sanity');
  const t = boot({ hash: '#QC01' });
  answer(t, 1, 1);
  const hit = [1, 2, 3, 4].map((k) => $(t, `check-opt-1-${k}`)).find((b) => b.getAttribute('data-correct') === 'true');
  assert.ok(hit, 'a data-correct option exists');
  assert.strictEqual(hit.textContent.trim(), SYN_CHECKS.QC01[0].options[3]);
});
test('QUIZ passed lesson gets data-quiz=passed on its sidebar item and unpassed ones do not', () => {
  const t = boot({ storage: { 'sre-learn-checks': JSON.stringify({ QA01: { best: 2 }, QB01: { best: 1 } }) } });
  assert.strictEqual($(t, 'lesson-item-QA01').getAttribute('data-quiz'), 'passed');
  assert.notStrictEqual($(t, 'lesson-item-QB01').getAttribute('data-quiz'), 'passed');
});
test('QUIZ lesson without a check shows no check card and no error', () => {
  const t = boot({ hash: '#QB01' });
  assert.strictEqual(txt(t, 'lesson-title'), TITLE.QB01);
  assert.strictEqual($(t, 'check'), null, 'no check card');
  assert.deepStrictEqual(t.errors, []);
});

// =====================================================================
// FOCUS on hashchange
// =====================================================================
test('QUIZ hashchange opens the new lesson and focuses lesson-title', async () => {
  const t = boot({ hash: '#QA01' });
  t.window.location.hash = '#QB01';
  await tick();
  assert.strictEqual(txt(t, 'lesson-title'), TITLE.QB01);
  assert.strictEqual(t.document.activeElement, $(t, 'lesson-title'));
});
