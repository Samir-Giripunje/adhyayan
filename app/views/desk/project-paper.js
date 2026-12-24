// A project of words: a design to work out with paper and a pen. The task on the left, part by part; on the right one
// page for his answer, saved as he types. Then a good answer stands in the task's place, beside his own, with a short
// list to look at his by. Nobody checks it, and nothing waits for it.
import { html, Md, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../lib.js';
import { emit, getDraft, setDraft, flush } from '../../store.js';
import { Ic, Surface } from '../../looks/kit.js';
import { useCourseStory } from '../../looks/data.js';
import { projectKey, projectState, projectText } from '../../core/project.js';
import { partsOf, firstPartName } from '../../core/project-steps.js';
import { go } from '../../learner.js';
import { setCtx } from '../tutor.js';
import { useDesk, Frame } from './frame.js';
import { Words } from './words.js';
import { Seam, Sides, useFacts } from './task.js';
import { Text, LastPage } from './project.js';

const ENOUGH = 300; // letters: from here on the way to the good answer is offered as his next move

export function ProjectPaper({ courseId, unitId, c, model, E, onOver }) {
  const desk = useDesk(courseId);
  const unit = c.units[unitId];
  const { capstone } = unit;
  const { story } = useCourseStory(courseId);
  const u = story.units.find((x) => x.id === unitId);
  const key = projectKey(courseId, unitId);
  const [work, setWork] = useState(() => ({ text: '', open: false, checks: {}, ...(getDraft(key) || {}) }));
  const save = (patch) => { const next = { ...work, ...patch }; setWork(next); setDraft(key, next); };
  useEffect(() => () => flush(), []);
  const { title, task } = useMemo(() => projectText(capstone, unit.title), [capstone]);
  const parts = useMemo(() => partsOf(task), [task]);
  const [side, setSide] = useState('project');
  const box = useRef();
  useLayoutEffect(() => { box.current?.scrollTo({ top: 0 }); }, [side]);
  useEffect(() => { setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: `Project · ${title}`, selection: '' }); document.title = title; }, []);
  const answer = capstone.answer_md || '';
  const list = capstone.checklist || [];
  const finished = projectState(E, courseId, unitId) === 'done';
  const written = !!work.text.trim();
  const room = `#/c/${courseId}/u/${unitId}`;
  const compare = () => { save({ open: true }); setSide('answer'); };
  const finish = () => { emit('project.finish', { course: courseId, unit: unitId, title }); onOver(); };
  const later = () => { emit('project.later', { course: courseId, unit: unitId, on: true }); go(courseId, room); };
  const ready = work.open || !answer;
  const move = finished || (ready ? written || work.open : work.text.trim().length >= ENOUGH) ? 'next' : 'guess';
  useFacts(desk, move, { 'data-done': finished });
  const onward = finished ? { words: desk.look.voice.back(story, u), href: room, testid: 'project-room' }
    : !ready || (side === 'project' && answer) ? { words: 'Compare with a good answer', onClick: compare, no: !written && !work.open, testid: 'project-compare' }
      : { ...desk.look.voice.project(courseId), onClick: finish, testid: 'project-finish' };
  const sides = work.open && answer ? [{ id: 'project', name: 'The project', ic: 'box' }, { id: 'answer', name: 'A good answer', ic: 'hint' }] : [];
  const bar = { courseId, topicId: model.units[unitId].route.at(-1), ask: true, place: { no: null, name: 'The project of this unit' }, up: { href: room, unit: unit.title.split(':')[0], n: u?.n } };
  return html`<${Frame} desk=${desk} bar=${bar} testid="project" facts=${{ 'data-page': 'project', 'data-unit': unitId, 'data-words': '' }}>
    <${Words} title=${side === 'answer' ? 'A good answer' : title} label="The project" ways="Go on" askable=${false} box=${box} asked=${move === 'guess'} lit=${move === 'next' && !finished} onward=${onward}
      left=${finished ? html`<${LastPage} courseId=${courseId} unitId=${unitId} capstone=${capstone} />` : html`<button type="button" class="d-quiet d-back" data-testid="project-later" onClick=${later}>Leave it for later</button>`}
      top=${html`<${Sides} list=${sides} shown=${side} onShow=${setSide} />`}>
      ${side === 'answer' ? html`<p class="d-block">One good way, not the only one. Look for what yours does differently, and why.</p><div data-content data-testid="project-compare-open"><${Text} md=${answer} /></div>`
      : html`${parts.map((p, i) => html`<section key=${i} data-content>${p.head && html`<h2 class="d-block-name">${p.head}</h2>`}${p.md && html`<${Text} md=${p.md} />`}</section>`)}
        ${answer && !work.open && html`<p class="d-block d-more-ways"><button type="button" class="d-link" data-testid="project-peek" onClick=${compare}>Did it on paper, or stuck? See a good answer</button></p>`}`}
      ${list.length > 0 && work.open && side === 'answer' && html`<fieldset class="d-block d-points" data-testid="project-checklist"><legend>Now look at yours, and tick what is so</legend>
        ${list.map((line, i) => html`<label key=${i}><input type="checkbox" checked=${!!work.checks[i]} onChange=${(e) => save({ checks: { ...work.checks, [i]: e.target.checked } })} /><span><${Md} inline src=${line} /></span></label>`)}</fieldset>`}
    </${Words}><${Seam} />
    <div class="d-desk" data-shows="writing"><${Surface} name="answers" aria-label="Your answer">
      <h2 class="d-answers-name"><${Ic} n="pen" />Your answer<span class="d-soft" data-testid="project-saved">${written ? 'saved as you type' : 'a page for all of it, saved as you type'}</span></h2>
      <div class="d-write"><textarea class="d-lines" aria-label="Your answer" data-testid="project-answer" placeholder=${`${firstPartName(parts) ? `${firstPartName(parts)}\n\n` : ''}Write as you think. Short lines and rough numbers are fine; the drawing stays on paper.`} value=${work.text} onInput=${(e) => save({ text: e.target.value })}></textarea></div>
    </${Surface}></div>
  </${Frame}>`;
}
