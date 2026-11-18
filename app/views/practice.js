import { html, useState, useEffect, cx, Icon } from '../lib.js';
import { useStore, emit, emitMany } from '../store.js';
import { practicePool } from '../core/assemble.js';
import { ItemCard } from './items.js';
import { Workspace } from './handson.js';
import { setCtx } from './tutor.js';
import { NextLink } from './runner.js';

export function LabPage({ courseId, unitId }) {
  const { derived, content } = useStore();
  const c = content.courses.courses[courseId];
  const model = derived.models[courseId];
  const lab = c?.labs?.[unitId];
  const E = derived.E;
  const [mins, setMins] = useState(15);
  const [logged, setLogged] = useState(false);
  useEffect(() => setCtx({ topic: null, section: 'Hands-on', beat: null, beatTitle: '' }), []);
  if (!model?.units[unitId]) return html`<div class="page v2-page narrow"><p>We couldn't find that. <a href="#/">Go home</a></p></div>`;
  const codeTopics = model.units[unitId].topics.filter((id) => model.info[id]?.mode === 'code' && E.topics[id]?.studiedDay != null);
  return html`<div class="page v2-page lab-page" data-testid="lab">
    <a class="back" href=${`#/c/${courseId}`}><${Icon} name="back" size=${14} /> ${c.course.title}</a>
    <h1 class="display">Hands-on · ${model.units[unitId].title}</h1>
    <p class="lede">Learn by doing: work through the exercises below, then log the time you spent.</p>
    ${codeTopics.map((id) => { const tp = E.topics[id]; const code = practicePool(content.courses.atlas.items, id, { includeCode: true }).find((x) => x.kind === 'code'); return code && html`<section class="card"><h3><${Icon} name="code" /> Code practice · ${model.info[id].title}</h3>
      <p class="small muted">Write it, run the tests, then submit. ${tp.codePracticeDay != null ? html`<span class="ok-text">Passed.</span>` : ''}</p>
      <${ItemCard} item=${code} profiles=${content.courses.profiles} onResult=${(r, meta) => { if (r.correct == null) return; emitMany([['graded', { item: code.id, version: code.version, family: code.family, kind: code.kind, cls: code.class, level: code.level, topic: id, kcs: code.kcs, ctx: 'lab', ref: `lab:${unitId}`, slot: null, correct: !!r.correct, first: true, assisted: meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: null, misconception: null }], ['handson.done', { unit: unitId, ref: code.id, kind: 'code-practice', minutes: 15 }]]); }} /></section>`; })}
    ${lab ? html`<section class="card"><h3><${Icon} name="terminal" /> Exercises</h3><ol class="lab-list">${lab.exercises.map((ex) => html`<li class="rung open"><div class="rung-head"><span class=${`stage-badge stage-${ex.stage}`}>${ex.stage}</span><span class="rung-title">${ex.title}</span><span class="rung-meta">${ex.est_minutes} min</span></div><${Workspace} ex=${ex} topic=${{ id: model.units[unitId].route.find((x) => model.info[x].mode === 'code') || model.units[unitId].route[0] }} prelude="" /></li>`)}</ol></section>` : html`<p class="small muted">The exercises for this unit aren't written yet.</p>`}
    <section class="card"><h3><${Icon} name="clock" /> How long did you spend?</h3><div class="btn-row"><div class="seg">${[5, 10, 15, 20, 30].map((n) => html`<button class=${cx('seg-btn', mins === n && 'on')} onClick=${() => setMins(n)}>${n} min</button>`)}</div><button class="btn sm" data-testid="log-handson" onClick=${() => { emit('handson.done', { unit: unitId, ref: unitId, kind: 'lab', minutes: mins }); setLogged(true); }}>Log it</button></div>${logged && html`<p class="ok-text small">Logged.</p>`}</section>
    <div class="cta-row"><${NextLink} courseId=${courseId} primary /></div>
  </div>`;
}
