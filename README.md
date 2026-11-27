# SRE Scenario MCQ

Hard, scenario-based multiple-choice practice for SRE interviews: Linux, Kubernetes,
networking and TCP, SRE practice, large-scale scenarios, observability, and agentic AI
(sub-agents and MCP). Pick an answer, see
instantly whether it is right, read why each option is right or wrong, then follow
the answer diagram of the failure path and the commands to run.

The site is plain HTML, CSS and JavaScript. There is no build step, no dependency,
no network call and no framework. It works opened straight from disk.

Educational content, use at your own risk.

Company labels (Apple-style / Yahoo-style / Walmart-style) describe scenario style and scale, not actual interview provenance.

## Run locally

Open `index.html` in a browser. That is all. Nothing needs to be installed or served.

Progress is stored in the browser's `localStorage` under the key `sre-mcq-progress-v1`.
If storage is blocked (private mode, strict settings), the app still works and keeps
progress for the current page session only.

## Features

- Filters by category, difficulty, company style, free-text search, unanswered only,
  and review missed. Filters combine.
- Optional seeded shuffle (the seed is stored, so the order is stable across reloads).
- Answers lock once chosen. Revisiting a question shows the result and the diagram.
- Deep links: `index.html#q=K05` opens question K05.
- Keyboard: `1`-`4` or `A`-`D` to answer, `N` / Right for next, `P` / Left for previous,
  Enter for next after answering. Shortcuts are ignored while typing in a field.
- Light and dark themes (dark by default), remembered per browser.
- Responsive: two columns from 980px wide (question on the left, sticky diagram on the
  right), stacked below that.

## Question bank

Questions live in `data/*.js`, one file per category. The bank holds 210 questions in
seven categories, 30 per category:

| File | Category | Questions | ID prefix |
| --- | --- | --- | --- |
| `data/linux.js` | Linux | 30 | `L` |
| `data/k8s.js` | Kubernetes | 30 | `K` |
| `data/network.js` | Network and TCP | 30 | `N` |
| `data/sre.js` | SRE practice | 30 | `S` |
| `data/scale.js` | Scale scenarios | 30 | `E` |
| `data/observability.js` | Observability | 30 | `O` |
| `data/agentic.js` | Agentic AI | 30 | `A` |

Each file appends question objects to `window.SRE_Q`. The full schema (fields, answer
index, `why` array, explanation, commands, and the flow diagram steps) is described in
`CONTEXT.md` at the repository root (the hand-off document); follow the existing entries in each file as the pattern.
Question IDs are a letter for the category plus two digits (`L01`, `K05`, `N13`, `S10`,
`E03`, `O07`, `A12`).

Each question may carry an optional `sources` field: a list of 1 to 3 public references
(`{ title, url }`, https only, no duplicate urls) that inspired the scenario. Questions
with ids added after the 130-question set (see `NEW_IDS` in `tests/acceptance.js`) must
have sources. Legacy ids need none. The explanation panel shows them under "Inspired by
public sources", with the note that scenarios are original and the links are public
references, not interview questions. Only https links are rendered as anchors.

Sources are checked by hand, not by the test run. `node tests/check-sources.js` requests
each unique source url (GET, https only, up to 5 redirects, 10 s timeout, 4 at a time)
and exits nonzero if any fails. It proves reachability only, not relevance, and needs
network access.

The page loads the data files in this order, before `assets/app.js`. If a data file is
missing, the others still load; the site simply shows fewer questions.

```html
<script src="assets/logic.js"></script>
<script src="data/linux.js"></script>
<script src="data/k8s.js"></script>
<script src="data/network.js"></script>
<script src="data/sre.js"></script>
<script src="data/scale.js"></script>
<script src="data/observability.js"></script>
<script src="data/agentic.js"></script>
<script src="assets/app.js"></script>
```

Check data files with the validator and the acceptance and balance gates (requires Node.js,
no install needed for these):

```sh
node tests/validate.js data/linux.js
node tests/validate.js --data-dir data --expect 210
node tests/acceptance.js linux k8s network sre scale observability agentic
node tests/balance.js linux k8s network sre scale observability agentic
```

`--data-dir <dir>` makes the validator and acceptance gate read the bank files from another
directory (default: `data/`). File arguments are resolved by file name inside that directory.

## Tests

Logic and UI behaviour tests use Node's built-in test runner and jsdom (a dev dependency):

```sh
npm install
node --test tests/*.test.js
```

## Deploy on GitHub Pages

1. Push the repository to GitHub (the `main` branch, root folder).
2. In the repository, go to Settings, then Pages.
3. Under "Build and deployment", set Source to "Deploy from a branch", Branch to `main`,
   folder to `/ (root)`, and save.
4. The site is served at `https://<user>.github.io/<repo>/`. No build step is needed.

## Lessons (learn.html)

A static, dependency-free lesson module: 38 short lessons in Linux, storage, networking, Kubernetes, SRE, eBPF, mesh and agentic AI, plus public-company practice notes (WD01-WD04). Open `learn.html` in a browser; it has no build step.

- Each lesson uses the Packet City analogy: a server is a city, the kernel is City Hall, processes are businesses.
- Commands are read-only by default. Any root, state-changing or tracing command is labelled and has a caution.
- The WD lessons use public pages only. Company statements are style notes, not interview provenance.

Run the checks from the repository root:

```sh
node tests/lessons-validate.js --expect 38
node tests/lessons-preview.js --out /tmp/lessons-preview.html
node tests/check-sources.js --lessons
```

## Layout

```
CONTEXT.md        hand-off document: scope, schema, gates and decisions
index.html        page shell and script order
learn.html        lessons page (static, no dependencies)
assets/style.css  styles (CSS variables, light and dark themes)
assets/logic.js   pure logic (filter, shuffle, grade, summarize, progress normalisation)
assets/app.js     UI controller (renders the question card, diagram, filters, shortcuts)
assets/learn.js   lessons UI controller
assets/learn.css  lessons styles
assets/diagram.js SVG diagram renderer for lessons
data/*.js         question banks
lessons/*.js      lesson data (glossary, ids, groups by module), plus wild-ledger.md
tests/            logic and UI tests, data and lesson validators, acceptance and balance gates, manual source checker
```
