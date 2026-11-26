// Unit tests for tests/check-sources.js (the manual network checker) using a FAKE fetchImpl. No network.
// Scope: these tests prove the checker's HTTP logic only. The checker proves REACHABILITY, not RELEVANCE:
// a soft-404, a login wall or an unrelated page that answers 200 passes it by design. Relevance is a
// research-step judgement and is deliberately out of scope here.
// Run: node --test tests/check-sources.test.js
// Written before the module exists (rev 9, step 40a): expected to FAIL (module missing) until it lands.
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');

const MODULE = path.join(__dirname, 'check-sources.js');
const checker = () => require(MODULE);

function abortError() {
  const e = new Error('The operation was aborted');
  e.name = 'AbortError';
  return e;
}

// Response shaped like fetch(..., {redirect:'manual'}): status plus headers.get(name).
function resp(status, location) {
  return {
    status,
    headers: { get: (name) => (String(name).toLowerCase() === 'location' && location !== undefined ? location : null) },
  };
}

// respond(url) -> response. Records every call so tests can inspect what was requested.
function fakeFetch(respond) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (init && init.signal && init.signal.aborted) throw abortError();
    return respond(String(url));
  };
  return { fetchImpl, calls };
}

const allHttps = (calls) => calls.every((c) => new URL(c.url).protocol === 'https:');

test('exports checkUrl and runAll as functions', () => {
  const m = checker();
  assert.strictEqual(typeof m.checkUrl, 'function');
  assert.strictEqual(typeof m.runAll, 'function');
});

test('200 is ok; requests use GET with redirect:manual and a signal', async () => {
  const { fetchImpl, calls } = fakeFetch(() => resp(200));
  const r = await checker().checkUrl('https://ok.example/a', { fetchImpl });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.finalUrl, 'https://ok.example/a');
  assert.strictEqual(r.reason, null);
  assert.strictEqual(calls[0].init.method, 'GET');
  assert.strictEqual(calls[0].init.redirect, 'manual');
  assert.ok(calls[0].init.signal, 'fetch must receive an AbortSignal');
});

test('404 fails with status 404', async () => {
  const { fetchImpl } = fakeFetch(() => resp(404));
  const r = await checker().checkUrl('https://gone.example/a', { fetchImpl });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.status, 404);
  assert.ok(r.reason, 'reason must explain the failure');
});

test('5xx fails with the status', async () => {
  const { fetchImpl } = fakeFetch(() => resp(503));
  const r = await checker().checkUrl('https://down.example/a', { fetchImpl });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.status, 503);
});

test('301 then 200 is ok and reports the final url', async () => {
  const { fetchImpl, calls } = fakeFetch((url) =>
    (url === 'https://a.example/old' ? resp(301, 'https://a.example/new') : resp(200)));
  const r = await checker().checkUrl('https://a.example/old', { fetchImpl });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.finalUrl, 'https://a.example/new');
  assert.strictEqual(calls.length, 2);
});

test('relative Location is resolved against the current url', async () => {
  const { fetchImpl, calls } = fakeFetch((url) =>
    (url === 'https://rel.example/a/b/page' ? resp(302, '../c?x=1') : resp(200)));
  const r = await checker().checkUrl('https://rel.example/a/b/page', { fetchImpl });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(calls[1].url, 'https://rel.example/a/c?x=1');
  assert.strictEqual(r.finalUrl, 'https://rel.example/a/c?x=1');
});

test('redirect loop fails once more than maxRedirects hops are needed', async () => {
  const { fetchImpl, calls } = fakeFetch(() => resp(302, 'https://loop.example/a'));
  const r = await checker().checkUrl('https://loop.example/a', { fetchImpl, maxRedirects: 3 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.reason, 'reason must explain the failure');
  assert.ok(calls.length <= 4, `at most 1 request + 3 redirects expected, got ${calls.length}`);
});

test('redirect to http:// fails and no plain-http hop is ever requested', async () => {
  const { fetchImpl, calls } = fakeFetch((url) =>
    (url === 'https://a.example/x' ? resp(301, 'http://plain.example/x') : resp(200)));
  const r = await checker().checkUrl('https://a.example/x', { fetchImpl });
  assert.strictEqual(r.ok, false);
  assert.ok(allHttps(calls), `non-https request made: ${calls.map((c) => c.url).join(' ')}`);
});

test('redirect to a non-http scheme (javascript:) fails and is never requested', async () => {
  const { fetchImpl, calls } = fakeFetch(() => resp(302, 'javascript:alert(1)'));
  const r = await checker().checkUrl('https://a.example/x', { fetchImpl });
  assert.strictEqual(r.ok, false);
  assert.ok(allHttps(calls), `non-https request made: ${calls.map((c) => c.url).join(' ')}`);
});

test('an initial http:// url is rejected and never requested', async () => {
  const { fetchImpl, calls } = fakeFetch(() => resp(200));
  const r = await checker().checkUrl('http://plain.example/x', { fetchImpl });
  assert.strictEqual(r.ok, false);
  assert.ok(allHttps(calls), `non-https request made: ${calls.map((c) => c.url).join(' ')}`);
});

test('timeout: a fetch that never answers fails after timeoutMs, and the signal is aborted', { timeout: 5000 }, async () => {
  let aborted = false;
  const fetchImpl = (url, init) => new Promise((resolve, reject) => {
    // Never settles unless aborted. A checker that passes no signal hangs here (test timeout catches it).
    if (!init || !init.signal) return;
    init.signal.addEventListener('abort', () => {
      aborted = true;
      reject(abortError());
    });
  });
  const r = await checker().checkUrl('https://slow.example/x', { fetchImpl, timeoutMs: 50 });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.status, null);
  assert.ok(r.reason, 'reason must explain the timeout');
  assert.strictEqual(aborted, true, 'checker must abort the request signal on timeout');
});

test('malformed url fails without throwing', async () => {
  const { fetchImpl } = fakeFetch(() => resp(200));
  for (const bad of ['not a url', '']) {
    const r = await checker().checkUrl(bad, { fetchImpl });
    assert.strictEqual(r.ok, false, `ok for ${JSON.stringify(bad)}`);
    assert.ok(r.reason, `reason for ${JSON.stringify(bad)}`);
  }
});
