// Packet City lesson diagrams. Plain ES5, no DOM sinks except createElementNS and textContent.
// Browser: window.SreDiagram. Node: module.exports. Contract: .ram-status/lessons-r1/DESIGN.md
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var KINDS = { actor: true, core: true, store: true, net: true, warn: true, tool: true, good: true };
  var CHAR_NODE = 7.6;
  var CHAR_TEXT = 6.4;
  var MARGIN = 4;
  var NODE_GAP = 8;
  var RECIP_OFFSET = 6;
  var LABEL_OFFSET = 14;
  var LABEL_H = 16;
  var ARROW = 8;
  var counter = 0;

  function isInt(v) {
    return typeof v === 'number' && isFinite(v) && Math.floor(v) === v;
  }

  function isStr(v) {
    return typeof v === 'string';
  }

  function center(n) {
    return { x: n.x + n.w / 2, y: n.y + n.h / 2 };
  }

  // Strict interior overlap of two rects.
  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  // Gap between two rects; negative when they overlap.
  function rectGap(a, b) {
    var gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
    var gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
    return Math.max(gx, gy);
  }

  function inBounds(x0, y0, x1, y1, W, H) {
    return x0 >= MARGIN && y0 >= MARGIN && x1 <= W - MARGIN && y1 <= H - MARGIN;
  }

  function labelWidth(text) {
    return text.length * CHAR_TEXT + 10;
  }

  // Line p + t*d against an axis-aligned rect. Returns [tEnter, tExit] or null.
  function slab(r, px, py, dx, dy) {
    var t0 = -Infinity;
    var t1 = Infinity;
    var pos = [px, py];
    var dir = [dx, dy];
    var lo = [r.x, r.y];
    var hi = [r.x + r.w, r.y + r.h];
    for (var i = 0; i < 2; i++) {
      if (Math.abs(dir[i]) < 1e-9) {
        if (pos[i] < lo[i] || pos[i] > hi[i]) return null;
      } else {
        var ta = (lo[i] - pos[i]) / dir[i];
        var tb = (hi[i] - pos[i]) / dir[i];
        if (ta > tb) {
          var sw = ta;
          ta = tb;
          tb = sw;
        }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return null;
      }
    }
    return [t0, t1];
  }

  // Centre line of a pair (shifted by s*6 along the normal), clipped to both node borders.
  // A is the id-sorted first node, B the second; fromIsA says the edge runs A -> B.
  function edgeSegment(A, B, s, fromIsA) {
    var cA = center(A);
    var cB = center(B);
    var dx = cB.x - cA.x;
    var dy = cB.y - cA.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) return null;
    var ux = dx / len;
    var uy = dy / len;
    var nx = -uy;
    var ny = ux;
    var px = cA.x + s * RECIP_OFFSET * nx;
    var py = cA.y + s * RECIP_OFFSET * ny;
    var ia = slab(A, px, py, ux, uy);
    var ib = slab(B, px, py, ux, uy);
    if (!ia || !ib) return null;
    var t1 = fromIsA ? ia[1] : ib[0];
    var t2 = fromIsA ? ib[0] : ia[1];
    return {
      x1: px + t1 * ux, y1: py + t1 * uy,
      x2: px + t2 * ux, y2: py + t2 * uy,
      nx: nx, ny: ny, s: s
    };
  }

  // True when the segment passes through the interior of rect r (0.5px inset).
  function segHitsRect(seg, r) {
    var inset = { x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 };
    var iv = slab(inset, seg.x1, seg.y1, seg.x2 - seg.x1, seg.y2 - seg.y1);
    if (!iv) return false;
    var lo = Math.max(iv[0], 0);
    var hi = Math.min(iv[1], 1);
    return lo < hi - 1e-9;
  }

  function orient(ax, ay, bx, by, cx, cy) {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  }

  // Proper crossing of two segments (shared endpoints do not count).
  function segmentsCross(p, q) {
    var d1 = orient(q.x1, q.y1, q.x2, q.y2, p.x1, p.y1);
    var d2 = orient(q.x1, q.y1, q.x2, q.y2, p.x2, p.y2);
    var d3 = orient(p.x1, p.y1, p.x2, p.y2, q.x1, q.y1);
    var d4 = orient(p.x1, p.y1, p.x2, p.y2, q.x2, q.y2);
    return d1 * d2 < 0 && d3 * d4 < 0;
  }

  // Geometry for every drawable edge (unknown refs and self edges are skipped).
  function edgeGeometry(edges, byId) {
    var dirs = Object.create(null);
    var valid = [];
    edges.forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      if (!byId[e.from] || !byId[e.to] || e.from === e.to) return;
      valid.push(e);
      dirs[JSON.stringify([e.from, e.to])] = true;
    });
    return valid.map(function (e) {
      var fromIsA = e.from < e.to;
      var A = fromIsA ? byId[e.from] : byId[e.to];
      var B = fromIsA ? byId[e.to] : byId[e.from];
      var recip = !!dirs[JSON.stringify([e.to, e.from])];
      var s = recip ? (fromIsA ? 1 : -1) : 0;
      var seg = edgeSegment(A, B, s, fromIsA);
      if (!seg) return null;
      var mx = (seg.x1 + seg.x2) / 2;
      var my = (seg.y1 + seg.y2) / 2;
      var out = {
        from: e.from, to: e.to,
        style: e.style === 'dashed' ? 'dashed' : 'solid',
        label: isStr(e.label) ? e.label : '',
        x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2,
        lx: mx, ly: my, labelRect: null
      };
      if (out.label) {
        out.lx = mx + s * LABEL_OFFSET * seg.nx;
        out.ly = my + s * LABEL_OFFSET * seg.ny;
        var lw = labelWidth(out.label);
        out.labelRect = { x: out.lx - lw / 2, y: out.ly - LABEL_H / 2, w: lw, h: LABEL_H };
      }
      return out;
    }).filter(Boolean);
  }

  // Checks each node; returns the nodes whose geometry is usable.
  function checkNodes(nodes, W, H, errors) {
    var seen = Object.create(null);
    var good = [];
    nodes.forEach(function (n, i) {
      if (!n || typeof n !== 'object') {
        errors.push('node ' + i + ' must be an object');
        return;
      }
      var name = isStr(n.id) && n.id !== '' ? n.id : 'at index ' + i;
      var geomOk = true;
      ['x', 'y', 'w', 'h'].forEach(function (f) {
        if (!isInt(n[f])) {
          errors.push('node ' + name + ' ' + f + ' must be a finite integer');
          geomOk = false;
        }
      });
      if (!isStr(n.id) || n.id === '') {
        errors.push('node ' + i + ' id must be a non-empty string');
      } else if (seen[n.id]) {
        errors.push('duplicate node id ' + n.id);
      } else {
        seen[n.id] = true;
      }
      if (!isStr(n.label) || n.label.length < 1 || n.label.length > 24) {
        errors.push('node ' + name + ' label must be 1 to 24 characters');
      }
      if (n.sub !== undefined && (!isStr(n.sub) || n.sub.length > 34)) {
        errors.push('node ' + name + ' sub must be a string of at most 34 characters');
      }
      if (!Object.prototype.hasOwnProperty.call(KINDS, n.kind)) {
        errors.push('node ' + name + ' kind must be actor, core, store, net, warn, tool or good');
      }
      if (!geomOk) return;
      if (isStr(n.label) && n.label.length * CHAR_NODE > n.w - 12) {
        errors.push('node ' + name + ' label is too wide for its width');
      }
      if (isStr(n.sub) && n.sub.length * CHAR_TEXT > n.w - 12) {
        errors.push('node ' + name + ' sub text is too wide for its width');
      }
      var need = n.sub !== undefined ? 46 : 30;
      if (n.h < need) {
        errors.push('node ' + name + ' height must be at least ' + need + 'px');
      }
      if (!inBounds(n.x, n.y, n.x + n.w, n.y + n.h, W, H)) {
        errors.push('node ' + name + ' is outside bounds (4px margin)');
      }
      good.push({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h });
    });
    for (var i = 0; i < good.length; i++) {
      for (var j = i + 1; j < good.length; j++) {
        if (rectGap(good[i], good[j]) < NODE_GAP) {
          errors.push('nodes ' + good[i].id + ' and ' + good[j].id + ' are closer than 8px');
        }
      }
    }
    return good;
  }

  // Checks edge references, styles, labels and geometry. Returns drawable edge geometry.
  function checkEdges(edges, nodes, good, W, H, errors, warnings) {
    var known = Object.create(null);
    nodes.forEach(function (n) {
      if (n && isStr(n.id) && n.id !== '') known[n.id] = true;
    });
    var dirSeen = Object.create(null);
    edges.forEach(function (e, i) {
      if (!e || typeof e !== 'object') {
        errors.push('edge ' + i + ' must be an object');
        return;
      }
      var name = e.from + ' to ' + e.to;
      if (!known[e.from] || !known[e.to]) {
        errors.push('edge ' + name + ' references an unknown node');
      }
      if (e.from === e.to) {
        errors.push('edge ' + name + ' is a self edge; it must join two different nodes');
      }
      if (e.style !== undefined && e.style !== 'solid' && e.style !== 'dashed') {
        errors.push('edge ' + name + ' style must be solid or dashed');
      }
      if (e.label !== undefined && (!isStr(e.label) || e.label.length > 18)) {
        errors.push('edge ' + name + ' label must be at most 18 characters');
      }
      var key = JSON.stringify([e.from, e.to]);
      if (dirSeen[key]) {
        errors.push('duplicate edge in the same direction: ' + name);
      }
      dirSeen[key] = true;
    });
    var byId = Object.create(null);
    good.forEach(function (n) {
      byId[n.id] = n;
    });
    var geos = edgeGeometry(edges, byId);
    geos.forEach(function (g) {
      var name = g.from + ' to ' + g.to;
      good.forEach(function (n) {
        if (n.id === g.from || n.id === g.to) return;
        if (segHitsRect(g, n)) {
          errors.push('edge ' + name + ' crosses node ' + n.id);
        }
      });
      if (!inBounds(g.x1, g.y1, g.x2, g.y2, W, H)) {
        errors.push('edge ' + name + ' segment is outside bounds (4px margin)');
      }
    });
    var labelled = geos.filter(function (g) { return g.labelRect; });
    labelled.forEach(function (g) {
      var r = g.labelRect;
      var name = g.from + ' to ' + g.to;
      if (!inBounds(r.x, r.y, r.x + r.w, r.y + r.h, W, H)) {
        errors.push('edge label ' + name + ' is outside bounds (4px margin)');
      }
      good.forEach(function (n) {
        if (rectsOverlap(r, n)) errors.push('edge label ' + name + ' overlaps node ' + n.id);
      });
    });
    for (var i = 0; i < labelled.length; i++) {
      for (var j = i + 1; j < labelled.length; j++) {
        if (rectsOverlap(labelled[i].labelRect, labelled[j].labelRect)) {
          errors.push('edge labels ' + labelled[i].from + ' to ' + labelled[i].to + ' and ' +
            labelled[j].from + ' to ' + labelled[j].to + ' overlap');
        }
      }
    }
    for (var p = 0; p < geos.length; p++) {
      for (var q = p + 1; q < geos.length; q++) {
        var a = geos[p];
        var b = geos[q];
        if (a.from === b.from || a.from === b.to || a.to === b.from || a.to === b.to) continue;
        if (segmentsCross(a, b)) {
          warnings.push('edges ' + a.from + ' to ' + a.to + ' and ' + b.from + ' to ' + b.to + ' cross');
        }
      }
    }
    return geos;
  }

  // Checks groups: bounds, label, must fully contain a node, no partial node overlap.
  function checkGroups(groups, good, W, H, errors, warnings) {
    var rects = [];
    groups.forEach(function (g, i) {
      if (!g || typeof g !== 'object') {
        errors.push('group ' + i + ' must be an object');
        return;
      }
      var name = isStr(g.label) ? g.label : 'at index ' + i;
      if (!isStr(g.label) || g.label.length > 30) {
        errors.push('group ' + name + ' label must be at most 30 characters');
      }
      var geomOk = true;
      ['x', 'y', 'w', 'h'].forEach(function (f) {
        if (!isInt(g[f])) {
          errors.push('group ' + name + ' ' + f + ' must be a finite integer');
          geomOk = false;
        }
      });
      if (!geomOk) return;
      if (!inBounds(g.x, g.y, g.x + g.w, g.y + g.h, W, H)) {
        errors.push('group ' + name + ' is outside bounds (4px margin)');
      }
      var contained = 0;
      good.forEach(function (n) {
        var inside = n.x >= g.x && n.y >= g.y && n.x + n.w <= g.x + g.w && n.y + n.h <= g.y + g.h;
        if (inside) {
          contained++;
        } else if (rectsOverlap(g, n)) {
          errors.push('group ' + name + ' partially overlaps node ' + n.id);
        }
      });
      if (contained === 0) {
        errors.push('group ' + name + ' must fully contain at least one node');
      }
      rects.push({ name: name, rect: g });
    });
    for (var i = 0; i < rects.length; i++) {
      for (var j = i + 1; j < rects.length; j++) {
        if (rectsOverlap(rects[i].rect, rects[j].rect)) {
          warnings.push('groups ' + rects[i].name + ' and ' + rects[j].name + ' overlap');
        }
      }
    }
  }

  function validateSpec(spec) {
    var errors = [];
    var warnings = [];
    if (!spec || typeof spec !== 'object') {
      errors.push('spec must be an object');
      return { errors: errors, warnings: warnings };
    }
    var W = spec.w;
    var H = spec.h;
    if (!isInt(W) || W < 320 || W > 960) errors.push('spec w must be an integer in range 320..960');
    if (!isInt(H) || H < 160 || H > 640) errors.push('spec h must be an integer in range 160..640');
    var nodes = Array.isArray(spec.nodes) ? spec.nodes : [];
    if (!Array.isArray(spec.nodes) || nodes.length < 2 || nodes.length > 14) {
      errors.push('nodes must be an array of 2 to 14 nodes');
    }
    var good = checkNodes(nodes, W, H, errors);
    var edges = Array.isArray(spec.edges) ? spec.edges : [];
    if (spec.edges !== undefined && !Array.isArray(spec.edges)) {
      errors.push('edges must be an array');
    }
    checkEdges(edges, nodes, good, W, H, errors, warnings);
    if (spec.groups !== undefined) {
      if (!Array.isArray(spec.groups)) {
        errors.push('groups must be an array');
      } else {
        checkGroups(spec.groups, good, W, H, errors, warnings);
      }
    }
    return { errors: errors, warnings: warnings };
  }

  // Pure geometry: node centres, clipped edge segments, label rects, groups.
  function layout(spec) {
    if (!spec || typeof spec !== 'object') throw new Error('layout: spec is required');
    var nodes = Array.isArray(spec.nodes) ? spec.nodes : [];
    var byId = Object.create(null);
    var outNodes = [];
    nodes.forEach(function (n) {
      if (!n || !isStr(n.id)) return;
      if (!isInt(n.x) || !isInt(n.y) || !isInt(n.w) || !isInt(n.h)) return;
      var c = center(n);
      var out = {
        id: n.id, x: n.x, y: n.y, w: n.w, h: n.h,
        label: n.label, sub: n.sub, kind: n.kind,
        cx: c.x, cy: c.y
      };
      byId[n.id] = out;
      outNodes.push(out);
    });
    var edges = Array.isArray(spec.edges) ? spec.edges : [];
    var outGroups = [];
    if (Array.isArray(spec.groups)) {
      spec.groups.forEach(function (g) {
        if (!g || !isInt(g.x) || !isInt(g.y) || !isInt(g.w) || !isInt(g.h)) return;
        outGroups.push({ label: g.label, x: g.x, y: g.y, w: g.w, h: g.h });
      });
    }
    return {
      width: spec.w,
      height: spec.h,
      nodes: outNodes,
      edges: edgeGeometry(edges, byId),
      groups: outGroups
    };
  }

  function makeEl(doc, name, attrs) {
    var el = doc.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (k) {
      el.setAttribute(k, String(attrs[k]));
    });
    return el;
  }

  function textEl(doc, cls, x, y, anchor, text) {
    var t = makeEl(doc, 'text', { 'class': cls, x: x, y: y, 'text-anchor': anchor });
    t.textContent = text;
    return t;
  }

  // Builds the SVG for diagram = {title, alt, spec}. Text is set with textContent only.
  function render(diagram, doc) {
    if (!diagram || !diagram.spec) throw new Error('render: diagram.spec is required');
    if (!doc || typeof doc.createElementNS !== 'function') throw new Error('render: a document is required');
    var L = layout(diagram.spec);
    counter += 1;
    var markerId = 'dg-arrow-' + counter;
    var svg = makeEl(doc, 'svg', {
      'class': 'dg-svg',
      viewBox: '0 0 ' + L.width + ' ' + L.height,
      role: 'img',
      'aria-label': isStr(diagram.alt) ? diagram.alt : ''
    });
    var title = makeEl(doc, 'title', {});
    title.textContent = isStr(diagram.title) ? diagram.title : '';
    svg.appendChild(title);
    var defs = makeEl(doc, 'defs', {});
    var marker = makeEl(doc, 'marker', {
      id: markerId, viewBox: '0 0 ' + ARROW + ' ' + ARROW, refX: ARROW, refY: ARROW / 2,
      markerWidth: ARROW, markerHeight: ARROW, markerUnits: 'userSpaceOnUse', orient: 'auto'
    });
    marker.appendChild(makeEl(doc, 'path', {
      'class': 'dg-arrow', d: 'M0,0 L' + ARROW + ',' + ARROW / 2 + ' L0,' + ARROW + ' z'
    }));
    defs.appendChild(marker);
    svg.appendChild(defs);
    L.groups.forEach(function (g) {
      svg.appendChild(makeEl(doc, 'rect', {
        'class': 'dg-group', x: g.x, y: g.y, width: g.w, height: g.h, rx: 8
      }));
      svg.appendChild(textEl(doc, 'dg-group-label', g.x + 8, g.y + 14, 'start', g.label));
    });
    L.edges.forEach(function (e) {
      var cls = e.style === 'dashed' ? 'dg-edge dg-dashed' : 'dg-edge';
      svg.appendChild(makeEl(doc, 'line', {
        'class': cls, x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2,
        'marker-end': 'url(#' + markerId + ')'
      }));
    });
    L.edges.forEach(function (e) {
      if (!e.labelRect) return;
      var r = e.labelRect;
      svg.appendChild(makeEl(doc, 'rect', {
        'class': 'dg-label-bg', x: r.x, y: r.y, width: r.w, height: r.h, rx: 3
      }));
      svg.appendChild(textEl(doc, 'dg-edge-label', e.lx, e.ly + 4, 'middle', e.label));
    });
    L.nodes.forEach(function (n) {
      var kind = Object.prototype.hasOwnProperty.call(KINDS, n.kind) ? n.kind : 'core';
      svg.appendChild(makeEl(doc, 'rect', {
        'class': 'dg-node dg-' + kind, x: n.x, y: n.y, width: n.w, height: n.h, rx: 8
      }));
      var hasSub = isStr(n.sub) && n.sub !== '';
      svg.appendChild(textEl(doc, 'dg-label', n.cx, hasSub ? n.cy - 2 : n.cy + 5, 'middle', n.label));
      if (hasSub) svg.appendChild(textEl(doc, 'dg-sub', n.cx, n.cy + 14, 'middle', n.sub));
    });
    return svg;
  }

  var api = { validateSpec: validateSpec, layout: layout, render: render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.SreDiagram = api;
})();

