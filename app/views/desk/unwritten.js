// A lesson that is planned and not written yet: its room with this lamp dark, what it will teach, and the way to have it
// written. Once it is there, it opens right here.
import { html, Md, useEffect, useLayoutEffect } from '../../lib.js';
import { useCourseStory, unitOfLesson } from '../../looks/data.js';
import { Key, Scene } from '../../looks/kit.js';
import { useLessons, useGenerate, GenNote, stateOf } from '../generate.js';
import { useDesk, Frame } from './frame.js';
import { Words } from './words.js';

const SAYS = {
  queued: 'It is in the queue to be written.', writing: 'It is being written now. That takes some minutes.', ready: 'It is written. It opens in a moment.',
  paused: 'Writing has paused, and goes on when your usage limit resets.', failed: 'Writing it did not work this time.',
};

const canAsk = (state) => state === 'none' || state === 'failed';

// Where the writing of a lesson or an activity stands, and the key that asks for it.
export function ToWrite({ courseId, state, what }) {
  const { note, asking, ask } = useGenerate(courseId);
  const again = state === 'failed';
  return html`<div class="d-block d-to-write" data-testid="lesson-state" data-state=${state}>
    ${SAYS[state] && html`<p role="status">${SAYS[state]}</p>`}
    ${canAsk(state) && html`<div class="d-ways"><${Key} name="hand" lit place="answer" disabled=${asking} data-testid=${again ? 'try-again' : 'generate'} onClick=${() => ask({ ...what, ...(again ? { retry: true } : {}) })}>${again ? 'Try again' : 'Have it written'}</${Key}></div>`}
    <${GenNote} note=${note} /></div>`;
}

export function UnwrittenDesk({ courseId, topicId, title, kcs = [], sample, preview }) {
  const desk = useDesk(courseId);
  const lessons = useLessons(sample ? null : courseId);
  const state = sample ? null : stateOf(lessons, topicId);
  const view = useCourseStory(courseId);
  const { story } = view;
  const unit = unitOfLesson(view, topicId);
  // the lessons around it, so that he sees where it will stand
  const around = unit?.lessons || [];
  const n = around.findIndex((l) => l.id === topicId) + 1;
  const L = { of: 'lessons', name: unit ? unit.title.split(':')[0] : story.title, steps: [...around.map((l) => ({ key: l.id, title: l.title })), ...(n ? [] : [{ key: topicId, title }])] };
  const can = !sample && canAsk(state);
  useEffect(() => { document.title = title; }, [title]);
  useLayoutEffect(() => {
    for (const k of ['data-words-only', 'data-ready']) desk.root.current.setAttribute(k, '');
    desk.stage.follow(can ? 'answer' : 'next');
  });
  const away = sample ? preview : `#/c/${courseId}${unit ? `/u/${unit.id}` : ''}`;
  const bar = { courseId, topicId, ask: false, up: { href: away, unit: unit ? unit.title.split(':')[0] : story.title, n: unit?.n }, place: { no: n ? `Lesson ${n}` : unit ? 'Extra lesson' : null, name: title } };
  return html`<${Frame} desk=${desk} bar=${bar} testid="lesson-not-ready" facts=${{ 'data-topic': topicId, 'data-kind': 'unwritten' }}>
    <${Words} title=${title} askable=${false} left=${html`<span></span>`} lit=${!can} onward=${{ href: away, words: sample ? 'See the course' : 'Back to the unit', testid: 'not-ready-back' }}>
      <p class="d-block">This lesson isn’t written yet. ${sample ? 'It shows up here when it is ready.' : 'Once it is written, it opens right here.'}</p>
      ${!sample && html`<${ToWrite} courseId=${courseId} state=${state} what=${{ topics: [topicId] }} />`}
      ${kcs.length > 0 && html`<div class="d-block d-will"><h3>What it will teach</h3><ul>${kcs.map((k) => html`<li key=${k.id}><${Md} inline src=${k.statement} /></li>`)}</ul></div>`}
    </${Words}>
    <div class="d-seam" aria-hidden="true"></div>
    <${Scene} of="beside" L=${L} at=${n ? n - 1 : around.length} done=${(i) => around[i]?.lamp === 1} dark courseId=${courseId} topicId=${topicId} />
  </${Frame}>`;
}
