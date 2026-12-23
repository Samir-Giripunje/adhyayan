// The parts the pages share, in every look: the one next thing, what else he may do today, his files, the list of all
// units. Each part says what it means (pg-…) and carries its facts as attributes; how it looks is in each look's sheet
// (app/looks/<look>/pages.css), and the words that belong to a look's world come from its voice.
import { html, useState, useEffect, useRef, cx } from '../../lib.js';
import { go } from '../../learner.js';
import { useStore } from '../../store.js';
import { whereLine } from '../../core/house.js';
import { OWN_FILES, fileHref } from '../../looks/data.js';
import { nextLine, nextButton } from '../home.js';
import { useLessons, stateOf } from '../generate.js';
import { useChange, BuildingLine } from '../change.js';
import { ownFile } from '../../files.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';

export const opener = (courseId) => (h) => (e) => { e.preventDefault(); go(courseId, h); };

// The lessons of the unit he is in, one mark each: done, here, or still to come.
export function Steps({ unit, at }) {
  if (!unit?.lessons.length) return null;
  return html`<div class="lk-wicks pg-steps" aria-hidden="true">${unit.lessons.map((l, i) => html`<i key=${l.id} class=${cx(l.id === at ? 'here' : l.lamp === 1 && 'on')} data-is=${l.id === at ? 'here' : l.lamp === 1 ? 'done' : l.lamp === 0.5 ? 'half' : 'todo'}><span class="pg-step" data-extra data-n=${i + 1}>${l.title}</span></i>`)}</div>`;
}

// What is next, with one lit key: the only one on the page. kind: start · next · resume · where · done
export function NextCard({ view, voice }) {
  const { story, n, courseId } = view;
  const lessons = useLessons(n.unwritten ? courseId : null);
  const change = useChange(courseId);
  const state = stateOf(lessons, n.upcoming);
  const unit = story.byId[story.current?.unit] || story.here;
  const href = n.unwritten && !n.practice ? `#/next/${courseId}` : n.href;
  const open = opener(courseId);
  const normal = n.item && !n.unwritten && !(n.finished && !['activity', 'project'].includes(n.item.kind));
  const lessonAt = story.current?.spot === 'lesson' ? unit?.lessons.find((l) => l.id === story.current.id) : null;
  const kind = !normal ? (story.finished ? 'done' : 'where') : n.copy.resume || lessonAt?.lamp === 0.5 ? 'resume' : story.started ? 'next' : 'start';
  const where = [n.finished ? '' : whereLine(story, story.current), n.finished ? 'All topics done' : `Topic ${n.path.position} of ${n.path.total}`].filter(Boolean).join(' · ');
  const done = unit ? unit.lessons.filter((l) => l.lamp === 1).length : 0;
  // "Next: " is read aloud and found by the tests, but not shown: the kicker above already says it, in the look's words.
  return html`<${Panel} as="article" class="pg-next continue-card" data-testid="continue-card" data-course=${courseId} data-is=${kind} data-vt-scope>
    <small class="pg-kicker">${voice.kicker(kind)}</small>
    <h2 data-testid="next-line">${normal ? html`<span class="pg-unseen">Next: </span>${n.copy.title}${n.copy.min ? html`<span class="pg-min"> · ${n.copy.min} min</span>` : ''}` : nextLine(n, state)}</h2>
    <p class="pg-where">${where}</p>
    <${BuildingLine} change=${change} />
    ${unit?.lessons.length > 0 && html`<div class="pg-progress"><${Steps} unit=${unit} at=${lessonAt?.id} /><small class="pg-of" data-extra>${done} of ${unit.lessons.length}</small></div>`}
    <div class="pg-go">
      <a class="lk-key lit" data-testid="continue" href=${href} onClick=${open(href)}>${nextButton(n)} <${Ic} n="right" /></a>
      <i class="lk-perch" data-perch></i>
      ${unit && html`<a class="lk-word pg-into" href=${`#/c/${courseId}/u/${unit.id}`} onClick=${open(`#/c/${courseId}/u/${unit.id}`)}>${voice.intoUnit(unit)}</a>`}
    </div>
    ${n.copy?.note && html`<p class="pg-note" data-testid="next-why">${n.copy.note}</p>`}
  </${Panel}>`;
}

// His own files, each leading to the place where it is written and run. The first lines are a look's to show or not.
export function useOwnFiles(courseId) {
  const [files, setFiles] = useState([]);
  useEffect(() => { let live = true; Promise.all(OWN_FILES.map(async (name) => ({ name, text: await ownFile(name) }))).then((x) => live && setFiles(x.filter((f) => f.text != null))); return () => { live = false; }; }, [courseId]);
  return files;
}

const linesOf = (text) => text.replace(/\n$/, '').split('\n');

export function Files({ view, files, voice }) {
  const open = opener(view.courseId);
  const { content } = useStore();
  const topics = content.courses.atlas.topics;
  if (!files.length) return null;
  return html`<section class="pg-files" data-testid="own-files" aria-label="Your files">
    <h2 class="pg-files-head">${voice.files}</h2>
    <ul>${files.map((f) => { const href = fileHref(view, f.name, topics), lines = linesOf(f.text).filter((l) => l.trim()).length; return html`<li key=${f.name} class="pg-file" data-file=${f.name} data-lines=${lines}>
      <a class="lk-file" href=${href} onClick=${open(href)} aria-label=${`Open ${f.name}, where you write and run it`}><${Ic} n="file" /><b>${f.name}</b></a>
      <small class="pg-file-says" data-extra>${voice.fileSays(f.name, lines, view)}</small>
      <pre class="pg-file-text" data-extra aria-hidden="true">${linesOf(f.text).slice(0, 4).join('\n')}</pre>
    </li>`; })}</ul>
  </section>`;
}

// What he may also do today, beside what is next: the recall that is due, a project left open, his files, the ways on.
export function Also({ view, voice, files }) {
  const { story, n, courseId } = view;
  const review = n.item?.kind !== 'review' ? story.review : null;
  const waiting = story.units.filter((u) => u.done && u.project && u.project.state !== 'done' && !(n.item?.kind === 'project' && n.item.ref === u.id)).pop();
  const open = opener(courseId);
  return html`<div class="pg-also">
    ${review && html`<a class="lk-word pg-recall" data-testid="recall-due" href="#/review"><${Ic} n="star" />${review.count} recall question${review.count === 1 ? '' : 's'} due today</a>`}
    ${waiting && html`<p class="pg-waiting" data-testid="project-open">Not done yet: the project <a href=${`#/c/${courseId}/u/${waiting.id}/project`} onClick=${open(`#/c/${courseId}/u/${waiting.id}/project`)}>${waiting.project.title}</a>.</p>`}
    <${Files} view=${view} files=${files} voice=${voice} />
    <p class="pg-ways"><a class="lk-word" href=${`#/c/${courseId}`} onClick=${open(`#/c/${courseId}`)}>View path</a><a class="lk-word" href="#/street">Your courses</a></p>
  </div>`;
}

// The list of all units, by stage, each with how far the learner is. Escape or a click beside it closes it.
export function AllUnits({ view, onClose }) {
  const { story, courseId } = view;
  const ref = useRef();
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    ref.current?.querySelector('button')?.focus();
    return () => window.removeEventListener('keydown', k);
  }, []);
  return html`<div class="pg-all" role="dialog" aria-modal="true" aria-label=${`All ${story.units.length} units`} data-testid="all-units-list" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="lk-panel"><div class="lk-face" ref=${ref}>
      <div class="lk-head"><b>All ${story.units.length} units</b><a class="lk-word" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>The whole course, step by step</a><button type="button" class="lk-iconkey" aria-label="Close" onClick=${onClose}><${Ic} n="close" /></button></div>
      <div class="pg-cols lk-scroll">${story.stages.map((s) => html`<section key=${s.id}><h3>${s.title || `Part ${s.n}`}</h3><ul>${s.units.map((u) => html`<li key=${u.id} data-is=${u.done ? 'done' : u.lit || u.half ? 'begun' : 'todo'}><button type="button" data-unit=${u.id} onClick=${() => { onClose(); go(courseId, `#/c/${courseId}/u/${u.id}`); }}><span>${u.n}</span><span>${u.title}</span><span>${u.lit ? `${u.lit} of ${u.total}` : `${u.total} ${u.total === 1 ? 'lesson' : 'lessons'}`}</span></button></li>`)}</ul></section>`)}</div>
    </div></div>
  </div>`;
}
