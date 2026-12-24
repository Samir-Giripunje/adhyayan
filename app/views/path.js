// The way to a course: "what's next" (it opens the next step), and the page of the whole course (app/views/pages/course.js)
// with what one may do to a course as a whole: practise anything, tell what was studied elsewhere, a check of what one
// knows, and the change box.
import { html, useState, useEffect, Icon } from '../lib.js';
import { useStore, isAdopted, emit } from '../store.js';
import { matchStudied } from '../core/assemble.js';
import { probeSet } from '../core/placement.js';
import { nextTarget, lessonName } from '../core/next.js';
import { nextLessonLine } from '../core/genstate.js';
import { nextFor, metKcs } from '../learner.js';
import { setCtx } from './tutor.js';
import { Modal, Button, Menu, Field, Textarea, Loading, SkeletonText } from './kit.js';
import { ChangeBox, BuildingLine, useChange } from './change.js';
import { useLessons, stateOf, useGenerate, GenNote } from './generate.js';
import { PreviewPage } from './pages/preview.js';
import { CourseView } from './pages/course.js';
import { Nowhere } from './chrome/nowhere.js';

const focusChange = () => {
  document.querySelector('[data-testid="change-box"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const input = document.getElementById('change-input');
  if (input && !input.disabled) input.focus({ preventScroll: true });
};

let cameFrom = '';
window.addEventListener('hashchange', (e) => { const i = (e.oldURL || '').indexOf('#'); cameFrom = i < 0 ? '' : e.oldURL.slice(i); });

// "What's next" for a course. It opens the next step; nextTarget never points it at itself or back at the screen
// that sent the learner here, so it cannot loop. When the next lesson isn't written yet there is nothing to open:
// it shows the course with a prompt to generate that lesson.
export function NextRedirect({ courseId }) {
  const { content } = useStore();
  const n = content.courses.courses[courseId] ? nextFor(courseId) : null;
  const t = nextTarget(n, courseId, cameFrom);
  const [waiting] = useState(t.prompt || null);
  useEffect(() => { if (!waiting) location.replace(t.to); }, []);
  if (!waiting) return html`<div class="page v2-page narrow"><${Loading} label="Opening your next step" testid="page-loading"><${SkeletonText} lines=${3} /></${Loading}></div>`;
  return html`<${PathPage} courseId=${courseId} /><${NextPrompt} courseId=${courseId} topic=${waiting} practice=${n.practice} />`;
}

const SOON = 'It opens here as soon as it is ready.';
const PROMPT_HINT = { none: `Generate it now. ${SOON}`, failed: 'You can try again, or go back to the course.' };

function NextPrompt({ courseId, topic, practice }) {
  const { derived } = useStore();
  const lessons = useLessons(courseId);
  const { note, asking, ask } = useGenerate(courseId);
  const model = derived.models[courseId];
  const written = !!model.info[topic]?.stocked;
  const raw = stateOf(lessons, topic);
  const state = written || raw === 'ready' ? 'writing' : raw;
  const course = `#/c/${courseId}`;
  useEffect(() => { if (written) location.replace(`${course}/t/${topic}`); }, [written]);
  return html`<${Modal} title="Next lesson" onClose=${() => location.replace(course)}>
    <div class="next-prompt" data-testid="next-prompt" data-topic=${topic} data-state=${state}>
      <p class="np-topic" data-content>${lessonName(model, topic)} · ${model.info[topic]?.title || ''}</p>
      <p class="np-line" data-testid="prompt-line" role="status">${state === 'writing' && html`<span class="build-dot" aria-hidden="true"></span>`}${nextLessonLine(state, false)}</p>
      <p class="small muted">${PROMPT_HINT[state] || SOON}</p>
      <div class="btn-row">
        ${(state === 'none' || state === 'failed') && html`<${Button} variant="primary" data-testid="prompt-generate" disabled=${asking} onClick=${() => ask({ topics: [topic], ...(state === 'failed' ? { retry: true } : {}) })}>${state === 'failed' ? 'Try again' : 'Generate'}</${Button}>`}
        <${Button} data-testid="prompt-back" href=${course} onClick=${(e) => { e.preventDefault(); location.replace(course); }}>Back to the course</${Button}>
        ${practice && html`<${Button} variant="quiet" data-testid="prompt-practice" href=${practice}>Practice what you have learned</${Button}>`}
      </div>
      <${GenNote} note=${note} />
    </div>
  </${Modal}>`;
}

// The page of a course. One that is not begun shows its preview here. at: what the address asks for beside the page itself:
// "change" (the change box in sight) or a step whose panel is open ("test:<unit>", core/step.js).
export function PathPage({ courseId, at }) {
  const { content } = useStore();
  if (!content.courses.courses[courseId]) return html`<${Nowhere} title="This course is not here">It may have been taken out of your courses, or it was never on this computer.</${Nowhere}>`;
  if (!isAdopted(courseId)) return html`<${PreviewPage} id=${courseId} />`;
  return html`<${Whole} key=${courseId} courseId=${courseId} at=${at} />`;
}

function Whole({ courseId, at }) {
  const { content, derived, state } = useStore();
  const c = content.courses.courses[courseId];
  const n = nextFor(courseId);
  const { model } = n;
  const [open, setOpen] = useState(null);
  const change = useChange(courseId);
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: c.course.title, selection: '' }), [courseId]);
  useEffect(() => { if (at === 'change') requestAnimationFrame(focusChange); }, [at]);
  const placed = state.events.some((e) => e.type === 'placement.result' && model.info[e.topic]);
  const canPlace = c.course.goal.level !== 'new' && !placed && !n.path.done && probeSet(model).some((p) => (content.courses.atlas.placement?.[p.topic] || []).length);
  const items = [
    { label: 'Practice anything', hint: 'Any lesson you have read', icon: 'target', testid: 'practice-anything', onSelect: () => setOpen('practice') },
    { label: 'Problem list', hint: 'Problems you saved or keep missing', icon: 'list', href: '#/you/problems' },
    { label: 'Studied this elsewhere?', hint: 'A video, a book, a class', icon: 'book', onSelect: () => setOpen('log') },
    canPlace && { label: 'Know some of this already?', hint: 'A short check moves you ahead', icon: 'check', href: `#/placement/${courseId}` },
    { label: 'Change this course', hint: 'Skip parts, add a deadline, add your papers', icon: 'pen', testid: 'tools-change', onSelect: focusChange },
  ];
  const tools = html`<${Menu} class="tools-menu" popClass="tools-pop" label="Course tools" testid="course-tools" items=${items}
    button=${{ class: 'btn tools-btn', children: html`<${Icon} name="more" size=${16} /> Course tools` }} />`;
  return html`<${CourseView} courseId=${courseId} tools=${tools} building=${html`<${BuildingLine} change=${change} />`} show=${/^(lesson|activity|project|test):/.test(at || '') ? at : null}><${ChangeBox} courseId=${courseId} /></${CourseView}>
    ${open === 'practice' && html`<${Anything} model=${model} E=${derived.E} courseId=${courseId} onClose=${() => setOpen(null)} />`}
    ${open === 'log' && html`<${LogStudied} model=${model} onClose=${() => setOpen(null)} />`}`;
}

// Every lesson he has read, by unit: a press opens practice on it.
function Anything({ model, E, courseId, onClose }) {
  const units = model.unitOrder.map((u, i) => ({ n: i + 1, title: model.units[u].title, ids: model.order.filter((id) => model.info[id].unit === u && metKcs(model, E, id).length) })).filter((u) => u.ids.length);
  return html`<${Modal} title="Practice anything" onClose=${onClose} wide>
    ${units.length ? html`<div class="any-units">${units.map((u) => html`<section key=${u.n}><h4><span>${u.n}</span>${u.title}</h4><ul>${u.ids.map((id) => html`<li key=${id}><a href=${`#/practice/topic/${courseId}/${id}`}>${model.info[id].title}</a></li>`)}</ul></section>`)}</div>`
      : html`<p>Finish your first lesson, then you can practice any lesson you have read.</p>`}</${Modal}>`;
}

export function LogStudied({ model, onClose }) {
  const [text, setText] = useState('');
  const [matches, setMatches] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [saved, setSaved] = useState(false);
  return html`<${Modal} title="Studied this elsewhere?" onClose=${onClose}>
    <div class="log-studied" data-testid="log-studied">
      <p class="small muted">A video, a book chapter or a class. Tell us what it covered and those topics join your practice. Your path doesn't skip them.</p>
      <${Field} label="What did it cover?">${(p) => html`<${Textarea} rows="3" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="e.g. a video on cosine similarity" ...${p} />`}</${Field}>
      <div class="btn-row"><${Button} size="sm" data-testid="log-match" onClick=${() => { const m = matchStudied(text, model); setMatches(m); setChosen(m.slice(0, 3)); }}>Find topics</${Button}></div>
      ${matches && (matches.length ? html`<ul class="match-list">${matches.map((id) => html`<li><label class="pick"><input type="checkbox" checked=${chosen.includes(id)} onChange=${(e) => setChosen(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))} /> ${model.info[id].title}</label></li>`)}</ul>` : html`<p class="small">No topic in this course matched.</p>`)}
      ${matches?.length > 0 && html`<div class="btn-row">${saved ? html`<span class="ok-text">Added ${chosen.length} topic${chosen.length > 1 ? 's' : ''} to your practice.</span>` : html`<${Button} variant="primary" size="sm" data-testid="log-confirm" disabled=${!chosen.length} onClick=${() => { emit('study.claim', { topics: chosen, text: text.trim() || 'studied elsewhere', source: 'external' }); setSaved(true); }}>Add ${chosen.length}</${Button}>`}</div>`}
    </div>
  </${Modal}>`;
}
