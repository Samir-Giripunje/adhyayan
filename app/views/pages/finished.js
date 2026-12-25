// The finished lesson, written once for every look: what was finished, what he can do now (in the course's own words),
// and the one next thing. The look's world shows the lesson done in its own way (the House: the room, its lamp coming
// on; Code: the lesson as a listing that ran to its last line, and the names he now knows). Only what the record shows
// is claimed (finishedSay, app/core/house.js).
import { html, useRef, useState, Md } from '../../lib.js';
import { metKcs } from '../../learner.js';
import { finishedSay, finishedExtra, tonight } from '../../core/house.js';
import { useCourseStory, unitOfLesson } from '../../looks/data.js';
import { nextButton } from './next-words.js';
import { useStore } from '../../store.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { opener, useOwnFiles } from './parts.js';

export function FinishedView({ courseId, topicId }) {
  const view = useCourseStory(courseId);
  const { content } = useStore();
  const { story, n, E } = view;
  const { voice } = usePages();
  const th = useLight();
  const root = useRef();
  const [all, setAll] = useState(false);
  const files = useOwnFiles(courseId);
  const unit = unitOfLesson(view, topicId);
  if (!unit) return html`<div class="page"><p>That lesson is not part of this course. <a href=${`#/c/${courseId}`}>Back to the course</a></p></div>`;
  const topic = content.courses.atlas.topics[topicId];
  const points = topic?.recap?.points?.length ? topic.recap.points : (topic?.kcs || []).map((k) => k.statement).filter(Boolean);
  const say = unit.lessons.some((l) => l.id === topicId) ? finishedSay(unit, topicId, points) : finishedExtra(topic?.title || topicId, !!E.topics[topicId]?.beats.size, points);
  const words = voice.finished(say, unit);
  const href = n.unwritten && !n.practice ? `#/next/${courseId}` : n.href;
  const next = n.item?.kind === 'learn' && !n.unwritten ? n.model.info[n.item.topic]?.title : n.copy?.title;
  const open = opener(courseId);
  const practise = metKcs(n.model, E, topicId).length ? `#/practice/topic/${courseId}/${topicId}` : null;
  const report = files.find((f) => f.name === 'report.py');
  // An extra lesson that stands right behind this one is offered beside the next step, never in its place.
  const extra = unit.extras.find((x) => x.after === topicId && x.lamp < 1);
  return html`<div class="pg-page pg-unit pg-done" data-testid="finished" data-is=${say.lit ? 'lit' : say.half ? 'half' : 'dark'} ref=${root}>
    <${World} of="finished" view=${view} unit=${unit} topicId=${topicId} topic=${topic} say=${say} file=${report?.text ?? null} th=${th} />
    <${Panel} as="aside" class="pg-side" aria-label="The lesson is done">
      <div class="pg-in">
        <p class="pg-which" data-extra>${words.which}</p>
        <h1>${words.title.map((l) => html`<span key=${l}>${l}</span>`)}</h1>
        <p class="pg-lead">${say.before}<b>${say.name}</b>${words.after}</p>
      </div>
      <div class="pg-points lk-scroll">
        ${say.points.length > 0 && html`<ul class="pg-can">${[...say.points, ...(all ? say.more : [])].map((c) => html`<li key=${c}><${Ic} n="lamp" /><${Md} src=${c} inline /></li>`)}</ul>`}
        ${say.more.length > 0 && html`<button type="button" class="lk-word" data-testid="more-points" aria-expanded=${all} onClick=${() => setAll(!all)}>${all ? 'Show fewer' : `Show ${say.more.length} more`}</button>`}
      </div>
      <div class="pg-ways-end">
        <div><a class="lk-key lit pg-wide" data-testid="continue" href=${href} onClick=${open(href)}><span>${next ? `Next: ${next}` : nextButton(n)}</span><${Ic} n="right" /></a><i class="lk-perch" data-perch></i></div>
        ${practise && html`<a class="lk-key pg-wide" data-testid="practise-first" href=${practise} onClick=${open(practise)}><span>Practise first</span><${Ic} n="box" /></a>`}
        ${extra && html`<p class="pg-extra" data-testid="finished-extra">Extra, if you like: <a href=${`#/c/${courseId}/t/${extra.id}`} onClick=${open(`#/c/${courseId}/t/${extra.id}`)}>${extra.title}</a></p>`}
        <a class="lk-word pg-enough" data-testid="enough" href="#/" onClick=${open('#/')}>That is enough for ${tonight(new Date().getHours())}</a>
      </div>
    </${Panel}>
    <${Guide} root=${root} deps=${[topicId, th, all, practise, files.length]} />
  </div>`;
}
