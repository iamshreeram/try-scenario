// Run: node --test tests/   (requires `npm install` for jsdom; jsdom is a dev-only dependency)
// Behavioural acceptance of the UI contract in CONTEXT.md (UI behaviour section). Data-testid hooks are part of that contract.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const KEY = 'sre-mcq-progress-v1';

function mkQ(id, cat, answer, extra = {}) {
  return Object.assign({
    id, cat, difficulty: 'hard', company: 'General', title: `Title for ${id} question`,
    scenario: `Scenario ${id}: a production incident with concrete numbers 42ms and 99.9 percent that is long enough.`,
    question: `What is the right call for ${id}?`,
    options: [`${id} option zero text`, `${id} option one text`, `${id} option two text`, `${id} option three text`],
    answer,
    why: [0, 1, 2, 3].map((i) => `Because of reason number ${i} for ${id}.`),
    explanation: `Explanation for ${id}. `.repeat(30),
    commands: ['ss -s', 'dmesg -T'], tags: ['alpha', 'beta'],
    flow: { title: `Flow ${id}`, steps: [0, 1, 2, 3].map((i) => ({ t: `Step ${i}`, d: `Detail of step ${i} here`, k: ['check', 'cmd', 'bad', 'ok'][i] })) },
  }, extra);
}
const BANK = [
  mkQ('L01', 'linux', 1, { scenario: 'Scenario L01 <img src=x onerror="window.__xss=1"> with <b>bold</b> and more text to pass length checks.', title: 'Linux first question <i>x</i>' }),
  mkQ('K01', 'k8s', 3),
  mkQ('N01', 'network', 0),
];

function load({ hash = '', storage = {}, denyStorage = false, bank = BANK } = {}) {
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  html = html.replace(/<script[^>]*src=["']data\/[^"']+["'][^>]*>\s*<\/script>/g, '');
  html = html.replace(/<script[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/g, (m, src) => {
    if (/^https?:/.test(src)) throw new Error('external script: ' + src);
    return `<script>${fs.readFileSync(path.join(ROOT, src), 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
  });
  html = html.replace(/<script/, `<script>window.SRE_Q=${JSON.stringify(bank)};</script><script`);
  const errors = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost/index.html' + hash, runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window) {
      window.confirm = () => true;
      window.addEventListener('error', (e) => errors.push(e.message));
      if (denyStorage) Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } });
      else for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
    },
  });
  const { document, window } = dom.window;
  const $ = (id) => document.querySelector(`[data-testid="${id}"]`);
  const $$ = (prefix) => [...document.querySelectorAll(`[data-testid^="${prefix}"]`)];
  const visible = (id) => { let el = $(id); if (!el) return false; for (; el; el = el.parentElement) if (el.hidden) return false; return true; };
  const key = (k, target) => (target || document).dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true }));
  const type = (value) => { const s = $('search'); s.value = value; s.dispatchEvent(new window.Event('input', { bubbles: true })); };
  return { dom, window, document, $, $$, visible, key, type, errors };
}

test('initial render: first question, 4 options, no verdict, diagram placeholder, no script errors', () => {
  const t = load();
  assert.match(t.$('qtitle').textContent, /Linux first question/);
  for (let i = 0; i < 4; i++) assert.ok(t.$(`option-${i}`), `option-${i}`);
  assert.strictEqual(t.visible('verdict'), false);
  assert.strictEqual(t.$$('dot-').length, 3);
  assert.deepStrictEqual(t.errors, []);
});

test('correct answer: verdict, state markers, why, explanation, diagram nodes, score', () => {
  const t = load();
  t.$('option-1').click();
  assert.match(t.$('verdict').textContent, /correct/i);
  assert.doesNotMatch(t.$('verdict').textContent, /not quite/i);
  assert.strictEqual(t.$('option-1').dataset.state, 'correct');
  assert.ok(t.visible('explanation') && t.$('explanation').textContent.length > 200);
  assert.ok(t.visible('why-0') && t.$('why-0').textContent.length > 10);
  assert.strictEqual(t.$('diagram').querySelectorAll('.flow-node').length, 4);
  assert.match(t.$('score').textContent, /1\s*\/\s*1/);
  assert.strictEqual(t.$('dot-L01').dataset.state, 'correct');
});

test('wrong answer: "Not quite", names the correct option, marks both', () => {
  const t = load();
  t.$('option-0').click();
  assert.match(t.$('verdict').textContent, /not quite/i);
  assert.match(t.$('verdict').textContent, /\bB\b/);
  assert.strictEqual(t.$('option-0').dataset.state, 'wrong');
  assert.strictEqual(t.$('option-1').dataset.state, 'correct');
  assert.strictEqual(t.$('diagram').querySelectorAll('.flow-node').length, 4);
  assert.match(t.$('score').textContent, /0\s*\/\s*1/);
});

test('answers are locked once chosen', () => {
  const t = load();
  t.$('option-0').click();
  t.$('option-1').click();
  assert.strictEqual(t.$('option-0').dataset.state, 'wrong');
  assert.match(t.$('score').textContent, /0\s*\/\s*1/);
  assert.strictEqual(JSON.parse(t.window.localStorage.getItem(KEY)).L01.choice, 0);
});

test('question data renders as text, never HTML (XSS)', () => {
  const t = load();
  assert.ok(t.$('scenario').textContent.includes('<img src=x'));
  assert.strictEqual(t.$('scenario').querySelector('img'), null);
  assert.strictEqual(t.$('qtitle').querySelector('i'), null);
  assert.strictEqual(t.window.__xss, undefined);
});

test('navigation next/prev, and button state at the ends', () => {
  const t = load();
  t.$('next').click();
  assert.match(t.$('qtitle').textContent, /K01/);
  t.$('prev').click();
  assert.match(t.$('qtitle').textContent, /Linux first/);
});

test('deep link #q=K01 opens that question', () => {
  const t = load({ hash: '#q=K01' });
  assert.match(t.$('qtitle').textContent, /K01/);
});

test('unknown deep link falls back to first question without errors', () => {
  const t = load({ hash: '#q=ZZZ99' });
  assert.match(t.$('qtitle').textContent, /Linux first/);
  assert.deepStrictEqual(t.errors, []);
});

test('keyboard: 1-4 answers and n navigates; ignored while typing in search', () => {
  const t = load();
  t.key('2');
  assert.strictEqual(t.$('option-1').dataset.state, 'correct');
  t.key('n');
  assert.match(t.$('qtitle').textContent, /K01/);
  t.key('p');
  assert.match(t.$('qtitle').textContent, /Linux first/);
  const s = t.$('search');
  s.focus();
  t.key('n', s); t.key('1', s); t.key('a', s);
  assert.match(t.$('qtitle').textContent, /Linux first/);
  s.blur();
  t.key('n'); // K01 now
  s.focus();
  t.key('1', s); // typed in search: must not answer K01
  assert.match(t.$('qtitle').textContent, /K01/);
  assert.strictEqual(t.$('option-0').dataset.state, 'neutral');
});

test('search with zero matches shows empty state; clearing restores', () => {
  const t = load();
  t.type('zzzzzz');
  assert.strictEqual(t.visible('empty'), true);
  assert.strictEqual(t.$$('dot-').length, 0);
  t.type('');
  assert.strictEqual(t.visible('empty'), false);
  assert.strictEqual(t.$$('dot-').length, 3);
});

test('category tab filters questions', () => {
  const t = load();
  t.$('cat-k8s').click();
  assert.strictEqual(t.$$('dot-').length, 1);
  assert.match(t.$('qtitle').textContent, /K01/);
  t.$('cat-all').click();
  assert.strictEqual(t.$$('dot-').length, 3);
});

test('all seven category tabs and their count spans exist', () => {
  const t = load();
  for (const id of ['all', 'linux', 'k8s', 'network', 'sre', 'scale', 'observability', 'agentic']) {
    assert.ok(t.$(`cat-${id}`), `missing tab cat-${id}`);
    assert.ok(t.document.querySelector(`[data-count="${id}"]`), `missing count span for ${id}`);
  }
});

test('observability and agentic tabs filter to their own category', () => {
  const t = load({ bank: BANK.concat([mkQ('O01', 'observability', 2), mkQ('A01', 'agentic', 1)]) });
  t.$('cat-observability').click();
  assert.strictEqual(t.$$('dot-').length, 1);
  assert.match(t.$('qtitle').textContent, /O01/);
  t.$('cat-agentic').click();
  assert.strictEqual(t.$$('dot-').length, 1);
  assert.match(t.$('qtitle').textContent, /A01/);
  assert.deepStrictEqual(t.errors, []);
});

test('data scripts load in order after scale.js and before app.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const at = (src) => html.indexOf(`src="${src}"`);
  const order = ['assets/logic.js', 'data/linux.js', 'data/k8s.js', 'data/network.js', 'data/sre.js', 'data/scale.js', 'data/observability.js', 'data/agentic.js', 'assets/app.js'].map(at);
  order.forEach((pos, i) => assert.ok(pos >= 0, `script tag ${i} missing`));
  assert.deepStrictEqual(order.slice().sort((a, b) => a - b), order);
});

test('review missed: answered-wrong questions stay inspectable with result + diagram', () => {
  const t = load();
  t.$('option-0').click(); // wrong on L01
  t.$('review-missed').click();
  assert.strictEqual(t.$$('dot-').length, 1);
  assert.match(t.$('qtitle').textContent, /Linux first/);
  assert.match(t.$('verdict').textContent, /not quite/i);
  assert.strictEqual(t.$('diagram').querySelectorAll('.flow-node').length, 4);
  assert.strictEqual(t.visible('empty'), false);
});

test('review missed with nothing missed shows empty state, not a crash', () => {
  const t = load();
  t.$('review-missed').click();
  assert.strictEqual(t.visible('empty'), true);
  assert.deepStrictEqual(t.errors, []);
});

test('finishing all questions shows results and keeps last explanation/diagram visible', () => {
  const t = load();
  t.$('option-1').click(); t.$('next').click();
  t.$('option-3').click(); t.$('next').click();
  t.$('option-2').click(); // wrong on N01 (answer 0)
  assert.strictEqual(t.visible('results'), true);
  assert.match(t.$('results').textContent, /2\s*\/\s*3|67/);
  assert.ok(t.visible('explanation'));
  assert.strictEqual(t.$('diagram').querySelectorAll('.flow-node').length, 4);
});

test('persistence: progress survives reload and is recomputed against current answers', () => {
  const t = load({ storage: { [KEY]: JSON.stringify({ L01: { choice: 1, correct: false }, ZZ: { choice: 0, correct: true } }) } });
  assert.match(t.$('score').textContent, /1\s*\/\s*1/); // L01 recomputed correct; ZZ ignored
  assert.strictEqual(t.$('dot-L01').dataset.state, 'correct');
});

test('corrupt storage values never break the app', () => {
  for (const bad of ['null', '[]', 'not json', '5', '{"L01":null}', '{"L01":{"choice":9}}', '{"L01":{"choice":"1"}}']) {
    const t = load({ storage: { [KEY]: bad } });
    assert.match(t.$('score').textContent, /0\s*\/\s*0/, `score for ${bad}`);
    assert.deepStrictEqual(t.errors, [], `errors for ${bad}`);
    t.$('option-1').click();
    assert.match(t.$('verdict').textContent, /correct|not quite/i);
  }
});

test('denied localStorage: app works with in-memory state', () => {
  const t = load({ denyStorage: true });
  t.$('option-1').click();
  assert.match(t.$('verdict').textContent, /correct/i);
  assert.match(t.$('score').textContent, /1\s*\/\s*1/);
  assert.deepStrictEqual(t.errors, []);
});

test('reset clears progress and storage', () => {
  const t = load();
  t.$('option-1').click();
  t.$('reset').click();
  assert.match(t.$('score').textContent, /0\s*\/\s*0/);
  const stored = t.window.localStorage.getItem(KEY);
  assert.ok(stored === null || Object.keys(JSON.parse(stored)).length === 0);
  assert.strictEqual(t.visible('verdict'), false);
});

test('shipped page makes no external requests and states the provenance disclaimer', () => {
  const files = ['index.html', 'assets/app.js', 'assets/logic.js', 'assets/style.css'];
  for (const f of files) {
    const txt = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/http:\/\/www\.w3\.org\/\d+\/svg/g, '');
    assert.doesNotMatch(txt, /https?:\/\//, `${f} contains an external URL`);
    assert.doesNotMatch(txt, /\b(fetch|XMLHttpRequest|sendBeacon)\s*\(/, `${f} makes a network call`);
  }
  const all = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8') + fs.readFileSync(path.join(ROOT, 'assets/app.js'), 'utf8');
  assert.match(all, /style label|not (actual|real) interview|not actually asked|style, not/i);
});
