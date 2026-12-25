// A small flow chart drawn from Mermaid words (app/core/mermaid.js): the tutor answers with one now and then.
import { html, useState, cx } from '../lib.js';
import { parseFlowchart, layoutDag, diagramWords } from '../core/mermaid.js';
import { Button } from './kit.js';

export function ConceptMap({ src, href, tiers = {}, label = 'Unit concept map', caption = 'Concept map rendered from the unit\'s Mermaid source.' }) {
  const [showSrc, setShowSrc] = useState(false);
  let g;
  try { g = parseFlowchart(src); } catch (e) { return html`<ul class="md-diagram-words">${diagramWords(src).map((l) => html`<li>${l}</li>`)}</ul>`; }
  const L = layoutDag(g);
  const W = 640, colW = W / L.width, rowH = 92, H = L.height * rowH + 8, nodeW = Math.min(196, colW - 18);
  const at = (id) => { const p = L.pos[id]; const cols = L.layers[p.layer].length; const x = (W / cols) * (p.index + 0.5); return [x, 18 + p.layer * rowH + 26]; };
  const wrap = (s, n = 26) => { const out = []; let cur = ''; for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out.slice(0, 3); };
  return html`<figure class="concept-map">
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${label}><defs><marker id="cm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="cm-arrowhead" /></marker></defs>
      ${g.edges.map((e) => { const [x1, y1] = at(e.from), [x2, y2] = at(e.to); const my = (y1 + y2) / 2; return html`<path class=${cx('cm-edge', e.dashed && 'dashed')} d=${`M${x1},${y1 + 24} C${x1},${my} ${x2},${my} ${x2},${y2 - 26}`} marker-start=${e.both ? 'url(#cm-arrow)' : undefined} marker-end="url(#cm-arrow)" />`; })}
      ${g.edges.filter((e) => e.label).map((e) => { const [x1, y1] = at(e.from), [x2, y2] = at(e.to); return html`<text class="cm-elabel" x=${(x1 + x2) / 2} y=${(y1 + y2) / 2 + 4}>${e.label}</text>`; })}
      ${g.nodes.map((n) => { const [x, y] = at(n.id); const lines = wrap(n.label); const tier = tiers[n.id]; return html`<a href=${href ? href(n.id) : undefined}><g class=${cx('cm-node', tier && `tier-${tier}`)}><rect x=${x - nodeW / 2} y=${y - 24} width=${nodeW} height="48" rx="12" />
        ${lines.map((l, i) => html`<text x=${x} y=${y + 4 + (i - (lines.length - 1) / 2) * 14}>${l}</text>`)}</g></a>`; })}
    </svg>
    ${caption && html`<figcaption class="small muted">${caption} <${Button} variant="link" onClick=${() => setShowSrc(!showSrc)}>${showSrc ? 'Hide' : 'View'} source</${Button}></figcaption>`}
    ${showSrc && html`<pre class="cmd">${src}</pre>`}
  </figure>`;
}
