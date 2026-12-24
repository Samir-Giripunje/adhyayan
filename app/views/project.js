// A unit's final project: the moment the learner does it alone. The task on the left, their own answer on the right,
// saved as they type; then, when they ask for it, a good answer and a short list to check their own against; and
// Finish. Nothing is locked behind it: they can leave it for later and take the unit test.
import { html, useState, useEffect, Md, cx, Icon } from '../lib.js';
import { useStore, emit, getDraft, setDraft, flush, todayIndex } from '../store.js';
import { unitTestState, testLine, needWords } from '../core/unittest.js';
import { XP } from '../core/evidence.js';
import { projectKey, projectState, projectText, projectWhere, isCodeProject, answerSeen, closingHref, closingText } from '../core/project.js';
import { courseNext, StepBar } from './stepbar.js';
import { testHrefFor } from './coursemap.js';
import { go } from '../learner.js';
import { setCtx } from './tutor.js';
import { Button, Card, Tag, EmptyState, Textarea } from './kit.js';
import { splitDiagrams } from '../core/tutor.js';
import { parseFlowchart } from '../core/mermaid.js';
import { ConceptMap } from './unit.js';
import { PractiseAgain } from './practise-again.js';
import { onDesk } from './desk/frame.js';
import { DeskProject, DeskLastPage } from './desk/project.js';

// What the picture says, for a screen reader: its arrows in words.
const spoken = (src) => {
  try { const g = parseFlowchart(src); const at = Object.fromEntries(g.nodes.map((n) => [n.id, n.label])); return `Diagram: ${g.edges.map((e) => `${at[e.from]} to ${at[e.to]}`).join('; ')}`; } catch { return 'Diagram'; }
};
// The task and the good answer are markdown that may hold a mermaid flowchart: draw it, as the rest of the app does.
function PjMd({ src }) {
  return html`${splitDiagrams(src || '').map((p, i) => (p.kind === 'mermaid' ? html`<div class="pj-md pj-diagram" key=${i}><${ConceptMap} src=${p.text} label=${spoken(p.text)} caption="" /></div>` : html`<${Md} key=${i} src=${p.text} class="pj-md" />`))}`;
}

export function ProjectPage({ courseId, unitId }) {
  const { content, derived, state } = useStore();
  const c = content.courses.courses[courseId];
  const model = derived.models[courseId];
  const unit = c?.units?.[unitId];
  const capstone = unit?.capstone;
  const title = capstone ? projectText(capstone, unit.title).title : 'Project';
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: `Project · ${title}`, selection: '' }), [courseId, unitId]);
  if (!capstone?.prompt_md || !model?.units[unitId]) {
    return html`<div class="page v2-page narrow"><${EmptyState} title="We couldn't find that project" action=${html`<${Button} href="#/">Go home</${Button}>`} /></div>`;
  }
  if (onDesk(c, unitId)) return html`<${DeskProject} courseId=${courseId} unitId=${unitId} c=${c} model=${model} E=${derived.E} />`;
  return html`<${Project} courseId=${courseId} unitId=${unitId} c=${c} model=${model} E=${derived.E} unit=${unit} plain=${!!state.settings.plain} />`;
}

function Project({ courseId, unitId, c, model, E, unit, plain }) {
  const { capstone } = unit;
  const key = projectKey(courseId, unitId);
  const [work, setWork] = useState(() => ({ text: '', open: false, checks: {}, ...(getDraft(key) || {}) }));
  const save = (patch) => { const next = { ...work, ...patch }; setWork(next); setDraft(key, next); };
  useEffect(() => () => flush(), []);
  const { title, task } = projectText(capstone, unit.title);
  const code = isCodeProject(capstone, Object.values(model.info).map((i) => i.mode));
  const state = projectState(E, courseId, unitId);
  const done = state === 'done';
  const written = !!work.text.trim();
  const answer = capstone.answer_md || '';
  const checklist = capstone.checklist || [];
  const n = model.unitOrder.indexOf(unitId) + 1;
  const closing = !!capstone.closing_md;
  const seen = answerSeen(capstone, work);
  // finishing with the good answer already read turns the page to the last one; otherwise it waits under the answer
  const finish = () => {
    emit('project.finish', { course: courseId, unit: unitId, title });
    if (closing && seen) go(courseId, closingHref(courseId, unitId));
  };
  const last = closing && done && seen;
  const later = () => {
    emit('project.later', { course: courseId, unit: unitId, on: true });
    go(courseId, `#/next/${courseId}`);
  };
  const nx = courseNext(courseId, model.units[unitId].route);
  // while this project is itself the next thing, Next in the bar goes on to what follows it on the path instead
  const here = nx.n.item?.kind === 'project' && nx.n.item.ref === unitId;
  // the unit test can be taken from here: when the plan has it, or when the learner is ahead of the plan
  const test = testHrefFor(nx.n, E, courseId, unitId);
  const day = todayIndex();
  const stand = unitTestState(model, E, unitId, day);
  const testName = stand.status === 'early' ? 'Take the unit test now' : 'Take the unit test';
  // what is true about the test today, so that nothing here promises what cannot be opened
  const again = stand.status === 'missing' ? stand.missing.filter((m) => m.need === 'again') : [];
  const about = stand.status === 'missing' ? `The unit test still waits for: ${stand.missing.map((m) => `${model.info[m.id].title} (${needWords(model, E, m.id, m.need)})`).join('; ')}. The next lesson is open either way.`
    : stand.status === 'early' ? `${testLine(stand, day)} Nothing here holds you back.`
      : test ? 'Nothing is locked: the unit test and the next lesson are open either way.' : 'Nothing is locked: the next lesson is open either way.';
  return html`<div class="page project-page" data-testid="project" data-unit=${unitId}>
    <a class="back" href=${`#/c/${courseId}`}><${Icon} name="back" size=${14} /> ${c.course.title}</a>
    <header class="pj-head">
      <p class="kicker"><${Tag} tone="task">Project</${Tag}> Unit ${n} · ${unit.title}</p>
      <h1 class="display" data-content>${title}</h1>
      <p class="pj-where">${projectWhere(capstone, code)}</p>
    </header>
    <div class="pj-grid">
      <section class="pj-task" aria-label="The task" data-content><${PjMd} src=${task} /></section>
      <section class="pj-work" aria-label="Your answer">
        <div class="pj-work-in">
          <label class="pj-label" for="pj-answer">Your answer</label>
          <${Textarea} id="pj-answer" class=${cx('pj-answer', code && 'mono')} data-testid="project-answer" spellcheck=${code ? 'false' : 'true'}
            placeholder=${code ? 'Paste your program here when it works, or write what you found.' : 'Write your answer here.'}
            value=${work.text} onInput=${(e) => save({ text: e.target.value })} />
          <p class="small muted pj-saved" data-testid="project-saved">${written ? html`<${Icon} name="check" size=${13} /> Saved. It stays here for you.` : 'It is saved as you type.'}</p>
        </div>
      </section>
    </div>
    ${(answer || checklist.length > 0) && html`<${Compare} answer=${answer} checklist=${checklist} work=${work} written=${written} save=${save} />`}
    ${done ? html`<${Card} as="section" class="pj-end done" data-testid="project-done">
        <h2 class="display">You built this yourself.</h2>
        <p>Nobody filled in blanks for you: you took a task from nothing to the end. That is the real thing.</p>
        ${stand.status !== 'taken' && html`<p class="small muted" data-testid="project-about">${about}</p>`}
        <${PractiseAgain} courseId=${courseId} model=${model} ids=${again.map((m) => m.id)} />
        ${closing && !seen && html`<p data-testid="project-last-waits">There is one more page for you, once you have looked at the good answer above.</p>`}
        <div class="btn-row">${last && html`<${Button} variant="primary" size="lg" data-testid="project-last" href=${closingHref(courseId, unitId)}>Read the last page</${Button}>`}
          <${Button} variant=${last ? 'ghost' : 'primary'} size="lg" data-testid="project-next" href=${nx.href} onClick=${(e) => { e.preventDefault(); go(courseId, nx.href); }}>${nx.label} <${Icon} name="arrow" size=${15} /></${Button}>
          ${test && html`<${Button} variant="ghost" data-testid="project-test" href=${test} onClick=${(e) => { e.preventDefault(); go(courseId, test); }}>${testName}</${Button}>`}
          ${nx.plan ? html`<${Button} variant="ghost" data-testid="project-plan" href=${nx.plan.href} onClick=${(e) => { e.preventDefault(); go(courseId, nx.plan.href); }}>${nx.plan.label}</${Button}>` : html`<${Button} variant="ghost" href=${`#/c/${courseId}`}>Back to your course</${Button}>`}</div>
      </${Card}>` : html`<section class="pj-end">
        <p class="small muted">${written ? 'Done with it? Finish it whenever you feel it is yours.' : 'Worked on paper or in your editor? You can still finish it.'}</p>
        <div class="btn-row">
          <${Button} variant="primary" size="lg" data-testid="project-finish" onClick=${finish}>Finish the project${!plain && html` <span class="pj-xp">+${XP.project} XP</span>`}</${Button}>
          <${Button} variant="ghost" data-testid="project-later" onClick=${later}>Leave it for later</${Button}>
          ${test && html`<${Button} variant="ghost" data-testid="project-test" href=${test} onClick=${(e) => { e.preventDefault(); go(courseId, test); }}>${testName}</${Button}>`}
        </div>
        <p class="small muted" data-testid="project-about">${about}</p>
        <${PractiseAgain} courseId=${courseId} model=${model} ids=${again.map((m) => m.id)} />
      </section>`}
    <${StepBar} courseId=${courseId} here=${{ type: 'project', id: unitId }} next=${here ? null : { label: nx.label, href: nx.href, testid: 'result-next', primary: false }} />
  </div>`;
}

// The last page: a few words after the work is over. Nothing to answer and nothing to press but the way back.
export function ProjectLastPage({ courseId, unitId }) {
  const { content, derived } = useStore();
  const c = content.courses.courses[courseId];
  const capstone = c?.units?.[unitId]?.capstone;
  const ready = !!capstone?.closing_md && !!derived.models[courseId]?.units[unitId]
    && projectState(derived.E, courseId, unitId) === 'done' && answerSeen(capstone, getDraft(projectKey(courseId, unitId)));
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: 'The last page', selection: '' }), [courseId, unitId]);
  // too early (or no such page): the project is where to be
  useEffect(() => { if (!ready) location.replace(`#/c/${courseId}/u/${unitId}/project`); else window.scrollTo(0, 0); }, [ready]);
  if (!ready) return null;
  if (onDesk(c, unitId)) return html`<${DeskLastPage} courseId=${courseId} unitId=${unitId} c=${c} model=${derived.models[courseId]} />`;
  const { title, body } = closingText(capstone);
  return html`<div class="page narrow pj-last" data-testid="project-last-page">
    <article data-content>
      <h1 class=${cx('display', !title && 'sr-only')}>${title || 'The last page'}</h1>
      <${PjMd} src=${body} />
    </article>
    <p class="pj-last-ways"><a href=${`#/c/${courseId}/u/${unitId}/project`}>Back to your project</a><a href=${`#/c/${courseId}`}>${c.course.title}</a></p>
  </div>`;
}

// The good answer stays closed until the learner has written something, or says plainly they want to see it.
function Compare({ answer, checklist, work, written, save }) {
  if (!work.open) {
    return html`<section class="pj-gate" data-testid="project-gate">
      <${Button} data-testid="project-compare" disabled=${!written} onClick=${() => save({ open: true })}><${Icon} name="eye" size=${15} /> ${answer ? 'Compare with a good answer' : 'Check your work'}</${Button}>
      ${!written && html`<p class="small muted">Write your own answer first: that is where the learning is. <${Button} variant="link" data-testid="project-peek" onClick=${() => save({ open: true })}>I'd like to see it without writing</${Button}></p>`}
    </section>`;
  }
  const checks = work.checks || {};
  return html`<section class="pj-compare" data-testid="project-compare-open">
    ${answer && html`<div class="pj-good" data-content><h2 class="pj-h">A good answer</h2>
      <p class="small muted">One good way, not the only one. Look for what yours does differently, and why.</p>
      <${PjMd} src=${answer} /></div>`}
    ${checklist.length > 0 && html`<div class="pj-checks"><div class="pj-checks-in"><h2 class="pj-h">Check yours</h2>
      <ul data-testid="project-checklist" data-content>${checklist.map((line, i) => html`<li key=${i}><label class="pick"><input type="checkbox" checked=${!!checks[i]} onChange=${(e) => save({ checks: { ...checks, [i]: e.target.checked } })} /> <${Md} src=${line} inline /></label></li>`)}</ul>
      <p class="small muted">Only you see these ticks.</p></div></div>`}
  </section>`;
}
