/* UI controller for the SRE scenario MCQ site. All question data is written with
 * textContent / createElement only; nothing from the bank is ever parsed as HTML. */
(function () {
  'use strict';

  var L = window.SreLogic;
  var KEY = 'sre-mcq-progress-v1';
  var THEME_KEY = 'sre-mcq-theme';
  var SEED_KEY = 'sre-mcq-seed';
  var LETTERS = ['A', 'B', 'C', 'D'];
  var CAT_LABELS = {
    linux: 'Linux',
    k8s: 'Kubernetes',
    network: 'Network & TCP',
    sre: 'SRE Practice',
    scale: 'Scale Scenarios',
    observability: 'Observability',
    agentic: 'Agentic AI',
  };
  var KIND = {
    ok: { label: 'OK' },
    bad: { label: 'FAULT' },
    check: { label: 'CHECK' },
    cmd: { label: 'CMD' },
  };

  var BANK = (Array.isArray(window.SRE_Q) ? window.SRE_Q : []).filter(function (q) {
    return q && typeof q === 'object' && typeof q.id === 'string';
  });
  var BY_ID = {};
  BANK.forEach(function (q) {
    if (!Object.prototype.hasOwnProperty.call(BY_ID, q.id)) BY_ID[q.id] = q;
  });

  var state = {
    progress: {},
    cat: 'all',
    difficulty: 'all',
    company: 'all',
    search: '',
    shuffle: false,
    seed: 1,
    unansweredOnly: false,
    reviewMissed: false,
    current: null,
  };

  /* ---------- small helpers ---------- */

  function T(name) {
    return document.querySelector('[data-testid="' + name + '"]');
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'className') node.className = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function hasEntry(id) {
    return Object.prototype.hasOwnProperty.call(state.progress, id) && !!state.progress[id];
  }

  function entryOf(id) {
    return hasEntry(id) ? state.progress[id] : null;
  }

  function findQ(id) {
    return typeof id === 'string' && Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null;
  }

  function indexIn(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return -1;
  }

  function statusOf(id) {
    var e = entryOf(id);
    if (!e) return 'unanswered';
    return e.correct ? 'correct' : 'wrong';
  }

  /* ---------- storage (every access guarded; in-memory state is authoritative) ---------- */

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (e) {
      /* private mode or denied: keep state in memory only */
    }
  }

  function storageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (e) {
      /* ignore */
    }
  }

  function loadProgress() {
    var raw = null;
    try {
      raw = JSON.parse(storageGet(KEY));
    } catch (e) {
      raw = null;
    }
    state.progress = L.normalizeProgress(raw, BANK);
  }

  function saveProgress() {
    storageSet(KEY, JSON.stringify(state.progress));
  }

  function loadSeed() {
    var seed = parseInt(storageGet(SEED_KEY), 10);
    if (!isFinite(seed)) {
      seed = Math.floor(Math.random() * 1000000000);
      storageSet(SEED_KEY, String(seed));
    }
    return seed;
  }

  /* ---------- hash deep link ---------- */

  function idFromHash(hash) {
    var m = /^#q=(.+)$/.exec(hash || '');
    if (!m) return null;
    try {
      return decodeURIComponent(m[1]);
    } catch (e) {
      return m[1];
    }
  }

  function setHash(id) {
    if (!id) return;
    var h = '#q=' + encodeURIComponent(id);
    if (window.location.hash === h) return;
    try {
      window.history.replaceState(null, '', h);
    } catch (e) {
      try {
        window.location.hash = h;
      } catch (e2) {
        /* ignore */
      }
    }
  }

  /* ---------- theme ---------- */

  function applyTheme(name) {
    var theme = name === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    byId('theme-label').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
    T('theme-toggle').setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }

  function toggleTheme() {
    var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next);
    storageSet(THEME_KEY, next);
  }

  /* ---------- navigation ---------- */

  function currentList() {
    var onlyIds = state.reviewMissed ? L.missedIds(state.progress, BANK) : null;
    var list = L.filter(BANK, {
      cat: state.cat,
      difficulty: state.difficulty,
      company: state.company,
      search: state.search,
      onlyIds: onlyIds,
    });
    if (state.unansweredOnly) {
      list = list.filter(function (q) {
        return !hasEntry(q.id);
      });
    }
    if (state.shuffle) list = L.shuffle(list, state.seed);
    return list;
  }

  function goTo(id) {
    state.current = id;
    setHash(id);
    render();
  }

  function step(delta) {
    var list = currentList();
    if (!list.length) return;
    var idx = indexIn(list, state.current);
    var next = idx < 0 ? 0 : Math.min(list.length - 1, Math.max(0, idx + delta));
    goTo(list[next].id);
  }

  function choose(id, choice) {
    var q = findQ(id);
    if (!q || hasEntry(id)) return;
    if (!(choice >= 0 && choice < (q.options || []).length)) return;
    var g = L.grade(q, choice);
    state.progress[id] = { choice: choice, correct: g.correct };
    saveProgress();
    render();
  }

  function clearFilters() {
    state.cat = 'all';
    state.difficulty = 'all';
    state.company = 'all';
    state.search = '';
    state.unansweredOnly = false;
    state.reviewMissed = false;
    T('search').value = '';
    T('difficulty').value = 'all';
    T('company').value = 'all';
  }

  /* ---------- rendering ---------- */

  function renderHeader() {
    var summary = L.summarize(state.progress, BANK);
    T('score').textContent = summary.correct + ' / ' + summary.answered;
    T('total').textContent = String(summary.total);
    var pct = summary.total ? Math.round((summary.answered / summary.total) * 100) : 0;
    T('progress-fill').style.width = pct + '%';
    T('progress-fill').parentNode.setAttribute('aria-valuenow', String(pct));
  }

  function renderFilterState() {
    var tabs = ['all', 'linux', 'k8s', 'network', 'sre', 'scale', 'observability', 'agentic'];
    tabs.forEach(function (id) {
      var btn = T('cat-' + id);
      btn.setAttribute('aria-pressed', state.cat === id ? 'true' : 'false');
    });
    T('unanswered-only').setAttribute('aria-pressed', state.unansweredOnly ? 'true' : 'false');
    T('shuffle').setAttribute('aria-pressed', state.shuffle ? 'true' : 'false');
    var missed = L.missedIds(state.progress, BANK).length;
    var review = T('review-missed');
    review.setAttribute('aria-pressed', state.reviewMissed ? 'true' : 'false');
    review.textContent = 'Review missed (' + missed + ')';
  }

  function renderCounts() {
    var counts = { all: BANK.length };
    BANK.forEach(function (q) {
      counts[q.cat] = (counts[q.cat] || 0) + 1;
    });
    document.querySelectorAll('[data-count]').forEach(function (node) {
      node.textContent = '(' + (counts[node.getAttribute('data-count')] || 0) + ')';
    });
  }

  function renderDots(list) {
    var box = byId('dots');
    clear(box);
    list.forEach(function (q, i) {
      var st = statusOf(q.id);
      var isCurrent = q.id === state.current;
      var btn = el('button', {
        type: 'button',
        className: 'dot' + (isCurrent ? ' is-current' : ''),
        'data-testid': 'dot-' + q.id,
        'data-state': st,
        'aria-label': 'Question ' + (i + 1) + ', ' + q.id + ', ' + st,
      }, String(i + 1));
      if (isCurrent) btn.setAttribute('aria-current', 'true');
      btn.addEventListener('click', function () {
        goTo(q.id);
      });
      box.appendChild(btn);
    });
  }

  function renderChips(q, idx, total) {
    var box = byId('chips');
    clear(box);
    box.appendChild(el('span', { className: 'chip chip-id' }, q.id));
    box.appendChild(el('span', { className: 'chip' }, CAT_LABELS[q.cat] || q.cat));
    box.appendChild(el('span', { className: 'chip' }, q.difficulty));
    box.appendChild(el('span', { className: 'chip' }, q.company));
    box.appendChild(el('span', { className: 'chip chip-muted' }, idx + 1 + ' of ' + total));
  }

  function renderOptions(q, entry) {
    var answered = !!entry;
    var correctIdx = q.answer;
    var ol = byId('options');
    clear(ol);
    (Array.isArray(q.options) ? q.options : []).forEach(function (text, i) {
      var st = 'neutral';
      if (answered) {
        if (i === correctIdx) st = 'correct';
        else if (i === entry.choice) st = 'wrong';
      }
      var btn = el('button', {
        type: 'button',
        className: 'opt',
        'data-testid': 'option-' + i,
        'data-state': st,
        'aria-disabled': answered ? 'true' : 'false',
      });
      btn.appendChild(el('span', { className: 'opt-letter' }, LETTERS[i] || String(i + 1)));
      btn.appendChild(el('span', { className: 'opt-text' }, text));
      if (answered && i === correctIdx) btn.appendChild(el('span', { className: 'opt-tag' }, 'Correct'));
      else if (answered && i === entry.choice) btn.appendChild(el('span', { className: 'opt-tag' }, 'Your answer'));
      btn.addEventListener('click', function () {
        choose(q.id, i);
      });
      var li = el('li', { className: 'option' });
      li.appendChild(btn);
      var why = el('p', { className: 'why', 'data-testid': 'why-' + i }, (q.why && q.why[i]) || '');
      why.hidden = !answered;
      li.appendChild(why);
      ol.appendChild(li);
    });
  }

  function renderVerdict(q, entry) {
    var v = T('verdict');
    v.hidden = !entry;
    v.className = 'verdict';
    if (!entry) {
      v.textContent = '';
      return;
    }
    var letter = LETTERS[q.answer] || String(q.answer + 1);
    if (entry.correct) {
      v.classList.add('good');
      v.textContent = 'Correct. The answer is ' + letter + '.';
    } else {
      v.classList.add('bad');
      v.textContent = 'Not quite - correct answer is ' + letter + '.';
    }
  }

  function renderExplanation(q, entry) {
    T('explanation').hidden = !entry;
    var body = byId('explain-body');
    clear(body);
    if (!entry) return;
    String(q.explanation || '')
      .split(/\n\s*\n/)
      .filter(function (p) {
        return p.trim().length > 0;
      })
      .forEach(function (p) {
        body.appendChild(el('p', null, p.trim()));
      });
  }

  // Keeps only sources that are usable as links: non-blank title, parseable url, https: scheme only.
  // Anything else is dropped silently, so a bad entry can never produce an anchor.
  function safeSources(q) {
    var list = Array.isArray(q.sources) ? q.sources : [];
    var out = [];
    list.forEach(function (s) {
      if (!s || typeof s !== 'object') return;
      if (typeof s.title !== 'string' || s.title.trim().length === 0) return;
      if (typeof s.url !== 'string') return;
      try {
        if (new URL(s.url).protocol !== 'https:') return;
      } catch (e) {
        return;
      }
      out.push({ title: s.title, href: s.url });
    });
    return out.slice(0, 3);
  }

  function renderSources(q, entry) {
    var slot = byId('sources-slot');
    clear(slot);
    if (!entry) return;
    var items = safeSources(q);
    if (!items.length) return;
    var box = el('div', { className: 'sources', 'data-testid': 'sources' });
    box.appendChild(el('h4', { className: 'sources-title' }, 'Inspired by public sources'));
    box.appendChild(el('p', { className: 'sources-note' },
      'Scenarios are original; links are public references, not interview questions.'));
    var ul = el('ul', { className: 'sources-list' });
    items.forEach(function (s) {
      var li = el('li', { className: 'sources-item' });
      li.appendChild(el('a', {
        href: s.href,
        target: '_blank',
        rel: 'noopener noreferrer',
        'data-testid': 'source-link',
      }, s.title));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    slot.appendChild(box);
  }

  function copyText(text, btn) {
    try {
      var nav = window.navigator;
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        nav.clipboard.writeText(text).then(function () {
          btn.textContent = 'Copied';
          window.setTimeout(function () {
            btn.textContent = 'Copy';
          }, 1200);
        }, function () {});
      }
    } catch (e) {
      /* clipboard unavailable: no-op */
    }
  }

  function renderCommands(q, entry) {
    T('commands').hidden = !entry;
    var ul = byId('cmds');
    clear(ul);
    if (!entry) return;
    (Array.isArray(q.commands) ? q.commands : []).forEach(function (cmd) {
      var li = el('li', { className: 'cmd' });
      li.appendChild(el('code', null, cmd));
      var btn = el('button', { type: 'button', className: 'copy' }, 'Copy');
      btn.addEventListener('click', function () {
        copyText(String(cmd), btn);
      });
      li.appendChild(btn);
      ul.appendChild(li);
    });
  }

  function renderDiagram(q, entry) {
    var box = T('diagram');
    clear(box);
    if (!entry) {
      box.appendChild(el('p', { className: 'placeholder' }, 'Pick an answer to reveal how the failure path works, step by step.'));
      return;
    }
    var flow = q.flow || {};
    var steps = Array.isArray(flow.steps) ? flow.steps : [];
    box.appendChild(el('h3', { className: 'flow-title' }, flow.title || 'Flow'));
    var ol = el('ol', { className: 'flow-list' });
    steps.forEach(function (raw, i) {
      var s = raw || {};
      var kind = Object.prototype.hasOwnProperty.call(KIND, s.k) ? s.k : 'check';
      var li = el('li', { className: 'flow-node kind-' + kind });
      li.style.setProperty('--i', String(i));
      li.appendChild(el('span', { className: 'node-num' }, String(i + 1)));
      var body = el('div', { className: 'node-body' });
      body.appendChild(el('span', { className: 'node-kind' }, KIND[kind].label));
      body.appendChild(el('strong', { className: 'node-label' }, s.t || ''));
      body.appendChild(el('span', { className: 'node-detail' }, s.d || ''));
      li.appendChild(body);
      ol.appendChild(li);
    });
    box.appendChild(ol);
  }

  function renderNav(list, idx) {
    T('prev').disabled = idx <= 0;
    T('next').disabled = idx < 0 || idx >= list.length - 1;
    T('next-unanswered').disabled = L.nextUnanswered(list, state.progress, idx) < 0;
  }

  function renderQuestion(q, idx, list) {
    var entry = entryOf(q.id);
    renderChips(q, idx, list.length);
    T('qtitle').textContent = q.title || q.id;
    T('scenario').textContent = q.scenario || '';
    T('question').textContent = q.question || '';
    renderOptions(q, entry);
    renderVerdict(q, entry);
    renderExplanation(q, entry);
    renderSources(q, entry);
    renderCommands(q, entry);
    renderDiagram(q, entry);
    renderNav(list, idx);
  }

  function renderResults(list) {
    var box = T('results');
    var summary = L.summarize(state.progress, list);
    var done = list.length > 0 && summary.answered === list.length;
    box.hidden = !done;
    var body = byId('results-body');
    clear(body);
    if (!done) return;

    body.appendChild(el('h2', { className: 'results-title' }, 'Set complete'));
    body.appendChild(el('p', { className: 'results-score' },
      summary.correct + ' / ' + summary.answered + ' correct (' + summary.pct + '%)'));

    Object.keys(summary.byCat).forEach(function (cat) {
      var c = summary.byCat[cat];
      var row = el('div', { className: 'cat-row' });
      row.appendChild(el('span', { className: 'cat-name' }, CAT_LABELS[cat] || cat));
      var bar = el('span', { className: 'cat-bar' });
      var fill = el('span', { className: 'cat-fill' });
      fill.style.width = (c.total ? Math.round((c.correct / c.total) * 100) : 0) + '%';
      bar.appendChild(fill);
      row.appendChild(bar);
      row.appendChild(el('span', { className: 'cat-num' }, c.correct + ' / ' + c.total));
      body.appendChild(row);
    });

    var missed = L.missedIds(state.progress, BANK).length;
    var review = el('button', { type: 'button', className: 'btn primary', 'data-testid': 'results-review-missed' },
      'Review missed (' + missed + ')');
    review.disabled = missed === 0;
    review.addEventListener('click', function () {
      state.reviewMissed = true;
      state.current = null;
      render();
    });
    body.appendChild(review);
  }

  function render() {
    var list = currentList();
    renderHeader();
    renderFilterState();
    renderDots(list);

    var idx = indexIn(list, state.current);
    if (idx < 0 && list.length) {
      state.current = list[0].id;
      idx = 0;
      setHash(state.current);
    }
    var q = idx >= 0 ? list[idx] : null;

    T('empty').hidden = list.length !== 0;
    T('empty-text').textContent = BANK.length
      ? 'No questions match these filters.'
      : 'No questions are loaded yet. Question files live in data/ (see README).';
    byId('card').hidden = !q;
    if (q) renderQuestion(q, idx, list);
    renderResults(list);
  }

  /* ---------- events ---------- */

  function wire() {
    document.querySelectorAll('[data-testid^="cat-"]').forEach(function (btn) {
      var id = btn.getAttribute('data-testid').slice(4);
      btn.addEventListener('click', function () {
        state.cat = id;
        render();
      });
    });

    T('difficulty').addEventListener('change', function (e) {
      state.difficulty = e.target.value;
      render();
    });
    T('company').addEventListener('change', function (e) {
      state.company = e.target.value;
      render();
    });
    T('search').addEventListener('input', function (e) {
      state.search = e.target.value;
      render();
    });

    T('unanswered-only').addEventListener('click', function () {
      state.unansweredOnly = !state.unansweredOnly;
      render();
    });
    T('review-missed').addEventListener('click', function () {
      state.reviewMissed = !state.reviewMissed;
      render();
    });
    T('shuffle').addEventListener('click', function () {
      state.shuffle = !state.shuffle;
      render();
    });
    T('clear-filters').addEventListener('click', function () {
      clearFilters();
      render();
    });

    T('theme-toggle').addEventListener('click', toggleTheme);

    T('reset').addEventListener('click', function () {
      if (!window.confirm('Reset all progress? Your answers in this browser will be cleared.')) return;
      state.progress = {};
      storageRemove(KEY);
      render();
    });

    T('prev').addEventListener('click', function () {
      step(-1);
    });
    T('next').addEventListener('click', function () {
      step(1);
    });
    T('next-unanswered').addEventListener('click', function () {
      var list = currentList();
      var n = L.nextUnanswered(list, state.progress, indexIn(list, state.current));
      if (n >= 0) goTo(list[n].id);
    });

    document.addEventListener('keydown', onKey);

    window.addEventListener('hashchange', function () {
      var id = idFromHash(window.location.hash);
      if (!findQ(id) || id === state.current) return;
      if (indexIn(currentList(), id) < 0) clearFilters();
      state.current = id;
      render();
    });
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    var tag = t && t.tagName ? t.tagName : '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) return;

    var key = e.key;
    var list = currentList();
    var idx = indexIn(list, state.current);
    var q = idx >= 0 ? list[idx] : null;

    if (key === 'n' || key === 'N' || key === 'ArrowRight') {
      step(1);
    } else if (key === 'p' || key === 'P' || key === 'ArrowLeft') {
      step(-1);
    } else if (key === 'Enter') {
      if (tag === 'BUTTON' || tag === 'A') return;
      if (q && hasEntry(q.id)) step(1);
    } else if (q && /^[1-4]$/.test(key)) {
      choose(q.id, Number(key) - 1);
    } else if (q && /^[a-dA-D]$/.test(key)) {
      choose(q.id, key.toLowerCase().charCodeAt(0) - 97);
    }
  }

  /* ---------- init ---------- */

  function init() {
    applyTheme(storageGet(THEME_KEY) === 'light' ? 'light' : 'dark');
    loadProgress();
    state.seed = loadSeed();

    var fromHash = idFromHash(window.location.hash);
    if (findQ(fromHash)) state.current = fromHash;
    else state.current = BANK.length ? BANK[0].id : null;

    renderCounts();
    wire();
    render();
    if (state.current) setHash(state.current);
  }

  // Loaded as the last script in <body>, so the DOM is already parsed: init synchronously.
  init();
})();
