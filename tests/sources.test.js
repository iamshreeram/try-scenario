// Tests for the optional question field `sources` (schema rules in validate.js, the
// NEW-id rule in acceptance.js, UI rendering in assets/app.js) and the 'Walmart-style' company value.
// Offline only: no network. Fixtures live in a temp dir; data/ is never modified.
// Run: node --test tests/sources.test.js
// Written before the feature (rev 9, step 40a): these tests are expected to FAIL until it lands.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const VALIDATE = path.join(ROOT, 'tests', 'validate.js');
const ACCEPTANCE = path.join(ROOT, 'tests', 'acceptance.js');
const KEY = 'sre-mcq-progress-v1';
const GOOD = 'https://example.com/good-reference';
const PATTERN = [2, 0, 3, 1, 1, 3, 0, 2];
const FINAL = 30;
// name -> [id prefix, legacy count (ids already in data/), file]
const SPEC = {
  linux: ['L', 20], k8s: ['K', 25], network: ['N', 20], sre: ['S', 20],
  scale: ['E', 15], observability: ['O', 15], agentic: ['A', 15],
};
const LINUX_NEW_IDS = Array.from({ length: 10 }, (_, i) => `L${String(21 + i).padStart(2, '0')}`);

const tmpDirs = [];
after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sre-fixture-'));
  tmpDirs.push(d);
  return d;
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const out = (r) => `${r.stdout}\n${r.stderr}`.slice(0, 600);

function loadBank(name) {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', `${name}.js`), 'utf8'), sandbox, { timeout: 2000 });
  return sandbox.window.SRE_Q;
}
function writeBank(dir, name, bank) {
  fs.writeFileSync(path.join(dir, `${name}.js`),
    `(window.SRE_Q = window.SRE_Q || []).push(...${JSON.stringify(bank)});\n`);
}
function runValidate(dir) {
  return spawnSync(process.execPath, [VALIDATE, '--data-dir', dir, 'linux.js'], { encoding: 'utf8' });
}
function runAcceptance(name, dir) {
  return spawnSync(process.execPath, [ACCEPTANCE, name, '--data-dir', dir], { encoding: 'utf8' });
}

// ---------- (a) validate.js: schema of the optional `sources` field ----------

function linuxFixtureWith(mutateL01) {
  const bank = loadBank('linux');
  mutateL01(bank[0]);
  const dir = tmpDir();
  writeBank(dir, 'linux', bank);
  return dir;
}
const src = (n) => ({ title: `Reference ${n}`, url: `https://example.com/ref-${n}` });

test('validate: legacy linux.js copy (no sources anywhere) is accepted', () => {
  const dir = tmpDir();
  fs.copyFileSync(path.join(ROOT, 'data', 'linux.js'), path.join(dir, 'linux.js'));
  const r = runValidate(dir);
  assert.strictEqual(r.status, 0, out(r));
});

test('validate: one valid source is accepted', () => {
  const dir = linuxFixtureWith((q) => { q.sources = [{ title: 'Kernel docs', url: GOOD }]; });
  const r = runValidate(dir);
  assert.strictEqual(r.status, 0, out(r));
});

test('validate: three valid distinct sources are accepted', () => {
  const dir = linuxFixtureWith((q) => { q.sources = [src(1), src(2), src(3)]; });
  const r = runValidate(dir);
  assert.strictEqual(r.status, 0, out(r));
});

test("validate: company value 'Walmart-style' is accepted", () => {
  const dir = linuxFixtureWith((q) => { q.company = 'Walmart-style'; });
  const r = runValidate(dir);
  assert.strictEqual(r.status, 0, out(r));
});

const REJECTS = {
  'empty array': [],
  'more than three entries': [src(1), src(2), src(3), src(4)],
  'duplicate url': [src(1), { title: 'Same url again', url: src(1).url }],
  'blank title (spaces)': [{ title: '   ', url: GOOD }],
  'empty title': [{ title: '', url: GOOD }],
  'malformed url': [{ title: 'Broken', url: 'not a url' }],
  'http (non-https) url': [{ title: 'Plain', url: 'http://example.com/x' }],
  'javascript: url': [{ title: 'Script', url: 'javascript:alert(1)' }],
  'data: url': [{ title: 'Data', url: 'data:text/html,x' }],
  'protocol-relative url': [{ title: 'Relative', url: '//evil.example/x' }],
  'entry that is a string': ['https://example.com/x'],
  'entry that is null': [null],
  'non-string title': [{ title: 42, url: GOOD }],
  'non-string url': [{ title: 'Typed', url: null }],
  'sources is a string, not an array': 'https://example.com/x',
};
for (const [name, value] of Object.entries(REJECTS)) {
  test(`validate: rejects sources with ${name}`, () => {
    const dir = linuxFixtureWith((q) => { q.sources = clone(value); });
    const r = runValidate(dir);
    assert.notStrictEqual(r.status, 0, `expected nonzero exit\n${out(r)}`);
    assert.match(out(r), /sources/i, out(r));
  });
}

// ---------- (b) acceptance.js: NEW ids require sources ----------

// Full bank for one file: legacy ids (no sources, as shipped) plus new ids up to 30.
// Every new id gets one valid source unless listed in dropIds.
function bankOf(name, dropIds = []) {
  const [prefix, legacy] = SPEC[name];
  const base = loadBank(name);
  const bank = [];
  for (let n = 1; n <= FINAL; n++) {
    const id = `${prefix}${String(n).padStart(2, '0')}`;
    const q = clone(base[(n - 1) % legacy]);
    q.id = id;
    q.cat = name;
    q.answer = PATTERN[(n - 1) % 8];
    delete q.sources;
    if (n > legacy && !dropIds.includes(id)) q.sources = [src(n)];
    bank.push(q);
  }
  return bank;
}
function newIdsOf(name) {
  const [prefix, legacy] = SPEC[name];
  return Array.from({ length: FINAL - legacy }, (_, i) => `${prefix}${String(legacy + 1 + i).padStart(2, '0')}`);
}

for (const name of Object.keys(SPEC)) {
  test(`acceptance ${name}: complete bank, sources on every new id, legacy without sources, passes`, () => {
    const dir = tmpDir();
    writeBank(dir, name, bankOf(name));
    const r = runAcceptance(name, dir);
    assert.strictEqual(r.status, 0, out(r));
    assert.doesNotMatch(out(r), /missing sources/);
  });

  test(`acceptance ${name}: every new id without sources is reported as missing sources`, () => {
    const dir = tmpDir();
    writeBank(dir, name, bankOf(name, newIdsOf(name)));
    const r = runAcceptance(name, dir);
    assert.notStrictEqual(r.status, 0, out(r));
    assert.match(out(r), /missing sources/, out(r));
  });
}

for (const id of LINUX_NEW_IDS) {
  test(`acceptance linux: new id ${id} without sources is rejected`, () => {
    const dir = tmpDir();
    writeBank(dir, 'linux', bankOf('linux', [id]));
    const r = runAcceptance('linux', dir);
    assert.notStrictEqual(r.status, 0, out(r));
    assert.match(out(r), /missing sources/, out(r));
  });
}

// ---------- (d) UI: sources block in the explanation panel ----------

// Same jsdom approach as tests/ui.test.js: real index.html, data scripts replaced by window.SRE_Q.
function load({ bank }) {
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  html = html.replace(/<script[^>]*src=["']data\/[^"']+["'][^>]*>\s*<\/script>/g, '');
  html = html.replace(/<script[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/g, (m, s) => {
    if (/^https?:/.test(s)) throw new Error('external script: ' + s);
    return `<script>${fs.readFileSync(path.join(ROOT, s), 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
  });
  html = html.replace(/<script/, `<script>window.SRE_Q=${JSON.stringify(bank)};</script><script`);
  const errors = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost/index.html', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window) {
      window.confirm = () => true;
      window.addEventListener('error', (e) => errors.push(e.message));
    },
  });
  const { document, window } = dom.window;
  const $ = (id) => document.querySelector(`[data-testid="${id}"]`);
  const sourcesEl = () => document.querySelector('[data-testid="sources"]');
  const links = () => [...document.querySelectorAll('a[data-testid="source-link"]')];
  return { window, document, $, sourcesEl, links, errors };
}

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

const SOURCED = [
  { title: 'Public postmortem', url: 'https://example.com/postmortem' },
  { title: 'Kernel documentation', url: 'https://example.org/docs/kernel' },
];
const DISCLAIMER = 'Scenarios are original; links are public references, not interview questions.';

test('UI: sourced question shows a sources block inside the explanation panel', () => {
  const t = load({ bank: [mkQ('L01', 'linux', 1, { sources: SOURCED }), mkQ('K01', 'k8s', 3)] });
  t.$('option-1').click();
  const box = t.sourcesEl();
  assert.ok(box, 'no element with data-testid="sources"');
  assert.ok(t.$('explanation').contains(box), 'sources block must sit inside the explanation panel');
  const headings = [...box.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => h.textContent.trim());
  assert.ok(headings.includes('Inspired by public sources'), `headings: ${JSON.stringify(headings)}`);
  assert.ok(box.textContent.includes(DISCLAIMER), 'exact disclaimer text missing');
  const a = t.links();
  assert.strictEqual(a.length, SOURCED.length);
  a.forEach((link, i) => {
    assert.strictEqual(link.textContent, SOURCED[i].title, 'link text must be the source title');
    assert.strictEqual(link.getAttribute('href'), SOURCED[i].url, 'href must be the source url');
    assert.strictEqual(link.getAttribute('target'), '_blank');
    const rel = (link.getAttribute('rel') || '').split(/\s+/);
    assert.ok(rel.includes('noopener') && rel.includes('noreferrer'), `rel=${link.getAttribute('rel')}`);
    assert.ok(box.contains(link), 'link must sit inside the sources block');
  });
  assert.deepStrictEqual(t.errors, []);
});

test('UI: unsourced questions (legacy and new-style without sources) have NO sources element', () => {
  const t = load({ bank: [mkQ('L01', 'linux', 1), mkQ('K01', 'k8s', 3)] });
  assert.strictEqual(t.sourcesEl(), null, 'before answering');
  t.$('option-1').click();
  assert.strictEqual(t.sourcesEl(), null, 'after answering');
  assert.strictEqual(t.links().length, 0);
});

test('UI: navigating from a sourced question to an unsourced one leaves no stale sources', () => {
  const t = load({ bank: [mkQ('L01', 'linux', 1, { sources: SOURCED }), mkQ('K01', 'k8s', 3)] });
  t.$('option-1').click();
  assert.ok(t.sourcesEl(), 'precondition: sourced question shows sources');
  t.$('next').click();
  assert.match(t.$('qtitle').textContent, /K01/);
  assert.strictEqual(t.sourcesEl(), null, 'stale sources after next');
  assert.strictEqual(t.links().length, 0, 'stale source links after next');
  t.$('dot-L01').click();
  assert.match(t.$('qtitle').textContent, /L01/);
  assert.ok(t.sourcesEl(), 'sources should return when the sourced question is shown again');
  t.$('dot-K01').click();
  assert.strictEqual(t.sourcesEl(), null, 'stale sources after selecting unsourced question by id');
  assert.deepStrictEqual(t.errors, []);
});

test('UI: a malicious source title renders as literal text and creates no elements', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const t = load({ bank: [mkQ('L01', 'linux', 1, { sources: [{ title: evil, url: GOOD }] }), mkQ('K01', 'k8s', 3)] });
  t.$('option-1').click();
  const box = t.sourcesEl();
  assert.ok(box, 'sources block missing');
  const link = box.querySelector('a[data-testid="source-link"]');
  assert.ok(link, 'source link missing');
  assert.strictEqual(link.textContent, evil);
  assert.strictEqual(box.querySelector('img'), null, 'title was parsed as HTML');
  assert.strictEqual(t.document.querySelector('img[src="x"]'), null);
  assert.strictEqual(t.window.__xss, undefined);
});

const UNSAFE = ['javascript:alert(1)', 'data:text/html,x', '//evil.example/x', 'http://insecure.example/x'];
for (const url of UNSAFE) {
  test(`UI: source with url ${url} renders no anchor, and no sources block when it is the only source`, () => {
    const t = load({ bank: [mkQ('L01', 'linux', 1, { sources: [{ title: 'Unsafe reference', url }] }), mkQ('K01', 'k8s', 3)] });
    t.$('option-1').click();
    assert.strictEqual(t.sourcesEl(), null, 'sources block must not exist when all sources are dropped');
    assert.strictEqual(t.links().length, 0);
    const anchors = [...t.document.querySelectorAll('a')];
    assert.strictEqual(anchors.filter((a) => a.getAttribute('href') === url).length, 0, 'anchor with unsafe href');
    assert.strictEqual(anchors.filter((a) => /^(javascript:|data:|\/\/|http:)/i.test(a.getAttribute('href') || '')).length, 0);
  });
}

test('UI: an unsafe source is dropped while a safe sibling source is kept', () => {
  const t = load({
    bank: [mkQ('L01', 'linux', 1, { sources: [
      { title: 'Unsafe reference', url: 'javascript:alert(1)' },
      { title: 'Safe reference', url: GOOD },
    ] }), mkQ('K01', 'k8s', 3)],
  });
  t.$('option-1').click();
  assert.ok(t.sourcesEl(), 'sources block missing');
  const a = t.links();
  assert.strictEqual(a.length, 1, `expected 1 link, got ${a.length}`);
  assert.strictEqual(a[0].textContent, 'Safe reference');
  assert.strictEqual(a[0].getAttribute('href'), GOOD);
  assert.doesNotMatch(t.sourcesEl().textContent, /Unsafe reference/);
});

test("UI: company filter offers 'Walmart-style' when a question with that company exists", () => {
  const t = load({ bank: [mkQ('L01', 'linux', 1), mkQ('K01', 'k8s', 3, { company: 'Walmart-style' })] });
  const select = t.$('company');
  assert.ok(select, 'company select missing');
  assert.ok(select.querySelector('option[value="Walmart-style"]'), "no 'Walmart-style' option in company filter");
  select.value = 'Walmart-style';
  select.dispatchEvent(new t.window.Event('change', { bubbles: true }));
  assert.strictEqual(t.document.querySelectorAll('[data-testid^="dot-"]').length, 1);
  assert.match(t.$('qtitle').textContent, /K01/);
});
