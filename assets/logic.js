/* Pure logic for the SRE scenario MCQ site. No DOM access.
 * Node (tests): module.exports. Browser: window.SreLogic. */
(function (root) {
  'use strict';

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function hasOwn(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
  }

  function optionCount(q) {
    return q && Array.isArray(q.options) ? q.options.length : 0;
  }

  function validChoice(q, choice) {
    return Number.isInteger(choice) && choice >= 0 && choice < optionCount(q);
  }

  // Progress entry for an id, or null when the question has not been answered.
  function answeredEntry(progress, id) {
    if (!isObj(progress) || !hasOwn(progress, id)) return null;
    return isObj(progress[id]) ? progress[id] : null;
  }

  function grade(q, choice) {
    var correctIndex = q ? q.answer : -1;
    return {
      correct: validChoice(q, choice) && choice === correctIndex,
      correctIndex: correctIndex,
    };
  }

  function matches(q, needle) {
    var tags = Array.isArray(q.tags) ? q.tags.join(' ') : '';
    var hay = [q.id, q.title, q.question, tags].join(' ').toLowerCase();
    return hay.indexOf(needle) !== -1;
  }

  function filter(questions, opts) {
    if (!Array.isArray(questions)) return [];
    var o = opts || {};
    var needle = typeof o.search === 'string' ? o.search.trim().toLowerCase() : '';
    var only = Array.isArray(o.onlyIds) ? new Set(o.onlyIds) : null;
    return questions.filter(function (q) {
      if (!isObj(q)) return false;
      if (o.cat && o.cat !== 'all' && q.cat !== o.cat) return false;
      if (o.difficulty && o.difficulty !== 'all' && q.difficulty !== o.difficulty) return false;
      if (o.company && o.company !== 'all' && q.company !== o.company) return false;
      if (only && !only.has(q.id)) return false;
      if (needle && !matches(q, needle)) return false;
      return true;
    });
  }

  // mulberry32 PRNG
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      var t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, seed) {
    if (!Array.isArray(arr)) return [];
    var out = arr.slice();
    var rnd = mulberry32(seed);
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function summarize(progress, questions) {
    var list = Array.isArray(questions) ? questions.filter(isObj) : [];
    var out = { total: list.length, answered: 0, correct: 0, pct: 0, byCat: {} };
    list.forEach(function (q) {
      var cat = q.cat;
      if (!out.byCat[cat]) out.byCat[cat] = { total: 0, answered: 0, correct: 0 };
      out.byCat[cat].total++;
      var e = answeredEntry(progress, q.id);
      if (e) {
        out.answered++;
        out.byCat[cat].answered++;
        if (e.correct === true) {
          out.correct++;
          out.byCat[cat].correct++;
        }
      }
    });
    out.pct = out.answered ? Math.round((out.correct / out.answered) * 100) : 0;
    return out;
  }

  function nextUnanswered(list, progress, fromIdx) {
    var arr = Array.isArray(list) ? list : [];
    var n = arr.length;
    if (!n) return -1;
    var start = Number.isInteger(fromIdx) ? fromIdx : -1;
    for (var k = 1; k <= n; k++) {
      var idx = (((start + k) % n) + n) % n;
      if (!answeredEntry(progress, arr[idx].id)) return idx;
    }
    return -1;
  }

  function missedIds(progress, questions) {
    if (!Array.isArray(questions)) return [];
    return questions
      .filter(function (q) {
        var e = isObj(q) ? answeredEntry(progress, q.id) : null;
        return !!e && e.correct === false;
      })
      .map(function (q) {
        return q.id;
      });
  }

  // Keeps only known ids with a valid integer choice; recomputes `correct`.
  function normalizeProgress(raw, questions) {
    var out = {};
    if (!isObj(raw) || !Array.isArray(questions)) return out;
    questions.forEach(function (q) {
      if (!isObj(q) || typeof q.id !== 'string' || !hasOwn(raw, q.id)) return;
      var entry = raw[q.id];
      if (!isObj(entry) || !validChoice(q, entry.choice)) return;
      out[q.id] = { choice: entry.choice, correct: grade(q, entry.choice).correct };
    });
    return out;
  }

  var api = {
    filter: filter,
    shuffle: shuffle,
    grade: grade,
    summarize: summarize,
    nextUnanswered: nextUnanswered,
    missedIds: missedIds,
    normalizeProgress: normalizeProgress,
  };

  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.SreLogic = api;
  }
})(typeof window !== 'undefined' ? window : this);
