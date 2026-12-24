// A "Try it" he answers in words: a question, or something to design with a few numbers to estimate. The task stands on
// the left; on the right is room to write, then his own words beside a good answer. Diya's reading of it (his own AI),
// or his own ticks when there is none, says which points it makes; it never changes what he has reached.
import { html, Md, useState, useEffect } from '../../lib.js';
import { useStore, emit, getDraft, setDraft } from '../../store.js';
import { skippedOf } from '../../core/sections.js';
import { rounds, answerText, selfVerdicts } from '../../core/tryit.js';
import { PROVIDERS, tutorStatus } from '../../core/tutor.js';
import { useTutorBridge, refreshTutor, judgeAnswer } from '../../tutor-client.js';
import { courseNext } from '../../learner.js';
import { Ic, Key, Mark, Surface } from '../../looks/kit.js';
import { useCourseStory, unitOfLesson } from '../../looks/data.js';
import { inCheck, cheerDiya } from '../tutor.js';
import { useDesk, Frame } from './frame.js';
import { Words } from './words.js';
import { Seam, Sides, useFacts } from './task.js';
import { wayTo } from './ways.js';

const SAYS = { pass: 'You say this.', revise: 'Not in your answer yet.', uncertain: 'Diya could not tell.' };
const SIGN = { pass: 'ok', revise: 'ne', uncertain: 'wait' };

const Task = ({ t }) => (t.format === 'written' ? html`<${Md} class="d-block" src=${t.question_md} />`
  : html`<${Md} class="d-block" src=${t.scenario_md} /><h2 class="d-block-name">What has to hold</h2><ul class="d-block">${t.constraints.map((c, i) => html`<li key=${i}><${Md} inline src=${c} /></li>`)}</ul>`);

// What came of the last try, point by point, and of the tries before it.
function Came({ t, checked, all }) {
  const of = Object.fromEntries(checked.verdicts.map((v) => [v.criterion, v]));
  const ai = checked.by === 'ai';
  const before = all.slice(0, -1).map((r) => { const c = r.checks.at(-1); return `Try ${r.round}: ${c ? `${c.verdicts.filter((v) => v.verdict === 'pass').length} of ${c.verdicts.length} points` : 'not looked at'}.`; });
  return html`<div data-testid="tryit-result" data-by=${checked.by}>
    ${checked.feedback && html`<p class="d-block" data-testid="tryit-feedback">${checked.feedback}</p>`}
    <ul class="d-checks" data-testid="tryit-verdicts">${t.rubric.map((c) => { const v = of[c.id] || { verdict: 'uncertain' }; return html`<li key=${c.id} data-is=${SIGN[v.verdict]} data-testid="tryit-verdict" data-verdict=${v.verdict}><${Mark} is=${SIGN[v.verdict]} /><p>${c.text}</p>
      <p class="d-case-say"><span>${v.quote ? `You wrote: “${v.quote}”` : !ai && v.verdict === 'revise' ? 'You did not tick this.' : SAYS[v.verdict]}</span></p></li>`; })}</ul>
    <p class="d-block d-soft" data-testid="tryit-by">${ai ? `Read by ${PROVIDERS[checked.provider]?.label || checked.provider}${checked.model ? ` ${checked.model}` : ''}. An AI can be wrong; it changes nothing in your progress.` : 'You checked this yourself.'}</p>
    ${before.length > 0 && html`<p class="d-block d-soft" data-testid="tryit-history">${before.join(' ')}</p>`}
  </div>`;
}

export function Writing({ courseId, topicId, section, onSkip }) {
  const { state, content } = useStore();
  const { bridge, health } = useTutorBridge();
  const desk = useDesk(courseId);
  const view = useCourseStory(courseId);
  const unit = unitOfLesson(view, topicId);
  const t = section.tryit;
  const key = `tryit:${courseId}:${section.id}`;
  const all = rounds(state.events, courseId, section.id);
  const last = all.at(-1) || null;
  const checked = last?.checks.at(-1) || null;
  const [writes, setWrites] = useState(!last);
  const [draft, keep] = useState(() => getDraft(key) || { text: last?.text || '', estimates: last?.estimates || {} });
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(null); // why he checks it himself
  const [ticks, setTicks] = useState([]);
  const [side, setSide] = useState(checked ? 'came' : 'task');
  useEffect(() => { refreshTutor(); }, []);
  const title = section.title.replace(/^try it:\s*/i, '');
  useEffect(() => { document.title = title; }, [title]);
  const save = (d) => { keep(d); setDraft(key, d); };
  const st = tutorStatus({ bridge, health, settings: state.settings, t: Date.now() });
  const topics = content.courses.atlas.topics;
  const at = { course: courseId, activity: section.id, kind: section.kind };

  const submit = async () => {
    const round = (last?.round || 0) + 1;
    const text = draft.text.trim();
    emit('activity.submit', { ...at, format: t.format, round, text, ...(t.format === 'design' ? { estimates: draft.estimates } : {}) });
    setDraft(key, undefined);
    setWrites(false); setTicks([]); setSide('task');
    if (inCheck() || !st.live) { setWhy(null); return; }
    setBusy(true);
    try {
      const task = t.format === 'design' ? { format: 'design', scenario_md: t.scenario_md, constraints: t.constraints, estimates: t.estimates, model_md: t.model_md, rubric: t.rubric } : { format: 'written', question_md: t.question_md, model_md: t.model_md, rubric: t.rubric };
      const r = await judgeAnswer({ provider: st.provider, model: st.model, effort: st.effort, packet: { course: { id: courseId, title: content.courses.courses[courseId]?.course.title || courseId }, topic: { title: section.brief.topics.map((id) => topics[id]?.title || id).join(', ') }, section: section.title }, task, response: answerText(t, { text, estimates: draft.estimates }), round });
      emit('activity.check', { ...at, round, by: 'ai', verdicts: r.verdicts, feedback: r.feedback || '', provider: r.provider, model: r.model || null, effort: r.effort || null });
      if (r.verdicts?.length && r.verdicts.every((v) => v.verdict === 'pass')) cheerDiya();
      setSide('came');
    } catch (e) {
      setWhy(e.code === 'quota' ? 'Your AI has reached its usage limit, so look for yourself this time.' : 'Diya could not read it just now, so look for yourself this time.');
    } finally { setBusy(false); }
  };
  const ticked = () => { emit('activity.check', { ...at, round: last.round, by: 'self', verdicts: selfVerdicts(t.rubric, ticks) }); setSide('came'); };

  const move = writes ? (draft.text.trim() ? 'answer' : 'guess') : busy ? 'wait' : checked ? 'next' : 'answer';
  useFacts(desk, move, { 'data-done': !writes && !!checked, 'data-waits': busy });
  const next = courseNext(courseId);
  const skipped = skippedOf(state.events, courseId, section.id);
  const skip = checked ? null : skipped ? { words: 'Put it back on my path', onClick: () => emit('activity.skip', { ...at, on: false }), testid: 'tryit-unskip' } : { words: 'Skip for now', onClick: onSkip, testid: 'tryit-skip' };
  const sides = [{ id: 'task', name: 'The task', ic: 'box' }, ...(checked ? [{ id: 'came', name: 'What it says', ic: 'tick' }] : [])];
  const shown = checked ? side : 'task';
  const bar = { courseId, topicId, ask: true, place: { no: 'Try it', name: title }, up: { href: unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`, unit: unit ? unit.title.split(':')[0] : view.story.title, n: unit?.n } };
  const design = t.format === 'design';
  const mine = last && html`<div class="d-own"><h3>Your answer${all.length > 1 ? `, try ${last.round}` : ''}</h3>${design && html`<ul class="d-guesses">${t.estimates.map((e) => html`<li key=${e.id}>${e.ask} <b>${String(last.estimates[e.id] ?? '').trim() || 'nothing yet'}${e.unit && last.estimates[e.id] ? ` ${e.unit}` : ''}</b></li>`)}</ul>`}<p>${last.text}</p></div>`;
  return html`<${Frame} desk=${desk} bar=${bar} testid="activity-page" facts=${{ 'data-page': 'writing', 'data-section': section.id, 'data-format': t.format }}>
    <${Words} title=${shown === 'came' ? 'What your answer says' : title} kicker=${shown === 'came' ? title : `${design ? 'Something to design' : 'In your own words'}, about ${section.brief?.minutes || 15} minutes`} label="The task" ways="Go on" askable=${false} asked=${move === 'guess'} lit=${move === 'next'}
      top=${checked && html`<${Sides} list=${sides} shown=${shown} onShow=${setSide} />`}
      left=${skip ? html`<button type="button" class="d-quiet d-back" data-testid=${skip.testid} onClick=${skip.onClick}>${skip.words}</button>` : html`<span></span>`} onward=${wayTo(courseId, next.label, next.href, 'step-next')}>
      ${shown === 'came' ? html`<${Came} t=${t} checked=${checked} all=${all} />` : html`${section.brief?.why && html`<p class="d-block d-soft">${section.brief.why}</p>`}<${Task} t=${t} />${skipped && !checked && html`<p class="d-block d-soft" data-testid="tryit-skipped">You skipped this for now. It waits here whenever you like.</p>`}`}
    </${Words}><${Seam} />
    <div class="d-desk" data-shows="writing"><${Surface} name="answers" aria-label="Your answer">
      <h2 class="d-answers-name"><${Ic} n="pen" />${writes ? 'Your answer' : 'Your answer beside a good one'}</h2>
      ${writes ? html`<div class="d-write" data-testid="tryit-answer">
        ${design && html`<fieldset class="d-estimates"><legend>First, a few numbers. A rough guess is fine.</legend>${t.estimates.map((e) => html`<label key=${e.id}><span>${e.ask}</span><span class="d-typed"><input class="d-blank" autocomplete="off" data-testid="tryit-estimate" value=${draft.estimates[e.id] || ''} onInput=${(ev) => save({ ...draft, estimates: { ...draft.estimates, [e.id]: ev.target.value } })} />${e.unit && html`<span>${e.unit}</span>`}</span></label>`)}</fieldset>`}
        <textarea class="d-lines" aria-label=${design ? 'Your design' : 'Your answer'} data-testid="tryit-text" placeholder=${design ? 'The parts, how a request goes through them, and what you gave up for what' : 'Say it as you would to a friend'} value=${draft.text} onInput=${(e) => save({ ...draft, text: e.target.value })}></textarea>
        <div class="d-ways"><${Key} name="hand" lit=${move === 'answer'} place="answer" disabled=${!draft.text.trim()} data-testid="tryit-submit" onClick=${submit}>${st.live ? 'Let Diya read it' : 'Compare it with a good answer'}</${Key}>
          ${last && html`<button type="button" class="d-quiet" onClick=${() => setWrites(false)}>Leave it as it was</button>`}</div></div>`
      : html`<div class="d-write" data-beside>
        ${mine}
        ${busy ? html`<p class="d-block" role="status" data-testid="tryit-checking">Diya is reading your answer. That takes a moment.</p>` : html`<div class="d-model" data-testid="tryit-model"><h3>A good answer</h3><${Md} src=${t.model_md} /></div>`}
        ${!busy && !checked && html`${why && html`<p class="d-block" data-testid="tryit-self-reason">${why}</p>`}<fieldset class="d-points" data-testid="tryit-self-check"><legend>Tick what yours says too, even in other words</legend>
          ${t.rubric.map((c) => html`<label key=${c.id}><input type="checkbox" data-testid="tryit-self-tick" checked=${ticks.includes(c.id)} onChange=${(e) => setTicks(e.target.checked ? [...ticks, c.id] : ticks.filter((x) => x !== c.id))} /><span>${c.text}</span></label>`)}</fieldset>
          <div class="d-ways"><${Key} name="hand" lit place="answer" data-testid="tryit-self-done" onClick=${ticked}>I have ticked what I said</${Key}></div>`}
        ${checked && html`<div class="d-ways"><button type="button" class="d-quiet" data-testid="tryit-revise" onClick=${() => { save({ text: last.text, estimates: last.estimates }); setWrites(true); }}>Write it again, better</button></div>`}</div>`}
    </${Surface}></div>
  </${Frame}>`;
}
