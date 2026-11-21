import { html, useState, useEffect, Md, cx, Icon } from '../lib.js';
import { Chip } from './kit.js';
import { emit, useStore } from '../store.js';
import { Compare } from './lesson.js';
import { setCtx } from './tutor.js';

export function RealWorld({ topic }) {
  const rw = topic.real_world;
  const [fmOpen, setFmOpen] = useState(null);
  useEffect(() => setCtx({ section: 'In production', beat: null, beatTitle: '' }), []);
  const fmById = Object.fromEntries(rw.failure_modes.map((f) => [f.id, f]));
  const src = Object.fromEntries((topic.sources || []).map((s) => [s.id, s]));
  return html`<div class="layer">
    <section class="layer-intro s-real-world">
      <div class="layer-kicker">Layer 6 of 6 · In production</div>
      <h2 class="display">Where this earns its keep, and how it breaks</h2>
      <${Md} src=${rw.intro_md} />
    </section>

    <h3 class="sec-title">Where it's used</h3>
    <div class="usecases">${rw.use_cases.map((u) => html`<div class="usecase"><h4>${u.title}</h4><${Md} src=${u.md} />${u.example_md && html`<div class="eg"><${Icon} name="arrow" size=${12} /> <${Md} src=${u.example_md} inline /></div>`}</div>`)}</div>

    <h3 class="sec-title">Case studies: make the call</h3>
    ${rw.case_studies.map((cs) => html`<${CaseStudy} key=${cs.id} cs=${cs} topic=${topic} fmById=${fmById} src=${src} onFm=${(id) => { setFmOpen(id); setTimeout(() => document.getElementById(`fm-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); }} />`)}

    <h3 class="sec-title">Failure-mode catalogue</h3>
    <div class="fm-list">${rw.failure_modes.map((f) => html`<details class="fm" id=${`fm-${f.id}`} open=${fmOpen === f.id}>
      <summary><span class="fm-name">${f.name}</span><span class="fm-sym">${f.symptom}</span></summary>
      <div class="fm-grid"><div><h5>Cause</h5><${Md} src=${f.cause_md} /></div><div><h5>Detect</h5><${Md} src=${f.detect_md} /></div><div><h5>Fix</h5><${Md} src=${f.fix_md} /></div></div>
    </details>`)}</div>

    ${(rw.tradeoffs || []).map((t) => html`<div class="tradeoff"><${Compare} title=${t.title} columns=${t.columns} rows=${t.rows} />${t.verdict_md && html`<div class="verdict-line"><${Icon} name="spark" size=${14} /> <${Md} src=${t.verdict_md} inline /></div>`}</div>`)}

    <h3 class="sec-title">Sources</h3>
    <ul class="sources">${(topic.sources || []).map((s) => html`<li><${Chip}>${s.kind}</${Chip}> <a href=${s.url} target="_blank" rel="noopener">${s.title}</a></li>`)}</ul>
  </div>`;
}

function CaseStudy({ cs, topic, fmById, src, onFm }) {
  const { derived } = useStore();
  const made = derived.decisions[cs.id];
  const [pick, setPick] = useState(made?.option || null);
  const decide = (o) => {
    if (made) { setPick(o.id); return; }
    setPick(o.id);
    emit('decision', { cs: cs.id, option: o.id, verdict: o.verdict, topic: topic.id });
  };
  return html`<article class="case">
    <header class="case-head"><${Chip}>${cs.domain}</${Chip}>${cs.archetype && html`<span class="chip archetype" title="A composite scenario, not a claim about a named company">archetype</span>`}<h4>${cs.title}</h4></header>
    <${Md} src=${cs.context_md} />
    <div class="pipeline-strip">${cs.pipeline.map((p, i) => html`<div class=${cx('pstep', /your call/i.test(p.detail) && 'q')}><small>${i + 1}</small><b>${p.step}</b><span>${p.detail}</span></div>`)}</div>
    <div class="numbers">${cs.numbers.map((n) => html`<div class="num-tile"><div class="num-v"><${Md} src=${n.value} inline /></div><div class="num-l">${n.label}</div>${n.note && html`<div class="num-n"><${Md} src=${n.note} inline /></div>`}</div>`)}</div>
    <div class="decision">
      <div class="decision-q"><${Icon} name="target" size=${15} /> <b>Your call.</b> <${Md} src=${cs.decision.prompt_md} inline /></div>
      <div class="decision-opts">${cs.decision.options.map((o) => {
        const show = !!pick;
        return html`<div class=${cx('dopt', show && `v-${o.verdict}`, pick === o.id && 'picked')}>
          <button class="dopt-btn" onClick=${() => decide(o)}><span class="opt-mark">${o.id.toUpperCase()}</span><${Md} src=${o.md} inline />${show && html`<span class=${`verdict-chip v-${o.verdict}`}>${o.verdict === 'best' ? 'best call' : o.verdict}</span>`}</button>
          ${show && (pick === o.id || o.verdict === 'best') && html`<div class="dopt-out"><${Md} src=${o.outcome_md} /></div>`}
        </div>`;
      })}</div>
      ${made && html`<p class="small muted">Your first call: <b>${made.option.toUpperCase()}</b> (${made.verdict}). Later picks only reveal outcomes.</p>`}
    </div>
    ${pick && html`<div class="case-after">
      <div class="lessons"><${Icon} name="spark" size=${14} /> <${Md} src=${cs.lessons_md} inline /></div>
      <div class="fm-links">Failure modes in play: ${cs.failure_modes.map((id) => html`<${Chip} onClick=${() => onFm(id)}>${fmById[id]?.name || id}</${Chip}>`)}</div>
      ${cs.sources?.length > 0 && html`<div class="small muted">Sources: ${cs.sources.map((s, i) => html`${i ? ' · ' : ''}<a href=${src[s]?.url} target="_blank" rel="noopener">${src[s]?.title || s}</a>`)}</div>`}
    </div>`}
  </article>`;
}
