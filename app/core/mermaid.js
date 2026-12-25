const NODE = /^\s*([A-Za-z0-9_-]+)\s*(?:\[\s*"([^"]*)"\s*\]|\[([^\]]*)\]|\(\s*"([^"]*)"\s*\)|\(([^)]*)\))?\s*$/;
// an arrow line may name its nodes there: A["Laptop (private)"] --> B[Router]
const LABEL = String.raw`(?:\s*\[\s*(?:"([^"]*)"|([^\]]*?))\s*\]|\s*\(\s*(?:"([^"]*)"|([^)]*?))\s*\))?`;
const EDGE = new RegExp(String.raw`^\s*([A-Za-z0-9_-]+)${LABEL}\s*(<-->|-->|-\.->|==>)\s*(?:\|\s*"?([^|]*?)"?\s*\|\s*)?([A-Za-z0-9_-]+)${LABEL}\s*$`);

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
    if (e) { add(e[1], e[2] ?? e[3] ?? e[4] ?? e[5]); add(e[8], e[9] ?? e[10] ?? e[11] ?? e[12]); edges.push({ from: e[1], to: e[8], dashed: e[6] === '-.->', ...(e[6] === '<-->' ? { both: true } : {}), ...(e[7] ? { label: e[7] } : {}) }); continue; }
    const n = NODE.exec(l);
    if (n) add(n[1], n[2] ?? n[3] ?? n[4] ?? n[5]);
    else throw new Error(`unsupported line: ${l}`);
  }
  return { direction, nodes: [...nodes.values()], edges };
}

// What a diagram the app cannot draw says, in sentences: a line for each arrow, with the boxes' own names. Never its source.
const ARROW = /^(.*?)\s*(<?-{1,3}>{1,2}|<?-\.+->|<?={2,}>|--[x)o]|-{3,}|<\|--|--\|>)[+-]?\s*(?:\|([^|]*)\|)?\s*(.*)$/;
const BOX = /^([A-Za-z0-9_.-]+)\s*[[({>]+\s*"?(.*?)"?\s*[\])}]+$/;
export function diagramWords(src) {
  const lines = String(src || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^(%%|classDef|class |style |linkStyle|click )/.test(l));
  const names = new Map();
  for (const l of lines) for (const m of l.matchAll(/([A-Za-z0-9_.-]+)\s*(?:\[+|\(+|\{+)\s*"?([^"\])}]+?)"?\s*(?:\]+|\)+|\}+)/g)) names.set(m[1], m[2]);
  for (const l of lines) { const p = /^(?:participant|actor)\s+(\S+)\s+as\s+(.+)$/.exec(l); if (p) names.set(p[1], p[2]); }
  const name = (s) => { const t = s.trim(); const id = BOX.exec(t)?.[1] ?? t; return names.get(id) ?? id; };
  return lines.flatMap((l) => {
    const m = ARROW.exec(l);
    if (!m || !m[1] || !m[4]) return [];
    let [to, say] = m[4].split(/\s*:\s*(.*)/s);
    say = say || m[3]?.replace(/"/g, '').trim();
    return [`${name(m[1])} ${m[2].startsWith('<') ? '↔' : '→'} ${name(to)}${say ? `: ${say}` : ''}`];
  });
}

// Every ```mermaid picture in a JSON file of a course that the app cannot draw: "file:line: why". The line is the one of
// the file where the text holding it stands.
export function diagramSourceIssues(file, text) {
  const out = [];
  for (const m of String(text).matchAll(/"(?:[^"\\\n]|\\.)*"/g)) {
    if (!m[0].includes('```mermaid')) continue;
    let value;
    try { value = JSON.parse(m[0]); } catch { continue; }
    for (const f of value.matchAll(/```mermaid[^\n]*\n([\s\S]*?)```/g)) {
      try { parseFlowchart(f[1]); } catch (e) { out.push(`${file}:${text.slice(0, m.index).split('\n').length}: a diagram the app cannot draw (${e.message}): write a flowchart (-->, -.->, ==>, <-->) or a diagram block`); }
    }
  }
  return out;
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
