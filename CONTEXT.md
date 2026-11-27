# CONTEXT: hand-off for AI agents and humans

This file is the single source of truth for extending the project. It describes
only what is in this repository. Read it fully before changing anything.

## 1. What this is

- **Purpose:** hard, scenario-based multiple-choice practice for SRE interviews.
  The learner picks one of four options, gets instant right/wrong feedback, reads
  why each option is right or wrong, then reads a full explanation, a step-by-step
  failure-path diagram, and the diagnostic commands to run.
- **Audience:** engineers preparing for SRE / production-engineering interviews,
  and maintainers or AI agents who add or review questions.
- **Live site (GitHub Pages target):** https://iamshreeram.github.io/try-scenario/
- **Repository:** https://github.com/iamshreeram/try-scenario
- **Size:** the target bank is 210 questions in 7 categories, 30 per category (rev 9).
  Status: all 210 questions are authored and independently reviewed; the count gates
  (validate --expect 210, acceptance) pass. Do not fake the counts.
- **Disclaimer (shown in the footer):** "Educational content, use at your own risk."
- **Company labels are style descriptors only.** "Apple-style" means infrastructure
  scale and reliability rigor. "Yahoo-style" means large-scale web, mail or ad-serving
  operations. "Walmart-style" means large-scale retail and e-commerce operations.
  "General" means none of these. The labels are NOT claims that a question was
  asked at any company. The footer says so too.

### Categories (target, rev 9)

The ID prefix is the first character of the question ID. The "Questions" column is the
target. Current counts come from loading every data file (see section 5). All data files
now hold their full 30 questions.

| Key | Label in UI | File | ID prefix | Questions (target) | Current |
| --- | --- | --- | --- | --- | --- |
| linux | Linux | data/linux.js | L | 30 | 30 |
| k8s | Kubernetes | data/k8s.js | K | 30 | 30 |
| network | Network & TCP | data/network.js | N | 30 | 30 |
| sre | SRE Practice | data/sre.js | S | 30 | 30 |
| scale | Scale Scenarios | data/scale.js | E | 30 | 30 |
| observability | Observability | data/observability.js | O | 30 | 30 |
| agentic | Agentic AI | data/agentic.js | A | 30 | 30 |
| | **Total** | | | **210** | **210** |

### Difficulty and company-style distribution (historical, measured at 130)

Historical snapshot of the 130-question bank, kept for reference. Not current.

- Difficulty: `hard` 104, `expert` 26.
- Company style overall: Apple-style 45, Yahoo-style 39, General 46.

| File | Apple-style | Yahoo-style | General |
| --- | --- | --- | --- |
| linux (20) | 7 | 6 | 7 |
| k8s (25) | 9 | 7 | 9 |
| network (20) | 7 | 7 | 6 |
| sre (20) | 8 | 5 | 7 |
| scale (15) | 6 | 6 | 3 |
| observability (15) | 5 | 5 | 5 |
| agentic (15) | 3 | 3 | 9 |

## 2. Hard constraints and design principles

| Principle | What it means in practice | Why |
| --- | --- | --- |
| Static site | Plain HTML, CSS, JavaScript. No framework, no bundler, no transpile. | Must be served by GitHub Pages with no build step. |
| Zero runtime dependencies | No npm packages are loaded by the page. | Simplicity and longevity. |
| Dev dependency for tests only | `jsdom` (^26.0.0) is used only by the UI test. | UI behaviour can be tested headlessly in Node. |
| Works from file:// | Opened by double-clicking index.html. No fetch(), no XHR, no modules. | Zero setup for learners and reviewers. |
| Plain script tags | Each data file runs `(window.SRE_Q = window.SRE_Q \|\| []).push(...[ ... ]);` | Files can be loaded from file:// and appended in any order. |
| No external network | No CDN, no fonts, no analytics. A UI test asserts the shipped page makes no external requests. | Privacy and offline use. |
| Mobile-friendly | Two columns at 980px and wider; stacked below. A 640px rule also exists. | Phones are a real reading device. |
| Accessible | Real buttons, skip link, aria-live verdict, aria-pressed toggles, focus-visible ring, reduced-motion support, colour is never the only signal (text labels such as "Correct" and "Your answer"). | Keyboard and screen-reader use. |
| Safe rendering | All question text is written with textContent. Nothing from the bank is parsed as HTML. A UI test checks this. | Data files are trusted content, but defence in depth is cheap. |
| Progress persistence | localStorage key `sre-mcq-progress-v1`. Every storage call is wrapped in try/catch. Corrupt JSON is treated as empty. On load, progress is normalised against the current bank. | Private mode and strict settings must not break the app. |
| Normalisation | `normalizeProgress` keeps only known IDs with an integer choice in 0..(options-1). `correct` is always recomputed from the current answer key, never trusted from storage. | Content edits must never leave stale "correct" flags. |
| Option-order changes need a key bump | If the option order of any question changes, bump the storage key suffix (v2, ...). | Old stored choices would point at different options. |
| ASCII only in data files | Measured: 0 non-ASCII characters in all data files. Use plain hyphens and plain quotes. | Keeps files editable everywhere; the design also forbids emoji and pictograph characters, and icons are CSS or inline SVG. |
| No backticks inside data strings | Measured: 0 backtick characters in all data files. | The design notes do not record a reason; it is a house rule. Likely reasons (inference): keeps copied commands clean and avoids Markdown rendering confusion. |
| Technical accuracy first | Only real flags, paths, metric names and defaults. If unsure of an exact value, state it generally. | Wrong commands in an SRE tool are worse than no command. |

## 3. Repository layout

```
index.html          Page shell. Script order lives here (last section of this file).
README.md           Learner and maintainer overview (points here for schema detail).
CONTEXT.md          This file.
package.json        Scripts: test, test:final. One dev dependency: jsdom.
package-lock.json   Ignored by git. Do not commit.
.gitignore          node_modules/, .DS_Store, package-lock.json, and local agent state folders.
.nojekyll           Empty file. Tells GitHub Pages to skip Jekyll processing.
assets/style.css    All styles. CSS variables; light theme via [data-theme="light"]; dark is default.
assets/logic.js     Pure logic. No DOM. Node: module.exports. Browser: window.SreLogic.
assets/app.js       UI controller. Renders the card, diagram, filters, dots, results, shortcuts, sources.
data/linux.js       Target 30 questions, IDs L01..L30 (complete).
data/k8s.js         Target 30 questions, IDs K01..K30 (complete).
data/network.js     Target 30 questions, IDs N01..N30 (complete).
data/sre.js         Target 30 questions, IDs S01..S30 (complete).
data/scale.js       Target 30 questions, IDs E01..E30 (complete).
data/observability.js Target 30 questions, IDs O01..O30 (complete).
data/agentic.js     Target 30 questions, IDs A01..A30 (complete).
tests/logic.test.js Unit tests for assets/logic.js (node --test).
tests/ui.test.js    DOM tests for index.html + app.js using jsdom (node --test).
tests/sources.test.js  Offline tests for the sources field (validate, acceptance, UI). node --test.
tests/check-sources.test.js  Offline tests for the link checker with a fake fetch. node --test.
tests/validate.js   Structural validator for question data, --expect distribution checks, --data-dir.
tests/acceptance.js Exact ID sets, category check, answer-position formula, NEW_IDS sources rule, --data-dir.
tests/check-sources.js  Manual network checker for source urls (reachability only). Not run by node --test.
tests/balance.js    Anti-bias gate: correct-option length rank and longest cap; why[] sanity.
tests/rank-targets.js  Authoring helper: prints the target vs current length rank per question.
```

### Script load order (index.html, bottom of body)

1. `assets/logic.js` (pure logic; must be first, app.js needs window.SreLogic)
2. `data/linux.js`
3. `data/k8s.js`
4. `data/network.js`
5. `data/sre.js`
6. `data/scale.js`
7. `data/observability.js`
8. `data/agentic.js`
9. `assets/app.js` (must be last: it reads window.SRE_Q at init)

Data files can be reordered among themselves, but app.js must stay last and
logic.js first. A missing data file does not break the others (the browser skips a
failing script tag), but the validator and acceptance gates will fail.

## 4. Question schema

Each data file is one statement of this form, containing a JSON-style array of
question objects:

```js
(window.SRE_Q = window.SRE_Q || []).push(...[
  { "id": "L01", "cat": "linux", ... },
  { "id": "L02", "cat": "linux", ... }
]);
```

Keys are double-quoted JSON strings. Trailing commas are not allowed.

Every question has these 14 required fields (the union of keys across the current data
files is this set, plus the optional `sources` field described below):

| Field | Type | Rule (from tests/validate.js and tests/acceptance.js) | Example |
| --- | --- | --- | --- |
| id | string | Matches `^[A-Z]\d{2}$`. Letter must be the file's prefix (L, K, N, S, E, O, A). Unique across all files. Acceptance requires the exact sequence 01..NN with no gaps. | `"L01"` |
| cat | string | Must equal the file's category key (`linux`, `k8s`, `network`, `sre`, `scale`, `observability`, `agentic`). | `"linux"` |
| difficulty | string | One of `hard`, `expert`. | `"hard"` |
| company | string | One of `Apple-style`, `Yahoo-style`, `Walmart-style`, `General`. Style label only. | `"Apple-style"` |
| title | string | Trimmed length at least 8. Short noun phrase. | `"Disk full but du cannot find the space"` |
| scenario | string | Trimmed length at least 80. Realistic incident story with concrete numbers or command output. Style guide: 3 to 6 sentences. | `"Your payments-api host pages at 02:10 with a disk-full alert. df -h / reports Size 50G, Used 50G, Avail 0, Use% 100%. ..."` |
| question | string | Trimmed length at least 15 and must end with `?` (trailing whitespace allowed). | `"Which explanation best accounts for the 38G that df reports as used but du cannot see?"` |
| options | array of 4 strings | Exactly 4. Each at least 5 chars after trim. All four distinct (case-insensitive, trimmed). | `["Filesystem corruption left ...", "The 5 percent reserve ...", "A log file was unlinked ...", "A separate filesystem ..."]` |
| answer | integer | 0..3 (index into options). Acceptance forces it: `answer = [2,0,3,1,1,3,0,2][(n-1) % 8]` where n is the numeric part of the ID. So L01 -> 2, L02 -> 0, L03 -> 3, L04 -> 1, L05 -> 1, L06 -> 3, L07 -> 0, L08 -> 2, L09 -> 2, and so on. | `2` |
| why | array of 4 strings | Exactly 4, aligned with options (why[i] explains option i). Each at least 20 chars. why[answer] starts with `Correct:`; every other entry starts with `Wrong:`. Balance gate rejects boilerplate and mislabelled entries (see section 5). | `"Correct: lsof +L1 lists files with a link count of zero that are still held open..."` |
| explanation | string | At least 400 chars. Plain text, paragraphs separated by a blank line (`\n\n`). Teach how the subsystem works, how to confirm, how to fix, how to prevent. Measured range in the bank: 1169 to 2835 chars. | `"Linux frees a file's data blocks only when its last hard link is removed and no process holds it open. ..."` |
| commands | array of strings | At least 2 entries, each at least 2 chars. Real commands only. Measured range: 2 to 12. | `["df -h /", "du -xsh /var/log /var/lib/app", "sudo lsof +L1 \| grep -i deleted"]` |
| tags | array of strings | At least 2. Lowercase keywords, hyphenated if multi-word. Used by search. Measured: 420 distinct tags. | `["linux", "disk", "lsof", "deleted-file", "storage"]` |
| flow | object | See flow rules below. | see below |
| sources | array of 1..3 objects (optional) | See the sources rules below. Required for ids in `NEW_IDS` (tests/acceptance.js). Legacy ids may omit it. | see below |

### The flow object

```json
"flow": {
  "title": "Deleted-but-open log keeps blocks allocated",
  "steps": [
    { "t": "df -h shows / at 100 percent", "d": "The root filesystem reports zero available space on a 50G volume.", "k": "check" },
    { "t": "du -xsh totals only about 12G", "d": "A directory walk accounts only for files that still have a name.", "k": "cmd" },
    { "t": "logrotate removed app.log, writer kept fd", "d": "The unlinked file keeps its blocks allocated until the last descriptor closes.", "k": "bad" },
    { "t": "Reopen the log, space returns", "d": "The service reopens its log file and df drops back to a sane value.", "k": "ok" }
  ]
}
```

| Flow rule | Enforced by validator |
| --- | --- |
| `title` at least 5 chars | yes |
| `steps` array of 4 to 8 items | yes (measured bank: 5 to 8 steps) |
| each step `t` 3 to 48 chars (short label, shown in the diagram) | yes |
| each step `d` at least 10 chars (one sentence) | yes |
| each step `k` is one of `ok`, `bad`, `check`, `cmd` | yes |

Step kinds (how the UI labels them; counts are from the 130-question snapshot):

| k | UI label | Meaning | Count in 130-question snapshot |
| --- | --- | --- | --- |
| check | CHECK | Observe or verify a symptom. | 182 |
| cmd | CMD | A command or action taken. | 289 |
| bad | FAULT | The fault or failure point. Highlighted red. | 147 |
| ok | OK | Healthy state, fix, or outcome. Highlighted green. | 137 |

Convention (not enforced): the flow runs in debugging order and ends with the fix or
outcome.

### The sources field (optional)

A question may list the public references that inspired its scenario. It is optional,
and the UI shows it only after the question is answered.

```json
"sources": [
  { "title": "Short human-readable reference name", "url": "https://example.com/reference" }
]
```

| Sources rule | Enforced by |
| --- | --- |
| Absent, or an array of 1 to 3 entries. An empty array is rejected. | validate.js; acceptance.js for NEW_IDS |
| Each entry is an object (not a string, not null, not an array). | validate.js |
| `title` is a non-blank string. | validate.js; acceptance.js |
| `url` is a string that parses with `new URL()` and uses the `https:` protocol only. | validate.js; acceptance.js; app.js drops anything else |
| No duplicate urls within one question. | validate.js |
| Every id in `NEW_IDS` (tests/acceptance.js) must have valid sources. Legacy ids need none. | acceptance.js (message contains "missing sources") |

What the UI does: the block sits inside the explanation panel under the heading "Inspired
by public sources", with the note "Scenarios are original; links are public references, not
interview questions." Only https urls become anchors (target _blank, rel noopener
noreferrer). Titles are written as text only. Invalid entries are dropped silently; if none
remain, no block is rendered. A sources block is never left over when navigating to
another question.

What the sources prove: `node tests/check-sources.js` checks that each unique url is
reachable over https (see section 5, gate 7). It proves REACHABILITY only, not RELEVANCE.
A soft-404 or an unrelated page that returns 200 passes. Relevance is a research-step
judgement made by the author and the reviewer.

### Example of a full why[] array (L01, abridged)

```json
"why": [
  "Wrong: fsck repairs structural damage. Nothing in the scenario points to corruption...",
  "Wrong: reserved blocks are a fixed slice kept for root. Raising the reserve would not...",
  "Correct: lsof +L1 lists files with a link count of zero that are still held open...",
  "Wrong: a file hidden under a mount point can cause a df and du mismatch, but findmnt..."
]
```

Not enforced by the validator but required by review: options are not allowed to be
silly. Each distractor must be a real misconception that a practitioner could
plausibly hold.

## 5. Quality gates and exact commands

Run from the repository root. Node.js 18 or newer is assumed (measured here on Node 24).
Only the first run needs `npm install` (installs jsdom).

| # | Command | What it enforces | Expected result |
| --- | --- | --- | --- |
| 1 | `node --test tests/*.test.js` | Logic unit tests, jsdom UI tests, offline sources tests and fake-fetch checker tests (101 tests at rev 9, step 40b). Needs `npm install` once. | `# pass 101`, `# fail 0` |
| 2 | `node tests/validate.js --expect 210` | Every schema rule in section 4 (including optional sources), duplicate IDs, exact per-file counts (30 each), answer-position distribution, longest cap. Passes with the 210 questions in place. | `OK: 210 questions validated across 7 file(s)` (target) |
| 3 | `node tests/acceptance.js linux k8s network sre scale observability agentic` | Exact ID sequence per file (01..30, no gaps), category key matches file, answer equals the formula in section 4, and every id in `NEW_IDS` has 1 to 3 valid https sources. Fails on counts until authored. | `OK acceptance: linux, k8s, ...` (target) |
| 4 | `node tests/balance.js linux k8s network sre scale observability agentic` | Per file: correct option (tied-)longest at most floor(35%); each correct-option length rank (0..3) count between floor(15%) and ceil(40%) of the file; no boilerplate in why[answer]; wrong-option why must not start with "Right"; why[answer] must not start with "Wrong" or "Incorrect". | `OK balance` |
| 5 | `for f in linux k8s network sre scale observability agentic; do node tests/rank-targets.js $f check \|\| break; done` | Each question's correct-option length rank equals its target and no other option has the same length as the correct option (no ties). | `OK all on target` per file |
| 6 | `LC_ALL=C grep -n '[^ -~]' data/*.js assets/*.js index.html README.md` | No non-ASCII characters in the shipped text. | No output |
| 7 | `node tests/check-sources.js` | Manual, needs network. Requests every unique `sources` url (GET, https only, up to 5 redirects, 10 s timeout, 4 in flight). Prints one line per url and a summary. Reachability only. Not part of `node --test`. | `checked N url(s): N ok, 0 failed`, exit 0 |

`npm test` runs gate 1 then the validator without --expect. `npm run test:final`
runs gate 1, `validate --expect 210`, and `acceptance` with no arguments.

The validator and acceptance gate accept `--data-dir <dir>` to read another directory of
bank files (default `data/`). File arguments are resolved by file name inside that
directory. Tests use this with temporary fixture directories, never with `data/`.

### What each gate enforces, in more detail

**Answer-position distribution (validate --expect 210).** For 210 questions,
each of positions A, B, C, D must be used between floor(0.18 * 210) = 37 and
ceil(0.32 * 210) = 68 times. The per-ID formula in acceptance fixes the exact
position anyway, so this is a second safety net.

**Correct-option longest cap.** Global: the correct option may be the longest (or
tied-longest) in at most 45% of questions in validate --expect. Per file, the stricter
balance gate allows at most floor(35%) of a file's questions.

**Length-rank spread (balance.js).** Length rank of the correct option = number of
options strictly shorter than it (0 = shortest, 3 = longest). Across a file, each rank
must appear in between floor(15%) and ceil(40%) of its questions. Historical example
(linux at 20 questions, before the sources step): each rank must appear 3 to 8 times.

**why[answer] is not boilerplate.** balance.js rejects why[answer] containing the
phrase "this option is the correct one". It rejects why[answer] that starts with "Wrong" or "Incorrect", and rejects a
wrong option's why that starts with "Right". No gate checks for a "Correct:" or "Wrong:"
prefix. validate.js only checks that each why entry has at least 20 characters. The
Correct:/Wrong: prefix in section 4 is an authoring rule, enforced by review.

**Sources gate (acceptance.js).** Every id in `NEW_IDS` must carry 1 to 3 valid https
sources. `NEW_IDS` is declared in tests/acceptance.js: L21-L30, K26-K30, N21-N30, S21-S30,
E16-E30, O16-O30, A16-A30 (80 ids). Legacy ids (the first 130 questions) need no sources.

**Link reachability (check-sources.js, manual).** Not a test. It needs network access and
proves reachability only. It follows redirects by hand, refuses any non-https hop, counts
only 2xx as ok, and times out each request after 10 s. At most 4 requests run at once.

### Measured facts (historical: the 130-question bank, before the sources step)

The block below is a historical snapshot. It describes the 130-question bank that the
current files still hold. It is not the target. Re-measure after authoring.

```
TOTAL 130
PER_FILE {"linux":20,"k8s":25,"network":20,"sre":20,"scale":15,"observability":15,"agentic":15}
CAT {"linux":20,"k8s":25,"network":20,"sre":20,"scale":15,"observability":15,"agentic":15}
PREFIX {"L":20,"K":25,"N":20,"S":20,"E":15,"O":15,"A":15}
DIFF {"hard":104,"expert":26}
COMPANY {"Apple-style":45,"Yahoo-style":39,"General":46}
ANSWER_DIST 33,33,31,33
CORRECT_IS_LONGEST_GLOBAL 34 26.2%
FILE linux n=20 rank(shortest..longest)=5,5,5,5 longest=5 cap=7
FILE k8s n=25 rank(shortest..longest)=6,6,6,7 longest=7 cap=8
FILE network n=20 rank(shortest..longest)=5,5,5,5 longest=5 cap=7
FILE sre n=20 rank(shortest..longest)=5,5,5,5 longest=5 cap=7
FILE scale n=15 rank(shortest..longest)=4,3,4,4 longest=4 cap=5
FILE observability n=15 rank(shortest..longest)=4,3,4,4 longest=4 cap=5
FILE agentic n=15 rank(shortest..longest)=4,3,4,4 longest=4 cap=5
TEXT linux nonascii_chars=0 backticks=0
TEXT k8s nonascii_chars=0 backticks=0
TEXT network nonascii_chars=0 backticks=0
TEXT sre nonascii_chars=0 backticks=0
TEXT scale nonascii_chars=0 backticks=0
TEXT observability nonascii_chars=0 backticks=0
TEXT agentic nonascii_chars=0 backticks=0
TAG_UNIQUE 420
FLOW_STEPS_MIN_MAX 5 8
COMMANDS_MIN_MAX 2 12
EXPLANATION_LEN_MIN_MAX 1169 2835
STEP_KINDS {"check":182,"cmd":289,"bad":147,"ok":137}
FIELDS ["answer","cat","commands","company","difficulty","explanation","flow","id","options","question","scenario","tags","title","why"]
UNIQUE_IDS 130
```

Gate outputs observed on the same tree (historical, 130-question bank):

```
node tests/validate.js --expect 130
answer distribution: 33,33,31,33; correct-is-longest: 34
OK: 130 questions validated across 7 file(s)

node tests/balance.js linux k8s network sre scale observability agentic
linux: correct-is-longest 5/20 (cap 7) rank-dist(shortest..longest)=5,5,5,5 want each 3..8
k8s: correct-is-longest 7/25 (cap 8) rank-dist(shortest..longest)=6,6,6,7 want each 3..10
network: correct-is-longest 5/20 (cap 7) rank-dist(shortest..longest)=5,5,5,5 want each 3..8
sre: correct-is-longest 5/20 (cap 7) rank-dist(shortest..longest)=5,5,5,5 want each 3..8
scale: correct-is-longest 4/15 (cap 5) rank-dist(shortest..longest)=4,3,4,4 want each 2..6
observability: correct-is-longest 4/15 (cap 5) rank-dist(shortest..longest)=4,3,4,4 want each 2..6
agentic: correct-is-longest 4/15 (cap 5) rank-dist(shortest..longest)=4,3,4,4 want each 2..6
OK balance

node --test tests/*.test.js   ->  # pass 36  # fail 0
```

## 6. How to add a question, or a whole new category

### 6a. Add or edit a question in an existing category

1. Pick the next free ID in the file (for example K26 after K25 in the 130-question
   set). Do not renumber. Ids in `NEW_IDS` (tests/acceptance.js) must also carry 1 to 3
   `sources` entries, one per public reference that inspired the scenario. Pick references
   you have read, and check that each url resolves with `node tests/check-sources.js`.
2. Write the question object following section 4. Set `answer` to the formula value
   for that ID, not to whatever position you like. Put the correct text in that slot.
3. Set the length of the four options to the target rank for that ID (see 6c).
4. Run gates 2 to 6 from section 5. Fix until each is green.
5. Get an independent technical review (section 7) before it is merged. A new or
   edited question is not done until that review has no open major issues.
6. Keep the file's existing order. Acceptance requires IDs in sequence.

### 6b. Add a whole new category (example key `newcat`, prefix `X`)

Checklist of every file to touch:

| # | File | Change |
| --- | --- | --- |
| 1 | `data/newcat.js` | New file with the `(window.SRE_Q = ...).push(...[ ... ]);` form, IDs X01..X30 (or the count you chose). Each question has `"cat": "newcat"`. |
| 2 | `index.html` | (a) Add a tab button in the `.tabs` group: `<button type="button" class="tab" data-testid="cat-newcat" aria-pressed="false">Label <span class="count" data-count="newcat"></span></button>`. (b) Add `<script src="data/newcat.js"></script>` after the last data script and before `assets/app.js`. |
| 3 | `assets/app.js` | (a) Add `newcat: 'Label'` to the `CAT_LABELS` map. (b) Add `'newcat'` to the `tabs` array inside `renderFilterState`. |
| 4 | `tests/validate.js` | Add to `ALL`, `CATS` (prefix letter), `FILE_CAT`, and `EXPECT_PER_FILE`. Update the global `--expect` number used by the gate command. |
| 5 | `tests/acceptance.js` | Add `newcat: ['X', 30]` to `SPEC`. Add the new ids to `NEW_RANGES` if they should require sources. |
| 6 | `tests/ui.test.js` | Add the key to the hard-coded tab list used by the "all seven category tabs" test and to the expected script order list in the "data scripts load in order" test. Add a tab-filter test for the new category, following the observability/agentic test. |
| 7 | `tests/balance.js` | No code change. Pass the new file name on the command line. |
| 8 | `tests/rank-targets.js` | No code change. Pass the new file name on the command line. |
| 8a | `tests/check-sources.js` | No code change. It loads every `data/*.js` file, so new sources are picked up automatically. |
| 9 | `package.json` | Update the `test:final` script's `--expect` number to the new total. |
| 10 | `index.html` meta description | Update the question count text ("210 questions") and the category list. |
| 11 | `README.md` | Update the category table, the question total, the layout list, the script-order block, and the validator commands. |
| 12 | `CONTEXT.md` (this file) | Update the category table, counts, script order, gate commands, and the measured block (re-run the verification). |

Then run gates 1 to 6 from section 5 with the new file name added to the lists.
Confirm that the only remaining "130" mentions are labelled historical snapshots.

### 6c. Rebalancing with rank-targets

The correct option's length rank is fixed by ID position using the pattern
`[3,1,0,2,0,3,2,1][(n-1) % 8]`. Rank 0 means the correct option is strictly shortest,
rank 3 strictly longest. Workflow:

1. `node tests/rank-targets.js <file>` prints one line per question: target rank, current
   rank, whether there is a tie, the four option lengths, the correct index, and OK or FIX.
2. Edit the distractors (not the correct option, unless necessary) to change lengths.
   Lengthen a distractor to push the correct option's rank down, shorten it to pull the
   rank up. Keep every distractor a plausible misconception.
3. Rerun with `check`. It exits 1 unless every question is on target with no ties.
4. Then run the balance and validate gates, which check the file-level spreads.

### 6d. Authoring rules (summary)

- Technical accuracy is priority one. Use only real flags, paths, metric names,
  defaults and API fields. If unsure of an exact value, say it in general terms.
- Company labels are style only. Never write that a question was asked at a company.
- Put the actual numbers from the scenario in the explanation and commands
  (for example "38G" or "2% error rate"). Commands must match the scenario evidence.
- Do not use emoji or pictograph characters. Keep ASCII. No backticks in data strings.
- Do not invent output that the scenario does not show.
- Do not edit files under `tests/` to make a question pass. A failing gate is a
  content problem to fix, or a blocker to report.

## 7. Content quality rules from independent technical review

### Defect classes that caused rejections

Reviews were run per file by an independent technical critic who had not written the
question. The classes below caused rejections or major-issue rounds. Check every new
question against them.

| Class | What it looked like | Fix pattern |
| --- | --- | --- |
| Unsupported claim | A statement about runtime or product behaviour with no basis (for example a signal-handling claim that differs by language runtime). | Scope it to the runtime or tool it applies to, or drop it. |
| Overgeneralised vendor claim | A tuning recommendation true for one database presented as universal (for example transparent huge pages advice generalised across databases). | Scope the claim to the product and note that others differ. |
| Wrong command, flag or metric name | A flag that does not exist, a sysctl key that is wrong, a metric name that is not what the tool emits. | Verify against the tool's documentation. Use the exact name. |
| Conflated mechanisms | Two different things treated as one (SYN queue vs accept queue; kubelet certificate rotation vs apiserver certificate; IPVS mode vs iptables mode; JVM -Xmx vs container memory percentage flags). | Separate them explicitly and state the scope of each. |
| Contradictory scenario evidence | Scenario says local disk but the explanation argues about NFS; or the OOM event is in one cgroup but the explanation assumes a global OOM. | Make the explanation and commands follow the scenario's stated evidence. |
| Overstrong conclusion | "Always", "never", "almost always" where the mechanism is conditional. | Qualify with the condition ("when the pool is saturated", "on Linux with default settings"). |
| Defensible distractor | A wrong option that a reasonable engineer would also accept given the scenario. | Make the distractor clearly wrong for the stated evidence, or make the scenario disambiguate. |
| Unsafe remediation | A fix that discards data, disables a safety control, or is risky without a precondition (for example truncating a live log without approval, or changing a production flag without a rollback). | Put the safe step first, state the precondition, and say what is irreversible. |
| Why, explanation or commands inconsistent with scenario | The why[] entry, explanation, or command list refers to a different fault, metric or host than the scenario. | Re-check every why[] entry and command against the scenario's evidence. |
| Arithmetic error | Wrong unit conversion, wrong Little's Law use, wrong burn-rate or budget math. | Recompute with explicit numbers in the explanation. Limit the question to what the math can answer (for example, average concurrency only). |
| Prompt-only control presented as security | A system-prompt instruction described as the defence against prompt injection or misuse. | Present prompts as one weak layer. The real controls are out-of-model: tool allowlists, least-privilege credentials, approval gates, budgets and monitoring. |

### Review workflow used

1. **Author.** Write the question against a per-ID specification line: scenario seed,
   the one correct-answer fact the correct option must state, and trap ideas for the
   three distractors.
2. **Independent technical critic.** A reviewer who did not write the question checks it
   against the classes above and marks each issue as blocker, major or minor.
3. **Fix.** The author fixes every blocker and major. Minor issues are fixed or noted.
4. **Confirm.** The critic re-reviews the changed questions. Repeat until there are no open
   major issues. Then run the gates in section 5.

Review history. The design plan was reviewed first; the final verdict was APPROVE after
14 plan issues were addressed. The question banks were then independently technically
reviewed in up to three rounds. Round 1 raised 36 major issues across the first five
banks. The remaining items were closed in rounds 2 and 3, and one late etcd verification
item was fixed. The observability bank (8 majors) and the agentic bank (5 majors) were
each reviewed in two rounds. Treat these as history. The workflow is the point.

Human review: the bank was produced with AI-assisted authoring and an automated
technical critic. Nothing in this repository records a human SRE sign-off. Treat the
content as study material and verify commands against your own environment.

## 8. UI behaviour summary

### Header
- Title and tagline.
- Score: "correct / answered" (accuracy of answered questions). Questions count: total.
- Progress bar: answered / total (role=progressbar with aria values).
- Theme toggle (label shows the other theme).
- Reset progress: asks for confirmation (window.confirm), then clears progress and the
  stored progress key.

### Filters (all combine with AND)
- Category tabs: All plus the 7 categories, each with a count in brackets.
- Difficulty select: Any, Hard, Expert.
- Company style select: Any, Apple-style, Yahoo-style, Walmart-style, General.
- Search box: case-insensitive match over ID, title, question text and tags.
- Toggles: "Unanswered only", "Review missed (N)", "Shuffle order".
- Empty state: "No questions match these filters." with a Clear filters button.

### Review missed
- Shows only questions answered incorrectly, in bank order.
- Those questions stay fully inspectable: verdict, per-option why, explanation,
  commands and diagram are all shown again.

### Shuffle
- Seeded Fisher-Yates ordering (mulberry32 PRNG). The seed is stored in localStorage
  under `sre-mcq-seed`, so the order is stable across reloads. Shuffle is off by default.

### Answer reveal
- Clicking an option (or pressing its key) locks the question. Revisiting shows the same
  result. A locked question cannot be changed.
- Option styling: the correct option is marked green with a "Correct" tag, and the chosen
  wrong option is marked red with a "Your answer" tag.
- Verdict banner (aria-live): "Correct. The answer is C." or
  "Not quite - correct answer is C."
- Per-option why text appears under each option.
- "How it works" explanation: the explanation split into paragraphs.
- "Inspired by public sources" block (only when the question has valid https sources):
  a note that scenarios are original and links are public references, then one link per
  source, opening in a new tab. Titles are text only.
- "Commands to run": each command in monospace with a Copy button (uses the
  Clipboard API; the button reads "Copied" briefly). If the Clipboard API is unavailable,
  the button does nothing.
- Answer diagram: in the right-hand panel at 980px and wider (sticky). Below the
  question card on narrower screens. Before answering, a placeholder asks the learner to pick
  an answer. After answering, it draws the flow as a numbered vertical list of nodes
  (HTML and CSS, not SVG), each with a kind label (CHECK, CMD, FAULT, OK), a short label and
  a one-sentence detail. Fault nodes are red, outcome nodes green. The reveal animation is
  CSS only and is disabled under prefers-reduced-motion.

### Navigation and the question list
- Previous / Next / Next unanswered buttons. Buttons disable at the ends of the list.
- Numbered dots for every question in the current filtered list, coloured
  unanswered / correct / wrong, with a legend. Clicking a dot opens that question.
- Deep link: `index.html#q=K05` opens question K05. An unknown ID falls back to the
  first question. Changing the hash also navigates.
- Set complete panel: appears when every question in the current filtered set is
  answered. Shows score, percentage, a bar per category, and a "Review missed (N)" button.

### Keyboard
| Key | Action |
| --- | --- |
| 1-4 or A-D | Answer the current question (ignored once answered) |
| N or Right arrow | Next |
| P or Left arrow | Previous |
| Enter | Next, but only after the current question is answered and focus is not on a button or link |

Shortcuts are ignored while focus is in an input, select or textarea, and when Ctrl,
Meta or Alt is held.

### Themes
- Dark is the default. Light is available from the toggle. The choice is stored under
  `sre-mcq-theme`.

### Storage behaviour
- Key: `sre-mcq-progress-v1`. Value: JSON object keyed by question ID, each entry
  `{ "choice": 0-3, "correct": true|false }`.
- On load, the stored object is normalised against the current bank. Unknown IDs and
  invalid choices are dropped. `correct` is recomputed from the answer key.
- If storage is blocked or throws, the app keeps progress in memory for the page session.
- Other stored keys: `sre-mcq-theme` (light or dark) and `sre-mcq-seed` (shuffle seed).

## 9. Deployment and git conventions

### GitHub Pages
- Source: the `main` branch, root folder (`/`). Set it under Settings, then Pages, then
  "Deploy from a branch".
- `.nojekyll` (an empty file at the repository root) stops GitHub Pages from running
  Jekyll, which would otherwise ignore some files. Keep it.
- No build step. What is in the repository is what is served.
- Target URL: https://iamshreeram.github.io/try-scenario/

### Verify locally
- Simplest: open `index.html` directly in a browser (file://). Everything works offline.
- Or serve the folder: `python3 -m http.server 8000` from the repository root, then open
  http://localhost:8000/ . Stop the server with Ctrl+C.
- Check the browser console for errors after load.

### Push process
1. Run the agent quickstart gates (below) and the UI tests.
2. Review the diff: `git status` and `git diff`.
3. Stage explicit paths only, for example `git add data/linux.js tests/validate.js`.
   Do not use `git add -A`, `git add .`, `git add -f` or `git commit -a`.
4. Check what is staged: `git diff --cached --name-only`. It should list only the intended
   paths.
5. Commit with a short, specific message. Use the maintainer's configured git identity.
6. Push: `git push origin main`.
7. Wait for the Pages build, then open the live URL and spot-check the changed question.

### Git conventions
- Small commits, one logical change each (for example one data file batch, or one UI fix).
- Never commit `node_modules/` or `package-lock.json`. Both are listed in `.gitignore`.
- Never commit local agent working-state folders. They are also listed in `.gitignore`.
  Stage by explicit path so they cannot slip in.
- Do not rewrite published history.

## 10. Decision log

- **Static site, no build.** GitHub Pages serves it directly, it works from file://, and
  there is nothing to install or break. Trade-off: no bundling or TypeScript.
- **One data file per category.** Each file is a plain script that appends to window.SRE_Q,
  so a category can be authored, reviewed and gated on its own, with small diffs. A new
  category is one file plus a few registration lines (section 6b).
- **Deterministic answer position and length rank by ID.** The answer index and the
  correct option's length rank follow fixed patterns from the ID number. The gates check
  them, so position bias and "the longest option is always right" cannot creep in unnoticed.
- **Length-rank gate.** Test-takers often pick the longest option. The balance and
  rank-targets gates force the correct option's length rank to spread across 0..3 and cap
  how often it is the longest.
- **Seven categories.** The first version had five categories and 100 questions. Two
  categories were added later to cover observability and agentic AI (sub-agents, tool use,
  MCP) because they are common interview areas for SRE roles.
- **Observability and agentic AI added after the initial 100.** The extension was a scope
  change requested after the first 100 questions were built and reviewed. The same schema,
  gates and review workflow were applied. The total was 130 at that point; it is now
  targeted at 210 (see the sources and count-target entries below).
- **Progress normalised on every load.** Storing only choices and recomputing correctness
  against the current bank means content fixes never leave stale right/wrong flags.
- **Diagram as HTML list, not SVG.** It stays accessible, selectable and styled by the same
  CSS variables. The only SVG in the page is the theme icon.
- **Company labels as style only.** Avoids implying real interview provenance.
- **Optional sources, rev 9 (step 40b).** Questions may list 1 to 3 public references. They
  are shown after answering, under a note that the scenario is original. Ids added after
  the 130-question set must have sources (`NEW_IDS`). Reachability is checked by a manual
  script, not by the offline test run, so the test suite never depends on the network.
- **Count target 210 (30 per category).** The target is set in the gates and the bank is complete (30 per category).

## 11. Known limitations and ideas for next steps

### Limitations
- The target bank is 210 questions across 7 categories (30 each). Some categories are narrow, and no category covers every topic in SRE.
- Progress is per browser (localStorage). There is no account, sync or export.
- UI tests run in jsdom, not in a real browser. Layout, sticky-panel and animation
  behaviour are checked by hand. The repository contains no automated browser test.
- Content was produced with AI-assisted authoring and an automated technical critic.
  No human SRE sign-off is recorded. Verify commands before relying on them.
- Company labels describe style only. Some categories were unbalanced by company in the
  130-question snapshot (for example agentic AI had 9 General questions and 3 each for the
  other two labels). Re-measure after authoring.
- Answer positions follow a fixed pattern per question ID within each bank, and the
  options are not shuffled at display time. An idea for next steps is a seeded per-question
  option shuffle that maps the chosen option back to the stored index.
- The correct option's length rank also follows a fixed pattern per question ID. Both
  deterministic patterns (answer position by id, correct-option length rank by id) remain
  after the sources change. The distribution gates keep the spread even, but they do not
  make answers unpredictable: someone working through a bank in order can still learn the
  pattern.
- This change does not shuffle options. Seeded option shuffling is the natural next step.
- Sources prove reachability only. A reachable page can still be irrelevant, and the
  checker needs network access, so it is run by hand, not in the offline gates.

### Ideas for next steps
- More banks (for example databases, incident management, capacity planning, CI/CD and
  release safety).
- Spaced repetition: schedule missed questions for review at increasing intervals.
- Timed mock-interview mode: a fixed number of questions with a clock and a summary.
- Internationalisation: move UI strings and question text into per-locale files.
- Export of missed questions (for example as Markdown or CSV) for offline study.
- An automated browser smoke test (for example a headless browser run against file://).
- A per-question "report an issue" link to a tracker.

## Agent quickstart

```
BEFORE ANY CHANGE, run these from the repository root and confirm they pass:

  1. node --test tests/*.test.js
  2. node tests/validate.js --expect 210   
  3. node tests/acceptance.js linux k8s network sre scale observability agentic   
  4. node tests/balance.js linux k8s network sre scale observability agentic
  5. for f in linux k8s network sre scale observability agentic; do node tests/rank-targets.js $f check || break; done
  6. LC_ALL=C grep -n '[^ -~]' data/*.js assets/*.js index.html README.md   (expect no output)

RULE: a new or edited question needs an independent technical review
(a reviewer who did not write it) with no open major issues before merge.
Never weaken, delete or work around a test to make a question pass.
Never commit node_modules/, package-lock.json or local agent state folders.
```

## Lessons module

- Entry points: `learn.html` (static page, no dependencies), `assets/learn.js` (UI controller), `assets/learn.css` (styles), `assets/diagram.js` (SVG renderer for lesson diagrams).
- Content: `lessons/*.js` holds 38 lessons grouped by module and track (glossary.js, ids.js, start-linux-storage.js, net-k8s.js, ebpf.js, mesh-sre-agentic.js, wild.js). `lessons/templates.md` is the authoring template.
- Public evidence: `lessons/wild-ledger.md` is the public-source ledger for WD01-WD04. Sources are public pages only; company statements are style notes, not interview provenance.
- Safety rule: commands are read-only by default. Root, changes-state and trace commands need a caution; trace commands need a bound and an overhead/sensitive-data caution.
- Validators: `node tests/lessons-validate.js --expect 38` (schema, command rules, diagram specs, ledger ids). `node tests/lessons-preview.js --out /tmp/lessons-preview.html` (static preview). `node tests/check-sources.js --lessons` (manual link check, network, not run by node --test).
- Lesson tests live in `tests/lessons*.test.js` and `tests/lessons.test.js`; run with `node --test tests/*.test.js`.
