const NODE = /^\s*([A-Za-z0-9_-]+)\s*(?:\[\s*"([^"]*)"\s*\]|\[([^\]]*)\]|\(\s*"([^"]*)"\s*\)|\(([^)]*)\))?\s*$/;
// an arrow line may name its nodes there: A["Laptop (private)"] --> B[Router]
const LABEL = String.raw`(?:\s*\[\s*(?:"([^"]*)"|([^\]]*?))\s*\]|\s*\(\s*(?:"([^"]*)"|([^)]*?))\s*\))?`;
const EDGE = new RegExp(String.raw`^\s*([A-Za-z0-9_-]+)${LABEL}\s*(-->|-\.->|==>)\s*(?:\|\s*"?([^|]*?)"?\s*\|\s*)?([A-Za-z0-9_-]+)${LABEL}\s*$`);

export function parseFlowchart(src) {
  const nodes = new Map();
  const edges = [];
  const lines = String(src || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!/^(flowchart|graph)\b/i.test(lines[0] || '')) throw new Error('not a Mermaid flowchart');
  const direction = (/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)/i.exec(lines[0])?.[1] || 'TD').toUpperCase();
  const add = (id, label) => { if (!nodes.has(id) || label) nodes.set(id, { id, label: label ?? nodes.get(id)?.label ?? id }); };
  for (const l of lines.slice(1)) {
    if (/^(%%|classDef|class |style |linkStyle|subgraph|end$)/.test(l)) continue;
    const e = EDGE.exec(l);
    if (e) { add(e[1], e[2] ?? e[3] ?? e[4] ?? e[5]); add(e[8], e[9] ?? e[10] ?? e[11] ?? e[12]); edges.push({ from: e[1], to: e[8], dashed: e[6] === '-.->', ...(e[7] ? { label: e[7] } : {}) }); continue; }
    const n = NODE.exec(l);
    if (n) add(n[1], n[2] ?? n[3] ?? n[4] ?? n[5]);
    else throw new Error(`unsupported line: ${l}`);
  }
  return { direction, nodes: [...nodes.values()], edges };
}

export function conceptMapFor(unit, topics, label = {}) {
  const ids = unit.topics.map((t) => t.id);
  const inUnit = new Set(ids);
  const lines = ['flowchart TD', ...ids.map((id) => `  ${id}["${(label[id] ? `${label[id]} ` : '') + (topics[id]?.title || id).replace(/"/g, "'")}"]`)];
  for (const id of ids) for (const r of topics[id]?.requires || []) {
    const from = typeof r === 'string' ? r : r.topic;
    if (inUnit.has(from)) lines.push(`  ${from} --> ${id}`);
  }
  return lines.join('\n');
}

export function layoutDag({ nodes, edges }) {
  const ids = nodes.map((n) => n.id);
  const preds = Object.fromEntries(ids.map((id) => [id, []]));
  for (const e of edges) if (preds[e.to] && preds[e.from]) preds[e.to].push(e.from);
  const layer = {};
  const visiting = new Set();
  const depth = (id) => {
    if (layer[id] != null) return layer[id];
    if (visiting.has(id)) return 0;
    visiting.add(id);
    layer[id] = preds[id].length ? 1 + Math.max(...preds[id].map(depth)) : 0;
    visiting.delete(id);
    return layer[id];
  };
  ids.forEach(depth);
  const layers = [];
  for (const id of ids) (layers[layer[id]] ||= []).push(id);
  const pos = {};
  layers.forEach((ls, li) => {
    if (li > 0) ls.sort((a, b) => bary(a) - bary(b) || ids.indexOf(a) - ids.indexOf(b));
    ls.forEach((id, i) => { pos[id] = { layer: li, index: i, of: ls.length }; });
  });
  function bary(id) { const ps = preds[id].filter((p) => pos[p]); return ps.length ? ps.reduce((a, p) => a + (pos[p].index + 0.5) / pos[p].of, 0) / ps.length : 0.5; }
  return { layers, pos, width: Math.max(1, ...layers.map((l) => l.length)), height: layers.length };
}
