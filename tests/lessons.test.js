// Lessons module tests (learn.html, assets/learn.js, assets/diagram.js, lesson fixtures).
// Authoritative spec: .ram-status/lessons-r1/DESIGN.md (Diagram contract, UI contract) and TESTIDS.md.
// Run: node --test tests/lessons.test.js   (jsdom is a dev-only dependency; no network)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const G = require(path.join(ROOT, 'lessons/glossary.js'));

// ---------- diagram helpers ----------
function loadDiagram() {
  const sandbox = { window: {}, module: { exports: {} }, console };
  vm.runInNewContext(read('assets/diagram.js'), sandbox, { timeout: 2000 });
  const fromExports = sandbox.module.exports;
  if (fromExports && typeof fromExports.validateSpec === 'function') return fromExports;
  return sandbox.window.SreDiagram;
}
function newDoc() {
  return new JSDOM('<!doctype html><html><body></body></html>').window.document;
}
const mk = (id, x, y, label, kind = 'core', extra = {}) =>
  Object.assign({ id, x, y, w: 120, h: 60, label, kind }, extra);
const frame = (nodes, edges = [], extra = {}) => Object.assign({ w: 640, h: 240, nodes, edges }, extra);
const LINEAR = () => frame(
  [mk('a', 20, 90, 'Client', 'actor'), mk('b', 260, 90, 'Kernel'), mk('c', 500, 90, 'Server', 'store')],
  [{ from: 'a', to: 'b', label: 'read' }, { from: 'b', to: 'c', label: 'send' }]
);
const BRANCH = () => frame(
  [mk('r', 260, 30, 'Root'), mk('l', 60, 160, 'Left'), mk('m', 460, 160, 'Right')],
  [{ from: 'r', to: 'l' }, { from: 'r', to: 'm' }]
);
const CYCLE = () => frame(
  [mk('a', 260, 20, 'Start'), mk('b', 480, 150, 'Next'), mk('c', 40, 150, 'Last')],
  [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }]
);
const GROUPED = () => frame(
  [mk('a', 40, 70, 'Api'), mk('b', 190, 70, 'Cache'), mk('c', 420, 70, 'Db')],
  [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }],
  { w: 560, groups: [{ label: 'Zone', x: 20, y: 40, w: 320, h: 140 }] }
);
const RECIP = () => frame(
  [mk('a', 20, 70, 'Client'), mk('b', 260, 70, 'Server')],
  [{ from: 'a', to: 'b', label: 'syn' }, { from: 'b', to: 'a', label: 'ack' }],
  { w: 480, h: 200 }
);
const ALT_LINEAR = 'Three boxes in a row show a request moving left to right through the stack for this lesson example.';

function rejects(spec, re) {
  const r = loadDiagram().validateSpec(spec);
  assert.ok(r.errors.length > 0, 'expected at least one error');
  if (re) assert.ok(r.errors.some((e) => re.test(e)), `no error matched ${re}: ${r.errors.join(' | ')}`);
}
// layout output shape is not pinned by the design; accept the common shapes.
function segOf(e) {
  const pt = (p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p);
  if (typeof e.x1 === 'number') return { x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 };
  if (Array.isArray(e.points) && e.points.length >= 2) {
    const a = pt(e.points[0]);
    const b = pt(e.points[e.points.length - 1]);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  }
  throw new Error('unrecognised layout edge shape: ' + Object.keys(e).join(','));
}
function labelOf(e) {
  const r = e.labelRect || e.labelBox || (e.label && typeof e.label === 'object' ? e.label : null);
  if (!r) throw new Error('layout edge has no label rect');
  return { x: r.x, y: r.y, w: r.w ?? r.width, h: r.h ?? r.height };
}
function findEdge(edges, from, to) {
  const hit = edges.find((e) => e.from === from && e.to === to);
  assert.ok(hit, `layout edge ${from}->${to} not found`);
  return hit;
}
const layoutEdges = (L) => (Array.isArray(L) ? L : L.edges);

// ---------- lesson fixtures ----------
const CMD_PS = { c: 'ps -eo pid,stat,comm', d: 'List processes with their state code. R is running, S sleeping, D waiting on I/O.', priv: 'none', effect: 'read-only' };
const CMD_DMESG = { c: 'sudo dmesg -T | tail -n 20', d: 'Show the last 20 kernel messages with readable timestamps.', priv: 'root', effect: 'read-only', caution: 'Needs root on many systems. Kernel messages can include sensitive hardware details, so share them carefully.', bound: 'tail -n 20 keeps the output short' };
const CMD_FREE = { c: 'free -m', d: 'Show memory and swap totals in megabytes.', priv: 'none', effect: 'read-only' };
const CMD_DF = { c: 'df -h', d: 'Show space used per mounted filesystem in human units.', priv: 'none', effect: 'read-only' };
const CMD_DFI = { c: 'df -i', d: 'Show inode use per filesystem, which can run out before space does.', priv: 'none', effect: 'read-only' };
const CMD_DRYRUN = { c: 'kubectl apply --dry-run=client -f pvc.yaml', d: 'Ask the API server to validate a claim without creating it.', priv: 'none', effect: 'changes-state', caution: 'Only --dry-run=client is safe here: nothing is created, but never drop the flag in a real cluster.' };
const CMD_DIG = { c: 'dig example.com A +short', d: 'Ask the resolver for the IPv4 address of a name.', priv: 'none', effect: 'read-only' };
const CMD_SS = { c: 'ss -tan state established', d: 'List established TCP sockets without resolving names.', priv: 'none', effect: 'read-only' };
const CMD_CURL = { c: 'curl -sv -o /dev/null https://example.com', d: 'Show the TCP and TLS steps of one request, discarding the body.', priv: 'none', effect: 'read-only' };
const CMD_BPFTOOL = { c: 'sudo bpftool prog list', d: 'List loaded eBPF programs and their IDs. Read-only inspection.', priv: 'root', effect: 'read-only', caution: 'Needs root to see programs of other users. Output names programs that may be sensitive on shared hosts.', bound: 'Lists programs only; it loads nothing.' };
const CMD_UNAME = { c: 'uname -r', d: 'Print the kernel release, since eBPF features depend on kernel version.', priv: 'none', effect: 'read-only' };
const CMD_TRACE = { c: "sudo timeout 10 bpftrace -e 'tracepoint:syscalls:sys_enter_openat { @[comm] = count(); }'", d: 'Count openat calls per process for 10 seconds on a disposable lab host.', priv: 'root', effect: 'trace', caution: 'Tracing adds overhead to every openat call and can expose sensitive file paths. Use only on a disposable or low-traffic host.', bound: 'timeout 10 detaches the probe after 10 seconds.' };

const FLOW = () => [
  { t: 'Ask', d: 'The client asks the kernel for a file through a system call.' },
  { t: 'Check', d: 'The kernel checks permissions and finds the open file record.' },
  { t: 'Wait', d: 'The process may sleep while the disk answers the read request.' },
  { t: 'Return', d: 'The data is copied back and the process continues its work.' },
];
const storyFor = (a, b) => `${a} and ${b} are the two words to remember in this lesson. Each request crosses Packet City in order, and every step can slow down or fail, so read the map before the steps.`;
const LIMITS = 'The city is a map, not a machine: real kernels share memory and timing in ways no street layout shows.';
const BIG = 'Every request is a chain of hops. Measure each hop before you guess which one is slow.';
const SCENARIO = 'At 09:00 an orders service on one node sees p99 latency climb from 80 ms to 900 ms. CPU looks flat, so the team walks the path one hop at a time and records each result before moving on.';
const WALK = () => [
  { say: 'Start with the process list to see which business is busy and in what state.', cmd: CMD_PS, expect: 'Look for state D (uninterruptible wait) in the STAT column.' },
  { say: 'Ask City Hall for recent kernel messages; they can show disk or memory trouble.', cmd: CMD_DMESG, expect: 'Lines mentioning I/O error or oom-kill are a strong hint.' },
  { say: 'Write down the three findings before changing anything in the city.' },
];
const PITS = ['Reading only the average hides the one slow hop that matters most.', 'Assuming the city is the machine skips limits that differ on real hosts.'];
const RECAP = ['Each hop adds a delay.', 'Measure before you guess.', 'Write down each finding.'];
const ALT = 'Diagram: a request leaves the client, passes the kernel, and reaches the server, with each hop labelled in order for this lesson.';

function lesson(o) {
  return Object.assign({
    module: 'core', level: 'core', minutes: 5,
    analogy: { uses: ['machine', 'process'], story: storyFor('The City', 'A business'), limits: LIMITS },
    bigIdea: BIG,
    diagram: { title: 'Request path', alt: ALT, spec: LINEAR() },
    flow: FLOW(),
    useCase: { title: 'Latency spike', scenario: SCENARIO, walkthrough: WALK() },
    commands: [], pitfalls: PITS.slice(), recap: RECAP.slice(), practice: [],
    sources: [{ title: 'Public reference', url: 'https://example.com/reference' }],
    tags: ['sre'],
  }, o);
}

const FIXTURES = [
  lesson({ id: 'ST01', module: 'core', track: 'start', order: 1, title: 'Welcome to Packet City', level: 'starter', minutes: 4, tags: ['intro', 'map'] }),
  lesson({
    id: 'LX01', module: 'core', track: 'linux', order: 1, title: 'Processes and system calls', minutes: 6,
    analogy: { uses: ['process', 'syscall'], story: storyFor('A business', 'Service counter'), limits: LIMITS },
    commands: [CMD_PS, CMD_DMESG, CMD_FREE], practice: ['L01'], tags: ['cpu', 'processes'],
  }),
  lesson({
    id: 'SG01', module: 'core', track: 'storage', order: 1,
    title: 'Disk basics <script>window.__pwned=1</script> and javascript: links',
    analogy: { uses: ['disk', 'inode'], story: storyFor('Warehouse district', 'Shelf label card'), limits: LIMITS },
    useCase: { title: 'Disk full', scenario: SCENARIO, walkthrough: [
      { say: 'Check how full each filesystem is before anything else.', cmd: CMD_DF },
      { say: 'Ask whether inodes ran out, since that can happen with free space left.', cmd: CMD_DFI },
      { say: 'Dry-run the storage claim so nothing is created while you test the change.', cmd: CMD_DRYRUN },
    ] },
    commands: [CMD_DF, CMD_DFI, CMD_DRYRUN], tags: ['disk', 'storage'],
    sources: [{ title: 'Storage reference', url: 'https://example.com/storage' }, { title: 'Bad link', url: 'javascript:window.__pwned=1' }],
  }),
  lesson({
    id: 'NW01', module: 'core', track: 'net', order: 1, title: 'DNS and TCP on the way out', minutes: 7,
    analogy: { uses: ['dns', 'tcp'], story: storyFor('City phone book', 'Registered mail'), limits: LIMITS },
    commands: [CMD_DIG, CMD_SS, CMD_CURL], practice: ['K01'], tags: ['network', 'dns'],
  }),
  lesson({
    id: 'SR01', module: 'core', track: 'sre', order: 1, title: 'Reading an incident timeline', level: 'starter',
    analogy: { uses: ['controller', 'log'], story: storyFor('Inspector', 'Diary entry'), limits: LIMITS },
    commands: [], practice: [], tags: ['incident'],
  }),
  lesson({
    id: 'WD01', module: 'core', track: 'wild', order: 1, title: 'Public signals from Yahoo',
    analogy: { uses: ['machine', 'cluster'], story: storyFor('The City', 'The Region'), limits: LIMITS },
    useCase: { title: 'Public walkthrough', scenario: SCENARIO, walkthrough: [
      { say: 'Read the public description of the platform before guessing at its internals.' },
      { say: 'List the nodes of an illustrative cluster to see the shape of the fleet.', cmd: { c: 'kubectl get nodes -o wide', d: 'List cluster nodes with their addresses and versions. Read-only.', priv: 'none', effect: 'read-only' }, illustrative: true },
      { say: 'Write down which claims have a public source and which are only guesses.' },
    ] },
    facts: [
      { text: 'Publicly lists Kubernetes as part of its platform stack.', src: 0, kind: 'job-requirement', ledger: 'Y-01' },
      { text: 'Describes its load balancing approach in a public engineering blog.', src: 1, kind: 'project-description', ledger: 'Y-02' },
      { text: 'A 2019 public talk described running a large fleet of clusters.', src: 0, kind: 'historical', ledger: 'Y-03' },
    ],
    disclaimer: 'From public sources; not insider information; not interview content. Illustrative only.',
    sources: [{ title: 'Public page one', url: 'https://example.com/a' }, { title: 'Public page two', url: 'https://example.org/b' }],
    tags: ['public', 'company'],
  }),
  lesson({
    id: 'EB01', module: 'ebpf', track: 'ebpf', order: 1, title: 'Watching syscalls with eBPF', level: 'advanced',
    analogy: { uses: ['bpfmap', 'bpftrace'], story: storyFor('Shared notice board', 'Sticky-note camera scripts'), limits: LIMITS },
    useCase: { title: 'Who opens files', scenario: SCENARIO, walkthrough: [
      { say: 'List the eBPF programs already loaded on this host.', cmd: CMD_BPFTOOL },
      { say: 'Count openat calls per process for a short window on a lab host.', cmd: CMD_TRACE, expect: 'A short table of process names and counts.' },
      { say: 'Confirm the probe detached when the timeout ended.' },
    ] },
    commands: [CMD_BPFTOOL, CMD_UNAME, CMD_TRACE], tags: ['ebpf', 'tracing'],
  }),
];
const BROKEN = FIXTURES.map((l) => (l.id === 'LX01' ? Object.assign({}, l, { diagram: { title: 'Broken', alt: ALT } }) : l));
const BANK = [
  { id: 'L01', cat: 'linux', title: 'Linux first question', options: ['a', 'b'], answer: 0 },
  { id: 'K01', cat: 'k8s', title: 'Kubernetes question', options: ['a', 'b'], answer: 1 },
];
const CORE_ORDER = ['ST01', 'LX01', 'SG01', 'NW01', 'SR01', 'WD01'];
const TITLE = Object.fromEntries(FIXTURES.map((l) => [l.id, l.title]));
const LOCAL_SCRIPTS = ['assets/diagram.js', 'lessons/glossary.js', 'lessons/ids.js', 'assets/learn.js'];
const clone = (x) => JSON.parse(JSON.stringify(x));
const tick = () => new Promise((r) => setTimeout(r, 40));

// ---------- UI loader (same approach as tests/ui.test.js: inline local scripts, jsdom runScripts) ----------
function loadLearn(opts = {}) {
  const { hash = '', lessons = FIXTURES, bank = BANK, storage = {}, storageMode = 'real' } = opts;
  let html = read('learn.html').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/gi, '');
  const inline = LOCAL_SCRIPTS.map((f) => `<script>${read(f).replace(/<\/script/gi, '<\\/script')}</script>`).join('\n');
  html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${inline}\n</body>`) : html + inline;
  const errors = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost/learn.html' + hash, runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window) {
      window.SRE_Q = clone(bank);
      window.SRE_LESSONS = clone(lessons);
      window.addEventListener('error', (e) => errors.push(String(e.message)));
      if (storageMode === 'deny') {
        Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } });
      } else if (storageMode === 'fake') {
        Object.defineProperty(window, 'localStorage', { get() { return { getItem: () => null, setItem() { throw new Error('quota'); }, removeItem() {} }; } });
      } else {
        for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
      }
    },
  });
  const { window, document } = dom.window;
  const $ = (id) => document.querySelector(`[data-testid="${id}"]`);
  const $$ = (prefix) => [...document.querySelectorAll(`[data-testid^="${prefix}"]`)];
  const visible = (id) => {
    const el = $(id);
    if (!el) return false;
    for (let n = el; n; n = n.parentElement) if (n.hidden) return false;
    return true;
  };
  const open = (id) => $(`lesson-item-${id}`).click();
  return { dom, window, document, $, $$, visible, errors, open };
}

// =====================================================================
// DIAGRAM
// =====================================================================
test('DIAGRAM validateSpec accepts a valid linear spec', () => {
  const r = loadDiagram().validateSpec(LINEAR());
  assert.equal(r.errors.length, 0);
});
test('DIAGRAM validateSpec accepts a valid branch spec', () => {
  assert.equal(loadDiagram().validateSpec(BRANCH()).errors.length, 0);
});
test('DIAGRAM validateSpec accepts a valid cycle spec', () => {
  assert.equal(loadDiagram().validateSpec(CYCLE()).errors.length, 0);
});
test('DIAGRAM validateSpec accepts a valid grouped spec', () => {
  assert.equal(loadDiagram().validateSpec(GROUPED()).errors.length, 0);
});
test('DIAGRAM validateSpec accepts a horizontal reciprocal pair with both labels populated', () => {
  assert.equal(loadDiagram().validateSpec(RECIP()).errors.length, 0);
});
test('DIAGRAM rejects duplicate node ids', () => {
  const s = frame([mk('a', 20, 90, 'One'), mk('a', 260, 90, 'Two')]);
  rejects(s, /dup|unique|same id/i);
});
test('DIAGRAM rejects a node outside the bounds', () => {
  const s = frame([mk('a', 20, 90, 'One'), mk('b', 600, 90, 'Two')]);
  rejects(s, /bound|outside|out of|inside|margin/i);
});
test('DIAGRAM rejects nodes closer than 8px', () => {
  const s = frame([mk('a', 20, 90, 'One'), mk('b', 147, 90, 'Two')]);
  rejects(s, /gap|closer|overlap|8/i);
});
test('DIAGRAM rejects a label too long for its node width', () => {
  const s = frame([mk('a', 20, 90, 'ABCDEFGHIJKLMNOPQRST'), mk('b', 260, 90, 'Two')]);
  rejects(s, /width|too long|wide|overflow/i);
});
test('DIAGRAM rejects an edge to an unknown node', () => {
  const s = frame([mk('a', 20, 90, 'One'), mk('b', 260, 90, 'Two')], [{ from: 'a', to: 'zz' }]);
  rejects(s, /unknown|missing|not found|reference/i);
});
test('DIAGRAM rejects a self edge', () => {
  const s = frame([mk('a', 20, 90, 'One'), mk('b', 260, 90, 'Two')], [{ from: 'a', to: 'a' }]);
  rejects(s, /self|same node|itself|different/i);
});
test('DIAGRAM rejects a duplicate same-direction edge', () => {
  const s = frame([mk('a', 20, 90, 'One'), mk('b', 260, 90, 'Two')], [{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }]);
  rejects(s, /dup|duplicate|same direction/i);
});
test('DIAGRAM rejects an edge that crosses a third node', () => {
  const s = frame([mk('a', 20, 90, 'One'), mk('b', 500, 90, 'Two'), mk('c', 260, 90, 'Mid')], [{ from: 'a', to: 'b' }]);
  rejects(s, /cross|through|pass/i);
});
test('DIAGRAM rejects an edge label that overlaps a node', () => {
  const s = frame(
    [mk('a', 20, 60, 'One'), mk('b', 420, 60, 'Two'), mk('c', 250, 95, 'Mid')],
    [{ from: 'a', to: 'b', label: 'lbl' }]
  );
  rejects(s, /label/i);
});
test('DIAGRAM rejects a group that contains no node', () => {
  const s = frame(
    [mk('a', 20, 90, 'One'), mk('b', 420, 90, 'Two')],
    [],
    { groups: [{ label: 'Empty', x: 220, y: 180, w: 80, h: 50 }] }
  );
  rejects(s, /group|contain/i);
});
test('DIAGRAM rejects NaN geometry', () => {
  const s = frame([mk('a', NaN, 90, 'One'), mk('b', 260, 90, 'Two')]);
  rejects(s, /finite|NaN|integer|number/i);
});
test('DIAGRAM rejects non-integer geometry', () => {
  const s = frame([mk('a', 20.5, 90, 'One'), mk('b', 260, 90, 'Two')]);
  rejects(s, /integer|whole|finite/i);
});
test('DIAGRAM rejects spec width outside 320..960', () => {
  rejects(Object.assign(LINEAR(), { w: 200 }), /range|between|\bw\b/i);
});
test('DIAGRAM rejects spec height outside 160..640', () => {
  rejects(Object.assign(LINEAR(), { h: 700 }), /range|between|\bh\b/i);
});
test('DIAGRAM edge-edge crossing is a warning, not an error', () => {
  const s = frame(
    [mk('a', 20, 90, 'Left'), mk('b', 420, 90, 'Right'), mk('c', 160, 20, 'Top'), mk('d', 160, 180, 'Bottom')],
    [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }],
    { w: 560, h: 260 }
  );
  const r = loadDiagram().validateSpec(s);
  assert.equal(r.errors.length, 0, 'crossing must not be an error');
  assert.ok(r.warnings.length > 0, 'crossing must produce a warning');
});
test('DIAGRAM layout endpoints lie on the node borders', () => {
  const D = loadDiagram();
  for (const spec of [LINEAR(), CYCLE()]) {
    const edges = layoutEdges(D.layout(spec));
    for (const e of spec.edges) {
      const le = findEdge(edges, e.from, e.to);
      const s = segOf(le);
      const check = (px, py, n) => {
        const inside = px >= n.x - 0.5 && px <= n.x + n.w + 0.5 && py >= n.y - 0.5 && py <= n.y + n.h + 0.5;
        const onEdge = Math.abs(px - n.x) < 0.5 || Math.abs(px - (n.x + n.w)) < 0.5 || Math.abs(py - n.y) < 0.5 || Math.abs(py - (n.y + n.h)) < 0.5;
        assert.ok(inside && onEdge, `endpoint (${px},${py}) not on border of ${n.id}`);
      };
      const byId = Object.fromEntries(spec.nodes.map((n) => [n.id, n]));
      check(s.x1, s.y1, byId[e.from]);
      check(s.x2, s.y2, byId[e.to]);
    }
  }
});
test('DIAGRAM reciprocal pair gives two distinct parallel segments 12px apart with disjoint label rects', () => {
  const D = loadDiagram();
  assert.equal(D.validateSpec(RECIP()).errors.length, 0);
  const edges = layoutEdges(D.layout(RECIP()));
  const s1 = segOf(findEdge(edges, 'a', 'b'));
  const s2 = segOf(findEdge(edges, 'b', 'a'));
  const dx = s1.x2 - s1.x1, dy = s1.y2 - s1.y1, len = Math.hypot(dx, dy);
  const ex = s2.x2 - s2.x1, ey = s2.y2 - s2.y1;
  assert.ok(Math.abs(dx * ey - dy * ex) / (len * Math.hypot(ex, ey)) < 1e-6, 'segments are not parallel');
  const dist = (px, py) => Math.abs((px - s1.x1) * dy - (py - s1.y1) * dx) / len;
  assert.ok(Math.abs(dist(s2.x1, s2.y1) - 12) < 0.5, `distance ${dist(s2.x1, s2.y1)} != 12`);
  assert.ok(Math.abs(dist(s2.x2, s2.y2) - 12) < 0.5, `distance ${dist(s2.x2, s2.y2)} != 12`);
  const r1 = labelOf(findEdge(edges, 'a', 'b'));
  const r2 = labelOf(findEdge(edges, 'b', 'a'));
  const overlap = !(r1.x + r1.w <= r2.x || r2.x + r2.w <= r1.x || r1.y + r1.h <= r2.y || r2.y + r2.h <= r1.y);
  assert.ok(!overlap, 'reciprocal label rects overlap');
});
test('DIAGRAM render returns an svg with viewBox, role=img, aria-label=alt, title and text labels', () => {
  const D = loadDiagram();
  const doc = newDoc();
  const svg = D.render({ title: 'Linear flow', alt: ALT_LINEAR, spec: LINEAR() }, doc);
  assert.strictEqual(svg.tagName.toLowerCase(), 'svg');
  assert.strictEqual(svg.namespaceURI, 'http://www.w3.org/2000/svg');
  assert.ok(svg.getAttribute('viewBox'), 'viewBox missing');
  assert.strictEqual(svg.getAttribute('role'), 'img');
  assert.strictEqual(svg.getAttribute('aria-label'), ALT_LINEAR);
  assert.strictEqual(svg.querySelector('title').textContent, 'Linear flow');
  for (const label of ['Client', 'Kernel', 'Server', 'read']) {
    assert.ok(svg.textContent.includes(label), `label ${label} missing from text`);
  }
});
test('DIAGRAM two renders on one document use different marker ids', () => {
  const D = loadDiagram();
  const doc = newDoc();
  const d = { title: 'Linear flow', alt: ALT_LINEAR, spec: LINEAR() };
  const svg1 = D.render(d, doc);
  const svg2 = D.render(d, doc);
  const m1 = svg1.querySelector('marker');
  const m2 = svg2.querySelector('marker');
  assert.ok(m1 && m1.id, 'first render has no marker with an id');
  assert.ok(m2 && m2.id, 'second render has no marker with an id');
  assert.notStrictEqual(m1.id, m2.id);
  assert.ok(svg1.outerHTML.includes(m1.id), 'first svg does not reference its own marker');
});
test('DIAGRAM assets/diagram.js contains no innerHTML-style sinks', () => {
  const src = read('assets/diagram.js');
  assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

// =====================================================================
// UI
// =====================================================================
test('UI list groups lessons by track with lesson-item-<ID> for the core module', () => {
  const t = loadLearn();
  for (const id of CORE_ORDER) assert.ok(t.$(`lesson-item-${id}`), `missing lesson-item-${id}`);
  const visibleCore = CORE_ORDER.filter((id) => t.visible(`lesson-item-${id}`));
  assert.deepStrictEqual(visibleCore, CORE_ORDER);
  for (const track of ['start', 'linux', 'storage', 'net', 'sre', 'wild']) {
    const h = t.$(`track-${track}`);
    assert.ok(h, `missing track-${track} heading`);
  }
  const h = t.$('track-linux');
  assert.ok(h.compareDocumentPosition(t.$('lesson-item-LX01')) & t.window.Node.DOCUMENT_POSITION_FOLLOWING, 'LX01 is not under track-linux');
});
test('UI first lesson of the core module is selected on load and no hash is written', () => {
  const t = loadLearn();
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.ST01);
  assert.strictEqual(t.$('lesson-item-ST01').getAttribute('aria-current'), 'page');
  assert.strictEqual(t.window.location.hash, '');
  assert.deepStrictEqual(t.errors, []);
});
test('UI clicking an item sets the hash and renders every lesson section', () => {
  const t = loadLearn();
  t.open('LX01');
  assert.strictEqual(t.window.location.hash, '#LX01');
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.LX01);
  assert.ok(t.$('analogy'), 'analogy section missing');
  assert.strictEqual(t.$('analogy-story') ?? t.document.querySelector('.analogy-story').textContent, FIXTURES[1].analogy.story);
  assert.ok(t.document.querySelector('.analogy-limits').textContent.includes(LIMITS));
  assert.ok(t.$('big-idea').textContent.includes(BIG));
  assert.ok(t.$('diagram').querySelector('svg'), 'diagram svg missing');
  assert.ok(t.$('diagram-text').textContent.includes(ALT), 'diagram text alternative missing');
  assert.strictEqual(t.$('flow').querySelectorAll('li').length, 4);
  assert.ok(t.$('usecase').textContent.includes(SCENARIO));
  assert.strictEqual(t.$('pitfalls').querySelectorAll('li').length, 2);
  assert.strictEqual(t.$('recap').querySelectorAll('li').length, 3);
  assert.ok(t.$('sources').querySelector('a'), 'sources link missing');
  assert.deepStrictEqual(t.errors, []);
});
test('UI analogy rows show real term -> city term taken from the glossary', () => {
  const t = loadLearn();
  t.open('LX01');
  const rows = [...t.document.querySelectorAll('.gloss-row')];
  assert.strictEqual(rows.length, 2, 'expected one row per analogy key');
  assert.strictEqual(rows[0].querySelector('.gloss-real').textContent, G.process.real);
  assert.strictEqual(rows[0].querySelector('.gloss-city').textContent, G.process.city);
  assert.strictEqual(rows[1].querySelector('.gloss-real').textContent, G.syscall.real);
  assert.strictEqual(rows[1].querySelector('.gloss-city').textContent, G.syscall.city);
});
test('UI source links open in a new tab with rel containing noopener and noreferrer', () => {
  const t = loadLearn();
  t.open('LX01');
  const links = [...t.$('sources').querySelectorAll('a')];
  assert.ok(links.length >= 1);
  for (const a of links) {
    assert.strictEqual(a.getAttribute('target'), '_blank');
    const rel = (a.getAttribute('rel') || '').split(/\s+/);
    assert.ok(rel.includes('noopener') && rel.includes('noreferrer'), `rel=${a.getAttribute('rel')}`);
  }
});
test('UI javascript: source URLs are never rendered as anchors', () => {
  const t = loadLearn();
  t.open('SG01');
  assert.strictEqual(t.document.querySelectorAll('a[href^="javascript:" i]').length, 0);
  assert.ok(t.$('sources').textContent.includes('Bad link'), 'source text should still be visible');
  assert.ok(t.$('sources').querySelector('a[href^="https://"]'), 'valid https source missing');
});
test('UI focus moves to lesson-title and the status announces Lesson N of M: TITLE', () => {
  const t = loadLearn();
  t.open('LX01');
  assert.strictEqual(t.document.activeElement, t.$('lesson-title'));
  assert.strictEqual(t.$('lesson-title').getAttribute('tabindex'), '-1');
  assert.strictEqual(t.$('status').getAttribute('aria-live'), 'polite');
  assert.strictEqual(t.$('status').textContent, `Lesson 2 of 6: ${TITLE.LX01}`);
});
test('UI module-ebpf switches the list and aria-pressed states', () => {
  const t = loadLearn();
  assert.strictEqual(t.$('module-core').getAttribute('aria-pressed'), 'true');
  t.$('module-ebpf').click();
  assert.strictEqual(t.$('module-ebpf').getAttribute('aria-pressed'), 'true');
  assert.strictEqual(t.$('module-core').getAttribute('aria-pressed'), 'false');
  assert.ok(t.visible('lesson-item-EB01'), 'EB01 should be listed in the eBPF module');
  assert.ok(!t.visible('lesson-item-LX01'), 'core lessons should be hidden in the eBPF module');
});
test('UI deep link #NW01 selects that lesson', () => {
  const t = loadLearn({ hash: '#NW01' });
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.NW01);
  assert.strictEqual(t.$('lesson-item-NW01').getAttribute('aria-current'), 'page');
});
test('UI deep link to an eBPF lesson infers the ebpf module', () => {
  const t = loadLearn({ hash: '#EB01' });
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.EB01);
  assert.strictEqual(t.$('module-ebpf').getAttribute('aria-pressed'), 'true');
});
test('UI unknown hash falls back to the first lesson of the module', () => {
  const t = loadLearn({ hash: '#ZZ99' });
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.ST01);
  assert.deepStrictEqual(t.errors, []);
});
test('UI hashchange re-renders the selected lesson', async () => {
  const t = loadLearn();
  t.window.location.hash = '#WD01';
  await tick();
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.WD01);
  assert.strictEqual(t.$('lesson-item-WD01').getAttribute('aria-current'), 'page');
});
test('UI prev and next follow module order and are disabled at the ends', () => {
  const t = loadLearn();
  assert.strictEqual(t.$('prev').disabled, true);
  assert.strictEqual(t.$('next').disabled, false);
  for (let i = 1; i < CORE_ORDER.length; i++) {
    t.$('next').click();
    assert.strictEqual(t.$('lesson-title').textContent, TITLE[CORE_ORDER[i]], `after next #${i}`);
  }
  assert.strictEqual(t.$('next').disabled, true);
  assert.strictEqual(t.$('prev').disabled, false);
  t.$('prev').click();
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.SR01);
});
test('UI done toggle persists to sre-learn-done and updates progress', () => {
  const t = loadLearn();
  assert.match(t.$('progress').textContent, new RegExp(`^0\\s*\\/\\s*${t.window.SRE_LESSONS.length}\\s+done$`));
  t.$('done-toggle').click();
  assert.strictEqual(t.$('done-toggle').getAttribute('aria-pressed'), 'true');
  assert.deepStrictEqual(JSON.parse(t.window.localStorage.getItem('sre-learn-done')), ['ST01']);
  assert.match(t.$('progress').textContent, new RegExp(`^1\\s*\\/\\s*${t.window.SRE_LESSONS.length}\\s+done$`));
  const again = loadLearn({ storage: { 'sre-learn-done': JSON.stringify(['ST01']) } });
  assert.match(again.$('progress').textContent, new RegExp(`^1\\s*\\/\\s*${again.window.SRE_LESSONS.length}\\s+done$`));
  assert.strictEqual(again.$('done-toggle').getAttribute('aria-pressed'), 'true');
});
test('UI throwing localStorage getter and setter do not break rendering or progress', () => {
  const denied = loadLearn({ storageMode: 'deny' });
  assert.strictEqual(denied.$('lesson-title').textContent, TITLE.ST01);
  assert.match(denied.$('progress').textContent, new RegExp(`^0\\s*\\/\\s*${denied.window.SRE_LESSONS.length}`));
  assert.deepStrictEqual(denied.errors, []);
  const fake = loadLearn({ storageMode: 'fake' });
  fake.$('done-toggle').click();
  assert.match(fake.$('progress').textContent, new RegExp(`^1\\s*\\/\\s*${fake.window.SRE_LESSONS.length}`), 'in-memory fallback should count the toggle');
  assert.deepStrictEqual(fake.errors, []);
});
test('UI malformed stored done values still render with correct progress', () => {
  const cases = [
    ['{not json', 0],
    ['{"ST01":true}', 0],
    ['["ST01","ST01","ZZ99",5,null]', 1],
  ];
  for (const [raw, expected] of cases) {
    const t = loadLearn({ storage: { 'sre-learn-done': raw } });
    assert.strictEqual(t.$('lesson-title').textContent, TITLE.ST01, `title for ${raw}`);
    assert.match(t.$('progress').textContent, new RegExp(`^${expected}\\s*/\\s*${t.window.SRE_LESSONS.length}`), `progress for ${raw}`);
    assert.deepStrictEqual(t.errors, [], `errors for ${raw}`);
  }
});
test('UI theme key sre-mcq-theme is read on load and written on toggle', () => {
  const t = loadLearn({ storage: { 'sre-mcq-theme': 'dark' } });
  assert.strictEqual(t.document.documentElement.getAttribute('data-theme'), 'dark');
  t.$('theme-toggle').click();
  const next = t.document.documentElement.getAttribute('data-theme');
  assert.notStrictEqual(next, 'dark');
  assert.strictEqual(t.window.localStorage.getItem('sre-mcq-theme'), next);
});
test('UI search filters items by title and tag and keeps the active lesson', () => {
  const t = loadLearn();
  t.open('LX01');
  const s = t.$('search');
  s.value = 'cpu';
  s.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  assert.ok(t.visible('lesson-item-LX01'), 'tag match should be visible');
  assert.ok(!t.visible('lesson-item-SG01'), 'non-matching item should be hidden');
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.LX01, 'active lesson must be kept');
  s.value = 'disk';
  s.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  assert.ok(t.visible('lesson-item-SG01'), 'title/tag match should be visible');
  assert.ok(!t.visible('lesson-item-LX01'));
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.LX01);
});
test('UI lesson-select lists module lessons and stays in sync with the hash', async () => {
  const t = loadLearn();
  const sel = t.$('lesson-select');
  const opts = [...sel.options];
  assert.deepStrictEqual(opts.map((o) => o.value), CORE_ORDER);
  assert.strictEqual(opts[1].textContent, `LX01 - ${TITLE.LX01}`);
  sel.value = 'NW01';
  sel.dispatchEvent(new t.window.Event('change', { bubbles: true }));
  assert.strictEqual(t.window.location.hash, '#NW01');
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.NW01);
  t.window.location.hash = '#WD01';
  await tick();
  assert.strictEqual(t.$('lesson-select').value, 'WD01');
});
test('UI empty commands and empty practice hide their sections', () => {
  const t = loadLearn();
  t.open('SR01');
  assert.ok(!t.visible('commands'), 'commands section must be hidden when empty');
  assert.ok(!t.visible('practice'), 'practice section must be hidden when empty');
  t.open('LX01');
  assert.ok(t.visible('practice'), 'practice should show for LX01');
  assert.ok(t.$('practice').textContent.includes(BANK[0].title), 'practice title from SRE_Q missing');
  assert.strictEqual(t.$('practice').querySelector('a.practice-quiz').getAttribute('href').split('#')[0], 'index.html');
});
test('UI wild lesson shows facts with kind, source index and the disclaimer', () => {
  const t = loadLearn();
  t.open('WD01');
  const facts = t.$('facts').querySelectorAll('li');
  assert.strictEqual(facts.length, 3);
  assert.ok(facts[0].querySelector('.fact-kind').textContent.includes('job-requirement'));
  assert.ok(facts[1].querySelector('.fact-kind').textContent.includes('project-description'));
  assert.ok(facts[1].querySelector('.fact-src').textContent.includes('Source 2'), 'source index for fact 2 missing');
  assert.ok(t.$('disclaimer').textContent.includes('From public sources; not insider information; not interview content.'));
});
test('UI root badge with caution and bound text appears on a root command', () => {
  const t = loadLearn();
  t.open('LX01');
  const badge = t.$('usecase').querySelector('.badge-root');
  assert.ok(badge, 'root badge missing');
  assert.ok(t.$('usecase').querySelector('.cmd-caution').textContent.includes('Needs root'));
  assert.ok(t.$('usecase').querySelector('.cmd-bound').textContent.includes('tail -n 20'));
});
test('UI changes-state badge appears on a dry-run command', () => {
  const t = loadLearn();
  t.open('SG01');
  assert.ok(t.$('usecase').querySelector('.badge-state'), 'changes-state badge missing');
  assert.ok(t.$('usecase').textContent.includes('--dry-run=client'));
});
test('UI trace badge appears on an eBPF tracing command', () => {
  const t = loadLearn({ hash: '#EB01' });
  assert.ok(t.$('usecase').querySelector('.badge-trace'), 'trace badge missing');
  assert.ok(Array.from(t.$('usecase').querySelectorAll('.cmd-bound')).some((n) => n.textContent.includes('timeout 10')));
});
test('UI illustrative badge and wording appear on wild walkthrough steps', () => {
  const t = loadLearn();
  t.open('WD01');
  assert.ok(t.$('usecase').querySelector('.badge-illustrative'), 'illustrative badge missing');
  assert.ok(t.$('usecase').textContent.includes('Illustrative generic example, not company tooling'));
});
test('UI malicious title is rendered as text: no script element, no img, no injected handler', () => {
  const t = loadLearn();
  t.open('SG01');
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.SG01);
  assert.strictEqual(t.$('lesson').querySelector('img'), null);
  assert.strictEqual(t.$('lesson-title').querySelector('script'), null);
  for (const s of t.document.querySelectorAll('script')) {
    assert.ok(!s.textContent.includes('<script>window.__pwned'), 'injected script element found');
  }
  assert.strictEqual(t.window.__pwned, undefined);
});
test('UI assets/learn.js contains no innerHTML-style sinks', () => {
  const src = read('assets/learn.js');
  assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});
test('UI empty SRE_LESSONS shows load-error and no exception', () => {
  const t = loadLearn({ lessons: [] });
  assert.ok(t.visible('load-error'), 'load-error should be visible');
  assert.deepStrictEqual(t.errors, []);
});
test('UI a lesson whose render throws shows lesson-error while the list stays usable', () => {
  const t = loadLearn({ lessons: BROKEN });
  t.open('LX01');
  assert.ok(t.visible('lesson-error'), 'lesson-error should be visible');
  assert.ok(t.visible('lesson-item-ST01'), 'list must remain visible');
  t.open('ST01');
  assert.ok(!t.visible('lesson-error'), 'lesson-error should clear on a good lesson');
  assert.strictEqual(t.$('lesson-title').textContent, TITLE.ST01);
});
test('UI index.html has data-testid=lessons-link pointing to learn.html', () => {
  const html = read('index.html');
  const tag = html.match(/<a\b[^>]*data-testid="lessons-link"[^>]*>/);
  assert.ok(tag, 'lessons-link anchor missing from index.html');
  assert.match(tag[0], /href="learn\.html"/);
});
