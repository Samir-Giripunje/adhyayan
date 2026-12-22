import { html, useState, useEffect, Md, cx, Icon } from '../lib.js';
import { parseFlowchart, conceptMapFor, layoutDag } from '../core/mermaid.js';
import { unitPapers } from '../core/contracts.js';
import { useCourse, unitNo, TierChip, EvGlyph, Diamond } from './course.js';
import { setCtx } from './tutor.js';
import { Button, Chip } from './kit.js';

const MODE = { code: 'code', prediction: 'predict', quiz: 'quiz' };
const STAGE = { worked: 'Worked', faded: 'Faded', scratch: 'Scratch', debug: 'Debug', build: 'Build' };

export function ConceptMap({ src, href, tiers = {}, label = 'Unit concept map', caption = 'Concept map rendered from the unit\'s Mermaid source.' }) {
  const [showSrc, setShowSrc] = useState(false);
  let g;
  try { g = parseFlowchart(src); } catch (e) { return html`<pre class="cmd">${src}</pre>`; }
  const L = layoutDag(g);
  const W = 640, colW = W / L.width, rowH = 92, H = L.height * rowH + 8, nodeW = Math.min(196, colW - 18);
  const at = (id) => { const p = L.pos[id]; const cols = L.layers[p.layer].length; const x = (W / cols) * (p.index + 0.5); return [x, 18 + p.layer * rowH + 26]; };
  const wrap = (s, n = 26) => { const out = []; let cur = ''; for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out.slice(0, 3); };
  return html`<figure class="concept-map">
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${label}><defs><marker id="cm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="cm-arrowhead" /></marker></defs>
      ${g.edges.map((e) => { const [x1, y1] = at(e.from), [x2, y2] = at(e.to); const my = (y1 + y2) / 2; return html`<path class=${cx('cm-edge', e.dashed && 'dashed')} d=${`M${x1},${y1 + 24} C${x1},${my} ${x2},${my} ${x2},${y2 - 26}`} marker-end="url(#cm-arrow)" />`; })}
      ${g.edges.filter((e) => e.label).map((e) => { const [x1, y1] = at(e.from), [x2, y2] = at(e.to); return html`<text class="cm-elabel" x=${(x1 + x2) / 2} y=${(y1 + y2) / 2 + 4}>${e.label}</text>`; })}
      ${g.nodes.map((n) => { const [x, y] = at(n.id); const lines = wrap(n.label); const tier = tiers[n.id]; return html`<a href=${href ? href(n.id) : undefined}><g class=${cx('cm-node', tier && `tier-${tier}`)}><rect x=${x - nodeW / 2} y=${y - 24} width=${nodeW} height="48" rx="12" />
        ${lines.map((l, i) => html`<text x=${x} y=${y + 4 + (i - (lines.length - 1) / 2) * 14}>${l}</text>`)}</g></a>`; })}
    </svg>
    ${caption && html`<figcaption class="small muted">${caption} <${Button} variant="link" onClick=${() => setShowSrc(!showSrc)}>${showSrc ? 'Hide' : 'View'} source</${Button}></figcaption>`}
    ${showSrc && html`<pre class="cmd">${src}</pre>`}
  </figure>`;
}

export function UnitPage({ courseId, unitId }) {
  const c = useCourse(courseId);
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: c ? `${c.course.title} › unit` : 'Unit', selection: '' }), [unitId]);
  if (!c || !c.units[unitId]) return html`<div class="page"><p>Unit not found. <a href=${`#/c/${courseId}`}>Back to the map</a></p></div>`;
  const { course, model } = c;
  const unit = c.units[unitId];
  const stage = course.stages.find((s) => s.units.includes(unitId));
  const ids = model.unitTopics[unitId];
  const route = ids.filter((id) => model.route.has(id));
  const src = unit.concept_map || conceptMapFor(unit, model.topics, model.label);
  const tiers = Object.fromEntries(ids.map((id) => [id, course.placements[id].tier]));
  const paper = unitPapers(route.map((id) => ({ id, mode: model.topics[id].mode, kcs: model.topics[id].kcs.length })), course.archetype);
  const lab = c.labs[unitId];
  const kcs = ids.reduce((a, id) => a + model.topics[id].kcs.length, 0);
  const mins = ids.reduce((a, id) => a + model.topics[id].est_min, 0);
  // the lessons the unit's project builds on, in the order the route teaches them
  const used = (unit.capstone?.uses || []).filter((id) => model.topics[id]).sort((a, b) => route.indexOf(a) - route.indexOf(b));
  const halfTopic = unit.halfway_after ? route[unit.halfway_after - 1] : null;
  // only a must lesson is needed; a recommended or optional one helps, and the project can be done without it
  const needed = used.filter((id) => course.placements[id]?.tier === 'must');
  const helps = used.filter((id) => !needed.includes(id));
  const lessonList = (list, testid) => html`<ul class="small" data-testid=${testid}>${list.map((id) => html`<li key=${id}><a href=${`#/c/${course.id}/t/${id}`}>${model.topics[id].title}</a></li>`)}</ul>`;
  return html`<div class="page unit-page">
    <div class="crumbs"><a href="#/c">Courses</a><span>›</span><a href=${`#/c/${course.id}`}>${course.title}</a>${course.stages.length > 1 && html`<span>›</span><span>${stage.title}</span>`}<span>›</span><span>Unit ${unitNo(c, unitId)}</span></div>
    <header class="unit-hero">
      <div><div class="kicker">Unit ${unitNo(c, unitId)} · ${ids.length} topics · ${kcs} KCs · ${mins} min of lessons</div><h1 class="display">${unit.title}</h1>
        ${unit.outcome ? html`<p class="lede">${unit.outcome}</p>` : html`<p class="lede muted">Skeleton unit: its bench, capstone and sections are written by the unit-outline job when the stage resolves.</p>`}</div>
      <div class="unit-status"><span class=${cx('status-pill pill-lg', unit.status)}>${unit.status}</span>${stage.provisional && html`<${Chip}>provisional stage</${Chip}>`}</div>
    </header>
    <div class="unit-grid">
      <section class="card"><h3><${Icon} name="map" /> Concept map</h3><${ConceptMap} src=${src} tiers=${tiers} href=${(id) => `#/c/${course.id}/t/${id}`} /></section>
      <aside class="unit-side">
        ${unit.bench && html`<section class="card bench"><h3><${Icon} name="target" /> Bench: ${unit.bench.title}</h3><p class="small">${unit.bench.description}</p><p class="small muted">A running example for this unit.</p></section>`}
        ${unit.capstone && html`<section class="card"><h3><${Icon} name="trophy" /> Project</h3><${Md} src=${unit.capstone.prompt_md} />${needed.length > 0 && html`<p class="small muted">The project needs ${needed.length === 1 ? 'this lesson, so do it' : 'these lessons, so do them'} first:</p>
          ${lessonList(needed, 'project-uses')}`}${helps.length > 0 && html`<p class="small muted">${helps.length === 1 ? 'This lesson helps' : 'These lessons help'}${needed.length ? ' too' : ''}, but you can do the project without ${helps.length === 1 ? 'it' : 'them'}:</p>
          ${lessonList(helps, 'project-helps')}`}</section>`}
        <section class="card test-card"><h3><${Diamond} label="" /> Unit ${unitNo(c, unitId)} test</h3>
          <p class="small">${paper.map((p) => `${p.part === 'unit' ? 'Paper' : `Part ${p.part}`}: ${p.counts.mcq ? `${p.counts.mcq} MCQs` : ''}${p.counts.mcq && p.counts.predict ? ' + ' : ''}${p.counts.predict ? `${p.counts.predict} predicts` : ''}${p.counts.pattern_id ? ` + ${p.counts.pattern_id} recognition` : ''}${p.counts.code ? `${p.counts.code} unseen problems` : ''} → ${p.minutes} min`).join(' · ')}</p>
          <p class="small muted">Due the study day after every route topic is Practiced. Forms A and B; unseen items only; no help; no negative marks. Not yet scheduled (the planner arrives in step 5).</p></section>
      </aside>
    </div>
    <section class="card unit-topics"><h3><${Icon} name="layers" /> Topics</h3>
      <ol class="ut-list">${ids.map((id) => { const t = model.topics[id]; const at = c.atlas[id]; const p = course.placements[id]; return html`<li class=${cx('ut-row', `cs-${at?.status}`)} data-topic=${id}>
        <a class="ut-link" href=${`#/c/${course.id}/t/${id}`}><${EvGlyph} /><span class="mono ut-label">${model.label[id]}</span><span class="ut-title">${t.title}</span></a>
        <span class="ut-meta"><${TierChip} tier=${p.tier} small /><${Chip}>${t.size} · ${t.kcs.length} KC · ${t.est_min}′</${Chip}><${Chip}>${MODE[t.mode]}</${Chip}><span class=${cx('status-pill', at?.status)}>${at?.status}</span></span>
        ${id === halfTopic && html`<div class="halfway-row"><span>½</span> Halfway application check: 8 minutes over topics ${route.slice(0, unit.halfway_after).map((x) => model.label[x]).join(', ')}, the study day after they are Practiced.</div>`}</li>`; })}</ol></section>
    ${lab && html`<section class="card"><h3><${Icon} name="terminal" /> Lab</h3><ol class="lab-list">${lab.exercises.map((e) => html`<li><span class=${`stage-badge stage-${e.stage}`}>${STAGE[e.stage]}</span><span>${e.title}</span><span class="small muted">${e.est_minutes} min</span></li>`)}</ol>
      <p class="small muted">The fading ladder runs in Pyodide; Lab checks (one held-out code item per code-mode topic) arrive with the exam hall in step 6.</p></section>`}
    ${(unit.interview?.length > 0 || unit.cases?.length > 0) && html`<section class="card"><h3><${Icon} name="mic" /> Interview and Field</h3><p class="small">${unit.interview?.length || 0} interview questions · ${unit.cases?.length || 0} field cases (offered first in each day's hands-on time; never gate completion).</p></section>`}
  </div>`;
}
