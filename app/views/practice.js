import { html, useState, useEffect, useRef, cx, Icon } from '../lib.js';
import { useStore, emit, emitMany } from '../store.js';
import { practicePool, codeMinutes } from '../core/assemble.js';
import { servableItems } from '../plan.js';
import { CodeTask } from './codetask.js';
import { Workspace, STAGE } from './handson.js';
import { setCtx } from './tutor.js';
import { StepBar, courseNext } from './stepbar.js';
import { Button, Card, Tag, Segmented, EmptyState } from './kit.js';
import { cheerDiya } from './tutor.js';

const LAB_STATUS = { passed: 'Passed', redeemed: 'Passed', assisted: 'Passed with help', 'revealed-passed': 'Passed after the solution', revealed: 'Solution seen', attempted: 'Tried' };

// The Lab: a unit's exercises one at a time, rising in difficulty (read and change → fill the blanks → write it
// yourself), each in the split workspace. The stepper shows where you are; nothing here is locked.
export function LabPage({ courseId, unitId }) {
  const { derived, content } = useStore();
  const c = content.courses.courses[courseId];
  const model = derived.models[courseId];
  const lab = c?.labs?.[unitId];
  const E = derived.E;
  const exs = lab?.exercises || [];
  const [i, setI] = useState(() => Math.max(0, exs.findIndex((ex) => !derived.ex[ex.id]?.passT)));
  const [mins, setMins] = useState(15);
  const [logged, setLogged] = useState(false);
  const shown = useRef({}); // the code task stays put once on screen, so passing it does not swap it away
  useEffect(() => setCtx({ topic: null, section: 'Hands-on', beat: null, beatTitle: '' }), []);
  if (!model?.units[unitId]) return html`<div class="page v2-page narrow"><p>We couldn't find that. <a href="#/">Go home</a></p></div>`;
  const unit = model.units[unitId];
  const codeTopics = unit.topics.filter((id) => model.info[id]?.mode === 'code' && E.topics[id]?.studiedDay != null);
  const topic = { id: unit.route.find((x) => model.info[x].mode === 'code') || unit.route[0] };
  const ex = exs[Math.min(i, exs.length - 1)];
  const allPassed = exs.length > 0 && exs.every((x) => derived.ex[x.id]?.passT);
  const nx = courseNext(courseId, model.units[unitId].route, { leaving: unitId });
  const head = ex && html`<header class="ws-head">
    <p class="kicker"><${Tag} tone="task">Lab · step ${i + 1} of ${exs.length}</${Tag}> ${ex.est_minutes} min<span class="rung-meta"> · ${ex.est_minutes * 5} XP</span></p>
    <h2 class="ws-title display">${ex.title}</h2>
    <p class="ws-why small muted">${(STAGE[ex.stage] || STAGE.worked)[1]}.</p>
  </header>`;
  const foot = ex && html`<div class="ws-foot lab-foot">
    ${i > 0 && html`<${Button} variant="ghost" size="sm" onClick=${() => setI(i - 1)}><${Icon} name="chevl" size=${14} /> ${(STAGE[exs[i - 1].stage] || STAGE.worked)[0]}</${Button}>`}
    <span class="grow"></span>
    ${i + 1 < exs.length && html`<${Button} size="sm" onClick=${() => setI(i + 1)}>Next exercise: ${(STAGE[exs[i + 1].stage] || STAGE.worked)[0]} <${Icon} name="chev" size=${14} /></${Button}>`}
  </div>`;
  return html`<div class="page work-page lab-page" data-testid="lab">
    <div class="work-top"><a class="back" href=${`#/c/${courseId}`}><${Icon} name="back" size=${14} /> ${c.course.title}</a></div>
    <header class="lab-head">
      <p class="kicker"><${Tag} tone="task">Hands-on</${Tag}> Unit ${model.unitOrder.indexOf(unitId) + 1}</p>
      <h1 class="display">${unit.title}: hands-on</h1>
      <p class="lede" data-testid="lab-lede">${exs.length ? 'Learn by doing. Exercises that get harder: read and change working code, fill in the blanks, then write it yourself.'
        : codeTopics.length ? 'Write code yourself: one task from each lesson of this unit that you have had. Do any you like.'
          : 'There is nothing to do here yet: a code task appears for each lesson of this unit once you have had it.'}</p>
    </header>
    ${exs.length ? html`<ol class="lab-steps" aria-label="Exercises">${exs.map((x, k) => {
      const st = derived.ex[x.id];
      const label = (STAGE[x.stage] || STAGE.worked)[0];
      return html`<li><${Card} variant="interactive" as="button" class=${cx('lab-step', k === i && 'on', st?.passT && 'passed')} aria-current=${k === i ? 'step' : undefined} onClick=${() => setI(k)}>
        <span class="ls-n" aria-hidden="true">${st?.passT ? html`<${Icon} name="check" size=${14} />` : k + 1}</span>
        <span class="ls-text"><span class="ls-stage">${label}</span><span class="ls-title">${x.title}</span><span class="ls-meta small">${x.est_minutes} min${st?.status ? ` · ${LAB_STATUS[st.status] || ''}` : ''}</span></span>
        <span class="ls-pips" aria-label=${`Difficulty ${k + 1} of ${exs.length}`}>${exs.map((_, p) => html`<i class=${p <= k ? 'on' : ''}></i>`)}</span>
      </${Card}></li>`;
    })}</ol>
    <${Workspace} key=${ex.id} ex=${ex} topic=${topic} prelude="" split head=${head} foot=${foot} />`
      : null}
    ${codeTopics.map((id) => { const tp = E.topics[id]; const all = practicePool(servableItems(content), id, { includeCode: true }).filter((x) => x.class === 'code'); const code = shown.current[id] ||= all.find((x) => !E.items[x.id]?.everCorrect) || all[0];
      return code && html`<section class="lab-extra" data-testid="lab-code"><h3><${Icon} name="code" /> Code practice · ${model.info[id].title}</h3>
      <p class="small muted">${tp.codePracticeDay != null ? html`<span class="ok-text">You have passed a code task on this topic.</span>` : 'One task to write, check and keep.'}</p>
      <${CodeTask} row=${{}} item=${code} runRef="lab" onAnswered=${(r, meta) => { if (r.correct) cheerDiya(); emitMany([['graded', { item: code.id, version: code.version, family: code.family, kind: code.kind, cls: code.class, level: code.level, topic: id, kcs: code.kcs, ctx: 'lab', ref: `lab:${unitId}`, slot: null, correct: !!r.correct, first: true, assisted: meta.hints > 0, revealed: !!meta.revealed, confidence: 'think', hints: meta.hints, seconds: meta.seconds, misconception: null }], ['handson.done', { unit: unitId, ref: code.id, kind: 'code-practice', minutes: codeMinutes(code) }]]); }} /></section>`; })}
    <${Card} as="section" class="lab-time"><h3><${Icon} name="clock" /> How long did you spend?</h3>
      <div class="btn-row"><${Segmented} label="Minutes spent" value=${mins} onChange=${setMins} options=${[5, 10, 15, 20, 30].map((m) => [m, `${m} min`])} /><${Button} size="sm" data-testid="log-handson" onClick=${() => { emit('handson.done', { unit: unitId, ref: unitId, kind: 'lab', minutes: mins }); setLogged(true); }}>Log it</${Button}></div>${logged && html`<p class="ok-text small" role="status">Logged.</p>`}</${Card}>
    <${StepBar} courseId=${courseId} here=${{ type: 'lab', unit: unitId }} where=${`Hands-on · ${unit.title}`} next=${{ label: nx.label, href: nx.href, testid: 'result-next', primary: logged || allPassed }} />
  </div>`;
}
