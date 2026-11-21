// The parts of a "Try it" task the kind's renderer (app/kinds/try-it.js) is built from: Skip for now, the code task
// (the Lab's Workspace) and the written or design answer with its check (AI feedback through the learner's own tutor
// provider, or a self-check against the model answer when the tutor is offline or out of quota).
import { html, useState, useEffect, Md, cx, Icon } from '../lib.js';
import { useStore, emit, emitMany, getDraft, setDraft, getState } from '../store.js';
import { skippedOf, anchorOf } from '../core/sections.js';
import { rounds, answerText, selfVerdicts, codeGraded, tryitDone, FORMAT_WORD } from '../core/tryit.js';
import { PROVIDERS, tutorStatus } from '../core/tutor.js';
import { useTutorBridge, refreshTutor, judgeAnswer } from '../tutor-client.js';
import { warmPython } from '../runner.js';
import { Workspace } from './handson.js';
import { inCheck, cheerDiya } from './tutor.js';
import { go } from '../learner.js';
import { Button, Tag, Tabs, Field, Input, Textarea, Loading, SkeletonText } from './kit.js';

const VERDICT = { pass: 'Meets it', revise: 'Revise', uncertain: 'Not sure' };

const TAG = { code: 'Try it · code', written: 'Try it · written', design: 'Try it · design' };

// The task pane's head: type tag, minutes, the title (the page's h1) and why it is here.
export function TaskHead({ section, children }) {
  const f = section.tryit?.format || section.brief?.format;
  return html`<header class="ws-head">
    <p class="kicker"><${Tag} tone="task">${TAG[f] || 'Try it'}</${Tag}> about ${section.brief?.minutes || 15} min</p>
    <h1 class="ws-title display">${section.title}</h1>
    ${section.brief?.why && html`<p class="ws-why small muted">${section.brief.why}</p>`}
    ${children}
  </header>`;
}

export function SkipBar({ courseId, section }) {
  const { state } = useStore();
  if (tryitDone(section, state.events, courseId)) return null;
  const skipped = skippedOf(state.events, courseId, section.id);
  const skip = (on) => emit('activity.skip', { course: courseId, activity: section.id, kind: section.kind, on });
  return html`<div class="tryit-skip ws-foot" data-testid="tryit-skip-bar">
    ${skipped
      ? html`<p class="small muted" data-testid="tryit-skipped">Skipped for now. It stays here; do it whenever you like.</p><${Button} variant="quiet" class="small" type="submit" data-testid="tryit-unskip" onClick=${() => skip(false)}>Put it back in Next</${Button}>`
      : html`<${Button} variant="ghost" size="sm" type="submit" data-testid="tryit-skip" onClick=${() => { skip(true); go(courseId, `#/c/${courseId}`); }}>Skip for now</${Button}><span class="small muted">Skipping is fine: it is not a fail.</span>`}
  </div>`;
}

export function CodeTask({ courseId, section }) {
  const { derived, state } = useStore();
  const ex = section.tryit.exercise;
  const model = derived.models[courseId];
  const topic = anchorOf(section.after).id || section.brief.topics.at(-1);
  useEffect(() => { warmPython(); }, []);
  const passed = state.events.some((e) => e.type === 'exercise_submit' && e.ex === ex.id && e.passed);
  const onSubmit = ({ passed: ok, hints, revealed }) => {
    const first = !getState().events.some((e) => e.type === 'graded' && e.ref === `tryit:${section.id}`);
    if (ok) cheerDiya();
    emitMany(codeGraded(section, { kcsOf: (t) => model?.info[t]?.kcs || [], passed: ok, hints, revealed, first }).map((g) => ['graded', g]));
  };
  const head = html`<${TaskHead} section=${section}>${passed && html`<p class="ok-text small" data-testid="tryit-passed"><${Icon} name="check" size=${14} /> Your code passes every check.</p>`}</${TaskHead}>`;
  return html`<div class="tryit-code" data-testid="tryit-code">
    <${Workspace} ex=${ex} topic=${{ id: topic }} prelude="" onSubmit=${onSubmit} split head=${head} foot=${html`<${SkipBar} courseId=${courseId} section=${section} />`} />
  </div>`;
}

function Prompt({ t }) {
  if (t.format === 'written') return html`<div class="tryit-q" data-content><${Md} src=${t.question_md} /></div>`;
  return html`<div class="tryit-q" data-content><${Md} src=${t.scenario_md} />
    <h4>Constraints</h4><ul>${t.constraints.map((c) => html`<li><${Md} src=${c} inline /></li>`)}</ul></div>`;
}

function Verdicts({ t, check }) {
  const byId = Object.fromEntries(check.verdicts.map((v) => [v.criterion, v]));
  return html`<ul class="tryit-verdicts" data-testid="tryit-verdicts">${t.rubric.map((c) => {
    const v = byId[c.id] || { verdict: 'uncertain', quote: '' };
    return html`<li class=${cx('tv', `v-${v.verdict}`)} data-testid="tryit-verdict" data-verdict=${v.verdict}>
      <span class="tv-chip">${VERDICT[v.verdict]}</span><span class="tv-text" data-content>${c.text}</span>
      ${v.quote ? html`<blockquote class="tv-quote" data-content>“${v.quote}”</blockquote>` : check.by === 'ai' && v.verdict === 'revise' ? html`<span class="small muted tv-missing">Not in your answer yet.</span>` : null}
    </li>`;
  })}</ul>`;
}

function SelfCheck({ t, onDone, reason }) {
  const [ticked, setTicked] = useState([]);
  return html`<div class="tryit-self" data-testid="tryit-self-check">
    ${reason && html`<p class="small muted" data-testid="tryit-self-reason">${reason}</p>`}
    <h4>Model answer</h4><div class="tryit-model" data-content><${Md} src=${t.model_md} /></div>
    <h4>Tick what your answer covers</h4>
    <ul class="done-checks">${t.rubric.map((c) => html`<li><label class="pick"><input type="checkbox" class="tick-box" data-testid="tryit-self-tick" checked=${ticked.includes(c.id)} onChange=${(e) => setTicked(e.target.checked ? [...ticked, c.id] : ticked.filter((x) => x !== c.id))} /> <span data-content>${c.text}</span></label></li>`)}</ul>
    <div class="btn-row"><${Button} variant="primary" size="sm" type="submit" data-testid="tryit-self-done" onClick=${() => onDone(ticked)}>Done checking</${Button}></div>
  </div>`;
}

export function AnswerTask({ courseId, section }) {
  const { state, content } = useStore();
  const { bridge, health } = useTutorBridge();
  const t = section.tryit;
  const key = `tryit:${courseId}:${section.id}`;
  const all = rounds(state.events, courseId, section.id);
  const last = all.at(-1) || null;
  const checked = last?.checks.at(-1) || null;
  const [editing, setEditing] = useState(!last);
  const [draft, setDraftState] = useState(() => getDraft(key) || { text: last?.text || '', estimates: last?.estimates || {} });
  const [busy, setBusy] = useState(false);
  const [selfReason, setSelfReason] = useState(null);
  const [tab, setTab] = useState('task');
  useEffect(() => { refreshTutor(); }, []);
  const save = (d) => { setDraftState(d); setDraft(key, d); };
  const pending = last && !checked && !busy;
  const st = tutorStatus({ bridge, health, settings: state.settings, t: Date.now() });
  const course = content.courses.courses[courseId]?.course;
  const titleOf = (id) => content.courses.atlas.topics[id]?.title || id;

  const selfCheck = (round, ticked) => emit('activity.check', { course: courseId, activity: section.id, kind: section.kind, round, by: 'self', verdicts: selfVerdicts(t.rubric, ticked) });
  const submit = async () => {
    const round = (last?.round || 0) + 1;
    const text = draft.text.trim();
    emit('activity.submit', { course: courseId, activity: section.id, kind: section.kind, format: t.format, round, text, ...(t.format === 'design' ? { estimates: draft.estimates } : {}) });
    setDraft(key, undefined);
    setEditing(false);
    if (inCheck() || !st.live) { setSelfReason(st.live ? 'Check this one yourself against the model answer.' : 'The AI checker is not available right now, so check your answer yourself against the model answer.'); return; }
    setBusy(true);
    try {
      const task = t.format === 'design' ? { format: 'design', scenario_md: t.scenario_md, constraints: t.constraints, estimates: t.estimates, model_md: t.model_md, rubric: t.rubric } : { format: 'written', question_md: t.question_md, model_md: t.model_md, rubric: t.rubric };
      const r = await judgeAnswer({ provider: st.provider, model: st.model, effort: st.effort, packet: { course: { id: courseId, title: course?.title || courseId }, topic: { title: section.brief.topics.map(titleOf).join(', ') }, section: section.title }, task, response: answerText(t, { text, estimates: draft.estimates }), round });
      emit('activity.check', { course: courseId, activity: section.id, kind: section.kind, round, by: 'ai', verdicts: r.verdicts, feedback: r.feedback || '', provider: r.provider, model: r.model || null, effort: r.effort || null });
      if (r.verdicts?.length && r.verdicts.every((v) => v.verdict === 'pass')) cheerDiya();
    } catch (e) {
      setSelfReason(e.code === 'quota' ? 'Your AI tutor has reached its usage limit, so check your answer yourself against the model answer.' : 'The AI checker could not answer just now, so check your answer yourself against the model answer.');
    } finally { setBusy(false); }
  };

  const form = html`<div class="tryit-answer" data-testid="tryit-answer">
    ${t.format === 'design' && html`<h4>Your numbers</h4><div class="tryit-estimates">${t.estimates.map((e) => html`<${Field} class="tryit-est" label=${html`<span data-content>${e.ask}</span>`}>${(p) => html`<span class="tryit-est-in"><${Input} data-testid="tryit-estimate" value=${draft.estimates[e.id] || ''} onInput=${(ev) => save({ ...draft, estimates: { ...draft.estimates, [e.id]: ev.target.value } })} ...${p} />${e.unit ? html`<span class="small muted">${e.unit}</span>` : ''}</span>`}</${Field}>`)}</div>`}
    <${Field} class="tryit-draft" id=${`tryit-text-${section.id}`} label=${html`<span class="tryit-draft-h">${t.format === 'design' ? 'Your design' : 'Your answer'}</span>`}>${(p) => html`<${Textarea} class="tryit-text" rows="12" data-testid="tryit-text" value=${draft.text} onInput=${(e) => save({ ...draft, text: e.target.value })} placeholder=${t.format === 'design' ? 'The parts, how a request flows through them, and the trade-offs you chose' : 'Write it in your own words'} ...${p} />`}</${Field}>
    <div class="btn-row"><${Button} variant="primary" size="sm" type="submit" data-testid="tryit-submit" disabled=${!draft.text.trim()} onClick=${submit}>Check my answer</${Button}>
      ${last && html`<${Button} variant="ghost" size="sm" type="submit" onClick=${() => setEditing(false)}>Cancel</${Button}>`}</div>
  </div>`;

  const label = checked?.by === 'ai' ? `AI feedback · ${PROVIDERS[checked.provider]?.label || checked.provider}${checked.model ? ` ${checked.model}` : ''}` : 'You checked this yourself';
  const TABS = [['task', 'Brief'], ['code', 'Your answer']];
  return html`<div class="tryit-body workspace split answer" data-tab=${tab}>
    <${Tabs} class="ws-tabs" label="Brief and your answer" value=${tab} onChange=${setTab} tabs=${TABS} />
    <div class="ws-pane ws-task" data-pane="task"><div class="ws-brief">
      <${TaskHead} section=${section} />
      <${Prompt} t=${t} />
      <${Button} size="sm" class="ws-to-answer" type="submit" onClick=${() => setTab('code')}>Write your answer <${Icon} name="arrow" size=${14} /></${Button}>
      <${SkipBar} courseId=${courseId} section=${section} />
    </div></div>
    <div class="ws-pane ws-work ws-draft" data-pane="code">
    ${editing ? form : html`
      ${last && html`<div class="tryit-mine"><h4>Your answer${all.length > 1 ? ` · try ${last.round}` : ''}</h4><div class="tryit-mine-text" data-content><${Md} src=${answerText(t, last).replace(/\n/g, '  \n')} /></div></div>`}
      ${busy && html`<${Loading} label="Checking your answer" class="tryit-checking" testid="tryit-checking"><p class="small muted" aria-hidden="true"><span class="dots"><i></i><i></i><i></i></span> Checking your answer…</p><${SkeletonText} lines=${3} /></${Loading}>`}
      ${pending && html`<${SelfCheck} t=${t} reason=${selfReason || 'Check your answer against the model answer.'} onDone=${(ticked) => selfCheck(last.round, ticked)} />`}
      ${checked && html`<section class="tryit-result" data-testid="tryit-result" data-by=${checked.by}>
        <p class="tryit-by"><span class=${cx('tryit-tag', checked.by === 'ai' ? 'ai' : 'self')} data-testid="tryit-by">${label}</span></p>
        ${checked.by === 'ai' && html`<p class="small muted">AI feedback can be wrong. It is here to help you revise and never changes your progress.</p>`}
        ${checked.feedback && html`<p class="tryit-feedback" data-testid="tryit-feedback" data-content>${checked.feedback}</p>`}
        <${Verdicts} t=${t} check=${checked} />
        <details class="tryit-model-wrap"><summary>See the model answer</summary><div class="tryit-model" data-content><${Md} src=${t.model_md} /></div></details>
        <div class="btn-row"><${Button} size="sm" type="submit" data-testid="tryit-revise" onClick=${() => { save({ text: last.text, estimates: last.estimates }); setEditing(true); setSelfReason(null); }}>Revise and check again</${Button}>
          <${Button} variant="quiet" class="small" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>Back to your course</${Button}></div>
        ${all.length > 1 && html`<p class="small muted" data-testid="tryit-history">${all.slice(0, -1).map((r) => { const c = r.checks.at(-1); return c ? `Try ${r.round}: ${c.verdicts.filter((v) => v.verdict === 'pass').length} of ${c.verdicts.length} met` : `Try ${r.round}: not checked`; }).join(' · ')}</p>`}
      </section>`}`}
    </div>
  </div>`;
}

