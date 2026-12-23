// The finished moment: the learner is back in the room, the lamp of the lesson just done comes on, what they can now do
// is said in a few short points, and their own file is on the laptop when there is one. The words come from
// app/core/house.js (finishedSay); only what the record shows is claimed.
import { html, useRef, useState, useEffect, Md } from '../../lib.js';
import { go, metKcs } from '../../learner.js';
import { roomLamps, finishedSay, tonight } from '../../core/house.js';
import { useCourseStory } from '../data.js';
import { nextButton } from '../../views/home.js';
import { useStore } from '../../store.js';
import { ownFile } from '../../files.js';
import { pyLines } from '../../core/codehtml.js';
import { RoomScene } from './room.js';
import { ROOMS } from './art.js';
import { drawable } from './home.js';
import { useLight, Ic, Defs, Diya } from './common.js';

export function FinishedView({ courseId, topicId }) {
  const view = useCourseStory(courseId);
  const { content } = useStore();
  const { story, n, E } = view;
  const th = useLight();
  const root = useRef();
  const [all, setAll] = useState(false);
  const [file, setFile] = useState(null);
  useEffect(() => { let live = true; ownFile('report.py').then((t) => live && setFile(t)); return () => { live = false; }; }, [courseId, topicId]);
  const unit = story.units.find((u) => u.lessons.some((l) => l.id === topicId));
  if (!unit) return html`<div class="page v2-page narrow"><p>That lesson is not part of this course. <a href=${`#/c/${courseId}`}>Back to the course</a></p></div>`;
  const topic = content.courses.atlas.topics[topicId];
  const points = topic?.recap?.points?.length ? topic.recap.points : (topic?.kcs || []).map((k) => k.statement).filter(Boolean);
  const say = finishedSay(unit, topicId, points);
  const art = drawable(courseId, story) ? ROOMS[unit.n] : null;
  const after = art ? roomLamps(unit, art.lamps.length) : [];
  const before = art && (say.lit || say.half) ? after.map((v, k) => (art.lamps.length === unit.lessons.length + 2 ? (k === say.i ? 0 : v) : Math.max(0, v - 1 / art.lamps.length))) : after;
  const href = n.unwritten && !n.practice ? `#/next/${courseId}` : n.href;
  const next = n.item?.kind === 'learn' && !n.unwritten ? n.model.info[n.item.topic]?.title : n.copy?.title;
  const open = (h) => (e) => { e.preventDefault(); go(courseId, h); };
  const practise = metKcs(n.model, E, topicId).length ? `#/practice/topic/${courseId}/${topicId}` : null;
  return html`<div class="hs-page hs-room hs-done" data-testid="finished" ref=${root}>
    <${Defs} />
    ${art && html`<${RoomScene} n=${unit.n} lamps=${before} th=${th} over=${say.lit || say.half ? after : null} delay=${300} />`}
    <aside class="lk-panel hs-side"><i class="lk-rim"></i><div class="lk-face"><i class="lk-glow"></i>
      <div class="hs-in">
        <h1>${say.title.map((l) => html`<span key=${l}>${l}</span>`)}</h1>
        <p class="hs-lead">${say.before}<b>${say.name}</b>${say.after}</p>
      </div>
      <div class="hs-points lk-scroll">
        ${say.points.length > 0 && html`<ul class="hs-can">${[...say.points, ...(all ? say.more : [])].map((c) => html`<li key=${c}><${Ic} n="lamp" /><${Md} src=${c} inline /></li>`)}</ul>`}
        ${say.more.length > 0 && html`<button type="button" class="lk-word" data-testid="more-points" aria-expanded=${all} onClick=${() => setAll(!all)}>${all ? 'Show fewer' : `Show ${say.more.length} more`}</button>`}
      </div>
      <div class="hs-ways-end">
        ${practise && html`<a class="lk-key hs-wide" data-testid="practise-first" href=${practise} onClick=${open(practise)}><span>Practise first</span><${Ic} n="box" /></a>`}
        <div><a class="lk-key lit hs-wide" data-testid="continue" href=${href} onClick=${open(href)}><span>${next ? `Next: ${next}` : nextButton(n)}</span><${Ic} n="right" /></a><i class="lk-perch" data-perch></i></div>
        <a class="lk-word hs-enough" data-testid="enough" href="#/" onClick=${open('#/')}>That is enough for ${tonight(new Date().getHours())}</a>
      </div>
    </div></aside>
    ${art && file != null && html`<aside class="lk-panel hs-mine-file" aria-label="Your report.py"><div class="lk-face"><div class="lk-head"><b>report.py</b></div>
      <ol class="hs-lines lk-scroll">${pyLines(file.replace(/\n$/, '')).map((l, k) => html`<li key=${k}><code class="cm-s-read" dangerouslySetInnerHTML=${{ __html: l || ' ' }}></code></li>`)}</ol></div></aside>`}
    <${Diya} root=${root} deps=${[topicId, th, all, practise, file != null]} />
  </div>`;
}
