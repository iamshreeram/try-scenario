/* Packet City lessons UI (learn.html). Plain ES5, ASCII only.
   The DOM is built with createElement, textContent and setAttribute only. */
(function () {
  var DONE_KEY = 'sre-learn-done';
  var THEME_KEY = 'sre-mcq-theme';
  var CHECK_KEY = 'sre-learn-checks';
  var EXAM_KEY = 'sre-learn-exams';
  var EXAM_MODULES = ['core', 'ebpf', 'sys', 'netx', 'dist'];
  var CHECK_MAX = 3;
  var PASS_AT = 2;
  var EXAM_MAX = 10;
  var store = { checks: null, exams: null };
  var EXAM_PER_LESSON = 2;
  var TRACK_LABELS = {
    start: 'Start', linux: 'Linux', storage: 'Storage', net: 'Networking and TCP',
    k8s: 'Kubernetes', mesh: 'Istio', sre: 'SRE practice', agentic: 'Agentic AI',
    wild: 'Public company practice', ebpf: 'eBPF and tracing'
  };
  var ILLUSTRATIVE = 'Illustrative generic example, not company tooling';
  var doc = document;
  var win = window;
  var memory = {};
  var IDS = null;
  var TRACK_ORDER = [];
  var STATE = {
    order: [], byId: {}, known: {}, total: 0, glossary: null,
    mod: 'core', id: null, query: '', buttons: {}, groups: [], modButtons: {},
    exam: null, slot: null, attempt: 0
  };

  /* ---------- small helpers ---------- */
  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }
  function $(id) {
    return doc.querySelector('[data-testid="' + id + '"]');
  }
  function q(node, selector) {
    return node ? node.querySelector(selector) : null;
  }
  function el(tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) { node.className = cls; }
    if (text !== undefined && text !== null) { node.textContent = String(text); }
    return node;
  }
  function clear(node) {
    while (node && node.firstChild) { node.removeChild(node.firstChild); }
    return node;
  }
  function addAll(parent, kids) {
    for (var i = 0; i < kids.length; i++) {
      if (kids[i]) { parent.appendChild(kids[i]); }
    }
    return parent;
  }
  function setText(node, text) {
    if (node) { node.textContent = text === undefined || text === null ? '' : String(text); }
  }
  function setHidden(node, flag) {
    if (node) { node.hidden = !!flag; }
  }
  function badge(cls, text) {
    return el('span', 'badge ' + cls, text);
  }
  function isSafeHttps(url) {
    return typeof url === 'string' &&
      /^https:\/\/[^\/\s@?#]+(\/\S*)?$/.test(url) &&
      !/^https:\/\/localhost(?=[\/:]|$)/i.test(url);
  }

  /* ---------- defensive storage (in-memory fallback) ---------- */
  function storeGet(key) {
    var value = null;
    try { value = win.localStorage.getItem(key); } catch (err) { value = null; }
    if (value === null || value === undefined) {
      return hasOwn(memory, key) ? memory[key] : null;
    }
    return value;
  }
  function storeSet(key, value) {
    memory[key] = value;
    try { win.localStorage.setItem(key, value); } catch (err) { /* in-memory only */ }
  }

  /* ---------- check and exam scores: memory copy first, storage second ---------- */
  function isInt(n) {
    return typeof n === 'number' && isFinite(n) && Math.floor(n) === n;
  }
  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }
  function readStored(key) {
    try { return win.localStorage.getItem(key); } catch (err) { return null; }
  }
  function writeStored(key, value) {
    try { win.localStorage.setItem(key, value); } catch (err) { /* the memory copy still holds it */ }
  }
  function parseStored(key) {
    var raw = readStored(key);
    if (typeof raw !== 'string') { return {}; }
    try {
      var parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : {};
    } catch (err) {
      return {};
    }
  }
  /* Checks: {LESSONID: {best: n}}, n an integer 0..3, ids must be loaded lessons. Passed is derived (best >= 2). */
  function normalizeChecks(raw) {
    var out = {};
    var ids = Object.keys(raw);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var entry = raw[id];
      if (!hasOwn(STATE.byId, id) || !isPlainObject(entry)) { continue; }
      if (!isInt(entry.best) || entry.best < 0 || entry.best > CHECK_MAX) { continue; }
      out[id] = { best: entry.best };
    }
    return out;
  }
  function loadChecks() {
    if (store.checks === null) { store.checks = normalizeChecks(parseStored(CHECK_KEY)); }
    return store.checks;
  }
  /* Best only ever increases. Memory is updated before storage, so a failed write still shows. */
  function saveCheckBest(id, score) {
    var checks = loadChecks();
    var prev = hasOwn(checks, id) ? checks[id].best : 0;
    if (!isInt(score) || score <= prev || score > CHECK_MAX) { return prev; }
    checks[id] = { best: score };
    writeStored(CHECK_KEY, JSON.stringify(checks));
    return score;
  }
  /* Exam size for a module: 10, or the whole pool when the pool is smaller. */
  function examPool(mod) {
    var out = [];
    for (var i = 0; i < STATE.order.length; i++) {
      var entry = STATE.order[i];
      if (entry.module !== mod || !entry.hasCheck) { continue; }
      for (var c = 0; c < CHECK_MAX; c++) { out.push({ entry: entry, idx: c }); }
    }
    return out;
  }
  function examSize(mod) {
    return Math.min(EXAM_MAX, examPool(mod).length);
  }
  /* A score is an integer 0..size of its own module (the exam size, not always 10). */
  function isExamScore(mod, n) {
    return isInt(n) && n >= 0 && n <= examSize(mod);
  }
  /* Exams: {MODULE: n}, n an integer number 0..size (objects are rejected). */
  function normalizeExams(raw) {
    var out = {};
    for (var i = 0; i < EXAM_MODULES.length; i++) {
      var mod = EXAM_MODULES[i];
      if (hasOwn(raw, mod) && isExamScore(mod, raw[mod])) { out[mod] = raw[mod]; }
    }
    return out;
  }
  function loadExams() {
    if (store.exams === null) { store.exams = normalizeExams(parseStored(EXAM_KEY)); }
    return store.exams;
  }
  /* Best exam score per module. Returns the best now held, or null for an invalid call. */
  function saveExamBest(mod, n) {
    if (EXAM_MODULES.indexOf(mod) === -1 || !isExamScore(mod, n)) { return null; }
    var exams = loadExams();
    var prev = hasOwn(exams, mod) ? exams[mod] : 0;
    if (n <= prev) { return prev; }
    exams[mod] = n;
    writeStored(EXAM_KEY, JSON.stringify(exams));
    return n;
  }
  /* Writes the normalized exam map even when the best did not change, so garbage is dropped. */
  function persistExams() {
    writeStored(EXAM_KEY, JSON.stringify(loadExams()));
  }

  /* ---------- done state: JSON array of known ids, unique ---------- */
  function normalizeDone(list) {
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      if (typeof id !== 'string' || !hasOwn(STATE.known, id) || hasOwn(seen, id)) { continue; }
      seen[id] = true;
      out.push(id);
    }
    return out;
  }
  function readDone() {
    var raw = storeGet(DONE_KEY);
    var parsed = null;
    if (raw === null) { return []; }
    try { parsed = JSON.parse(raw); } catch (err) { return []; }
    return Array.isArray(parsed) ? normalizeDone(parsed) : [];
  }
  function writeDone(list) {
    storeSet(DONE_KEY, JSON.stringify(normalizeDone(list)));
  }

  /* ---------- hash ---------- */
  function parseHash() {
    var raw = String(win.location.hash || '');
    if (raw.charAt(0) === '#') { raw = raw.slice(1); }
    try { return decodeURIComponent(raw); } catch (err) { return raw; }
  }

  /* ---------- data model ---------- */
  function trackIndex(track) {
    var idx = TRACK_ORDER.indexOf(track);
    return idx === -1 ? TRACK_ORDER.length : idx;
  }
  function buildData(lessons) {
    var known = IDS && Array.isArray(IDS.ids) ? IDS.ids : [];
    var meta = {};
    var seen = {};
    var entries = [];
    var i;
    for (i = 0; i < known.length; i++) {
      if (known[i] && typeof known[i].id === 'string') {
        meta[known[i].id] = known[i];
        STATE.known[known[i].id] = true;
      }
    }
    for (i = 0; i < lessons.length; i++) {
      var lesson = lessons[i];
      if (!lesson || typeof lesson.id !== 'string' || hasOwn(seen, lesson.id)) { continue; }
      seen[lesson.id] = true;
      var m = hasOwn(meta, lesson.id) ? meta[lesson.id] : null;
      var track = m ? m.track : (lesson.track || 'other');
      var order = m ? m.order : (typeof lesson.order === 'number' ? lesson.order : 9999);
      entries.push({
        lesson: lesson, id: lesson.id, track: track, order: order,
        module: m ? m.module : (lesson.module || 'core'), idx: i, tIdx: trackIndex(track),
        hasCheck: validCheck(lesson.check)
      });
      if (!IDS) { STATE.known[lesson.id] = true; }
    }
    entries.sort(function (a, b) {
      return a.tIdx - b.tIdx || a.order - b.order || a.idx - b.idx;
    });
    STATE.order = entries;
    STATE.byId = {};
    for (i = 0; i < entries.length; i++) { STATE.byId[entries[i].id] = entries[i]; }
    STATE.total = entries.length;
  }
  function moduleList(mod) {
    return STATE.order.filter(function (entry) { return entry.module === mod; });
  }
  function indexIn(items, id) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) { return i; }
    }
    return -1;
  }
  function haystack(entry) {
    var tags = Array.isArray(entry.lesson.tags) ? entry.lesson.tags.join(' ') : '';
    var label = TRACK_LABELS[entry.track] || '';
    return [entry.lesson.title, tags, entry.track, label, entry.id].join(' ').toLowerCase();
  }

  /* ---------- list, search, select, module buttons ---------- */
  function makeItemHandler(id) {
    return function () { choose(id, { focus: true, writeHash: true }); };
  }
  function renderList() {
    var nav = clear($('lesson-list'));
    var groupFor = {};
    var items = moduleList(STATE.mod);
    STATE.buttons = {};
    STATE.groups = [];
    for (var i = 0; i < items.length; i++) {
      var entry = items[i];
      var group = groupFor[entry.track];
      if (!group) {
        group = { items: [], heading: trackHeading(TRACK_LABELS[entry.track] || entry.track), list: el('ul', 'lx-list') };
        group.heading.setAttribute('data-testid', 'track-' + entry.track);
        groupFor[entry.track] = group;
        STATE.groups.push(group);
        addAll(nav, [group.heading, group.list]);
      }
      var li = el('li', 'lx-li');
      var btn = el('button', 'lx-item', entry.id + ' ' + entry.lesson.title);
      btn.type = 'button';
      btn.setAttribute('data-testid', 'lesson-item-' + entry.id);
      btn.addEventListener('click', makeItemHandler(entry.id));
      setPassedMark(btn, entry);
      li.appendChild(btn);
      group.list.appendChild(li);
      group.items.push({ entry: entry, li: li });
      STATE.buttons[entry.id] = btn;
    }
    applyFilter();
    markCurrent();
    renderExamSide();
  }
  function applyFilter() {
    var needle = STATE.query.toLowerCase();
    for (var g = 0; g < STATE.groups.length; g++) {
      var group = STATE.groups[g];
      var any = false;
      for (var i = 0; i < group.items.length; i++) {
        var match = needle === '' || haystack(group.items[i].entry).indexOf(needle) !== -1;
        group.items[i].li.hidden = !match;
        if (match) { any = true; }
      }
      group.heading.hidden = !any;
      group.list.hidden = !any;
    }
    renderSelect();
  }
  function renderSelect() {
    var sel = $('lesson-select');
    if (!sel) { return; }
    var needle = STATE.query.toLowerCase();
    var items = moduleList(STATE.mod);
    clear(sel);
    for (var i = 0; i < items.length; i++) {
      var entry = items[i];
      if (entry.id !== STATE.id && needle !== '' && haystack(entry).indexOf(needle) === -1) { continue; }
      var opt = el('option', null, entry.id + ' - ' + entry.lesson.title);
      opt.value = entry.id;
      sel.appendChild(opt);
    }
    sel.value = STATE.id || '';
  }
  function markCurrent() {
    for (var id in STATE.buttons) {
      if (!hasOwn(STATE.buttons, id)) { continue; }
      if (id === STATE.id) {
        STATE.buttons[id].setAttribute('aria-current', 'page');
      } else {
        STATE.buttons[id].removeAttribute('aria-current');
      }
    }
  }
  function syncModules() {
    for (var id in STATE.modButtons) {
      if (hasOwn(STATE.modButtons, id)) {
        STATE.modButtons[id].setAttribute('aria-pressed', id === STATE.mod ? 'true' : 'false');
      }
    }
  }
  /* Builds the module bar from LESSON_IDS.MODULES; without it the static core and ebpf buttons stay. */
  function setupModules() {
    var bar = $('modules');
    var defs = IDS && Array.isArray(IDS.MODULES) ? IDS.MODULES : [];
    var i;
    STATE.modButtons = {};
    if (bar && defs.length > 0) {
      clear(bar);
      for (i = 0; i < defs.length; i++) {
        var def = defs[i];
        if (!def || typeof def.id !== 'string' || typeof def.name !== 'string') { continue; }
        var btn = el('button', 'tab mod-btn');
        btn.type = 'button';
        btn.setAttribute('data-testid', 'module-' + def.id);
        btn.setAttribute('aria-pressed', 'false');
        addAll(btn, [el('span', 'mod-name', def.name), doc.createTextNode(' '), el('span', 'mod-desc', def.desc || ''), doc.createTextNode(' '), el('span', 'mod-count', '')]);
        bar.appendChild(btn);
        STATE.modButtons[def.id] = btn;
      }
    } else {
      var fallback = ['core', 'ebpf'];
      for (i = 0; i < fallback.length; i++) {
        var node = $('module-' + fallback[i]);
        if (node) { STATE.modButtons[fallback[i]] = node; }
      }
    }
    for (var id in STATE.modButtons) {
      if (hasOwn(STATE.modButtons, id)) {
        STATE.modButtons[id].addEventListener('click', makeModuleHandler(id));
      }
    }
  }
  function renderModuleCounts() {
    for (var id in STATE.modButtons) {
      if (!hasOwn(STATE.modButtons, id)) { continue; }
      var count = moduleList(id).length;
      setText(q(STATE.modButtons[id], '.mod-count'), count + (count === 1 ? ' lesson' : ' lessons'));
      /* A module whose lesson files are not published yet stays out of sight. */
      if (count === 0) { STATE.modButtons[id].setAttribute('hidden', ''); } else { STATE.modButtons[id].removeAttribute('hidden'); }
    }
  }
  function quizPassed(entry) {
    if (!entry || !entry.hasCheck) { return false; }
    var checks = loadChecks();
    return hasOwn(checks, entry.id) && checks[entry.id].best >= PASS_AT;
  }
  function setPassedMark(btn, entry) {
    var mark = q(btn, '.lx-pass-mark');
    if (quizPassed(entry)) {
      btn.setAttribute('data-quiz', 'passed');
      if (!mark) { btn.appendChild(el('span', 'lx-pass-mark', 'Quiz passed')); }
    } else {
      btn.removeAttribute('data-quiz');
      if (mark) { btn.removeChild(mark); }
    }
  }
  function updateQuizMarks() {
    for (var id in STATE.buttons) {
      if (hasOwn(STATE.buttons, id)) { setPassedMark(STATE.buttons[id], STATE.byId[id]); }
    }
    renderQuizProgress();
  }
  function renderQuizProgress() {
    var total = 0;
    var passed = 0;
    for (var i = 0; i < STATE.order.length; i++) {
      if (!STATE.order[i].hasCheck) { continue; }
      total++;
      if (quizPassed(STATE.order[i])) { passed++; }
    }
    setText($('quiz-progress'), passed + ' / ' + total + ' quizzes passed');
  }

  /* ---------- lesson sections: part A ---------- */
  function renderChips(lesson, entry) {
    addAll(clear($('chips')), [
      el('span', 'chip', 'Level: ' + (lesson.level || 'core')),
      el('span', 'chip', (lesson.minutes || '?') + ' min'),
      el('span', 'chip', TRACK_LABELS[entry.track] || entry.track)
    ]);
  }
  function renderAnalogy(lesson) {
    var sec = $('analogy');
    var rows = clear(q(sec, '.gloss-rows'));
    var uses = lesson.analogy && Array.isArray(lesson.analogy.uses) ? lesson.analogy.uses : [];
    for (var i = 0; i < uses.length; i++) {
      var term = hasOwn(STATE.glossary, uses[i]) ? STATE.glossary[uses[i]] : null;
      if (!term) { continue; }
      rows.appendChild(addAll(el('div', 'gloss-row'), [
        addAll(el('div', 'gloss-line'), [
          el('span', 'gloss-real', term.real),
          el('span', 'gloss-arrow', '->'),
          el('span', 'gloss-city', term.city)
        ]),
        el('span', 'gloss-hint', term.hint)
      ]));
    }
    setText(q(sec, '.analogy-story'), lesson.analogy.story);
    setText(q(sec, '.analogy-limits'), 'Where the analogy breaks: ' + lesson.analogy.limits);
  }
  function renderBigIdea(lesson) {
    setText(q($('big-idea'), '.lx-body-text'), lesson.bigIdea);
  }
  function diagramNode(diagram) {
    if (!win.SreDiagram || typeof win.SreDiagram.render !== 'function') {
      return el('p', 'lx-note', 'Diagram unavailable here. Use the text version below.');
    }
    var node = win.SreDiagram.render(diagram, doc);
    if (!node || typeof node.nodeType !== 'number') { throw new Error('diagram render returned no node'); }
    return node;
  }
  function renderDiagram(lesson) {
    var diagram = lesson.diagram;
    if (!diagram || !diagram.spec) { throw new Error('lesson diagram has no spec'); }
    clear($('diagram')).appendChild(diagramNode(diagram));
    setText(q($('diagram-text'), '.diagram-alt'), diagram.alt);
  }
  function renderFlow(lesson) {
    var list = clear(q($('flow'), 'ol'));
    var steps = Array.isArray(lesson.flow) ? lesson.flow : [];
    for (var i = 0; i < steps.length; i++) {
      list.appendChild(addAll(el('li'), [
        el('strong', null, steps[i].t),
        doc.createTextNode(' '),
        el('span', null, steps[i].d)
      ]));
    }
  }
  /* Track heading text is built with textContent only. A leading 'eBPF' keeps its case via a span; the rest is uppercased by CSS. */
  function trackHeading(label) {
    var heading = el('h3', 'lx-track');
    if (/^eBPF/.test(label)) {
      addAll(heading, [el('span', 'lx-track-brand', 'eBPF'), doc.createTextNode(label.slice(4))]);
    } else {
      heading.textContent = label;
    }
    return heading;
  }
  function cmdBadges(cmd) {
    var out = [];
    if (cmd.priv === 'root') { out.push(badge('badge-root', 'root')); }
    if (cmd.effect === 'changes-state') { out.push(badge('badge-state', 'changes state')); }
    if (cmd.effect === 'trace') { out.push(badge('badge-trace', 'trace')); }
    return out;
  }
  function cmdBlock(cmd) {
    var box = addAll(el('div', 'cmd-block'), [el('code', 'cmd', cmd.c)]);
    addAll(box, cmdBadges(cmd));
    addAll(box, [el('p', 'cmd-desc', cmd.d)]);
    if (cmd.caution) { box.appendChild(el('p', 'cmd-caution', 'Caution: ' + cmd.caution)); }
    if (cmd.bound) { box.appendChild(el('p', 'cmd-bound', 'Bound: ' + cmd.bound)); }
    return box;
  }
  function stepNode(step) {
    var li = el('li', 'lx-step');
    li.appendChild(el('p', 'step-say', step.say));
    if (step.cmd) { li.appendChild(cmdBlock(step.cmd)); }
    if (step.expect) { li.appendChild(el('p', 'cmd-expect', 'Expect: ' + step.expect)); }
    if (step.illustrative) { li.appendChild(badge('badge-illustrative', ILLUSTRATIVE)); }
    return li;
  }
  function renderUseCase(lesson) {
    var uc = lesson.useCase;
    var sec = $('usecase');
    setText(q(sec, '.lx-usecase-title'), uc.title);
    setText(q(sec, '.lx-scenario'), uc.scenario);
    var list = clear(q(sec, '.lx-steps'));
    var steps = Array.isArray(uc.walkthrough) ? uc.walkthrough : [];
    for (var i = 0; i < steps.length; i++) { list.appendChild(stepNode(steps[i])); }
  }

  /* ---------- lesson sections: part B ---------- */
  function cmdRow(cmd) {
    var root = el('td');
    if (cmd.priv === 'root') { root.appendChild(badge('badge-root', 'root')); } else { root.textContent = 'no'; }
    var effect = el('td');
    var effectBadges = cmdBadges(cmd).filter(function (b) { return !b.classList.contains('badge-root'); });
    if (effectBadges.length) { addAll(effect, effectBadges); } else { effect.textContent = cmd.effect; }
    var what = el('td', null, cmd.d);
    if (cmd.caution) { what.appendChild(el('p', 'cmd-caution', 'Caution: ' + cmd.caution)); }
    if (cmd.bound) { what.appendChild(el('p', 'cmd-bound', 'Bound: ' + cmd.bound)); }
    return addAll(el('tr', 'cmd-row'), [
      addAll(el('td'), [el('code', 'cmd', cmd.c)]), what, root, effect
    ]);
  }
  function renderCommands(lesson) {
    var sec = $('commands');
    var cmds = Array.isArray(lesson.commands) ? lesson.commands : [];
    var body = clear(q(sec, 'tbody'));
    setHidden(sec, cmds.length === 0);
    for (var i = 0; i < cmds.length; i++) { body.appendChild(cmdRow(cmds[i])); }
  }
  function fillList(sec, items, makeItem) {
    var list = clear(q(sec, 'ul, ol'));
    var values = Array.isArray(items) ? items : [];
    for (var i = 0; i < values.length; i++) { list.appendChild(makeItem(values[i], i)); }
    return values.length;
  }
  function textItem(text) {
    return el('li', null, text);
  }
  function questionTitle(qid) {
    var bank = Array.isArray(win.SRE_Q) ? win.SRE_Q : [];
    for (var i = 0; i < bank.length; i++) {
      if (bank[i] && bank[i].id === qid) { return bank[i].title || ''; }
    }
    return '';
  }
  function renderPractice(lesson) {
    var ids = Array.isArray(lesson.practice) ? lesson.practice : [];
    var sec = $('practice');
    setHidden(sec, ids.length === 0);
    fillList(sec, ids, function (qid) {
      var title = questionTitle(qid);
      return textItem(title ? qid + ': ' + title : qid);
    });
  }
  function factItem(fact) {
    return addAll(el('li', 'lx-fact'), [
      el('span', 'fact-kind', fact.kind),
      doc.createTextNode(' '),
      el('span', 'fact-text', fact.text),
      doc.createTextNode(' '),
      el('span', 'fact-src', 'Source ' + (fact.src + 1)),
      doc.createTextNode(' '),
      el('span', 'fact-ledger', 'Ledger ' + fact.ledger)
    ]);
  }
  function renderFacts(lesson) {
    var facts = Array.isArray(lesson.facts) ? lesson.facts : [];
    var sec = $('facts');
    setHidden(sec, facts.length === 0);
    fillList(sec, facts, factItem);
    var note = $('disclaimer');
    var text = facts.length > 0 && typeof lesson.disclaimer === 'string' ? lesson.disclaimer : '';
    setText(note, text);
    setHidden(note, text === '');
  }
  function sourceItem(src, index) {
    var title = src && typeof src.title === 'string' ? src.title : 'Untitled source';
    var li = addAll(el('li', 'lx-source'), [el('span', 'src-index', 'Source ' + (index + 1) + ': ')]);
    if (src && isSafeHttps(src.url)) {
      var a = el('a', null, title);
      a.setAttribute('href', src.url);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      li.appendChild(a);
    } else {
      li.appendChild(el('span', 'src-plain', title));
    }
    return li;
  }
  /* ---------- hook, diagram-2 and check card (built only when the lesson has them) ---------- */
  function slotNode(name) {
    return doc.querySelector('[data-slot="' + name + '"]');
  }
  function focusNode(node) {
    if (node && typeof node.focus === 'function') { node.focus(); }
  }
  function renderHook(lesson) {
    var slot = clear(slotNode('hook'));
    if (!slot || typeof lesson.hook !== 'string' || lesson.hook === '') { return; }
    var box = el('aside', 'lx-hook');
    box.setAttribute('data-testid', 'hook');
    box.setAttribute('aria-label', 'Pager goes off');
    addAll(box, [el('p', 'lx-hook-label', 'Pager goes off'), el('p', 'lx-hook-text', lesson.hook)]);
    slot.appendChild(box);
  }
  function renderDiagram2(lesson) {
    var slot = clear(slotNode('diagram2'));
    var d2 = lesson.diagram2;
    if (!slot || !d2 || typeof d2 !== 'object' || !d2.spec) { return; }
    var sec = el('section', 'lx-card');
    sec.setAttribute('data-testid', 'diagram-2');
    sec.setAttribute('aria-labelledby', 'h-diagram2');
    var head = el('h3', null, 'When it breaks');
    head.id = 'h-diagram2';
    var box = el('div', 'diagram');
    box.setAttribute('role', 'region');
    box.setAttribute('tabindex', '0');
    box.setAttribute('aria-label', 'When it breaks diagram, scrollable');
    box.appendChild(diagramNode(d2));
    var text = el('details', 'lx-details');
    addAll(text, [el('summary', null, 'Text version'), el('p', 'diagram-alt', d2.alt)]);
    addAll(sec, [head, el('h4', 'lx-d2-title', d2.title), box, text]);
    slot.appendChild(sec);
  }
  function validCheck(check) {
    if (!Array.isArray(check) || check.length !== CHECK_MAX) { return false; }
    for (var i = 0; i < check.length; i++) {
      var item = check[i];
      if (!item || typeof item.q !== 'string' || item.q === '') { return false; }
      if (typeof item.why !== 'string' || item.why === '') { return false; }
      if (!Array.isArray(item.options) || item.options.length !== 4) { return false; }
      for (var j = 0; j < 4; j++) {
        var opt = item.options[j];
        if (typeof opt !== 'string' || opt === '') { return false; }
        for (var k = 0; k < j; k++) {
          if (item.options[k] === opt) { return false; }
        }
      }
      if (!isInt(item.answer) || item.answer < 0 || item.answer > 3) { return false; }
    }
    return true;
  }
  function hashText(text) {
    var h = 0;
    for (var i = 0; i < text.length; i++) { h = (h * 31 + text.charCodeAt(i)) >>> 0; }
    return h;
  }
  /* Deterministic display order: perm[displayIndex] = authoredIndex. Same seed, same order on every render. */
  function optionOrder(seedText) {
    var s = hashText(seedText) || 1;
    var perm = [0, 1, 2, 3];
    for (var i = 3; i > 0; i--) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      s = s >>> 0;
      var j = s % (i + 1);
      var tmp = perm[i];
      perm[i] = perm[j];
      perm[j] = tmp;
    }
    return perm;
  }
  function renderCheck(entry) {
    var slot = clear(slotNode('check'));
    if (!slot || !entry.hasCheck) { return; }
    var lesson = entry.lesson;
    var items = lesson.check;
    var orders = items.map(function (item, i) { return optionOrder(lesson.id + ':' + (i + 1)); });
    var chosen = [null, null, null];
    var fieldsets = [];
    var buttons = [];
    var card = el('section', 'lx-card lx-check');
    card.setAttribute('data-testid', 'check');
    card.setAttribute('aria-labelledby', 'check-title');
    var title = el('h3', null, 'Check yourself');
    title.id = 'check-title';
    title.setAttribute('tabindex', '-1');
    title.setAttribute('data-testid', 'check-title');
    var intro = el('p', 'lx-note', 'Three scenario questions. Pick one answer each. The reason appears right after you answer.');
    var list = el('div', 'lx-check-list');
    var score = el('p', 'lx-check-score');
    score.setAttribute('data-testid', 'check-score');
    var status = el('p', 'lx-check-status');
    status.setAttribute('data-testid', 'check-status');
    var retry = el('button', 'btn', 'Try again');
    retry.type = 'button';
    retry.disabled = true;
    retry.setAttribute('data-testid', 'check-retry');

    function answeredCount() {
      var n = 0;
      for (var i = 0; i < chosen.length; i++) { if (chosen[i] !== null) { n++; } }
      return n;
    }
    function correctK(i) {
      return orders[i].indexOf(items[i].answer) + 1;
    }
    function rightCount() {
      var n = 0;
      for (var i = 0; i < chosen.length; i++) { if (chosen[i] === correctK(i)) { n++; } }
      return n;
    }
    function refresh() {
      var done = answeredCount();
      var right = rightCount();
      setText(score, done < CHECK_MAX ? 'Answered ' + done + ' of ' + CHECK_MAX : 'Score: ' + right + ' / ' + CHECK_MAX);
      setText(status, done < CHECK_MAX ? '' : (right >= PASS_AT ? 'Passed' : 'Not passed yet - retry'));
      retry.disabled = done < CHECK_MAX;
    }
    function lock(i, k) {
      var right = correctK(i);
      var row = buttons[i];
      for (var j = 0; j < 4; j++) {
        row[j].disabled = true;
        row[j].setAttribute('aria-disabled', 'true');
      }
      row[right - 1].setAttribute('data-correct', 'true');
      if (k !== right) { row[k - 1].setAttribute('data-chosen-wrong', 'true'); }
      var ok = k === right;
      var fb = el('div', ok ? 'lx-feedback is-right' : 'lx-feedback is-wrong');
      fb.setAttribute('data-testid', 'check-feedback-' + (i + 1));
      fb.setAttribute('role', 'status');
      fb.setAttribute('tabindex', '-1');
      addAll(fb, [
        el('p', 'fb-label', ok ? 'Correct.' : 'Not quite.'),
        el('p', 'fb-why', items[i].why),
        el('p', 'fb-answer', 'Correct answer: ' + items[i].options[items[i].answer])
      ]);
      fieldsets[i].appendChild(fb);
      focusNode(fb);
    }
    function answer(i, k) {
      if (chosen[i] !== null) { return; }
      chosen[i] = k;
      lock(i, k);
      refresh();
      if (answeredCount() === CHECK_MAX) {
        saveCheckBest(entry.id, rightCount());
        updateQuizMarks();
      }
    }
    function bindAnswer(btn, i, k) {
      btn.addEventListener('click', function () { answer(i, k); });
    }
    for (var i = 0; i < items.length; i++) {
      var fs = el('fieldset', 'lx-q');
      fs.setAttribute('data-testid', 'check-q-' + (i + 1));
      fs.appendChild(el('legend', 'lx-q-legend', items[i].q));
      var opts = el('div', 'lx-opts');
      var row = [];
      for (var k = 1; k <= 4; k++) {
        var btn = el('button', 'lx-opt', items[i].options[orders[i][k - 1]]);
        btn.type = 'button';
        btn.setAttribute('data-testid', 'check-opt-' + (i + 1) + '-' + k);
        bindAnswer(btn, i, k);
        row.push(btn);
        opts.appendChild(btn);
      }
      fs.appendChild(opts);
      fieldsets.push(fs);
      buttons.push(row);
      list.appendChild(fs);
    }
    retry.addEventListener('click', function () {
      if (answeredCount() < CHECK_MAX) { return; }
      renderCheck(entry);
      focusNode($('check-title'));
    });
    addAll(card, [title, intro, list, score, status, retry]);
    slot.appendChild(card);
    refresh();
  }

  /* ---------- lesson sections: part C ---------- */
  function renderLesson(entry) {
    var lesson = entry.lesson;
    setHidden($('lesson-error'), true);
    setHidden($('lesson'), false);
    renderChips(lesson, entry);
    setText($('lesson-title'), lesson.title);
    renderAnalogy(lesson);
    renderHook(lesson);
    renderBigIdea(lesson);
    renderDiagram(lesson);
    renderDiagram2(lesson);
    renderFlow(lesson);
    renderUseCase(lesson);
    renderCommands(lesson);
    fillList($('pitfalls'), lesson.pitfalls, textItem);
    fillList($('recap'), lesson.recap, textItem);
    renderCheck(entry);
    renderPractice(lesson);
    renderFacts(lesson);
    fillList($('sources'), lesson.sources, sourceItem);
  }
  function showLessonError(entry) {
    setHidden($('lesson'), true);
    var panel = $('lesson-error');
    setText(q(panel, 'p'), 'An error stopped lesson ' + entry.id + ' from rendering. Other lessons in the list still work.');
    setHidden(panel, false);
  }
  function showLoadError() {
    setHidden($('lesson'), true);
    setHidden($('lesson-error'), true);
    setHidden($('load-error'), false);
  }

  /* ---------- navigation, status, done, theme ---------- */
  function renderNav() {
    var items = moduleList(STATE.mod);
    var idx = indexIn(items, STATE.id);
    var prev = $('prev');
    var next = $('next');
    if (prev) { prev.disabled = idx <= 0; }
    if (next) { next.disabled = idx < 0 || idx >= items.length - 1; }
  }
  function renderStatus(entry) {
    var items = moduleList(STATE.mod);
    var idx = indexIn(items, entry.id);
    if (idx === -1) { return; }
    setText($('status'), 'Lesson ' + (idx + 1) + ' of ' + items.length + ': ' + entry.lesson.title);
  }
  function renderProgress() {
    var progress = $('progress');
    var done = readDone().length;
    setText(progress, done + ' / ' + STATE.total + ' done');
    if (progress) { progress.setAttribute('title', done + ' of ' + STATE.total + ' lessons done'); }
    renderQuizProgress();
  }
  function renderDone(id) {
    var btn = $('done-toggle');
    var pressed = readDone().indexOf(id) !== -1;
    if (btn) {
      btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      setText(btn, pressed ? 'Done' : 'Mark as done');
    }
    renderProgress();
  }
  function toggleDone() {
    if (!STATE.id) { return; }
    var list = readDone();
    var at = list.indexOf(STATE.id);
    if (at === -1) { list.push(STATE.id); } else { list.splice(at, 1); }
    writeDone(list);
    renderDone(STATE.id);
  }
  function applyTheme(name) {
    var theme = name === 'light' ? 'light' : 'dark';
    doc.documentElement.setAttribute('data-theme', theme);
    setText(doc.getElementById('theme-label'), theme === 'dark' ? 'Light mode' : 'Dark mode');
    var btn = $('theme-toggle');
    if (btn) { btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'); }
  }
  function toggleTheme() {
    var next = doc.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next);
    storeSet(THEME_KEY, next);
  }
  function focusTitle() {
    var title = $('lesson-title');
    if (title && typeof title.focus === 'function') { title.focus(); }
  }

  /* ---------- module exam: sidebar entry, sampling, exam view ---------- */
  function moduleName(mod) {
    var defs = IDS && Array.isArray(IDS.MODULES) ? IDS.MODULES : [];
    for (var i = 0; i < defs.length; i++) {
      if (defs[i] && defs[i].id === mod && typeof defs[i].name === 'string') { return defs[i].name; }
    }
    return mod;
  }
  function removeNode(node) {
    if (node && node.parentNode) { node.parentNode.removeChild(node); }
  }
  function shuffleList(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }
  /* Random sample without repeats, at most EXAM_PER_LESSON per lesson while the pool allows. */
  function sampleExam(mod) {
    var pool = shuffleList(examPool(mod));
    var size = Math.min(EXAM_MAX, pool.length);
    var perLesson = {};
    var picked = [];
    var skipped = [];
    var i;
    for (i = 0; i < pool.length && picked.length < size; i++) {
      var id = pool[i].entry.id;
      var used = hasOwn(perLesson, id) ? perLesson[id] : 0;
      if (used < EXAM_PER_LESSON) {
        picked.push(pool[i]);
        perLesson[id] = used + 1;
      } else {
        skipped.push(pool[i]);
      }
    }
    for (i = 0; i < skipped.length && picked.length < size; i++) { picked.push(skipped[i]); }
    return picked;
  }
  function examCorrectK(it) {
    return it.order.indexOf(it.item.answer) + 1;
  }
  function buildExam(mod) {
    var picks = sampleExam(mod);
    var attempt = ++STATE.attempt;
    var items = [];
    for (var i = 0; i < picks.length; i++) {
      items.push({
        entry: picks[i].entry,
        item: picks[i].entry.lesson.check[picks[i].idx],
        order: optionOrder('exam:' + mod + ':' + attempt + ':' + (i + 1)),
        chosen: null,
        buttons: [],
        fs: null
      });
    }
    return { mod: mod, items: items, size: items.length, answered: 0, score: 0, progress: null, result: null, section: null };
  }
  function makeExamPick(state, i, k) {
    return function () { examAnswer(state, i, k); };
  }
  function examItemNode(state, i) {
    var it = state.items[i];
    var fs = el('fieldset', 'lx-q');
    fs.setAttribute('data-testid', 'exam-q-' + (i + 1));
    fs.appendChild(el('legend', 'lx-q-legend', (i + 1) + '. ' + it.item.q));
    var opts = el('div', 'lx-opts');
    for (var k = 1; k <= 4; k++) {
      var btn = el('button', 'lx-opt', it.item.options[it.order[k - 1]]);
      btn.type = 'button';
      btn.setAttribute('data-testid', 'exam-opt-' + (i + 1) + '-' + k);
      btn.addEventListener('click', makeExamPick(state, i, k));
      it.buttons.push(btn);
      opts.appendChild(btn);
    }
    fs.appendChild(opts);
    it.fs = fs;
    return fs;
  }
  function examAnswer(state, i, k) {
    var it = state.items[i];
    if (it.chosen !== null) { return; }
    it.chosen = k;
    var right = examCorrectK(it);
    var ok = k === right;
    for (var j = 0; j < 4; j++) {
      it.buttons[j].disabled = true;
      it.buttons[j].setAttribute('aria-disabled', 'true');
    }
    it.buttons[right - 1].setAttribute('data-correct', 'true');
    if (!ok) { it.buttons[k - 1].setAttribute('data-chosen-wrong', 'true'); }
    if (ok) { state.score++; }
    state.answered++;
    var fb = el('div', ok ? 'lx-feedback is-right' : 'lx-feedback is-wrong');
    fb.setAttribute('data-testid', 'exam-feedback-' + (i + 1));
    fb.setAttribute('role', 'status');
    fb.setAttribute('tabindex', '-1');
    addAll(fb, [
      el('p', 'fb-label', ok ? 'Correct.' : 'Not quite.'),
      el('p', 'fb-why', it.item.why),
      el('p', 'fb-answer', 'Correct answer: ' + it.item.options[it.item.answer])
    ]);
    it.fs.appendChild(fb);
    focusNode(fb);
    setText(state.progress, 'Answered ' + state.answered + ' of ' + state.size);
    if (state.answered === state.size) { finishExam(state); }
  }
  function makeReviewLink(id) {
    return function (ev) {
      if (ev && typeof ev.preventDefault === 'function') { ev.preventDefault(); }
      closeExam();
      choose(id, { focus: true, writeHash: true });
    };
  }
  function reviewSection(state) {
    var sec = el('section', 'lx-card lx-exam-review');
    sec.setAttribute('data-testid', 'exam-review');
    sec.setAttribute('aria-labelledby', 'exam-review-title');
    var head = el('h3', null, 'Lessons to revisit');
    head.id = 'exam-review-title';
    sec.appendChild(head);
    var seen = {};
    var count = 0;
    var list = el('ul', 'lx-bullets');
    for (var i = 0; i < state.items.length; i++) {
      var it = state.items[i];
      if (it.chosen === examCorrectK(it) || hasOwn(seen, it.entry.id)) { continue; }
      seen[it.entry.id] = true;
      count++;
      var a = el('a', null, it.entry.id + ' ' + it.entry.lesson.title);
      a.setAttribute('href', '#' + it.entry.id);
      a.addEventListener('click', makeReviewLink(it.entry.id));
      list.appendChild(addAll(el('li'), [a]));
    }
    if (count === 0) {
      sec.appendChild(el('p', 'lx-note', 'No missed questions. Every answer in this exam was right.'));
    } else {
      sec.appendChild(list);
    }
    return sec;
  }
  function finishExam(state) {
    clear(state.result);
    var score = el('p', 'lx-exam-score', 'Score: ' + state.score + ' / ' + state.size);
    score.setAttribute('data-testid', 'exam-score');
    addAll(state.result, [score, reviewSection(state)]);
    saveExamBest(state.mod, state.score);
    persistExams();
    renderExamSide();
  }
  function buildExamSection(state) {
    var sec = el('section', 'lx-card lx-exam');
    sec.setAttribute('data-testid', 'exam');
    sec.setAttribute('aria-labelledby', 'exam-title');
    var title = el('h2', 'lx-title lx-exam-title', 'Module exam: ' + moduleName(state.mod));
    title.id = 'exam-title';
    title.setAttribute('tabindex', '-1');
    title.setAttribute('data-testid', 'exam-title');
    var intro = el('p', 'lx-note', state.size + ' questions from this module lesson checks, picked at random. Pick one answer each. The reason appears right after you answer.');
    state.progress = el('p', 'lx-exam-progress', 'Answered 0 of ' + state.size);
    state.progress.setAttribute('data-testid', 'exam-progress');
    var list = el('div', 'lx-check-list');
    for (var i = 0; i < state.items.length; i++) { list.appendChild(examItemNode(state, i)); }
    state.result = el('div', 'lx-exam-result');
    var nav = el('nav', 'lx-nav');
    nav.setAttribute('aria-label', 'Exam navigation');
    var restart = el('button', 'btn', 'New sample');
    restart.type = 'button';
    restart.setAttribute('data-testid', 'exam-restart');
    restart.addEventListener('click', function () { startExam(); });
    var close = el('button', 'btn', 'Back to lessons');
    close.type = 'button';
    close.setAttribute('data-testid', 'exam-close');
    close.addEventListener('click', function () { closeExam(); focusTitle(); });
    addAll(nav, [restart, close]);
    addAll(sec, [title, intro, state.progress, list, state.result, nav]);
    return sec;
  }
  /* Removes the lesson article and its error panel from the DOM (not hidden); a comment marks their place. */
  function detachLesson() {
    var article = $('lesson');
    if (!article || !article.parentNode) { return false; }
    var anchor = doc.createComment('lesson view');
    article.parentNode.insertBefore(anchor, article);
    var nodes = [$('lesson-error'), article];
    STATE.slot = { anchor: anchor, nodes: nodes };
    for (var i = 0; i < nodes.length; i++) { removeNode(nodes[i]); }
    return true;
  }
  function dropExamView() {
    if (!STATE.exam) { return; }
    removeNode(STATE.exam.section);
    STATE.exam = null;
  }
  function closeExam() {
    if (!STATE.exam) { return; }
    dropExamView();
    var slot = STATE.slot;
    STATE.slot = null;
    if (!slot || !slot.anchor.parentNode) { return; }
    for (var i = 0; i < slot.nodes.length; i++) {
      if (slot.nodes[i]) { slot.anchor.parentNode.insertBefore(slot.nodes[i], slot.anchor); }
    }
    removeNode(slot.anchor);
  }
  function startExam() {
    var mod = STATE.mod;
    if (examSize(mod) === 0) { return; }
    if (STATE.exam) {
      dropExamView();
    } else if (!detachLesson()) {
      return;
    }
    var state = buildExam(mod);
    state.section = buildExamSection(state);
    STATE.exam = state;
    STATE.slot.anchor.parentNode.insertBefore(state.section, STATE.slot.anchor);
    focusNode($('exam-title'));
  }
  function renderExamSide() {
    var btn = $('exam-start');
    var best = $('best-score');
    var size = examSize(STATE.mod);
    if (btn) { btn.disabled = size === 0; }
    if (!best) { return; }
    var exams = loadExams();
    setText(best, hasOwn(exams, STATE.mod)
      ? 'Best exam score: ' + exams[STATE.mod] + ' / ' + size
      : 'No exam taken yet');
  }

  /* ---------- selection and events ---------- */
  function choose(id, opts) {
    var entry = hasOwn(STATE.byId, id) ? STATE.byId[id] : null;
    if (!entry) { return false; }
    closeExam();
    opts = opts || {};
    var moduleChanged = entry.module !== STATE.mod;
    STATE.mod = entry.module;
    if (moduleChanged) { renderList(); }
    STATE.id = id;
    markCurrent();
    syncModules();
    renderSelect();
    try {
      renderLesson(entry);
    } catch (err) {
      showLessonError(entry);
      if (win.console) { win.console.error(err); }
    }
    renderNav();
    renderStatus(entry);
    renderDone(id);
    if (opts.focus) { focusTitle(); }
    if (opts.writeHash && parseHash() !== id) { win.location.hash = id; }
    return true;
  }
  function onModule(mod) {
    if (mod === STATE.mod) { return; }
    closeExam();
    var items = moduleList(mod);
    if (items.length === 0) {
      STATE.mod = mod;
      renderList();
      syncModules();
      return;
    }
    choose(items[0].id, { focus: true, writeHash: true });
  }
  function step(delta) {
    var items = moduleList(STATE.mod);
    var idx = indexIn(items, STATE.id);
    var target = idx === -1 ? null : items[idx + delta];
    if (target) { choose(target.id, { focus: true, writeHash: true }); }
  }
  function onHashChange() {
    var id = parseHash();
    var wasOpen = STATE.exam !== null;
    closeExam();
    if (id === STATE.id) {
      if (wasOpen) { focusTitle(); }
      return;
    }
    if (hasOwn(STATE.byId, id)) {
      choose(id, { focus: true });
      return;
    }
    var items = moduleList(STATE.mod);
    if (items.length > 0) { choose(items[0].id, { focus: wasOpen }); }
  }
  function bindClick(id, fn) {
    var node = $(id);
    if (node) { node.addEventListener('click', fn); }
  }
  function bind() {
    setupModules();
    var search = $('search');
    if (search) {
      search.addEventListener('input', function () {
        STATE.query = search.value || '';
        applyFilter();
      });
    }
    var sel = $('lesson-select');
    if (sel) {
      sel.addEventListener('change', function () {
        if (hasOwn(STATE.byId, sel.value)) { choose(sel.value, { focus: true, writeHash: true }); }
      });
    }
    bindClick('prev', function () { step(-1); });
    bindClick('next', function () { step(1); });
    bindClick('done-toggle', toggleDone);
    bindClick('exam-start', function () { startExam(); });
    bindClick('theme-toggle', toggleTheme);
    win.addEventListener('hashchange', onHashChange);
  }
  function makeModuleHandler(mod) {
    return function () { onModule(mod); };
  }
  function init() {
    var lessons = win.SRE_LESSONS;
    STATE.glossary = win.LESSON_GLOSSARY || null;
    IDS = win.LESSON_IDS || null;
    TRACK_ORDER = IDS && Array.isArray(IDS.TRACK_ORDER) ? IDS.TRACK_ORDER : [];
    applyTheme(storeGet(THEME_KEY) === 'light' ? 'light' : 'dark');
    if (!Array.isArray(lessons) || lessons.length === 0 || !STATE.glossary) {
      showLoadError();
      return;
    }
    buildData(lessons);
    if (STATE.order.length === 0) {
      showLoadError();
      return;
    }
    bind();
    win.SreLearnStore = { loadExams: loadExams, saveExamBest: saveExamBest };
    STATE.mod = 'core';
    renderList();
    renderModuleCounts();
    renderProgress();
    var start = parseHash();
    if (!hasOwn(STATE.byId, start)) {
      var first = moduleList('core');
      start = first.length > 0 ? first[0].id : STATE.order[0].id;
    }
    choose(start, {});
  }
  try {
    init();
  } catch (err) {
    showLoadError();
    if (win.console) { win.console.error(err); }
  }})();
