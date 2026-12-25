// Diagram layout: pure geometry for the typed lesson diagrams (app/core/diagram.js). No DOM. Each function takes the
// block's spec, a text measurer and the width it may use, and returns boxes, paths and label positions in px. The
// renderer (app/views/diagram.js) draws exactly this as SVG; the gate (diagramIssues) runs it to prove a spec renders.
//
// Flow and architecture use a small layered layout (Sugiyama style): cycles broken by a DFS, longest-path layers,
// dummy nodes for long edges, crossings minimised exhaustively for these tiny graphs (barycentre sweeps past a cap),
// then layers placed left to right (or top to bottom when that fits the width better).

import { along, at, labelFaults, arrowFaults, CLEAR } from './arrow-clear.js';
import { layoutChart } from './chart-parts.js';

export const FONT = {
  label: { size: 14, weight: 600 },
  sub: { size: 12, mono: true },
  edge: { size: 12, weight: 500 },
  head: { size: 11, weight: 600, mono: true },
  small: { size: 12, weight: 500 },
  code: { size: 12, mono: true },
};
const LH = { label: 18, sub: 16, edge: 15, head: 14, code: 18 };

// A width estimate close to Figtree / JetBrains Mono. The browser passes a canvas-based measurer instead.
export function approxMeasure(text, f = {}) {
  const size = f.size || 13;
  const s = String(text ?? '');
  if (f.mono) return s.length * size * 0.6;
  let w = 0;
  for (const ch of s) {
    if (/[A-Z]/.test(ch)) w += /[MW]/.test(ch) ? 0.82 : /[IJ]/.test(ch) ? 0.3 : 0.64;
    else if (/[a-z]/.test(ch)) w += /[ijlft]/.test(ch) ? 0.3 : /[mw]/.test(ch) ? 0.8 : 0.53;
    else if (/[0-9]/.test(ch)) w += 0.57;
    else if (ch === ' ') w += 0.25;
    else if (/[.,:;'|!]/.test(ch)) w += 0.26;
    else w += 0.55;
  }
  return w * size * (f.weight >= 600 ? 1.04 : 1);
}

// Wrap to at most `maxLines`, balancing two lines ("Wikipedia's" / "authoritative server", not a lone last word).
export function wrapText(text, max, font, measure = approxMeasure, maxLines = 2) {
  const s = String(text ?? '').trim();
  if (!s) return [''];
  if (measure(s, font) <= max || maxLines < 2) return [s];
  const words = s.split(/\s+/);
  if (words.length === 1) return [s];
  if (maxLines === 2 || words.length === 2) {
    let best = null;
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' '), b = words.slice(k).join(' ');
      const w = Math.max(measure(a, font), measure(b, font));
      if (!best || w < best.w) best = { w, lines: [a, b] };
    }
    return best.lines;
  }
  const lines = [];
  let cur = '';
  for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (!cur || measure(t, font) <= max) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  return lines.length > maxLines ? [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(' ')] : lines;
}
const widest = (lines, font, measure) => Math.max(0, ...lines.map((l) => measure(l, font)));
const r1 = (x) => Math.round(x * 10) / 10;

// ── geometry helpers ────────────────────────────────────────────────────────────────────────────────────────────────
function arrowHead(tip, from, len = 8, half = 4.5) {
  const dx = tip.x - from.x, dy = tip.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  const bx = tip.x - ux * len, by = tip.y - uy * len;
  return { points: [[tip.x, tip.y], [bx - uy * half, by + ux * half], [bx + uy * half, by - ux * half]].map(([x, y]) => [r1(x), r1(y)]), base: { x: bx, y: by } };
}
const pt = (x, y) => ({ x, y });
const bez = (p0, c1, c2, p1, t) => {
  const u = 1 - t;
  return pt(u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x, u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y);
};
// A smooth path through points, leaving and entering along the main axis.
function smoothPath(points, horizontal) {
  const segs = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const k = horizontal ? (b.x - a.x) * 0.5 : (b.y - a.y) * 0.5;
    const c1 = horizontal ? pt(a.x + k, a.y) : pt(a.x, a.y + k);
    const c2 = horizontal ? pt(b.x - k, b.y) : pt(b.x, b.y - k);
    segs.push([a, c1, c2, b]);
  }
  const d = segs.map(([a, c1, c2, b], i) => `${i ? '' : `M${r1(a.x)},${r1(a.y)}`}C${r1(c1.x)},${r1(c1.y)} ${r1(c2.x)},${r1(c2.y)} ${r1(b.x)},${r1(b.y)}`).join('');
  return { d, segs };
}
const overlap = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

// ── layered graph: flow and architecture ────────────────────────────────────────────────────────────────────────────
function permutations(a) {
  if (a.length <= 1) return [a.slice()];
  const out = [];
  a.forEach((x, i) => { for (const p of permutations([...a.slice(0, i), ...a.slice(i + 1)])) out.push([x, ...p]); });
  return out;
}

function buildGraph(spec) {
  const nodes = spec.nodes || [];
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (spec.edges || []).map((e, i) => ({ ...e, i })).filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  // a request / response pair (a → b and b → a) is drawn as two parallel arrows and laid out as one edge
  for (const e of edges) {
    const twin = edges.find((x) => x !== e && x.from === e.to && x.to === e.from && !x.pairOf && !e.pairOf && x.i < e.i);
    if (twin) e.pairOf = twin.i;
  }
  const lay = edges.filter((e) => e.pairOf == null);
  // break cycles: a DFS in input order reverses edges that point back up the stack
  const state = {};
  const out = Object.fromEntries(nodes.map((n) => [n.id, []]));
  for (const e of lay) out[e.from].push(e);
  const dfs = (id) => { state[id] = 1; for (const e of out[id]) { if (state[e.to] === 1) e.back = true; else if (!state[e.to]) dfs(e.to); } state[id] = 2; };
  for (const n of nodes) if (!state[n.id]) dfs(n.id);
  const dag = lay.map((e) => (e.back ? { ...e, from: e.to, to: e.from } : e));
  const preds = Object.fromEntries(nodes.map((n) => [n.id, []]));
  const succs = Object.fromEntries(nodes.map((n) => [n.id, []]));
  for (const e of dag) { preds[e.to].push(e.from); succs[e.from].push(e.to); }
  const layer = {};
  const depth = (id) => (layer[id] ??= preds[id].length ? 1 + Math.max(...preds[id].map(depth)) : 0);
  nodes.forEach((n) => depth(n.id));
  // pull a source next to its first successor, so it does not sit far left with a long edge
  for (const n of nodes) if (!preds[n.id].length && succs[n.id].length) layer[n.id] = Math.max(layer[n.id], Math.min(...succs[n.id].map((s) => layer[s])) - 1);
  return { nodes, edges, dag, layer };
}

function orderLayers(nodes, dag, layer, groups) {
  const n = Math.max(0, ...Object.values(layer)) + 1;
  const layers = Array.from({ length: n }, () => []);
  const idx = Object.fromEntries(nodes.map((x, i) => [x.id, i]));
  for (const x of nodes) layers[layer[x.id]].push(x.id);
  // dummy nodes for edges that span more than one layer
  const chains = new Map();
  for (const e of dag) {
    const span = layer[e.to] - layer[e.from];
    const chain = [e.from];
    for (let k = 1; k < span; k++) { const key = `~${e.i}.${k}`; layers[layer[e.from] + k].push(key); idx[key] = idx[e.from] + 0.5; chain.push(key); }
    chain.push(e.to);
    chains.set(e.i, chain);
  }
  const links = [];
  for (const chain of chains.values()) for (let k = 0; k < chain.length - 1; k++) links.push([chain[k], chain[k + 1]]);
  const groupOf = {};
  (groups || []).forEach((g, gi) => g.nodes.forEach((id) => { groupOf[id] = gi; }));
  const pos = {};
  const cost = (ls) => {
    ls.forEach((l) => l.forEach((id, i) => { pos[id] = i; }));
    let c = 0;
    for (let i = 0; i < links.length; i++) for (let j = i + 1; j < links.length; j++) {
      const [a1, b1] = links[i], [a2, b2] = links[j];
      if (lay(a1) !== lay(a2)) continue;
      if ((pos[a1] - pos[a2]) * (pos[b1] - pos[b2]) < 0) c += 10;
    }
    // group members stay together in each layer, and groups keep one order across layers
    for (const l of ls) {
      const seen = new Set();
      let last = null;
      for (const id of l) { const g = groupOf[id]; if (g !== last) { if (g != null && seen.has(g)) c += 100; if (g != null) seen.add(g); last = g; } }
    }
    for (const l of ls) l.forEach((id, i) => { if (!id.startsWith('~')) c += Math.abs(i - rankIn(l, id)) * 0.01; });
    return c;
  };
  const layOf = {};
  layers.forEach((l, li) => l.forEach((id) => { layOf[id] = li; }));
  const lay = (id) => layOf[id];
  const rankIn = (l, id) => [...l].sort((a, b) => idx[a] - idx[b]).indexOf(id);
  layers.forEach((l) => l.sort((a, b) => idx[a] - idx[b]));
  const total = layers.reduce((a, l) => a * permutations(l).length, 1);
  if (total <= 20000) {
    let best = null;
    const opts = layers.map(permutations);
    const pick = new Array(layers.length);
    const walk = (k) => {
      if (k === layers.length) { const c = cost(pick); if (!best || c < best.c - 1e-9) best = { c, ls: pick.map((x) => x.slice()) }; return; }
      for (const o of opts[k]) { pick[k] = o; walk(k + 1); }
    };
    walk(0);
    return { layers: best.ls, chains };
  }
  // barycentre sweeps for anything larger (the gate keeps diagrams small, so this is a fallback)
  for (let it = 0; it < 6; it++) {
    for (let li = 1; li < layers.length; li++) {
      layers[li - 1].forEach((id, i) => { pos[id] = i; });
      const bary = (id) => { const ps = links.filter(([, b]) => b === id).map(([a]) => pos[a]); return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : idx[id]; };
      layers[li].sort((a, b) => bary(a) - bary(b));
    }
  }
  return { layers, chains };
}

const ARCH_ICON = 30;
export const TALL = { tile: 46, top: 14 };  // a node that stands: its sign above its name (TALL.tile the sign's box, top the space over it)

function sizeNode(n, kind, measure, horizontal, tall) {
  const maxW = tall ? 104 : horizontal ? 150 : 168;
  const lines = wrapText(n.label, maxW, FONT.label, measure);
  const sub = n.sub ? String(n.sub) : '';
  const textW = Math.max(widest(lines, FONT.label, measure), sub ? measure(sub, FONT.sub) : 0);
  const textH = lines.length * LH.label + (sub ? LH.sub + 2 : 0);
  if (tall && kind === 'architecture') return { lines, sub, w: Math.ceil(Math.max(96, textW + 24 + (n.count > 1 ? 20 : 0))), h: TALL.top + TALL.tile + 8 + textH + 14, textW };
  if (kind === 'architecture') {
    const w = Math.max(116, 14 + ARCH_ICON + 10 + textW + 16 + (n.count > 1 ? 26 : 0));
    return { lines, sub, w: Math.ceil(w), h: Math.max(56, textH + 24), textW };
  }
  const padX = n.shape === 'pill' ? 22 : 16;
  return { lines, sub, w: Math.ceil(Math.max(84, textW + 2 * padX)), h: Math.max(42, textH + 20), textW };
}

// tall: for a picture of few boxes in a large room: the sign over the name, and the words on the arrows in short lines
// panel: the room it has { w, h }. There an arrow that can't be read (core/arrow-clear.js) is mended by standing the
// rows or columns, or the boxes in them, further apart, but never wider than the panel: letters keep their size. A fixed
// list of tries, so it ends; if none will do, the best of them is given, with how many are wrong. Without a panel the
// boxes stand apart only until no words lie on other words.
const APART = [[0, 0], [12, 0], [0, 24], [24, 0], [12, 24], [40, 0], [0, 48], [24, 48], [64, 0], [0, 80], [32, 80], [96, 0], [0, 120], [52, 120], [80, 170], [-12, 0], [-22, 0], [-22, 24], [-22, 48]]; // [between rows or columns (less: the words go beside), between boxes]
// which of two laid-out drawings the panel is better given: it fits across (else its letters shrink), every arrow reads,
// it stands whole, and its letters are the larger
const larger = (L, panel) => Math.min(bigOf(L), panel.w / L.width, panel.h / L.height);
const scoreIn = (L, panel) => [L.width > panel.w ? 1 : 0, L.faults, Math.max(0, L.height - panel.h), -Math.round(larger(L, panel) * 25), L.beside];
const better = (x, y, panel) => { const p = scoreIn(x, panel), q = scoreIn(y, panel); const k = p.findIndex((v, i) => v !== q[i]); return k >= 0 && p[k] < q[k]; };
function placeGraph(g, spec, kind, measure, orient, { tall = false, snug = 0, short = false, panel = null } = {}) {
  let best = null;
  for (const [stretch, more] of APART) {
    if (!panel && stretch) continue;
    // rows closer than usual are only to get a tall drawing whole: they mean nothing where no arrow has words
    if (stretch < 0 && (!g.edges.some((e) => e.label) || (!best.faults && best.width <= panel.w && best.height <= panel.h))) continue;
    const L = placeOnce(g, spec, kind, measure, orient, tall, more, snug, stretch, short, panel);
    if (!panel) {
      const words = L.edges.map((e) => e.label).filter(Boolean);
      if (!words.some((a, i) => words.slice(i + 1).some((b) => overlap(a, b)))) return L;
      best ||= L;
      continue;
    }
    L.faults = arrowFaults(L).length;
    // no try can do better than one where all reads, at its largest, with every word on its own line
    if (!L.faults && !L.beside && larger(L, panel) >= bigOf(L)) return L;
    if (!best || better(L, best, panel)) best = L;
  }
  return best;
}
function placeOnce(g, spec, kind, measure, orient, tall, more, snug, stretch, short, panel) {
  const H = orient === 'LR';
  const groups = (kind === 'architecture' ? spec.zones : spec.groups) || [];
  const { layers, chains } = (g.order ||= orderLayers(g.nodes, g.dag, g.layer, groups));
  const sized = Object.fromEntries(g.nodes.map((n) => [n.id, { ...n, ...sizeNode(n, kind, measure, H, tall) }]));
  // the closest way: boxes less padded and a thinner edge round the whole
  if (snug === 2) for (const x of Object.values(sized)) x.h = Math.max(36, x.h - 10);
  const labelBox = (e) => {
    if (!e.label) return null;
    const lines = wrapText(e.label, tall || short ? 70 : 130, FONT.edge, measure, tall || short ? 3 : 2);
    return { lines, w: Math.ceil(widest(lines, FONT.edge, measure) + 14), h: lines.length * LH.edge + 7 };
  };
  const lbl = Object.fromEntries(g.edges.map((e) => [e.i, labelBox(e)]));
  const groupOf = {};
  groups.forEach((gr, gi) => gr.nodes.forEach((id) => { groupOf[id] = gi; }));
  // main-axis size of each layer, then the gap after it (room for the widest label crossing that gap)
  const mainSize = (id) => (id.startsWith('~') ? 0 : H ? sized[id].w : sized[id].h);
  const crossSize = (id) => {
    if (!id.startsWith('~')) return H ? sized[id].h : sized[id].w;
    const e = g.edges.find((x) => x.i === +id.slice(1).split('.')[0]);
    const b = lbl[e.i];
    return b ? (H ? b.h : b.w) : 6;
  };
  const layerMain = layers.map((l) => Math.max(0, ...l.map(mainSize)));
  const GPAD_ = 14, GLABEL_ = 22;
  const gapAfter = layers.map((_, li) => {
    if (li === layers.length - 1) return 0;
    let need = H ? (tall || snug ? 54 : 64) : [52, 34, 30][snug || 0];
    for (const e of g.edges) {
      const chain = chains.get(e.pairOf ?? e.i) || [];
      const a = g.layer[chain[0]], b = g.layer[chain[chain.length - 1]];
      if (chain.length !== 2 || Math.min(a, b) !== li) continue;
      const box = lbl[e.i];
      if (!box) continue;
      const twin = g.edges.find((x) => x.pairOf === (e.pairOf ?? e.i) || (e.pairOf != null && x.i === e.pairOf));
      // the words, a clear piece of line on both sides of them, the head, and the arrow's little distance from each box
      const room = 2 * CLEAR + 14;
      need = Math.max(need, H ? box.w + room : (twin && !panel ? 2 * box.h + 20 : box.h + room));
    }
    // top to bottom: the next layer's group label and the groups' padding sit in this gap too
    if (!H) need += (layers[li].some((id) => groupOf[id] != null) ? GPAD_ : 0) + (layers[li + 1].some((id) => groupOf[id] != null) ? GPAD_ + GLABEL_ : 0);
    return need + stretch;
  });
  const mainAt = [];
  let m = 0;
  layers.forEach((_, li) => { mainAt[li] = m; m += layerMain[li] + gapAfter[li]; });
  // cross-axis stacking, with room for group labels and padding around groups
  const GAP = (H ? 22 : 26) + more, GPAD = 14, GLABEL = 22;
  const crossAt = {};
  let maxCross = 0;
  const spans = layers.map((l) => {
    let c = 0;
    let prevG = null;
    const at = {};
    l.forEach((id, i) => {
      const gr = groupOf[id] ?? null;
      if (i > 0) c += GAP;
      if (gr !== prevG) { if (prevG != null) c += GPAD; if (gr != null) c += GPAD + (H ? GLABEL : 0); }
      at[id] = c;
      c += crossSize(id);
      prevG = gr;
    });
    if (prevG != null) c += GPAD;
    maxCross = Math.max(maxCross, c);
    return { at, size: c };
  });
  layers.forEach((l, li) => { const off = (maxCross - spans[li].size) / 2; l.forEach((id) => { crossAt[id] = spans[li].at[id] + off; }); });
  const M = snug === 2 ? 4 : 20;
  const topPad = !H && groups.length ? GLABEL : 0;
  const box = (id) => {
    const li = g.layer[id] ?? +layers.findIndex((l) => l.includes(id));
    const ms = mainSize(id), cs = crossSize(id);
    const main = mainAt[li] + (layerMain[li] - ms) / 2;
    return H ? { x: M + main, y: M + topPad + crossAt[id], w: ms, h: cs } : { x: M + crossAt[id], y: M + topPad + main, w: cs, h: ms };
  };
  const nodeOut = g.nodes.map((n) => ({ key: `n:${n.id}`, id: n.id, type: n.type, shape: n.shape, count: n.count, step: n.step, lines: sized[n.id].lines, sub: sized[n.id].sub, ...box(n.id) }));
  const byId = Object.fromEntries(nodeOut.map((n) => [n.id, n]));
  for (const l of layers) for (const id of l) if (id.startsWith('~')) byId[id] = { id, ...box(id), dummy: true };
  // ports: spread the edges leaving or entering one side of a node
  const sideOf = {};
  const port = (id, side, key, other) => { (sideOf[`${id}|${side}`] ||= []).push({ key, other }); };
  const drawn = g.edges.map((e) => {
    const chain = chains.get(e.pairOf ?? e.i);
    const forward = e.pairOf == null;
    const path = forward ? chain : [...chain].reverse();
    return { e, path: e.back && forward ? [...chain].reverse() : (e.pairOf != null && g.edges.find((x) => x.i === e.pairOf)?.back ? [...path].reverse() : path) };
  });
  for (const d of drawn) {
    const a = d.path[0], b = d.path[d.path.length - 1];
    const aOut = H ? (byId[d.path[1]].x >= byId[a].x ? 'r' : 'l') : (byId[d.path[1]].y >= byId[a].y ? 'b' : 't');
    const bIn = H ? (byId[d.path[d.path.length - 2]].x <= byId[b].x ? 'l' : 'r') : (byId[d.path[d.path.length - 2]].y <= byId[b].y ? 't' : 'b');
    d.aSide = aOut; d.bSide = bIn;
    port(a, aOut, d.e.i, d.path[1]); port(b, bIn, d.e.i, d.path[d.path.length - 2]);
  }
  const portXY = (id, side, key) => {
    const nb = byId[id];
    const list = sideOf[`${id}|${side}`] || [];
    const sorted = [...list].sort((p, q) => (H ? byId[p.other].y + byId[p.other].h / 2 - (byId[q.other].y + byId[q.other].h / 2) : byId[p.other].x + byId[p.other].w / 2 - (byId[q.other].x + byId[q.other].w / 2)) || p.key - q.key);
    // a pair of twin edges shares one slot, offset to either side of it
    const slots = [];
    for (const p of sorted) { const e = g.edges.find((x) => x.i === p.key); const root = e.pairOf ?? e.i; if (!slots.includes(root)) slots.push(root); }
    const e = g.edges.find((x) => x.i === key);
    const root = e.pairOf ?? e.i;
    const k = slots.indexOf(root), n = slots.length;
    const span = H ? nb.h : nb.w;
    const step = Math.min(16, span / (n + 1));
    let off = (k - (n - 1) / 2) * step;
    const hasTwin = g.edges.some((x) => x.pairOf === root) || e.pairOf != null;
    if (hasTwin) off += (e.pairOf == null ? -1 : 1) * 6;
    if (side === 'r') return pt(nb.x + nb.w, nb.y + nb.h / 2 + off);
    if (side === 'l') return pt(nb.x, nb.y + nb.h / 2 + off);
    if (side === 'b') return pt(nb.x + nb.w / 2 + off, nb.y + nb.h);
    return pt(nb.x + nb.w / 2 + off, nb.y);
  };
  const edgeOut = drawn.map(({ e, path, aSide, bSide }) => {
    const start = portXY(path[0], aSide, e.i);
    const end = portXY(path[path.length - 1], bSide, e.i);
    const mids = path.slice(1, -1).map((id) => { const b = byId[id]; const tw = e.pairOf != null || g.edges.some((x) => x.pairOf === e.i); const o = tw ? (e.pairOf == null ? -6 : 6) : 0; return H ? pt(b.x, b.y + b.h / 2 + o) : pt(b.x + b.w / 2 + o, b.y); });
    const dir = e.dir || (kind === 'flow' ? 'forward' : 'forward');
    const GAPPX = 3;
    const shift = (p, side, d) => (side === 'r' ? pt(p.x + d, p.y) : side === 'l' ? pt(p.x - d, p.y) : side === 'b' ? pt(p.x, p.y + d) : pt(p.x, p.y - d));
    const s0 = shift(start, aSide, GAPPX + (dir === 'both' ? 8 : 0));
    const e0 = shift(end, bSide, GAPPX + (dir !== 'none' ? 8 : 0));
    const pts = [s0, ...mids, e0];
    const { d, segs } = smoothPath(pts, H);
    const head = dir !== 'none' ? arrowHead(shift(end, bSide, GAPPX), e0).points : null;
    const tail = dir === 'both' ? arrowHead(shift(start, aSide, GAPPX), s0).points : null;
    return { key: `e:${e.i}`, i: e.i, from: e.from, to: e.to, d, head, tail, label: null, dashed: !!(e.dashed || e.async), step: e.step };
  });
  const groupOut = groups.map((gr, gi) => {
    const ms = gr.nodes.map((id) => byId[id]).filter(Boolean);
    if (!ms.length) return null;
    const x0 = Math.min(...ms.map((b) => b.x)) - GPAD, y0 = Math.min(...ms.map((b) => b.y)) - GPAD - GLABEL;
    const x1 = Math.max(...ms.map((b) => b.x + b.w)) + GPAD, y1 = Math.max(...ms.map((b) => b.y + b.h)) + GPAD;
    return { key: `g:${gi}`, label: gr.label, x: r1(x0), y: r1(y0), w: r1(x1 - x0), h: r1(y1 - y0), nodes: gr.nodes };
  }).filter(Boolean);
  const beside = placeLabels(edgeOut, nodeOut, groupOut, (k) => lbl[g.edges[k].i], g.edges, H, panel);
  const all = [...nodeOut, ...groupOut, ...edgeOut.map((e) => e.label).filter(Boolean)];
  const minX = Math.min(0, ...all.map((b) => b.x - 8)), minY = Math.min(0, ...all.map((b) => b.y - 8));
  const dx = minX < 0 ? -minX : 0, dy = minY < 0 ? -minY : 0;
  if (dx || dy) {
    const mv = (b) => { b.x = r1(b.x + dx); b.y = r1(b.y + dy); };
    nodeOut.forEach(mv); groupOut.forEach(mv); edgeOut.forEach((e) => { if (e.label) mv(e.label); e.d = shiftPath(e.d, dx, dy); if (e.head) e.head = e.head.map(([x, y]) => [r1(x + dx), r1(y + dy)]); if (e.tail) e.tail = e.tail.map(([x, y]) => [r1(x + dx), r1(y + dy)]); });
  }
  const width = Math.ceil(Math.max(...all.map((b) => b.x + b.w)) + M);
  const height = Math.ceil(Math.max(...all.map((b) => b.y + b.h)) + M);
  return { kind, orient, tall, width, height, nodes: nodeOut, edges: edgeOut, groups: groupOut, beside };
}
// Each label stands on its own arrow, as near its middle as it can and leave that arrow, and every other, readable.
// The two of a request and its answer stand beside theirs, outwards. Twice round, so an early one can give way.
const SPOTS = Array.from({ length: 19 }, (_, i) => 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.04);
function placeLabels(out, nodes, groups, boxFor, edges, H, panel) {
  const lines = out.map((e) => ({ pts: along(e.d), heads: [e.head, e.tail].filter(Boolean).map((h) => { const xs = h.map((p) => p[0]), ys = h.map((p) => p[1]); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; }), label: null }));
  const walls = [...nodes, ...groups.map((g) => ({ x: g.x + 8, y: g.y + 4, w: 7 * String(g.label || '').length + 8, h: 16 }))];
  const order = lines.map((_, k) => k).filter((k) => boxFor(k)).sort((a, b) => lines[a].pts.at(-1)[2] - lines[b].pts.at(-1)[2]);
  const stood = lines.map(() => 0);
  for (let round = 0; round < 2; round++) {
    for (const k of order) {
      if (round && !labelFaults(lines, k, lines[k].label, walls).length) continue;
      const b = boxFor(k);
      const e = edges[k];
      const twin = edges.some((x) => x.pairOf === e.i) || e.pairOf != null;
      const side = e.pairOf == null ? -1 : 1;
      let best = null;
      // on the line first; where no spot there will do, beside it, which hides none of it and needs no room along it
      for (const beside of !panel ? [0] : [0, 1, -1]) {
        for (const f of SPOTS) {
          const p = at(lines[k].pts, f), q = at(lines[k].pts, f + 0.02);
          // across the line, away from it: half the words' own thickness that way, and a little more
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const nx = (p[1] - q[1]) / len, ny = (q[0] - p[0]) / len;
          const away = beside * (Math.abs(nx) * b.w / 2 + Math.abs(ny) * b.h / 2 + 3);
          const cx = p[0] + nx * away + (twin && !H ? side * (b.w / 2 + 4) : 0), cy = p[1] + ny * away + (twin && H ? side * (b.h / 2 + 3) : 0);
          const label = { x: r1(cx - b.w / 2), y: r1(cy - b.h / 2), w: b.w, h: b.h, lines: b.lines };
          let n = labelFaults(lines, k, label, walls).length;
          // words beside one line must be plainly that line's: no other close by
          if (beside && lines.some((o, j) => j !== k && o.pts.some((z) => z[0] > label.x - 9 && z[0] < label.x + b.w + 9 && z[1] > label.y - 9 && z[1] < label.y + b.h + 9))) n++;
          if (!best || n < best.n) best = { n, label, beside: beside ? 1 : 0 };
          if (!n) break;
        }
        if (!best.n) break;
      }
      lines[k].label = best.label;
      stood[k] = best.beside;
    }
  }
  out.forEach((e, k) => { e.label = lines[k].label; });
  return stood.reduce((a, b) => a + b, 0);   // how many stand beside their line
}
const shiftPath = (d, dx, dy) => d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, x, y) => `${r1(+x + dx)},${r1(+y + dy)}`);

// How far a picture is enlarged in the room it has: one of few boxes further, for it has nothing else to show.
export const BIG = 1.42;
const FEW = 5;
export const bigOf = (L) => ((L.nodes?.length || 9) <= FEW ? 1.62 : BIG);
export const scaleIn = (L, room) => Math.min(bigOf(L), room.w / L.width, room.h / L.height);

// room: { w, h } the picture has a whole pane to itself. One of few boxes then stands in it as large as it can. One that
// would not stand whole in it with letters at their own size is drawn closer together, or the other way round.
export function layoutGraph(spec, { kind = 'flow', measure = approxMeasure, width = 680, orient, room } = {}) {
  const g = buildGraph(spec);
  const want = orient || spec.direction || 'LR';
  const panel = room || null;
  if (room && g.nodes.length <= FEW) {
    const plain = layoutGraph(spec, { kind, measure, width, orient });
    const tall = placeGraph(g, spec, kind, measure, plain.orient, { tall: true, panel });
    plain.faults = arrowFaults(plain).length;
    return whole(tall.faults <= plain.faults && scaleIn(tall, room) > scaleIn(plain, room) * 1.04 ? tall : plain);
  }
  const a = placeGraph(g, spec, kind, measure, want, { panel });
  if (orient) return a;
  if (room) return whole(a.width <= Math.max(width, room.w) ? a : turned(a));
  if (spec.direction === 'TB' || a.width <= width) return a;
  return turned(a);

  function turned(first) {
    if (spec.direction === 'TB') return first;
    const b = placeGraph(g, spec, kind, measure, want === 'LR' ? 'TB' : 'LR', { panel });
    const scale = (L) => Math.min(1, width / L.width);
    // keep the author's direction while it reads at 85% or more; otherwise turn it if that fits better
    return scale(first) < 0.85 && scale(b) > scale(first) + 0.02 ? b : first;
  }
  function whole(first) {
    const fits = (L) => L.width <= room.w && L.height <= room.h;
    const good = (L) => fits(L) && !L.faults;
    first.faults ??= arrowFaults(first).length;
    if (!room || good(first)) return first;
    const other = first.orient === 'LR' ? 'TB' : 'LR';
    const ways = [[first.orient, 1], [first.orient, 2], [other, 0], [other, 1], [other, 2]].map(([o, snug]) => placeGraph(g, spec, kind, measure, o, { snug, panel }));
    const found = ways.find(good);
    if (found) return found;
    // nothing stands whole and reads: words in shorter lines are tried too, and the best of all is taken
    const all = [first, ...ways, ...[['LR', 0], ['TB', 0], ['LR', 1], ['TB', 1]].map(([o, snug]) => placeGraph(g, spec, kind, measure, o, { snug, short: true, panel }))];
    return all.reduce((a, b) => (better(b, a, room) ? b : a));
  }
}

// ── sequence ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Compact type for a narrow screen: labels one step smaller, so a five-party exchange still reads at 390 px.
export const COMPACT = { label: { size: 12, weight: 600 }, sub: { size: 12, mono: true }, edge: { size: 12, weight: 500 }, small: { size: 12, weight: 500 } };
export function layoutSequence(spec, opts = {}) {
  let L = sequenceAt(spec, opts), compact = false;
  // too wide even with the lanes close: smaller names and wording, before the whole is shrunk
  if (!L.compact && L.width > Math.max(opts.width || 680, opts.room?.w || 0)) {
    const c = sequenceAt(spec, { ...opts, compact: true });
    if (c.width < L.width) { L = c; compact = true; }
  }
  // the room it has, in the drawing's own px: too tall for it, and the rows stand closer; with room to spare they stand
  // further apart, so a short exchange doesn't lie as a thin strip in a tall pane
  const room = opts.room;
  if (!room?.h) return L;
  const k = Math.min(1, room.w / L.width);
  const tall = room.h / k;
  if (L.height > tall) return sequenceAt(spec, { ...opts, compact, tight: true });
  const rows = spec.messages?.length || 1;
  const spread = Math.min(ROOMY, Math.floor((room.h / Math.min(BIG, room.w / L.width) - L.height) / rows));
  return spread > 0 ? sequenceAt(spec, { ...opts, compact, spread }) : L;
}
const ROOMY = 22;   // px: the most a row of a sequence is moved apart from the next
function sequenceAt(spec, { measure = approxMeasure, width = 680, compact = false, tight = false, spread = 0 } = {}) {
  // the space between one row and the next, and between a label and its arrow
  const gap = tight ? { after: 9, note: 5, over: 3, frame: 21, top: 7, self: 10, head: 8, pad: 8 } : { after: 22 + spread, note: 16 + spread, over: 6, frame: 26, top: 22, self: 18 + spread, head: 16, pad: 12 };
  const ps = spec.participants || [];
  const ix = Object.fromEntries(ps.map((p, i) => [p.id, i]));
  const narrow = compact || width < 520;
  const F = narrow ? COMPACT : FONT;
  const lh = narrow ? { label: 15, sub: 14, edge: 14 } : { label: LH.label, sub: LH.sub, edge: LH.edge };
  const lane = (width - 32) / Math.max(1, ps.length);
  const heads = ps.map((p) => {
    const lines = wrapText(p.label, narrow ? Math.max(52, lane - 14) : 128, F.label, measure);
    const sub = p.sub ? String(p.sub) : '';
    const w = Math.ceil(Math.max(widest(lines, F.label, measure), sub ? measure(sub, F.sub) : 0) + (narrow ? 12 : 24));
    return { lines, sub, w: Math.max(narrow ? 56 : 96, w), h: lines.length * lh.label + (sub ? lh.sub : 0) + (narrow ? 14 : 18) };
  });
  const msgs = (spec.messages || []).map((m, i) => {
    const note = m.kind === 'note';
    const lines = wrapText(m.label, note ? (narrow ? 150 : 220) : narrow ? 130 : 200, note ? F.small : F.edge, measure);
    return { ...m, i, note, lines, lw: Math.ceil(widest(lines, note ? F.small : F.edge, measure)), a: ix[m.from], b: m.to != null ? ix[m.to] : ix[m.from] };
  });
  const n = ps.length;
  const gaps = Array.from({ length: Math.max(0, n - 1) }, (_, k) => (heads[k].w + heads[k + 1].w) / 2 + (narrow ? 8 : 24));
  let rightExtra = 0;
  for (const m of msgs) {
    const lo = Math.min(m.a, m.b), hi = Math.max(m.a, m.b);
    if (m.note) continue;
    if (lo === hi) { const need = m.lw + 44; if (lo === n - 1) rightExtra = Math.max(rightExtra, need - heads[lo].w / 2); else gaps[lo] = Math.max(gaps[lo], need); continue; }
    const have = gaps.slice(lo, hi).reduce((a, b) => a + b, 0), need = m.lw + 36;
    if (have < need) for (let k = lo; k < hi; k++) gaps[k] += (need - have) / (hi - lo);
  }
  const M = 16;
  const natural = () => heads[0].w / 2 + gaps.reduce((a, b) => a + b, 0) + heads[n - 1].w / 2 + rightExtra + 2 * M;
  // too wide: shrink the gaps toward the heads' own room; labels may then hang past their arrows, inside the frame
  if (natural() > width) {
    const floor = gaps.map((_, k) => (heads[k].w + heads[k + 1].w) / 2 + 6);
    const extra = gaps.reduce((a, g, k) => a + g - floor[k], 0);
    const over = natural() - width;
    const f = extra > 0 ? Math.min(1, over / extra) : 0;
    gaps.forEach((g, k) => { gaps[k] = g - (g - floor[k]) * f; });
  }
  // room to spare: widen the lanes (up to a calm maximum) so the exchange uses the card
  const spare = width - natural();
  if (spare > 0 && gaps.length) { const add = Math.min(spare / gaps.length, 90); gaps.forEach((g, k) => { gaps[k] = g + add; }); }
  const xs = [];
  let x = M + heads[0].w / 2;
  ps.forEach((_, k) => { xs.push(x); x += gaps[k] || 0; });
  const W = Math.ceil(natural());
  const headH = Math.max(...heads.map((h) => h.h));
  heads.forEach((h) => { h.h = headH; });
  // fault toggles need a strip of room between messages, where a crash, a slow step or a cut link is drawn
  const fz = spec.faults ? (tight ? 15 : 18) : 0;
  if (tight && fz) gap.after = 5; // (the strip for the faults is air enough)
  let y = gap.head + headH + gap.top + fz;
  const frames = (spec.frames || []).map((f, k) => ({ ...f, k }));
  const frameTop = (i) => frames.filter((f) => f.from - 1 === i).length;
  const out = [];
  const half = W / 2;
  for (const m of msgs) {
    y += frameTop(m.i) * gap.frame;
    const mh = m.lines.length * lh.edge;
    if (m.note) {
      const a = Math.min(m.a, m.b), b = Math.max(m.a, m.b);
      const pad = m.step ? 22 : 0;
      const w = Math.max(m.lw + 20 + pad, a === b ? 0 : xs[b] - xs[a] + 60);
      const cx = (xs[a] + xs[b]) / 2;
      // a note on one party sits beside its lifeline toward the middle when centring would push it off the edge
      let bx = cx - w / 2;
      if (a === b && bx < 8) bx = xs[a] - 14;
      if (a === b && bx + w > W - 8) bx = xs[a] + 14 - w;
      bx = Math.max(4, Math.min(W - w - 4, bx));
      const h = mh + gap.pad;
      out.push({ key: `m:${m.i}`, i: m.i, kind: 'note', step: m.step, box: { x: r1(bx), y: r1(y), w: r1(w), h }, lines: m.lines, textX: r1(bx + pad + (w - pad) / 2), textY: r1(y + gap.pad / 2), y0: y, y1: y + h });
      y += h + gap.note + fz;
      continue;
    }
    const x1 = xs[m.a], x2 = xs[m.b];
    const self = m.a === m.b;
    const labelY = y;
    const ay = y + mh + gap.over;
    let d, head, label;
    if (self) {
      const w = 34, h = 22;
      d = `M${r1(x1 + 5)},${r1(ay)}C${r1(x1 + w + 10)},${r1(ay)} ${r1(x1 + w + 10)},${r1(ay + h)} ${r1(x1 + 5 + 8)},${r1(ay + h)}`;
      head = arrowHead(pt(x1 + 5, ay + h), pt(x1 + 20, ay + h)).points;
      label = { x: r1(x1 + 10), y: r1(labelY), anchor: 'start', lines: m.lines, w: m.lw };
      y = ay + h + gap.self;
    } else {
      const dir = Math.sign(x2 - x1);
      const tip = pt(x2 - dir * 5, ay);
      const ah = arrowHead(tip, pt(x1, ay));
      const open = m.kind === 'async' || m.kind === 'reply';
      d = `M${r1(x1 + dir * 5)},${r1(ay)}L${r1(open ? tip.x : ah.base.x)},${r1(ay)}`;
      head = ah.points;
      let cx = (x1 + x2) / 2;
      cx = Math.max(M + m.lw / 2 + 4, Math.min(W - M - m.lw / 2 - 4, cx));
      label = { x: r1(cx), y: r1(labelY), anchor: 'middle', lines: m.lines, w: m.lw };
      y = ay + gap.after;
    }
    // a name needs a ground of its own only where a party's line passes under it
    const left = label.anchor === 'middle' ? label.x - label.w / 2 : label.x;
    label.clear = !xs.some((x) => x > left - 3 && x < left + label.w + 3);
    out.push({ key: `m:${m.i}`, i: m.i, kind: m.kind || 'sync', step: m.step, from: m.from, to: m.to, x1: r1(x1), x2: r1(x2), y: r1(ay), d, head, label, self, y0: labelY, y1: y - Math.min(12, gap.after - 4) });
    y += fz;
  }
  const bottom = y + 6;
  // each fault point sits in the strip after its message: on a lifeline (crash, slow) or across two (a cut link)
  const gapY = (after) => {
    if (after <= 0) return (out[0] ? out[0].y0 : bottom) - fz / 2 - 6;
    const a = out[after - 1];
    if (!a) return bottom - fz / 2;
    const b = out[after];
    return b ? (a.y1 + b.y0 - frameTop(after) * gap.frame) / 2 : a.y1 + (fz + 4) / 2;
  };
  const faults = (spec.faults?.points || []).map((p) => {
    const y0 = r1(gapY(p.after));
    if (p.kind === 'cut') {
      const [a, b] = (p.between || []).map((id) => xs[ix[id]]);
      return { key: `fz:${p.id}`, id: p.id, kind: p.kind, y: y0, x: r1(((a ?? 0) + (b ?? 0)) / 2), x1: r1(Math.min(a ?? 0, b ?? 0)), x2: r1(Math.max(a ?? 0, b ?? 0)) };
    }
    return { key: `fz:${p.id}`, id: p.id, kind: p.kind, y: y0, x: r1(xs[ix[p.at]] ?? 0) };
  });
  const frameOut = frames.map((f) => {
    const inside = out.filter((m) => m.i >= f.from - 1 && m.i <= f.to - 1);
    if (!inside.length) return null;
    const lanes = inside.flatMap((m) => (m.kind === 'note' ? [m.box.x + 18, m.box.x + m.box.w - 18] : [m.x1, m.x2, ...(m.self ? [m.x1 + 50] : [])]));
    const x0 = Math.max(4, Math.min(...lanes) - 30), x1 = Math.min(W - 4, Math.max(...lanes) + 30);
    const y0 = inside[0].y0 - gap.frame, y1 = Math.max(...inside.map((m) => m.y1)) + 8;
    return { key: `f:${f.k}`, kind: f.kind, label: f.label, x: r1(x0), y: r1(y0), w: r1(x1 - x0), h: r1(y1 - y0) };
  }).filter(Boolean);
  const partOut = ps.map((p, k) => ({ key: `p:${p.id}`, id: p.id, type: p.type, x: r1(xs[k]), box: { x: r1(xs[k] - heads[k].w / 2), y: gap.head, w: heads[k].w, h: headH }, lines: heads[k].lines, sub: heads[k].sub }));
  return { kind: 'sequence', compact: narrow, lh, width: W, height: Math.ceil(bottom + gap.head - 6), participants: partOut, lifelines: partOut.map((p) => ({ key: `l:${p.id}`, x: p.x, y1: gap.head + headH, y2: r1(bottom) })), messages: out, frames: frameOut, faults, half };
}

// ── chart: app/core/chart-parts.js ──────────────────────────────────────────────────────────────────────────────────
export { layoutChart, niceTicks, fmtNum, resolveAnnotation, endsApart } from './chart-parts.js';

// ── memory (Python program state) ───────────────────────────────────────────────────────────────────────────────────
const ROW = 26;
// Plain words for a beginner: the column heads say Names and Values (not frames and objects), and the module's frame
// (authored as global, <module> or __main__) reads "your script"; a function's frame keeps its own name. A spec may
// set its own words (spec.labels).
export const MEMORY_LABELS = { names: 'Names', values: 'Values', module: 'your script' };
const MODULE_FRAME = /^(global|globals|<module>|__main__|module)$/i;
export const memoryLabels = (spec) => ({ ...MEMORY_LABELS, ...(spec?.labels || {}) });
export const frameName = (name, spec) => (MODULE_FRAME.test(String(name ?? '').trim()) ? memoryLabels(spec).module : name);
// tag: the room a drawing needs round a name (the lesson desk draws names as tags)
// tight: narrow lanes and margins, for a drawing that shares its panel with its program and has to stay readable there
export function layoutMemory(spec, { measure = approxMeasure, width = 680, tag = 0, tight = false } = {}) {
  const snaps = spec.steps || [];
  // objects keep one place across every step (positions from the union), so a step changes arrows, not the layout
  const objs = new Map();
  const frameIds = new Map();
  const refsFromFrames = new Set();
  for (const s of snaps) {
    for (const o of s.objects || []) if (!objs.has(o.id)) objs.set(o.id, { ...o, fields: [] });
    for (const o of s.objects || []) { const u = objs.get(o.id); for (const f of o.fields || []) if (!u.fields.some((x) => x.name === f.name)) u.fields.push(f); u.label = u.label || o.label; }
    for (const f of s.frames || []) { frameIds.set(f.id || f.name, f.name); for (const v of f.vars || []) if (v.ref) refsFromFrames.add(v.ref); }
  }
  const col = {};
  for (const id of objs.keys()) col[id] = refsFromFrames.has(id) ? 0 : 1;
  // order objects by where their references come from (frame order, then variable order), to keep arrows from crossing
  const rank = {};
  const seen = {};
  for (const st of snaps) {
    (st.frames || []).forEach((f, fi) => (f.vars || []).forEach((v, vi) => { if (v.ref) (seen[v.ref] ||= []).push(fi * 8 + vi); }));
  }
  for (let pass = 0; pass < 2; pass++) for (const st of snaps) for (const o of st.objects || []) for (const f of o.fields || []) if (f.ref && seen[o.id]) (seen[f.ref] ||= []).push(Math.min(...seen[o.id]) + 0.5);
  [...objs.keys()].forEach((id, i) => { const r = seen[id] || []; rank[id] = r.length ? r.reduce((a, b) => a + b, 0) / r.length : 100 + i; });
  // spec.order: the author's order, top to bottom, for the objects it names (a parent class above its child, the child
  // above the object); the rest follow as above
  const named = spec.order || [];
  const said = (id) => (named.includes(id) ? named.indexOf(id) : named.length);
  const order = [...objs.keys()].sort((a, b) => said(a) - said(b) || rank[a] - rank[b]);
  // An object's type tag ("list") sits above its box, outside it, so it never runs into the value in the box's head
  // (the head once read "LIS[1, 2, 3, 4]"): the box is as wide as its value or fields; the tag is set in caps.
  const TAG = 14;
  const tagW = (o) => measure(String(o.type || '').toUpperCase(), FONT.head) * 1.12 + 6;
  // as wide as the widest it ever gets: a list's label is its value, and it grows as the steps run
  const versions = (id) => snaps.flatMap((st) => (st.objects || []).filter((x) => x.id === id));
  const objW1 = (o) => Math.max(112, tagW(o), measure(o.label || '', { ...FONT.code, weight: 600 }) + 24, ...(o.fields || []).map((f) => measure(f.name, FONT.code) + (f.ref ? 30 : measure(String(f.value ?? ''), FONT.code) + 28) + 16));
  const objW = (o) => Math.ceil(Math.max(objW1(o), ...versions(o.id).map(objW1)));
  const frameW = (f) => Math.ceil(Math.max(120, measure(frameName(f.name, spec), { ...FONT.code, weight: 600 }) + 24, ...(f.vars || []).map((v) => measure(v.name, FONT.code) + (v.ref ? 34 : measure(String(v.value ?? ''), FONT.code) + 30) + 16 + tag)));
  const allFrames = snaps.flatMap((s) => s.frames || []);
  const FW = Math.max(120, ...allFrames.map(frameW));
  const cols = [order.filter((id) => col[id] === 0).map((id) => objs.get(id)), order.filter((id) => col[id] === 1).map((id) => objs.get(id))];
  const CW = cols.map((c) => (c.length ? Math.max(...c.map(objW)) : 0));
  const M = tight ? 8 : 14, HEAD = 26, LANE = tight ? 40 : width < 460 ? 44 : 68;
  const x0 = M, xc0 = M + FW + LANE, xc1 = xc0 + CW[0] + (CW[1] ? LANE - 10 : 0);
  const objH = (o) => HEAD + Math.max(1, (o.fields || []).length) * ROW + (o.fields?.length ? 4 : -ROW + 10);
  const place = {};
  { let y = M + 20 + TAG; for (const o of cols[0]) { place[o.id] = { x: xc0, y, w: CW[0], h: objH(o) }; y += objH(o) + 16 + TAG; } }
  // the second column (lists held in another list's slots, a function's default): each object sits level with the
  // slots that point at it (their mean), pushed down only to clear the one above, so arrows fan in instead of all
  // climbing to the top (a copied table's rows, three slots of [[0] * 3] * 3 on one row)
  const want = (o) => {
    const ys = [];
    for (const p of cols[0]) (p.fields || []).forEach((f, k) => { if (f.ref === o.id) ys.push(place[p.id].y + HEAD + k * ROW + ROW / 2); });
    return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length - HEAD / 2 : null;
  };
  { let y = M + 20 + TAG; for (const { o, w } of cols[1].map((o, i) => ({ o, i, w: want(o) })).sort((a, b) => (named.length ? said(a.o.id) - said(b.o.id) : 0) || (a.w ?? Infinity) - (b.w ?? Infinity) || a.i - b.i)) { const at = Math.max(y, w ?? y); place[o.id] = { x: xc1, y: at, w: CW[1], h: objH(o) }; y = at + objH(o) + 16 + TAG; } }
  // (with no value boxes, the second column's heading still has to be inside the drawing)
  const W = Math.ceil(Math.max(CW[1] ? xc1 + CW[1] : xc0 + CW[0], xc0 + measure(memoryLabels(spec).values, FONT.head) * 1.12) + M);
  const steps = snaps.map((s, si) => {
    const prev = snaps[si - 1];
    let y = M + 20;
    const frames = (s.frames || []).map((f) => {
      const fid = f.id || f.name;
      const h = HEAD + Math.max(1, (f.vars || []).length) * ROW + 4;
      const box = { key: `f:${fid}`, id: fid, name: frameName(f.name, spec), x: x0, y, w: FW, h,
        rows: (f.vars || []).map((v, k) => ({ key: `v:${fid}.${v.name}`, name: v.name, value: v.value, ref: v.ref, y: y + HEAD + k * ROW + ROW / 2, dotX: x0 + FW - 16 })) };
      y += h + 14;
      return box;
    });
    // a frame that was there one step ago and is gone now (its call returned): a dashed outline, for this step only
    const prevIds = new Set((s.frames || []).map((f) => f.id || f.name));
    const ghosts = (prev?.frames || []).filter((f) => !prevIds.has(f.id || f.name)).map((f) => {
      const fid = f.id || f.name;
      const box = { key: `gf:${fid}`, id: fid, name: frameName(f.name, spec), x: x0, y, w: FW, h: HEAD + 22, ghost: true };
      y += box.h + 14;
      return box;
    });
    const live = new Set((s.objects || []).map((o) => o.id));
    const objects = [...objs.values()].filter((o) => live.has(o.id)).map((o) => {
      const now = (s.objects || []).find((x) => x.id === o.id);
      const p = place[o.id];
      const fields = now.fields || [];
      return { key: `o:${o.id}`, id: o.id, type: now.type || o.type, label: now.label || o.label, hideType: !!(now.hide_type ?? o.hide_type), ...p,
        rows: fields.map((f, k) => ({ key: `of:${o.id}.${f.name}`, name: f.name, value: f.value, ref: f.ref, y: p.y + HEAD + k * ROW + ROW / 2, dotX: p.x + p.w - 16 })) };
    });
    const ob = Object.fromEntries(objects.map((o) => [o.id, o]));
    const arrows = [];
    for (const f of frames) for (const r of f.rows) if (r.ref && ob[r.ref]) {
      const t = ob[r.ref];
      const a = pt(r.dotX, r.y), b = pt(t.x - 2, t.y + HEAD / 2 + 1);
      const k = Math.max(24, (b.x - a.x) * 0.5);
      const ah = arrowHead(b, pt(b.x - 10, b.y));
      arrows.push({ key: `r:${r.key}`, from: r.key, to: t.key, d: `M${r1(a.x)},${r1(a.y)}C${r1(a.x + k)},${r1(a.y)} ${r1(ah.base.x - k)},${r1(b.y)} ${r1(ah.base.x)},${r1(b.y)}`, head: ah.points });
    }
    for (const o of objects) for (const r of o.rows) if (r.ref && ob[r.ref]) {
      const t = ob[r.ref];
      const a = pt(r.dotX, r.y);
      if (t.x > o.x + 1) {
        const b = pt(t.x - 2, t.y + HEAD / 2 + 1);
        const ah = arrowHead(b, pt(b.x - 10, b.y));
        const k = Math.max(20, (b.x - a.x) * 0.5);
        arrows.push({ key: `r:${r.key}`, from: r.key, to: t.key, d: `M${r1(a.x)},${r1(a.y)}C${r1(a.x + k)},${r1(a.y)} ${r1(ah.base.x - k)},${r1(b.y)} ${r1(ah.base.x)},${r1(b.y)}`, head: ah.points });
      } else {
        // same column: loop out to the right and back into the target's right edge
        const b = pt(t.x + t.w + 2, t.y + HEAD / 2 + 1);
        const ah = arrowHead(b, pt(b.x + 10, b.y));
        const out = Math.max(a.x, b.x) + 30;
        arrows.push({ key: `r:${r.key}`, from: r.key, to: t.key, d: `M${r1(a.x)},${r1(a.y)}C${r1(out)},${r1(a.y)} ${r1(out)},${r1(b.y)} ${r1(ah.base.x)},${r1(b.y)}`, head: ah.points, loop: true });
      }
    }
    // what changed since the previous step: new frames, variables, objects, fields and arrows
    const before = new Set();
    if (prev) {
      for (const f of prev.frames || []) { const fid = f.id || f.name; before.add(`f:${fid}`); for (const v of f.vars || []) { before.add(`v:${fid}.${v.name}`); before.add(`val:${fid}.${v.name}=${v.ref || v.value}`); } }
      for (const o of prev.objects || []) { before.add(`o:${o.id}`); before.add(`olab:${o.id}=${o.label}`); for (const f of o.fields || []) { before.add(`of:${o.id}.${f.name}`); before.add(`oval:${o.id}.${f.name}=${f.ref || f.value}`); } }
    }
    const changed = new Set();
    if (prev) {
      for (const f of frames) { if (!before.has(f.key)) changed.add(f.key); for (const r of f.rows) if (!before.has(r.key) || !before.has(`val:${f.id}.${r.name}=${r.ref || r.value}`)) { changed.add(r.key); if (r.ref) changed.add(`r:${r.key}`); } }
      // an object is new, or its value changed (a list after append: its label is its value)
      for (const o of objects) { if (!before.has(o.key) || !before.has(`olab:${o.id}=${o.label}`)) changed.add(o.key); for (const r of o.rows) if (!before.has(r.key) || !before.has(`oval:${o.id}.${r.name}=${r.ref || r.value}`)) { changed.add(r.key); if (r.ref) changed.add(`r:${r.key}`); } }
    }
    for (const g of ghosts) changed.add(g.key);
    return { frames, ghosts, objects, arrows, changed: [...changed], bottom: Math.max(y, ...objects.map((o) => o.y + o.h + 14)) };
  });
  const loopRoom = steps.some((s) => s.arrows.some((a) => a.loop)) ? (tight ? 26 : 34) : 0;
  const H = Math.ceil(Math.max(80, ...steps.map((s) => s.bottom)) + M - 8);
  return { kind: 'memory', width: W + loopRoom, height: H, labels: memoryLabels(spec), columns: { frames: { x: x0, w: FW }, objects: { x: xc0, w: (CW[1] ? xc1 + CW[1] : xc0 + CW[0]) - xc0 } }, steps };
}

// ── one entry point ─────────────────────────────────────────────────────────────────────────────────────────────────
export function layoutDiagram(block, opts = {}) {
  const spec = block.spec || {};
  switch (block.kind) {
    case 'flow': return layoutGraph(spec, { ...opts, kind: 'flow' });
    case 'architecture': return layoutGraph(spec, { ...opts, kind: 'architecture' });
    case 'sequence': return layoutSequence(spec, opts);
    case 'chart': return layoutChart(spec, opts);
    case 'memory': return layoutMemory(spec, opts);
    case 'image': return { kind: 'image', width: spec.width || 0, height: spec.height || 0 };
    case 'traceback': return { kind: 'traceback', width: 0, height: 0 };
    default: throw new Error(`unknown diagram kind "${block.kind}"`);
  }
}

// Boxes the gate checks for collisions: nodes, edge labels, participants (named for the error message).
export function layoutBoxes(L) {
  if (L.kind === 'flow' || L.kind === 'architecture') return [...L.nodes.map((n) => ({ name: `node ${n.id}`, ...n, node: true })), ...L.edges.filter((e) => e.label).map((e) => ({ name: `label of edge ${e.from} → ${e.to}`, ...e.label }))];
  if (L.kind === 'sequence') return L.participants.map((p) => ({ name: `participant ${p.id}`, ...p.box, node: true }));
  return [];
}
export { overlap as boxesOverlap };
