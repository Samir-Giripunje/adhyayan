// A ```mermaid flow chart written into a text, as the markup mdToHtml puts there: drawn, or said in sentences. Pure.
import { parseFlowchart, layoutDag, diagramWords } from './mermaid.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const wrap = (s, n = 26) => { const out = []; let cur = ''; for (const w of s.split(' ')) { if (`${cur} ${w}`.trim().length > n && cur) { out.push(cur); cur = w; } else cur = `${cur} ${w}`.trim(); } if (cur) out.push(cur); return out.slice(0, 3); };

export function mermaidHtml(src) {
  let g;
  try { g = parseFlowchart(src); } catch {
    const lines = diagramWords(src);
    return `<div class="md-diagram-words">${lines.length ? `<p>The diagram, in words:</p><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p>A diagram that cannot be drawn here.</p>'}</div>`;
  }
  const L = layoutDag(g);
  const W = 640, colW = W / L.width, rowH = 92, H = L.height * rowH + 8, nodeW = Math.min(196, colW - 18);
  const at = (id) => { const p = L.pos[id]; return [(W / L.layers[p.layer].length) * (p.index + 0.5), 18 + p.layer * rowH + 26]; };
  const name = (id) => g.nodes.find((n) => n.id === id).label;
  const alt = g.edges.map((e) => `${name(e.from)} ${e.both ? '↔' : '→'} ${name(e.to)}${e.label ? `: ${e.label}` : ''}`).join('. ');
  const edges = g.edges.map((e) => { const [x1, y1] = at(e.from), [x2, y2] = at(e.to), my = (y1 + y2) / 2; return `<path class="cm-edge${e.dashed ? ' dashed' : ''}" d="M${x1},${y1 + 24} C${x1},${my} ${x2},${my} ${x2},${y2 - 26}"${e.both ? ' marker-start="url(#md-arrow)"' : ''} marker-end="url(#md-arrow)"></path>${e.label ? `<text class="cm-elabel" x="${(x1 + x2) / 2}" y="${my + 4}">${esc(e.label)}</text>` : ''}`; }).join('');
  const nodes = g.nodes.map((n) => { const [x, y] = at(n.id), lines = wrap(n.label); return `<g class="cm-node"><rect x="${x - nodeW / 2}" y="${y - 24}" width="${nodeW}" height="48" rx="12"></rect>${lines.map((l, i) => `<text x="${x}" y="${y + 4 + (i - (lines.length - 1) / 2) * 14}">${esc(l)}</text>`).join('')}</g>`; }).join('');
  return `<figure class="concept-map"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}"><defs><marker id="md-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="cm-arrowhead"></path></marker></defs>${edges}${nodes}</svg></figure>`;
}
