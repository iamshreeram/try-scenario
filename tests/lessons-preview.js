#!/usr/bin/env node
// Static preview of lesson diagrams. Usage:
//   node tests/lessons-preview.js [--out /tmp/lessons-preview.html]
// Renders the built-in sample diagrams plus any lesson.diagram found in
// lessons/*.js (window.SRE_LESSONS) through assets/diagram.js into ONE static
// HTML page, once per theme (light, dark), using assets/style.css and assets/learn.css.
// validateSpec errors/warnings are printed and shown under each diagram.
// Exit 0 on success. Exit 1 only if a built-in sample has validateSpec errors,
// or assets/diagram.js is missing or does not export render/validateSpec.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const DIAGRAM_PATH = path.join(ROOT, 'assets', 'diagram.js');
const LESSONS_DIR = path.join(ROOT, 'lessons');
const STYLE_FILES = ['assets/style.css', 'assets/learn.css'];
const THEMES = ['light', 'dark'];
const DEFAULT_OUT = '/tmp/lessons-preview.html';

function parseArgs(argv) {
  let out = DEFAULT_OUT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') {
      if (!argv[i + 1]) throw new Error('--out needs a path');
      out = path.resolve(argv[++i]);
    } else {
      throw new Error(`unknown argument: ${argv[i]}`);
    }
  }
  return { out };
}

const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const node = (id, x, y, w, h, label, kind = 'core') => ({ id, x, y, w, h, label, kind });

// Built-in samples. Each has a name, title, alt text and a spec.
// Geometry follows assets/diagram.js: node label <= 24 chars (w >= len*7.6+12),
// sub <= 34 chars (w >= len*6.4+12), node h >= 46 with sub or 30 without,
// edge label <= 18 chars (rect w = len*6.4+10, h 16), node gap >= 8,
// horizontal edge gap >= label w + 8, vertical edge gap >= 28, 4px margin.
function builtinSamples() {
  const ALT = 'Diagram sample for the lesson preview; read the labels for the flow shown.';
  return [
    {
      name: 'linear 4-node',
      title: 'Linear flow',
      alt: 'Four boxes in a row show a request moving left to right through the stack.',
      spec: {
        w: 760, h: 200,
        nodes: [
          node('a', 20, 70, 120, 60, 'Client', 'actor'),
          node('b', 220, 70, 120, 60, 'Kernel'),
          node('c', 420, 70, 120, 60, 'Server', 'store'),
          node('d', 620, 70, 120, 60, 'Disk', 'net'),
        ],
        edges: [
          { from: 'a', to: 'b', label: 'read' },
          { from: 'b', to: 'c', label: 'send' },
          { from: 'c', to: 'd', label: 'write' },
        ],
      },
    },
    {
      name: 'branch 1->2',
      title: 'Branch',
      alt: ALT,
      spec: {
        w: 640, h: 240,
        nodes: [
          node('r', 260, 30, 120, 60, 'Root'),
          node('l', 60, 160, 120, 60, 'Left'),
          node('m', 460, 160, 120, 60, 'Right'),
        ],
        edges: [{ from: 'r', to: 'l' }, { from: 'r', to: 'm' }],
      },
    },
    {
      name: 'cycle of 3',
      title: 'Cycle',
      alt: ALT,
      spec: {
        w: 640, h: 240,
        nodes: [
          node('a', 260, 20, 120, 60, 'Start'),
          node('b', 480, 150, 120, 60, 'Next'),
          node('c', 40, 150, 120, 60, 'Last'),
        ],
        edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }],
      },
    },
    {
      name: 'grouped',
      title: 'Grouped nodes',
      alt: ALT,
      spec: {
        w: 560, h: 240,
        nodes: [
          node('a', 40, 70, 120, 60, 'Api'),
          node('b', 190, 70, 120, 60, 'Cache'),
          node('c', 420, 70, 120, 60, 'Db'),
        ],
        edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }],
        groups: [{ label: 'Zone', x: 20, y: 40, w: 320, h: 140 }],
      },
    },
    {
      name: 'horizontal reciprocal pair',
      title: 'Reciprocal pair with both labels',
      alt: ALT,
      spec: {
        w: 480, h: 200,
        nodes: [
          node('a', 20, 70, 120, 60, 'Client'),
          node('b', 260, 70, 120, 60, 'Server'),
        ],
        edges: [
          { from: 'a', to: 'b', label: 'syn' },
          { from: 'b', to: 'a', label: 'ack' },
        ],
      },
    },
    {
      // Node label 24 chars, sub 34 chars, edge label 18 chars (the true maxima).
      name: 'max-length labels 24/34/18',
      title: 'Long labels',
      alt: ALT,
      spec: {
        w: 680, h: 160,
        nodes: [
          Object.assign(node('a', 20, 50, 240, 60, 'Node Exporter Scrape Job'), { sub: 'Kubelet Pod Lifecycle Event Ledger' }),
          Object.assign(node('b', 420, 50, 240, 60, 'Container Runtimes'), { sub: 'Kubelet Pod Lifecycle Event Ledger' }),
        ],
        edges: [{ from: 'a', to: 'b', label: 'pod sandbox create' }],
      },
    },
    {
      // Nodes sit exactly on the 4px boundary margin; no edge labels.
      name: 'boundary-hugging nodes',
      title: 'Nodes at the 4px margin',
      alt: ALT,
      spec: {
        w: 320, h: 160,
        nodes: [
          node('e', 4, 4, 120, 60, 'Edge'),
          node('p', 196, 4, 120, 60, 'Peer'),
          node('o', 196, 96, 120, 60, 'Origin'),
        ],
        edges: [{ from: 'e', to: 'p' }, { from: 'p', to: 'o' }],
      },
    },
    {
      name: 'vertical flow 4-node',
      title: 'Vertical flow',
      alt: 'Four boxes stacked top to bottom show a request passing down through the tiers.',
      spec: {
        w: 320, h: 400,
        nodes: [
          node('a', 80, 20, 160, 60, 'Client', 'actor'),
          node('b', 80, 120, 160, 60, 'Balancer', 'net'),
          node('c', 80, 220, 160, 60, 'App Server'),
          node('d', 80, 320, 160, 60, 'Database', 'store'),
        ],
        edges: [
          { from: 'a', to: 'b', label: 'HTTP' },
          { from: 'b', to: 'c', label: 'proxy' },
          { from: 'c', to: 'd', label: 'query' },
        ],
      },
    },
    {
      name: '2x3 grid',
      title: 'Two rows of three',
      alt: ALT,
      spec: {
        w: 640, h: 260,
        nodes: [
          node('a', 20, 40, 160, 60, 'Ingress'),
          node('b', 240, 40, 160, 60, 'Gateway'),
          node('c', 460, 40, 160, 60, 'Service'),
          node('d', 20, 160, 160, 60, 'Cache', 'store'),
          node('e', 240, 160, 160, 60, 'Worker'),
          node('f', 460, 160, 160, 60, 'Queue', 'warn'),
        ],
        edges: [
          { from: 'a', to: 'b', label: 'read' },
          { from: 'b', to: 'c', label: 'send' },
          { from: 'd', to: 'e', label: 'read' },
          { from: 'e', to: 'f', label: 'send' },
        ],
      },
    },
  ];
}

// Loads lessons/*.js through vm with a window stub (same pattern as tests/validate.js).
// Missing directory or no files: returns []. A file that fails to run is reported and skipped.
function loadLessons() {
  if (!fs.existsSync(LESSONS_DIR)) return [];
  const files = fs.readdirSync(LESSONS_DIR).filter((f) => f.endsWith('.js')).sort();
  const lessons = [];
  for (const file of files) {
    const sandbox = { window: {} };
    try {
      const src = fs.readFileSync(path.join(LESSONS_DIR, file), 'utf8');
      vm.runInNewContext(src, sandbox, { timeout: 2000, filename: file });
    } catch (e) {
      console.error(`warning: lessons/${file} did not evaluate: ${e.message}`);
      continue;
    }
    if (Array.isArray(sandbox.window.SRE_LESSONS)) lessons.push(...sandbox.window.SRE_LESSONS);
  }
  return lessons;
}

function checkSpec(D, spec) {
  try {
    const r = D.validateSpec(spec) || {};
    return { errors: [...(r.errors || [])], warnings: [...(r.warnings || [])] };
  } catch (e) {
    return { errors: [`validateSpec threw: ${e.message}`], warnings: [] };
  }
}

function renderSvg(D, doc, item, theme) {
  try {
    return { html: D.render({ title: item.title, alt: item.alt, spec: item.spec }, doc).outerHTML, error: null };
  } catch (e) {
    return { html: '', error: `render failed (${theme}): ${e.message}` };
  }
}

function figureHtml(item, theme, rendered, v) {
  const issues = [
    ...v.errors.map((e) => `<li class="err">error: ${esc(e)}</li>`),
    ...v.warnings.map((w) => `<li class="warn">warning: ${esc(w)}</li>`),
  ];
  const list = issues.length
    ? `<ul class="validation">${issues.join('')}</ul>`
    : '<p class="validation ok">validateSpec: no errors or warnings</p>';
  const body = rendered.error ? `<p class="err">${esc(rendered.error)}</p>` : rendered.html;
  return `<figure class="preview-figure" data-theme-figure="${theme}">`
    + `<figcaption>${esc(item.name)}: ${esc(item.title)}</figcaption>`
    + body + list + '</figure>';
}

function pageHtml(sections) {
  const links = STYLE_FILES
    .map((rel) => `<link rel="stylesheet" href="${esc(pathToFileURL(path.join(ROOT, rel)).href)}">`)
    .join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<title>Packet City lesson diagram preview</title>' + links + '</head><body>'
    + '<h1>Packet City lesson diagram preview</h1>'
    + sections.join('\n') + '</body></html>\n';
}

function main() {
  const { out } = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(DIAGRAM_PATH)) {
    console.error('assets/diagram.js is missing; nothing to preview.');
    return 1;
  }
  const D = require(DIAGRAM_PATH);
  if (!D || typeof D.render !== 'function' || typeof D.validateSpec !== 'function') {
    console.error('assets/diagram.js must export render and validateSpec.');
    return 1;
  }

  const samples = builtinSamples().map((s) => ({ ...s, builtin: true }));
  const lessonItems = [];
  const diagram2Items = [];
  loadLessons().forEach((l) => {
    if (l && l.diagram && typeof l.diagram === 'object') {
      lessonItems.push({ name: `lesson ${l.id || '?'}`, title: l.diagram.title, alt: l.diagram.alt, spec: l.diagram.spec, builtin: false });
    }
    if (l && l.diagram2 && typeof l.diagram2 === 'object') {
      diagram2Items.push({ name: `lesson ${l.id || '?'} (when it breaks)`, title: l.diagram2.title, alt: l.diagram2.alt, spec: l.diagram2.spec, builtin: false });
    }
  });
  console.log(`diagram2 figures: ${diagram2Items.length}`);
  const items = [...samples, ...lessonItems, ...diagram2Items];

  // Validate once per item and print results next to each diagram name.
  const checks = new Map();
  let sampleFailed = false;
  for (const item of items) {
    const v = checkSpec(D, item.spec);
    checks.set(item, v);
    for (const e of v.errors) console.log(`${item.name}: error: ${e}`);
    for (const w of v.warnings) console.log(`${item.name}: warning: ${w}`);
    if (v.errors.length && item.builtin) sampleFailed = true;
  }

  // One shared document so every render gets unique marker ids.
  const doc = new JSDOM('<!doctype html><html><body></body></html>').window.document;
  const sections = THEMES.map((theme) => {
    const figures = items.map((item) => {
      const rendered = renderSvg(D, doc, item, theme);
      if (rendered.error) console.error(rendered.error);
      return figureHtml(item, theme, rendered, checks.get(item));
    });
    return `<section data-theme="${theme}" id="theme-${theme}"><h2>${theme} theme</h2>\n`
      + figures.join('\n') + '\n</section>';
  });

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, pageHtml(sections), 'utf8');
  console.log(`wrote ${out} (${items.length} diagrams x ${THEMES.length} themes)`);
  if (sampleFailed) {
    console.error('built-in sample failed validateSpec.');
    return 1;
  }
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
