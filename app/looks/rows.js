// The list of a unit's lessons and what stands at its end: the same rows for every look. It draws what the story says
// (app/core/house.js) and nothing else; a look colours it through its sheet.
import { html, cx, Md } from '../lib.js';
import { go } from '../learner.js';
import { numberWord, cap } from '../core/house.js';
import { Ic } from './icons.js';
import { lessonPlace, lessonLine } from './data.js';

// extras: the unit's own page shows the lessons beside the way, each where it stands in the unit's order.
export function rowsOf(view, unit, links, voice = {}, { extras = false } = {}) {
  const { story } = view;
  // What is next may have no row in a room (a recall is over many lessons): the lamp then stands where the learner is.
  const at = story.stands && story.stands.unit === unit.id ? story.stands : null;
  // what each row knows besides its state: a lesson its screens, where he stands in it and the course's line for it;
  // the others a word for the side (said in full by their note)
  const rows = unit.lessons.map((l, i) => {
    const topic = view.topics?.[l.id];
    const place = l.lamp < 1 && !l.unwritten ? lessonPlace(view.courseId, topic) : null;
    return {
      key: `lesson:${l.id}`, kind: 'lesson', lamp: l.lamp, mark: String(i + 1), title: l.title, href: links.lesson(l), cur: at?.spot === 'lesson' && at.id === l.id,
      note: l.unwritten ? 'Being written' : l.lamp === 1 ? 'Done' : l.lamp === 0.5 ? 'Half done' : '', state: true,
      line: lessonLine(view, unit.id, l.id), screens: topic?.screens?.length || 0, place: place && place.at > 1 ? place : null,
    };
  });
  const lessonsDone = unit.lessons.every((l) => l.lamp === 1);
  if (links.practice) rows.push({ key: 'practice', kind: 'practice', mark: 'P', icon: 'box', title: 'Practice', href: links.practice, cur: at?.spot === 'practice', note: 'Short tasks with what you know so far', side: 'open' });
  if (unit.project) {
    const done = unit.project.state === 'done';
    rows.push({ key: 'project', kind: 'project', mark: '*', icon: 'fire', lamp: done ? 1 : 0, title: unit.project.title === 'Your project' ? 'Your project' : `Project: ${unit.project.title}`, href: links.project, cur: at?.spot === 'project', note: done ? 'Done' : unit.project.state === 'later' ? 'Not done yet. Open it any time' : 'Make something of your own', state: done, side: done ? null : unit.project.state === 'later' ? 'left for later' : 'waiting for you' });
  }
  for (const a of unit.activities) {
    const row = { key: `activity:${a.id}`, kind: 'activity', mark: '+', icon: 'star', lamp: a.state === 'done' ? 1 : 0, title: a.title, href: links.activity(a), note: a.state === 'done' ? 'Done' : a.state === 'waiting' ? 'Not ready yet' : a.state === 'skipped' ? 'Skipped. Open it any time' : '', state: true };
    // a task stands right after the lesson it belongs to; one of the whole unit after its lessons
    let at = rows.findIndex((r) => r.key === `lesson:${a.after}`) + 1;
    while (at && rows[at]?.kind === 'activity') at++;
    rows.splice(at || rows.length, 0, row);
  }
  // behind their lesson and its tasks, in the order the unit has them
  let front = 0;
  for (const x of extras ? unit.extras : []) {
    const row = { key: `extra:${x.id}`, kind: 'extra', lamp: x.lamp, mark: '·', title: x.title, href: links.lesson(x), note: x.lamp === 1 ? 'Extra: read' : x.lamp === 0.5 ? 'Extra: begun' : 'Extra, if you like', state: x.lamp === 1, line: lessonLine(view, unit.id, x.id) };
    let at = x.after ? rows.findIndex((r) => r.key === `lesson:${x.after}`) + 1 : front++;
    while (x.after && (rows[at]?.kind === 'activity' || rows[at]?.kind === 'extra')) at++;
    rows.splice(at, 0, row);
  }
  if (unit.lessons.length && unit.test !== 'none') rows.push({ key: 'test', kind: 'test', mark: 'T', icon: 'door', lamp: unit.test === 'passed' ? 1 : 0, title: 'Unit test', href: links.test, asks: links.test.includes('/path/test:'), cur: at?.spot === 'test', note: unit.test === 'passed' ? 'Done: passed' : unit.test === 'taken' ? 'Taken. Some lessons come back' : voice.testNote || 'Opens the door to the next room', state: unit.test === 'passed', side: unit.test === 'passed' ? null : unit.test === 'taken' ? 'take it again' : lessonsDone ? 'ready' : 'after the lessons' });
  return rows;
}

// The beads of a lesson begun: one for each screen, those behind him full, the one he stands on lit.
export const Beads = ({ at, n }) => html`<span class="lk-beads" aria-hidden="true">${Array.from({ length: n }, (_, k) => html`<i key=${k} data-is=${k + 1 < at ? 'done' : k + 1 === at ? 'here' : 'todo'}></i>`)}</span>`;

// The side of a row, for a look that has room for it: how far he is in a lesson, how long one still to come is, a word
// for the rest, and on the row where he stands the key that goes on (the row is the link; the key is its sign).
function side(r) {
  const at = r.place && Math.min(r.place.at, r.place.n);
  return [
    r.place && html`<${Beads} at=${at} n=${r.place.n} /><span class="lk-of">${at} of ${r.place.n}</span>`,
    !r.place && r.kind === 'lesson' && r.lamp < 1 && r.screens > 0 && html`<span class="lk-of">${r.screens} screens</span>`,
    !r.place && r.side && html`<span class="lk-of">${r.side}</span>`,
    r.cur && html`<span class="lk-key lit">Continue <${Ic} n="right" /></span>`,
  ];
}

// onAsk: what a row does that is told about before it opens (a unit's test that is not ready).
export function Rows({ view, rows, onAsk = null }) {
  // The facts stand on each row (promise 2): what it is, and how far he is in it. A look draws a lamp or a line from them.
  const is = (r) => (r.cur ? 'here' : r.lamp === 1 ? 'done' : r.lamp === 0.5 ? 'half' : 'todo');
  return html`<ol class="lk-lamps lk-scroll">${rows.map((r) => html`<li key=${r.key} class=${cx(r.lamp === 1 && r.kind !== 'extra' && 'on', r.cur && 'cur')} data-kind=${r.kind} data-is=${is(r)} data-mark=${r.mark}>
    <a class="lk-row" data-row=${r.key} aria-current=${r.cur ? 'step' : undefined} href=${r.href} onClick=${(e) => { e.preventDefault(); if (r.asks && onAsk) onAsk(r); else go(view.courseId, r.href); }}>
      ${r.icon ? html`<span class=${cx('lk-bulb', r.lamp === 1 && 'on')}><${Ic} n=${r.icon} /></span>` : html`<span class=${cx('lk-bulb', r.lamp === 1 ? 'on' : r.lamp === 0.5 && 'half')}><span>${r.lamp === 1 ? html`<${Ic} n="tick" />` : r.mark}</span></span>`}
      <span class="lk-text"><b>${r.title}</b>${r.note && html`<small class=${cx('lk-note', r.state && 'lk-state')}>${r.note}</small>`}${r.line && html`<small class="lk-line" data-extra><${Md} src=${r.line} inline /></small>`}</span>
      <span class="lk-side" data-extra>${side(r)}</span>
      ${r.cur ? html`<i class="lk-perch" data-perch></i>` : html`<span></span>`}</a></li>`)}</ol>`;
}

export const litWords = (unit) => (unit.lit
  ? `${cap(numberWord(unit.lit))} of ${numberWord(unit.total)} ${unit.total === 1 ? 'lamp is' : 'lamps are'} lit.`
  : `${unit.half === 1 ? 'One lamp is' : `${cap(numberWord(unit.half))} lamps are`} half way there.`);
