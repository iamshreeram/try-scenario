/* Packet City lessons UI (learn.html). Plain ES5, ASCII only.
   The DOM is built with createElement, textContent and setAttribute only. */
(function () {
  var DONE_KEY = 'sre-learn-done';
  var THEME_KEY = 'sre-mcq-theme';
  var MODULE_BUTTONS = [['core', 'module-core'], ['ebpf', 'module-ebpf']];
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
    mod: 'core', id: null, query: '', buttons: {}, groups: []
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
        module: m ? m.module : (lesson.module || 'core'), idx: i, tIdx: trackIndex(track)
      });
      if (!IDS) { STATE.known[lesson.id] = true; }
    }
    entries.sort(function (a, b) {
      return a.tIdx - b.tIdx || a.order - b.order || a.idx - b.idx;
    });
    STATE.order = entries;
    STATE.byId = {};
    for (i = 0; i < entries.length; i++) { STATE.byId[entries[i].id] = entries[i]; }
    STATE.total = IDS && known.length > 0 ? known.length : entries.length;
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
      li.appendChild(btn);
      group.list.appendChild(li);
      group.items.push({ entry: entry, li: li });
      STATE.buttons[entry.id] = btn;
    }
    applyFilter();
    markCurrent();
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
    for (var i = 0; i < MODULE_BUTTONS.length; i++) {
      var btn = $(MODULE_BUTTONS[i][1]);
      if (btn) { btn.setAttribute('aria-pressed', MODULE_BUTTONS[i][0] === STATE.mod ? 'true' : 'false'); }
    }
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
  function renderLesson(entry) {
    var lesson = entry.lesson;
    setHidden($('lesson-error'), true);
    setHidden($('lesson'), false);
    renderChips(lesson, entry);
    setText($('lesson-title'), lesson.title);
    renderAnalogy(lesson);
    renderBigIdea(lesson);
    renderDiagram(lesson);
    renderFlow(lesson);
    renderUseCase(lesson);
    renderCommands(lesson);
    fillList($('pitfalls'), lesson.pitfalls, textItem);
    fillList($('recap'), lesson.recap, textItem);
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
    setText(progress, readDone().length + ' / ' + STATE.total + ' done');
    if (progress) {
      var core = 0;
      var ebpf = 0;
      for (var i = 0; i < STATE.order.length; i++) {
        if (STATE.order[i].module === 'ebpf') { ebpf++; } else { core++; }
      }
      progress.setAttribute('title', readDone().length + ' of ' + STATE.total + ' lessons done (' + core + ' core, ' + ebpf + ' eBPF)');
    }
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

  /* ---------- selection and events ---------- */
  function choose(id, opts) {
    var entry = hasOwn(STATE.byId, id) ? STATE.byId[id] : null;
    if (!entry) { return false; }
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
    if (id === STATE.id) { return; }
    if (hasOwn(STATE.byId, id)) {
      choose(id, { focus: true });
      return;
    }
    var items = moduleList(STATE.mod);
    if (items.length > 0) { choose(items[0].id, {}); }
  }
  function bindClick(id, fn) {
    var node = $(id);
    if (node) { node.addEventListener('click', fn); }
  }
  function bind() {
    for (var i = 0; i < MODULE_BUTTONS.length; i++) {
      bindClick(MODULE_BUTTONS[i][1], makeModuleHandler(MODULE_BUTTONS[i][0]));
    }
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
    STATE.mod = 'core';
    renderList();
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
