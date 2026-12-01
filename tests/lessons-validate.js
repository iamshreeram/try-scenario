#!/usr/bin/env node
// Lesson validator (lead-owned, authoritative). Usage:
//   node tests/lessons-validate.js [--expect 74] [--dir lessons] [--ledger path] [--allow-partial]
//   node tests/lessons-validate.js --local lessons/<file>.js   (author-local: absent hook/check/diagram2 = WARN, no corpus rules)
//   Strict (default): hook + check on every lesson, diagram2 on new lessons, corpus rules (answer share, longest, unique q).
// Exports: validateLesson(lesson, ctx) -> string[]; validateAll(lessons, ctx) -> {errors, warnings}
// ctx = { glossary, questionIds:Set, ids:[{id,module,track,order,file}], trackCmdRequired:[...], ledgerIds:Set|null, diagram:{validateSpec} }
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const KINDS = ['actor', 'core', 'store', 'net', 'warn', 'tool', 'good'];
const LEVELS = ['starter', 'core', 'advanced'];
const FACT_KINDS = ['deployment-report', 'project-description', 'historical', 'job-requirement'];
const DISCLAIMER_PREFIX = 'From public sources; not insider information; not interview content.';
const BOUND_RE = /(\btimeout\b|\bsleep\b|exit\(\)|\s-c\s+\d|\s-n\s+\d|--duration)/;
const TRACE_TOOL_RE = /\b(bpftrace|perf\s+(record|trace|top)|trace-cmd|strace|ltrace|funccount|biolatency|biosnoop|opensnoop|execsnoop|tcpconnect|tcplife|offcputime|profile-bpfcc|runqlat)\b/;
const FORBIDDEN_CMD = [
  [/rm\s+-rf/, 'rm -rf'], [/\bmkfs/, 'mkfs'], [/\bdd\s+[^|]*of=/, 'dd of='],
  [/\b(shutdown|reboot|halt|poweroff)\b/, 'power command'], [/iptables\s+-F/, 'iptables -F'],
  [/nft\s+flush/, 'nft flush'], [/kubectl\s+delete(?!.*--dry-run)/, 'kubectl delete without --dry-run'],
  [/kubectl\s+(drain|cordon)(?!.*--dry-run)/, 'kubectl drain/cordon without --dry-run'],
  [/kill\s+-9\s+1\b/, 'kill -9 1'], [/chmod\s+-R/, 'chmod -R'], [/chown\s+-R/, 'chown -R'],
  [/\bsystem\(/, 'bpftrace system()'], [/\bsignal\(/, 'bpftrace signal()'], [/\boverride\b/, 'override'],
  [/>\s*\/sys/, 'write to /sys'], [/>\s*\/proc/, 'write to /proc'], [/tee\s+\/(sys|proc)/, 'tee to /sys or /proc'],
  [/\$\(/, 'shell substitution'], [/`/, 'backtick'], [/(curl|wget)[^|]*\|\s*(sh|bash)/, 'pipe to shell'], [/\beval\b/, 'eval']
];
const HTML_RE = /<[A-Za-z\/!?]/;
const COMPANY_RE = /\b(Yahoo|Apple|Walmart)\b/;
const BANNED_OPTIONS = ['all of the above', 'none of the above', 'both'];
const NEW_MODULES = ['sys', 'netx', 'dist'];
const NEW_EBPF_IDS = ['EB08', 'EB09', 'EB10'];
const CORPUS = { shareMin: 15, shareMax: 40, longestMax: 50 };

function loadGlossary() { return require(path.join(ROOT, 'lessons', 'glossary.js')); }
function loadIds() { return require(path.join(ROOT, 'lessons', 'ids.js')); }

function loadQuestionIds() {
  const set = new Set();
  const dir = path.join(ROOT, 'data');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const win = {};
    vm.runInNewContext(fs.readFileSync(path.join(dir, f), 'utf8'), { window: win });
    for (const q of win.SRE_Q || []) set.add(q.id);
  }
  return set;
}

function loadLessonFile(file) {
  const win = {};
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window: win });
  return win.SRE_LESSONS || [];
}

function loadLedgerIds(file) {
  if (!fs.existsSync(file)) return null;
  const set = new Set();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*\|?\s*([YAW]-\d{2})\b/);
    if (m) set.add(m[1]);
  }
  return set;
}

function cityShort(city) { return city.split(/ with | and | in | of | at | on | across | for /)[0].trim().toLowerCase(); }

function validateLesson(L, ctx) {
  const E = [];
  const e = (m) => E.push(m);
  const isStr = (v) => typeof v === 'string';
  const str = (v, min, max, name) => {
    if (!isStr(v)) { e(name + ': must be a string'); return false; }
    if (v.trim().length < min || v.length > max) { e(name + ': length ' + v.length + ' not in ' + min + '..' + max); return false; }
    return true;
  };
  const arr = (v, min, max, name) => {
    if (!Array.isArray(v)) { e(name + ': must be an array'); return false; }
    if (v.length < min || v.length > max) { e(name + ': count ' + v.length + ' not in ' + min + '..' + max); return false; }
    return true;
  };
  if (!L || typeof L !== 'object') return ['lesson must be an object'];
  const row = (ctx.ids || []).find((r) => r.id === L.id);
  if (!row) e('id ' + L.id + ' is not in the frozen id map');
  else {
    if (L.module !== row.module) e('module must be ' + row.module);
    if (L.track !== row.track) e('track must be ' + row.track);
    if (L.order !== row.order) e('order must be ' + row.order);
  }
  str(L.title, 1, 70, 'title');
  if (LEVELS.indexOf(L.level) < 0) e('level must be one of ' + LEVELS.join('|'));
  if (!Number.isInteger(L.minutes) || L.minutes < 3 || L.minutes > 12) e('minutes must be an integer 3..12');
  // analogy
  const A = L.analogy;
  if (!A || typeof A !== 'object') e('analogy missing');
  else {
    if (arr(A.uses, 2, 7, 'analogy.uses')) {
      if (new Set(A.uses).size !== A.uses.length) e('analogy.uses has duplicates');
      A.uses.forEach((k) => { if (!ctx.glossary[k]) e('analogy.uses: unknown glossary key ' + k); });
      if (str(A.story, 80, 420, 'analogy.story')) {
        const story = A.story.toLowerCase();
        const hits = A.uses.filter((k) => ctx.glossary[k] && (story.indexOf(ctx.glossary[k].city.toLowerCase()) >= 0 || story.indexOf(cityShort(ctx.glossary[k].city)) >= 0));
        if (hits.length < 2) e('analogy.story must mention at least 2 used city terms (found ' + hits.length + ')');
      }
    }
    str(A.limits, 40, 240, 'analogy.limits');
  }
  if (!(ctx.local && L.hook === undefined)) str(L.hook, 40, 200, 'hook');
  str(L.bigIdea, 40, 220, 'bigIdea');
  // diagram
  const D = L.diagram;
  if (!D || typeof D !== 'object') e('diagram missing');
  else {
    str(D.title, 1, 60, 'diagram.title');
    str(D.alt, 60, 300, 'diagram.alt');
    if (!D.spec) e('diagram.spec missing');
    else if (ctx.diagram) {
      const r = ctx.diagram.validateSpec(D.spec);
      r.errors.forEach((m) => e('diagram: ' + m));
    }
  }
  // diagram2 ("When it breaks"): same validator; title must differ from diagram.title
  const isNew = !!row && (NEW_MODULES.indexOf(row.module) >= 0 || NEW_EBPF_IDS.indexOf(row.id) >= 0);
  const D2 = L.diagram2;
  if (D2 === undefined) {
    if (isNew && !ctx.local) e('diagram2 is required for new lesson ' + L.id);
  } else if (!D2 || typeof D2 !== 'object') e('diagram2 must be an object');
  else {
    str(D2.title, 1, 60, 'diagram2.title');
    str(D2.alt, 60, 300, 'diagram2.alt');
    if (D && D.title === D2.title) e('diagram2.title must differ from diagram.title');
    if (!D2.spec) e('diagram2.spec missing');
    else if (ctx.diagram) ctx.diagram.validateSpec(D2.spec).errors.forEach((m) => e('diagram2: ' + m));
  }
  // flow
  if (arr(L.flow, 4, 8, 'flow')) L.flow.forEach((s, i) => { str(s && s.t, 1, 48, 'flow[' + i + '].t'); str(s && s.d, 40, 260, 'flow[' + i + '].d'); });
  // check: exactly 3 scenario questions (strict: required; local: absent is only a WARN)
  if (!(ctx.local && L.check === undefined)) {
    if (arr(L.check, 3, 3, 'check')) L.check.forEach((Q, i) => {
      const w = 'check[' + i + ']';
      if (!Q || typeof Q !== 'object') { e(w + ': must be an object'); return; }
      str(Q.q, 30, 240, w + '.q');
      if (arr(Q.options, 4, 4, w + '.options')) {
        Q.options.forEach((o, k) => str(o, 3, 130, w + '.options[' + k + ']'));
        const norm = Q.options.map((o) => (isStr(o) ? o.trim().toLowerCase().replace(/\.$/, '') : ''));
        if (new Set(norm).size !== norm.length) e(w + '.options: duplicate options');
        norm.forEach((o) => { if (BANNED_OPTIONS.indexOf(o) >= 0) e(w + '.options: banned option text "' + o + '"'); });
      }
      if (!Number.isInteger(Q.answer) || Q.answer < 0 || Q.answer > 3) e(w + '.answer must be an integer 0..3');
      str(Q.why, 40, 320, w + '.why');
    });
  }
  // commands (shared rules)
  const allCmds = [];
  const checkCmd = (c, where, illustrativeNeeded, stepIllustrative) => {
    if (!c || typeof c !== 'object') { e(where + ': command must be an object'); return; }
    allCmds.push(c);
    str(c.c, 1, 140, where + '.c');
    str(c.d, 20, 200, where + '.d');
    if (['none', 'root'].indexOf(c.priv) < 0) e(where + '.priv must be none|root');
    if (['read-only', 'changes-state', 'trace'].indexOf(c.effect) < 0) e(where + '.effect must be read-only|changes-state|trace');
    const cmdText = isStr(c.c) ? c.c : '';
    FORBIDDEN_CMD.forEach((f) => { if (f[0].test(cmdText)) e(where + ': forbidden pattern (' + f[1] + ')'); });
    if (c.priv === 'root' || (c.effect && c.effect !== 'read-only')) {
      if (!isStr(c.caution) || c.caution.length < 40 || c.caution.length > 240) e(where + ': caution (40..240 chars) required for root, changes-state or trace commands');
    }
    if (c.effect === 'trace') {
      if (['ebpf', 'sys', 'netx'].indexOf(L.module) < 0) e(where + ': effect trace is only allowed in the ebpf, sys and netx modules');
      if (!isStr(c.bound) || c.bound.length < 5 || c.bound.length > 120) e(where + ': bound (5..120 chars) required for trace commands');
      if (!BOUND_RE.test(cmdText)) e(where + ': trace command text must contain a bound (timeout, sleep, exit(), -c N, -n N, --duration)');
      if (!isStr(c.caution) || !/overhead/i.test(c.caution) || !/sensitive/i.test(c.caution)) e(where + ': trace caution must mention overhead and sensitive data');
    }
    if (c.effect === 'changes-state') {
      if (!/--dry-run|lab/i.test(cmdText + ' ' + (c.caution || ''))) e(where + ': changes-state needs --dry-run or a disposable-lab statement in caution');
    }
    if (TRACE_TOOL_RE.test(cmdText) && c.effect !== 'trace') e(where + ': tracing tool command must have effect trace');
    if (stepIllustrative === false && illustrativeNeeded) e(where + ': wild walkthrough commands must set illustrative:true');
  };
  // useCase
  const U = L.useCase;
  if (!U || typeof U !== 'object') e('useCase missing');
  else {
    str(U.title, 1, 70, 'useCase.title');
    str(U.scenario, 120, 520, 'useCase.scenario');
    if (arr(U.walkthrough, 3, 7, 'useCase.walkthrough')) U.walkthrough.forEach((s, i) => {
      const w = 'walkthrough[' + i + ']';
      str(s && s.say, 30, 240, w + '.say');
      if (s && s.expect !== undefined) str(s.expect, 1, 200, w + '.expect');
      if (s && s.cmd !== undefined) checkCmd(s.cmd, w + '.cmd', L.track === 'wild', s.illustrative === true);
    });
  }
  const needCmds = (ctx.trackCmdRequired || []).indexOf(L.track) >= 0;
  if (!Array.isArray(L.commands)) e('commands must be an array');
  else {
    if (L.commands.length > 8) e('commands: more than 8');
    const minCmds = needCmds ? 3 : (L.track === 'dist' ? ctx.distMinCommands : 0);
    if (L.commands.length < minCmds) e('commands: at least ' + minCmds + ' required for track ' + L.track);
    L.commands.forEach((c, i) => checkCmd(c, 'commands[' + i + ']', false, true));
    if (L.commands.length && !L.commands.some((c) => c && c.effect === 'read-only' && c.priv === 'none')) e('at least one command must be read-only and unprivileged');
  }
  if (arr(L.pitfalls, 2, 4, 'pitfalls')) L.pitfalls.forEach((p, i) => str(p, 30, 200, 'pitfalls[' + i + ']'));
  if (arr(L.recap, 3, 5, 'recap')) L.recap.forEach((p, i) => str(p, 20, 140, 'recap[' + i + ']'));
  if (L.practice !== undefined && arr(L.practice, 0, 4, 'practice')) L.practice.forEach((q) => { if (!ctx.questionIds || !ctx.questionIds.has(q)) e('practice: unknown question id ' + q); });
  // sources
  if (arr(L.sources, 1, 3, 'sources')) {
    const seen = new Set();
    L.sources.forEach((s, i) => {
      str(s && s.title, 1, 120, 'sources[' + i + '].title');
      try {
        const u = new URL(s.url);
        if (u.protocol !== 'https:') e('sources[' + i + '].url must be https');
        if (u.username || u.password) e('sources[' + i + '].url has credentials');
        if (/^(localhost|127\.|0\.0\.0\.0|\[)/.test(u.hostname)) e('sources[' + i + '].url is local');
        if (seen.has(s.url)) e('sources[' + i + '].url duplicate');
        seen.add(s.url);
      } catch (x) { e('sources[' + i + '].url invalid'); }
    });
  }
  // wild
  if (L.track === 'wild') {
    if (arr(L.facts, 3, 6, 'facts')) L.facts.forEach((f, i) => {
      const w = 'facts[' + i + ']';
      str(f && f.text, 40, 260, w + '.text');
      if (!Number.isInteger(f && f.src) || f.src < 0 || f.src >= (L.sources || []).length) e(w + '.src must index sources');
      if (FACT_KINDS.indexOf(f && f.kind) < 0) e(w + '.kind must be one of ' + FACT_KINDS.join('|'));
      if (!/^[YAW]-\d{2}$/.test((f && f.ledger) || '')) e(w + '.ledger must look like Y-03');
      else if (ctx.ledgerIds && !ctx.ledgerIds.has(f.ledger)) e(w + '.ledger ' + f.ledger + ' not found in research ledger');
      if (f && (f.kind === 'job-requirement' || f.kind === 'project-description') && /\b(runs|running in production|in production|operates|operated)\b/i.test(f.text || '')) e(w + ': ' + f.kind + ' facts must say "publicly lists/describes", never claim production use');
    });
    if (!isStr(L.disclaimer) || L.disclaimer.indexOf(DISCLAIMER_PREFIX) !== 0) e('disclaimer must start with: ' + DISCLAIMER_PREFIX);
  } else {
    if (L.disclaimer !== undefined) e('disclaimer is only for wild lessons');
  }
  if (arr(L.tags, 1, 5, 'tags')) L.tags.forEach((t, i) => str(t, 1, 30, 'tags[' + i + ']'));
  // global text hygiene
  const walk = (v, p) => {
    if (typeof v === 'string') {
      if (/[^\x20-\x7e]/.test(v)) e(p + ': non-ASCII character');
      if (v.indexOf('`') >= 0) e(p + ': backtick');
      if (HTML_RE.test(v)) e(p + ': looks like HTML (use placeholders like POD_NAME, no angle brackets)');
      if (L.track !== 'wild' && COMPANY_RE.test(v) && p.indexOf('sources') !== 0) e(p + ': company names are only allowed in the wild track');
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, p + '[' + i + ']'));
    else if (v && typeof v === 'object') Object.keys(v).forEach((k) => walk(v[k], p ? p + '.' + k : k));
  };
  walk(L, '');
  return E;
}

// Local mode: absent optional-in-local fields are warnings, not errors.
function absentNotes(L) {
  return ['hook', 'check', 'diagram2'].filter((k) => L[k] === undefined)
    .map((k) => k + ' absent (WARN in local mode; required in strict release mode)');
}

function validateAll(lessons, ctx) {
  const errors = [];
  const warnings = [];
  const seen = new Set();
  const orders = new Set();
  lessons.forEach((L) => {
    const id = L && L.id;
    if (seen.has(id)) errors.push(id + ': duplicate id');
    seen.add(id);
    const ok = (ctx.ids || []).find((r) => r.id === id);
    if (ok) {
      const key = ok.track + ':' + L.order;
      if (orders.has(key)) errors.push(id + ': duplicate order in track');
      orders.add(key);
    }
    validateLesson(L, ctx).forEach((m) => errors.push(id + ': ' + m));
    if (ctx.local && L) absentNotes(L).forEach((m) => warnings.push(id + ': ' + m));
    if (ctx.diagram && L && L.diagram && L.diagram.spec) {
      const r = ctx.diagram.validateSpec(L.diagram.spec);
      r.warnings.forEach((m) => warnings.push(id + ': diagram: ' + m));
    }
    if (ctx.diagram && L && L.diagram2 && L.diagram2.spec) {
      ctx.diagram.validateSpec(L.diagram2.spec).warnings.forEach((m) => warnings.push(id + ': diagram2: ' + m));
    }
  });
  return { errors, warnings };
}

// Strict-mode corpus rules (never run in --local or --allow-partial mode).
function corpusErrors(lessons) {
  const qs = [];
  lessons.forEach((L) => {
    if (L && Array.isArray(L.check)) L.check.forEach((Q) => { if (Q && Array.isArray(Q.options)) qs.push(Q); });
  });
  const errs = [];
  if (qs.length === 0) return errs;
  for (let k = 0; k < 4; k++) {
    const share = (100 * qs.filter((Q) => Q.answer === k).length) / qs.length;
    if (share < CORPUS.shareMin || share > CORPUS.shareMax) {
      errs.push('answer index ' + k + ' used by ' + share.toFixed(1) + ' percent of questions (need ' + CORPUS.shareMin + '..' + CORPUS.shareMax + ')');
    }
  }
  const longest = qs.filter((Q) => {
    if (!(Q.answer >= 0 && Q.answer <= 3)) return false;
    const c = String(Q.options[Q.answer]).length;
    return Q.options.every((o, k) => k === Q.answer || String(o).length < c);
  }).length;
  const longestShare = (100 * longest) / qs.length;
  if (longestShare > CORPUS.longestMax) errs.push('correct option is the longest in ' + longestShare.toFixed(1) + ' percent of questions (max ' + CORPUS.longestMax + ')');
  const counts = new Map();
  qs.forEach((Q) => counts.set(Q.q, (counts.get(Q.q) || 0) + 1));
  counts.forEach((n, text) => {
    if (n > 1) errs.push('question text not unique (' + n + ' times): "' + String(text).slice(0, 60) + '"');
  });
  return errs;
}

function makeCtx(opts) {
  opts = opts || {};
  const idsMod = loadIds();
  return {
    glossary: loadGlossary(),
    questionIds: loadQuestionIds(),
    ids: idsMod.ids,
    trackCmdRequired: idsMod.COMMAND_REQUIRED_TRACKS,
    ledgerIds: opts.ledgerIds === undefined ? null : opts.ledgerIds,
    local: !!opts.local,
    distMinCommands: idsMod.NEW_TRACKS_DIST_MIN_COMMANDS,
    diagram: require(path.join(ROOT, 'assets', 'diagram.js'))
  };
}

module.exports = { validateLesson, validateAll, makeCtx, loadLessonFile, loadLedgerIds, DISCLAIMER_PREFIX };

if (require.main === module) {
  const args = process.argv.slice(2);
  let expect = null;
  let dir = path.join(ROOT, 'lessons');
  const LEDGER_NEW = path.join(ROOT, 'lessons', 'wild-ledger.md');
  const LEDGER_OLD = path.join(ROOT, '.ram-status', 'lessons-r1', 'research', 'wild-ledger.md');
  let ledger = fs.existsSync(LEDGER_NEW) ? LEDGER_NEW : LEDGER_OLD;
  let partial = false;
  let localFile = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--expect') expect = parseInt(args[++i], 10);
    else if (args[i] === '--dir') dir = path.resolve(args[++i]);
    else if (args[i] === '--ledger') ledger = path.resolve(args[++i]);
    else if (args[i] === '--allow-partial') partial = true;
    else if (args[i] === '--local') localFile = path.resolve(args[++i]);
  }
  const idsMod = loadIds();
  const local = localFile !== null;
  const files = [...new Set(idsMod.ids.map((r) => r.file))];
  const lessons = [];
  const topErrors = [];
  const targets = local
    ? [{ f: path.basename(localFile, '.js'), fp: localFile }]
    : files.map((f) => ({ f, fp: path.join(dir, f + '.js') }));
  for (const { f, fp } of targets) {
    if (!fs.existsSync(fp)) {
      if (local) topErrors.push('local file not found: ' + fp);
      else if (!partial) topErrors.push('missing lesson file ' + path.relative(ROOT, fp));
      continue;
    }
    try {
      const rows = loadLessonFile(fp);
      rows.forEach((L) => {
        const row = idsMod.ids.find((r) => r.id === L.id);
        if (row && row.file !== f) topErrors.push(L.id + ': belongs in lessons/' + row.file + '.js, found in ' + f + '.js');
      });
      lessons.push(...rows);
    } catch (x) { topErrors.push(f + '.js: ' + x.message); }
  }
  const hasWild = lessons.some((L) => L.track === 'wild');
  const ledgerIds = loadLedgerIds(ledger);
  if (hasWild && !ledgerIds) topErrors.push('research ledger not found at ' + ledger);
  const ctx = makeCtx({ ledgerIds, local });
  if (lessons.length === 0) topErrors.push('no lessons loaded (a zero-lesson run is never a success)');
  const res = validateAll(lessons, ctx);
  let errors = topErrors.concat(res.errors);
  if (!local && !partial) errors = errors.concat(corpusErrors(lessons));
  if (expect !== null && !local) {
    if (lessons.length !== expect) errors.push('expected ' + expect + ' lessons, found ' + lessons.length);
    if (expect === idsMod.ids.length) {
      const have = new Set(lessons.map((L) => L.id));
      idsMod.ids.forEach((r) => { if (!have.has(r.id)) errors.push('missing lesson ' + r.id); });
    }
  }
  res.warnings.forEach((w) => console.log('WARN ' + w));
  if (errors.length) { errors.forEach((m) => console.error('ERROR ' + m)); console.error(errors.length + ' error(s)'); process.exit(1); }
  console.log('OK: ' + lessons.length + ' lessons validated');
}
