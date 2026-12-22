import { html, useState, useEffect, Md, cx, Icon } from '../lib.js';
import { useStore } from '../store.js';
import { evidenceState } from '../core/evidence.js';
import { courseModel } from '../core/lint.js';
import { unitPapers } from '../core/contracts.js';
import { setCtx } from './tutor.js';
import { Button, IconButton, Chip, Segmented } from './kit.js';

const TIER_LABEL = { must: 'Must', recommended: 'Recommended', optional: 'Optional' };
const MODE_LABEL = { code: 'code', prediction: 'predict', quiz: 'quiz' };
const STATUS_LABEL = { stub: 'stub', drafted: 'drafted', stocked: 'stocked' };
const ARCH = { concept: 'Concept', field: 'Field', 'pattern-track': 'Pattern track', tool: 'Tool', syllabus: 'Syllabus' };
const DAYS = { mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S' };

export function useCourse(courseId) {
  const { content } = useStore();
  return courseView(content, courseId);
}

export function courseView(content, courseId) {
  const c = content.courses?.courses[courseId];
  if (!c) return null;
  const topics = Object.fromEntries(Object.keys(c.course.placements).map((t) => [t, content.courses.atlas.topics[t]]).filter(([, t]) => t));
  const model = courseModel({ course: c.course, architect: c.architect, topics });
  return { ...c, model, atlas: topics, items: content.courses.atlas.items, profiles: content.courses.profiles };
}

// A unit's number: its position in the course, as the course outline (path.js) shows it (app/core/util.js unitNumbers).
export const unitNo = (c, u) => c.model.unitNo[u] ?? 0;

export function TierChip({ tier, small }) {
  return html`<span class=${cx('tier', `tier-${tier}`, small && 'sm')} title=${`${TIER_LABEL[tier]} topic`}>${TIER_LABEL[tier]}</span>`;
}

export function EvGlyph({ state = 'new' }) {
  const g = { new: '○', learning: '○', claimed: '◌', practiced: '◐', partial: '◕', proven: '●', retained: '●', kept: '○✓' }[state];
  return html`<span class=${cx('ev-glyph', `ev-${state}`)} title=${state === 'new' ? 'not started' : state}>${g}</span>`;
}

export function Diamond({ label, passed, kind = 'unit' }) {
  return html`<span class=${cx('diamond', passed && 'passed', `d-${kind}`)} title=${label}><i></i><span>${label}</span></span>`;
}

function stats(c) {
  const p = Object.values(c.course.placements);
  const t = c.atlas;
  return {
    must: p.filter((x) => x.tier === 'must').length, rec: p.filter((x) => x.tier === 'recommended').length, opt: p.filter((x) => x.tier === 'optional').length,
    units: Object.keys(c.units).length, topics: p.length, kcs: Object.values(t).reduce((a, x) => a + x.kcs.length, 0),
    stocked: Object.values(t).filter((x) => x.status === 'stocked').length, drafted: Object.values(t).filter((x) => x.status === 'drafted').length,
  };
}

export function CoursesPage() {
  const { content } = useStore();
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'Courses', selection: '' }), []);
  const ids = content.courses?.ids || [];
  return html`<div class="page courses-page">
    <header class="page-head"><div class="kicker">Your courses</div><h1 class="display">What you are studying</h1>
      <p class="lede">Each course is compiled from a goal by the architect, checked by the critic and the phase-S lints, and stocked topic by topic.</p>
      <div class="btn-row"><${Button} variant="primary" href="#/new" data-testid="new-goal-btn"><${Icon} name="map" /> New goal</${Button}></div></header>
    <div class="course-grid">${ids.map((id) => { const c = courseView(content, id); return c && html`<${CourseCard} key=${id} c=${c} />`; })}</div>
  </div>`;
}

export const forecastLabel = (f) => (f?.source === 'gate' ? 'model estimate' : 'estimate (§14 arithmetic)');

function CourseCard({ c }) {
  const s = stats(c);
  const f = c.sketch?.forecast;
  const content = s.stocked + s.drafted;
  return html`<a class="course-card" href=${`#/c/${c.course.id}`} data-course=${c.course.id}>
    <div class="cc-top"><${Chip} class="archetype">${ARCH[c.course.archetype]}</${Chip}><${Chip}>${c.course.scope_class} scope</${Chip}>${c.course.goal.fork && html`<span class="chip fork-chip" title="The interpretation chosen at the fork">${c.course.goal.fork.cards.find((x) => x.id === c.course.goal.fork.chosen)?.label}</span>`}</div>
    <h2 class="display">${c.course.title}</h2>
    <p class="small muted">“${c.course.goal.text}” · ${c.course.goal.target} · ${c.course.goal.depth}</p>
    <div class="cc-stats"><div><b>${c.course.stages.length}</b><span>stage${c.course.stages.length > 1 ? 's' : ''}</span></div><div><b>${s.units}</b><span>units</span></div><div><b>${s.topics}</b><span>topics</span></div><div><b>${s.kcs}</b><span>KCs</span></div></div>
    <div class="tier-bar" title=${`${s.must} must · ${s.rec} recommended · ${s.opt} optional`}><i class="tb-must" style=${`flex:${s.must}`}></i><i class="tb-rec" style=${`flex:${s.rec}`}></i><i class="tb-opt" style=${`flex:${s.opt}`}></i></div>
    <div class="cc-foot"><span>${s.must} must · ${s.rec} rec · ${s.opt} opt</span><span>${content ? `${s.stocked} stocked · ${s.drafted} drafted` : 'skeleton: lessons not stocked yet'}</span></div>
    ${f && html`<div class="cc-forecast"><${Icon} name="clock" size=${13} /><span>≈ ${Math.round(f.median_weeks * 10) / 10} weeks at ${c.course.budget.daily_min} min × ${c.course.budget.days.length} days · ${f.binding} binds · <i>${forecastLabel(f)}</i></span></div>`}
  </a>`;
}

export function CourseMapPage({ courseId }) {
  const c = useCourse(courseId);
  const [zoom, setZoom] = useState('units');
  const [sel, setSel] = useState(null);
  const [outcomesOpen, setOutcomesOpen] = useState(false);
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: c ? `${c.course.title} › map` : 'Course', selection: '' }), [courseId]);
  if (!c) return html`<div class="page"><p>Course not found. <a href="#/c">All courses</a></p></div>`;
  const { course, model } = c;
  const s = stats(c);
  const collapsed = course.stages.length === 1;
  const f = c.sketch?.forecast;
  return html`<div class="page map2-page">
    <div class="crumbs"><a href="#/c">Courses</a><span>›</span><span>${course.title}</span></div>
    <header class="map2-head">
      <div class="map2-title">
        <div class="kicker">${ARCH[course.archetype]} course · ${course.scope_class} scope</div>
        <h1 class="display">${course.title}</h1>
        <p class="small muted">Goal “${course.goal.text}” · target ${course.goal.target} · ${course.goal.depth} depth · level ${course.goal.level}</p>
        <div class="budget-row"><${Chip}><${Icon} name="clock" size=${12} /> ${course.budget.daily_min} min/day</${Chip}><span class="days">${['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => html`<i class=${course.budget.days.includes(d) && 'on'} title=${d}>${DAYS[d]}</i>`)}</span><${Chip}>reviews ≤ ${course.budget.review_min} min</${Chip}><${Chip}>tests ${Math.round(course.budget.test_share * 100)}%</${Chip}><${Chip}>weekly slot ${course.budget.weekly_slot}</${Chip}></div>
      </div>
      <div class="map2-stats">
        <div><b>${course.stages.length}</b><span>stages</span></div><div><b>${s.units}</b><span>units</span></div><div><b>${s.topics}</b><span>topics</span></div><div><b>${course.committed_route.topics.length}</b><span>on route</span></div>
        ${f && html`<div class="fc" data-testid="map-forecast"><b>≈ ${Math.round(f.median_weeks * 10) / 10} wk</b><span>${f.p90_weeks ? `p90 ${Math.round(f.p90_weeks * 10) / 10} · ` : ''}${f.binding} binds · ${forecastLabel(f)}</span></div>`}
      </div>
    </header>
    <section class="outcomes-box">
      <${Button} variant="link" onClick=${() => setOutcomesOpen(!outcomesOpen)}><${Icon} name="target" size=${14} /> ${course.outcomes.length} outcomes · ${course.exclusions.length} out of scope ${outcomesOpen ? '▴' : '▾'}</${Button}>
      ${outcomesOpen && html`<div class="outcomes-grid"><ol class="outcomes">${course.outcomes.map((o) => html`<li><b>${o.id}</b> ${o.text}<div class="small muted">Observable: ${o.observable}</div></li>`)}</ol>
        ${course.exclusions.length > 0 && html`<div><div class="kicker">Out of scope</div><ul class="small">${course.exclusions.map((e) => html`<li><b>${e.text}</b>: ${e.why}</li>`)}</ul></div>`}</div>`}
    </section>
    <div class="map2-bar">
      <${Segmented} label="Zoom" value=${zoom} onChange=${setZoom} options=${[['stages', 'Stages'], ['units', 'Units'], ['topics', 'Topics']]} />
      <div class="legend2"><span><i class="tier-swatch must"></i>must</span><span><i class="tier-swatch recommended"></i>recommended</span><span><i class="tier-swatch optional"></i>optional</span><span class="sep"></span><span>○ new · ◐ practiced · ● proven</span><span class="diamond mini"><i></i></span><span>test</span></div>
    </div>
    ${zoom === 'topics' ? html`<${TopicTable} c=${c} onPick=${setSel} />` : html`<div class="stages">${course.stages.map((st, si) => html`<${StageBand} key=${st.id} c=${c} st=${st} si=${si} zoom=${zoom} collapsed=${collapsed} onPick=${setSel} last=${si === course.stages.length - 1} />`)}
      <div class="final-row"><${Diamond} label="Final test" kind="final" /><span class="small muted">Every course ends with a final test ≥ 7 days after the last unit test.</span></div></div>`}
    ${sel && html`<${WhyDrawer} c=${c} id=${sel} onClose=${() => setSel(null)} />`}
  </div>`;
}

function StageBand({ c, st, si, zoom, collapsed, onPick, last }) {
  const { model, course } = c;
  const n = st.units.reduce((a, u) => a + (model.unitTopics[u]?.length || 0), 0);
  const fo = c.coursePass?.stages.find((x) => x.id === st.id)?.foundation;
  return html`<section class=${cx('stage-band', st.provisional && 'provisional', collapsed && 'collapsed')} data-stage=${st.id}>
    ${!collapsed && html`<header class="stage-head"><span class="stage-no">${fo ? 'F' : si + 1 - (c.coursePass?.stages[0]?.foundation ? 1 : 0)}</span>
      <div><h2>${st.title}</h2><div class="small muted">${st.units.length} units · ${n} topics${st.provisional ? ' · provisional: units are cut when the stage before is half proven' : ''}${fo ? ' · claimable foundations' : ''}</div></div>
      <span class="grow"></span><span class="stage-outcomes">${st.outcome.map((o) => html`<${Chip} title=${course.outcomes.find((x) => x.id === o)?.text}>${o}</${Chip}>`)}</span>
      ${st.exam && html`<${Diamond} label="Stage exam" kind="stage" />`}${st.interview_round && html`<${Chip}>interview round ${st.interview_round.minutes} min</${Chip}>`}</header>`}
    <div class=${cx('unit-row', zoom === 'stages' && 'compact')}>${st.units.map((u) => html`<${UnitBracket} key=${u} c=${c} u=${u} zoom=${zoom} onPick=${onPick} />`)}</div>
  </section>`;
}

function UnitBracket({ c, u, zoom, onPick }) {
  const { derived } = useStore();
  const { model, course } = c;
  const unit = c.units[u];
  const ids = model.unitTopics[u] || [];
  const kcs = ids.reduce((a, id) => a + (model.topics[id]?.kcs.length || 0), 0);
  const mins = ids.reduce((a, id) => a + (model.topics[id]?.est_min || 0), 0);
  const route = ids.filter((id) => model.route.has(id));
  const half = unit?.halfway_after;
  const paper = unitPapers(route.map((id) => ({ id, mode: model.topics[id].mode, kcs: model.topics[id].kcs.length })), course.archetype);
  const status = unit?.status || 'stub';
  return html`<article class=${cx('unit-card', `us-${status}`)} data-unit=${u}>
    <a class="unit-head" href=${`#/c/${course.id}/u/${u}`}><span class="unit-no">U${unitNo(c, u)}</span><span class="unit-title">${unit?.title || u}</span><span class=${cx('status-pill', status)}>${STATUS_LABEL[status]}</span></a>
    <div class="unit-meta small muted">${ids.length} topics · ${kcs} KCs · ${mins} min${zoom === 'stages' ? '' : ` · paper ${paper.map((p) => `${p.minutes}′`).join(' + ')}`}</div>
    ${zoom === 'units' && html`<ol class="topic-chips">${ids.map((id, i) => {
      const t = model.topics[id];
      const p = course.placements[id];
      const at = c.atlas[id];
      return html`<li class="tc-li">${half && route.indexOf(id) === half && html`<span class="halfway" title="Halfway application check falls due here">½</span>`}
        <button class=${cx('topic-chip', `tier-${p.tier}`, `cs-${at?.status || 'stub'}`, p.badges.includes('generated-only') && 'gen')} data-topic=${id} onClick=${() => onPick(id)} title=${`${model.label[id]} ${t.title} · ${TIER_LABEL[p.tier]} · ${t.kcs.length} KCs · ${t.est_min} min`}>
          <${EvGlyph} state=${evidenceState(derived.E, id, derived.info[id])} /><span class="tc-label">${model.label[id]}</span><span class="tc-title">${t.title}</span><span class="tc-mode">${MODE_LABEL[t.mode]}</span></button></li>`;
    })}<li class="tc-li end"><${Diamond} label=${`Unit ${unitNo(c, u)} test`} /></li></ol>`}
  </article>`;
}

function TopicTable({ c, onPick }) {
  const { model, course } = c;
  return html`<div class="tbl-scroll"><table class="topic-table"><thead><tr><th>#</th><th>Topic</th><th>Tier</th><th>Size</th><th>KCs</th><th>Min</th><th>Mode</th><th>Content</th></tr></thead>
    <tbody>${model.order.map((id) => { const t = model.topics[id]; const p = course.placements[id]; const at = c.atlas[id]; return html`<tr data-topic=${id}>
      <td class="mono">${model.label[id]}</td><td><${Button} variant="link" onClick=${() => onPick(id)}>${t.title}</${Button}></td><td><${TierChip} tier=${p.tier} small /></td><td>${t.size}</td><td>${t.kcs.length}</td><td>${t.est_min}</td><td>${MODE_LABEL[t.mode]}</td><td><span class=${cx('status-pill', at?.status)}>${at?.status || 'stub'}</span></td></tr>`; })}</tbody></table></div>`;
}

export function whyText(c, id) {
  const p = c.course.placements[id];
  const w = p.why;
  const o = c.course.outcomes.find((x) => x.id === w.outcome);
  if (w.rule === 'outcome-closure') return { head: `Must: ${o ? `${o.id}, ${o.text}` : w.outcome} needs it${w.via?.length ? ` via ${w.via.map((v) => c.model.label[v]).join(' → ')}` : ''}.`, terms: null };
  if (w.rule === 'llm-only-cap') return { head: 'Optional: generated-only (no pinned source names it), so it is capped at optional.', terms: w.terms };
  if (w.rule === 'pick-default') return { head: 'Recommended: the default member of its pick-one group.', terms: w.terms };
  // a person's choice (an accepted change, or a tier set by hand) replaces the score, which is then absent or out of date
  if (w.rule === 'learner' || typeof w.score !== 'number') return { head: `${TIER_LABEL[p.tier]}: set by hand, not by the enrichment score.`, terms: null };
  return { head: `${TIER_LABEL[p.tier]}: enrichment score ${w.score.toFixed(2)} ${p.tier === 'recommended' ? '≥' : '<'} 0.40.`, terms: w.terms };
}

function WhyDrawer({ c, id, onClose }) {
  const { model, course } = c;
  const t = model.topics[id];
  const p = course.placements[id];
  const at = c.atlas[id];
  const why = whyText(c, id);
  const srcKind = Object.fromEntries(course.sources.map((s) => [s.id, s.kind]));
  return html`<aside class="drawer why-drawer" role="dialog" aria-label=${t.title}>
    <header><div><div class="kicker">${model.label[id]} · unit ${unitNo(c, p.unit)}</div><h2>${t.title}</h2></div><${IconButton} icon="close" label="close" onClick=${onClose} /></header>
    <div class="why-chips"><${TierChip} tier=${p.tier} /><${Chip}>${t.size} · ${t.kcs.length} KC${t.kcs.length > 1 ? 's' : ''} · ${t.est_min} min</${Chip}><${Chip}>${MODE_LABEL[t.mode]} mode</${Chip}><span class=${cx('status-pill', at?.status)}>${at?.status || 'stub'}</span></div>
    <section class="why-box"><div class="kicker">Why this tier</div><p>${why.head}</p>
      ${why.terms && html`<table class="score-tbl small"><tr><td>spine</td><td>0.30 × ${why.terms.spine}</td></tr><tr><td>support</td><td>0.25 × ${why.terms.support}</td></tr><tr><td>fanout</td><td>0.25 × ${why.terms.fanout}</td></tr><tr><td>lens</td><td>0.20 × ${why.terms.lens}</td></tr></table><p class="small muted">Lens: ${why.terms.lens_reason}</p>`}</section>
    ${t.requiresWhy?.length > 0 && html`<section><div class="kicker">Builds on</div><ul class="req-list">${t.requiresWhy.map((r) => html`<li><${Button} variant="link" onClick=${() => document.querySelector(`[data-topic="${r.topic}"]`)?.click()}>${model.label[r.topic] || ''} ${model.topics[r.topic]?.title || r.topic}</${Button}><div class="small muted">${r.reason}</div></li>`)}</ul><p class="small muted">Prerequisites recommend; they never lock. “Study anyway” always works.</p></section>`}
    <section><div class="kicker">Knowledge components</div><ul class="kc-list">${t.kcs.map((k) => html`<li><span class="mono small">${k.id.replace(/^kc-/, '')}</span> ${k.statement}</li>`)}</ul></section>
    <section><div class="kicker">Sources</div><div class="src-badges">${(t.sources || []).map((s) => html`<${Chip} title=${s.entry}>${srcKind[s.source] || s.source} · ${s.source}</${Chip}>`)}${p.badges.includes('generated-only') && html`<${Chip} class="warn">generated-only</${Chip}>`}</div></section>
    <div class="btn-row"><${Button} variant="primary" href=${`#/c/${course.id}/t/${id}`}>${at?.status === 'stub' ? 'Open stub' : 'Open lesson'}</${Button}><${Button} href=${`#/c/${course.id}/u/${p.unit}`}>Unit ${unitNo(c, p.unit)}</${Button}></div>
  </aside>`;
}
