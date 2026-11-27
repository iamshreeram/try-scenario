#!/usr/bin/env node
// Manual source-link checker. Usage: node tests/check-sources.js [--lessons]
//   default: checks source urls of every question in data/*.js.
//   --lessons: checks source urls of every lesson in lessons/*.js (window.SRE_LESSONS) and nothing from data/.
//   Fails (exit 1) when no lesson data or no lesson urls are found.
//
// SCOPE: this proves REACHABILITY only. It does not prove RELEVANCE: a soft-404, a login wall or an
// unrelated page that answers 200 passes by design. Relevance is a research-step judgement.
// It needs network access, so it is NOT run by `node --test` and is never part of the offline gates.
//
// Rules: every hop must be https; redirects are followed by hand (max 5); only 2xx counts as ok;
// each request has a 10 s timeout; malformed urls fail without throwing; at most 4 requests in flight.
// Exports: checkUrl(url, opts) and runAll(opts). Exit status is nonzero when any link fails.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DATA_DIR = path.join(__dirname, '..', 'data');
const LESSONS_DIR = path.join(__dirname, '..', 'lessons');
const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_REDIRECTS = 5;
const CONCURRENCY = 4;
const REDIRECT_CODES = [301, 302, 303, 307, 308];

function failure(finalUrl, status, reason) {
  return { ok: false, status, finalUrl, reason };
}

// Checks one url. Never throws. opts: { fetchImpl, timeoutMs, maxRedirects }.
async function checkUrl(rawUrl, opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const timeoutMs = opts.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : opts.timeoutMs;
  const maxRedirects = opts.maxRedirects === undefined ? DEFAULT_MAX_REDIRECTS : opts.maxRedirects;
  if (typeof fetchImpl !== 'function') return failure(String(rawUrl), null, 'fetch is not available');

  let current;
  try {
    current = new URL(rawUrl);
  } catch (e) {
    return failure(String(rawUrl), null, 'malformed url');
  }

  let hops = 0;
  for (;;) {
    if (current.protocol !== 'https:') {
      return failure(current.href, null, `refused non-https url (${current.protocol})`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(current.href, { method: 'GET', redirect: 'manual', signal: controller.signal });
    } catch (e) {
      const timedOut = e && e.name === 'AbortError';
      return failure(current.href, null, timedOut ? `timeout after ${timeoutMs} ms` : `request failed: ${e && e.message}`);
    } finally {
      clearTimeout(timer);
    }

    const status = res.status;
    if (REDIRECT_CODES.includes(status)) {
      const location = res.headers.get('location');
      if (location === null || location === undefined || location === '') {
        return failure(current.href, status, 'redirect without a Location header');
      }
      if (hops >= maxRedirects) {
        return failure(current.href, status, `more than ${maxRedirects} redirects`);
      }
      let next;
      try {
        next = new URL(location, current);
      } catch (e) {
        return failure(current.href, status, 'redirect to a malformed url');
      }
      if (next.protocol !== 'https:') {
        return failure(current.href, status, `redirect to non-https url (${next.protocol})`);
      }
      hops += 1;
      current = next;
      continue;
    }
    if (status >= 200 && status <= 299) {
      return { ok: true, status, finalUrl: current.href, reason: null };
    }
    return failure(current.href, status, `HTTP ${status}`);
  }
}

// Loads every data/*.js bank in a sandbox and returns the questions in file order.
function loadQuestions(dataDir) {
  const files = fs.readdirSync(dataDir).filter((f) => f.endsWith('.js')).sort();
  const questions = [];
  for (const f of files) {
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(dataDir, f), 'utf8'), sandbox, { timeout: 2000 });
    for (const q of sandbox.window.SRE_Q || []) questions.push(q);
  }
  return questions;
}

// Loads every lessons/*.js in a sandbox and returns the lessons (window.SRE_LESSONS) in file order.
function loadLessons(lessonsDir) {
  const files = fs.readdirSync(lessonsDir).filter((f) => f.endsWith('.js')).sort();
  const lessons = [];
  for (const f of files) {
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(lessonsDir, f), 'utf8'), sandbox, { timeout: 2000 });
    for (const l of sandbox.window.SRE_LESSONS || []) lessons.push(l);
  }
  return lessons;
}

// Checks every unique source url with at most CONCURRENCY requests in flight.
// Default: question sources from data/. opts.lessons: lesson sources from lessons/ only.
// opts: { lessons, dataDir, lessonsDir, fetchImpl, timeoutMs, maxRedirects, log }.
// Throws (rejects) in lessons mode when no lesson data or no lesson urls are found.
async function runAll(opts = {}) {
  const log = opts.log || console.log;
  let items;
  if (opts.lessons) {
    const lessonsDir = opts.lessonsDir || LESSONS_DIR;
    items = loadLessons(lessonsDir);
    if (items.length === 0) throw new Error(`no lesson data found in ${lessonsDir}`);
  } else {
    items = loadQuestions(opts.dataDir || DATA_DIR);
  }
  const byUrl = new Map();
  for (const item of items) {
    for (const s of Array.isArray(item.sources) ? item.sources : []) {
      if (!s || typeof s.url !== 'string') continue;
      if (!byUrl.has(s.url)) byUrl.set(s.url, { url: s.url, ids: [] });
      byUrl.get(s.url).ids.push(item.id);
    }
  }
  const entries = [...byUrl.values()];
  if (opts.lessons && entries.length === 0) throw new Error('no lesson source urls found');
  const results = new Array(entries.length);
  let next = 0;
  async function worker() {
    while (next < entries.length) {
      const i = next++;
      const e = entries[i];
      const r = await checkUrl(e.url, opts);
      results[i] = Object.assign({ url: e.url, ids: e.ids }, r);
      const tag = r.ok ? 'OK  ' : 'FAIL';
      const detail = r.ok ? `${r.status}` : `${r.reason}`;
      log(`${tag} ${detail} ${e.url} (${e.ids.join(', ')})`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, entries.length) }, worker));
  const failed = results.filter((r) => !r.ok).length;
  log(`checked ${results.length} url(s): ${results.length - failed} ok, ${failed} failed`);
  return { total: results.length, ok: results.length - failed, failed, results };
}

// CLI entry. argv: [] (questions) or ['--lessons']. Returns the exit code; never throws.
async function main(argv = [], opts = {}) {
  const errLog = opts.errLog || console.error;
  try {
    const summary = await runAll(Object.assign({}, opts, { lessons: argv.includes('--lessons') }));
    return summary.failed ? 1 : 0;
  } catch (e) {
    errLog(`check-sources: ${e && e.message}`);
    return 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}

module.exports = { checkUrl, runAll, main };
