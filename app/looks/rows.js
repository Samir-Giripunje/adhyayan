// The list of a unit's lessons and what stands at its end: the same rows for every look. It draws what the story says
// (app/core/house.js) and nothing else; a look colours it through its sheet.
import { html, cx } from '../lib.js';
import { go } from '../learner.js';
import { numberWord, cap } from '../core/house.js';
import { Ic } from './icons.js';

export function rowsOf(view, unit, links, voice = {}) {
  const { story } = view;
  // What is next may have no row in a room (a recall is over many lessons): the lamp then stands where the learner is.
  const at = story.stands && story.stands.unit === unit.id ? story.stands : null;
  const rows = unit.lessons.map((l, i) => ({
    key: `lesson:${l.id}`, kind: 'lesson', lamp: l.lamp, mark: String(i + 1), title: l.title, href: links.lesson(l), cur: at?.spot === 'lesson' && at.id === l.id,
    note: l.unwritten ? 'Being written' : l.lamp === 1 ? 'Done' : l.lamp === 0.5 ? 'Half done' : '',
  }));
  if (links.practice) rows.push({ key: 'practice', kind: 'practice', mark: 'P', icon: 'box', title: 'Practice', href: links.practice, cur: at?.spot === 'practice', note: 'Short tasks with what you know so far' });
  if (unit.project) {
    const done = unit.project.state === 'done';
    rows.push({ key: 'project', kind: 'project', mark: '*', icon: 'fire', lamp: done ? 1 : 0, title: unit.project.title === 'Your project' ? 'Your project' : `Project: ${unit.project.title}`, href: links.project, cur: at?.spot === 'project', note: done ? 'Done' : unit.project.state === 'later' ? 'Not done yet. Open it any time' : 'Make something of your own' });
  }
  for (const a of unit.activities) rows.push({ key: `activity:${a.id}`, kind: 'activity', mark: '+', icon: 'star', lamp: a.state === 'done' ? 1 : 0, title: a.title, href: links.activity(a), note: a.state === 'done' ? 'Done' : a.state === 'waiting' ? 'Not ready yet' : a.state === 'skipped' ? 'Skipped. Open it any time' : '' });
  if (unit.lessons.length) rows.push({ key: 'test', kind: 'test', mark: 'T', icon: 'door', lamp: unit.test === 'passed' ? 1 : 0, title: 'Unit test', href: links.test, cur: at?.spot === 'test', note: unit.test === 'passed' ? 'Done: passed' : unit.test === 'taken' ? 'Taken. Some lessons come back' : voice.testNote || 'Opens the door to the next room' });
  return rows;
}

export function Rows({ view, rows }) {
  // The facts stand on each row (promise 2): what it is, and how far he is in it. A look draws a lamp or a line from them.
  const is = (r) => (r.cur ? 'here' : r.lamp === 1 ? 'done' : r.lamp === 0.5 ? 'half' : 'todo');
  return html`<ol class="lk-lamps lk-scroll">${rows.map((r) => html`<li key=${r.key} class=${cx(r.lamp === 1 && 'on', r.cur && 'cur')} data-kind=${r.kind} data-is=${is(r)} data-mark=${r.mark}>
    <a class="lk-row" data-row=${r.key} aria-current=${r.cur ? 'step' : undefined} href=${r.href} onClick=${(e) => { e.preventDefault(); go(view.courseId, r.href); }}>
      ${r.icon ? html`<span class=${cx('lk-bulb', r.lamp === 1 && 'on')}><${Ic} n=${r.icon} /></span>` : html`<span class=${cx('lk-bulb', r.lamp === 1 ? 'on' : r.lamp === 0.5 && 'half')}><span>${r.lamp === 1 ? html`<${Ic} n="tick" />` : r.mark}</span></span>`}
      <span><b>${r.title}</b>${r.note && html`<small>${r.note}</small>`}</span>
      ${r.cur ? html`<i class="lk-perch" data-perch></i>` : html`<span></span>`}</a></li>`)}</ol>`;
}

export const litWords = (unit) => (unit.lit
  ? `${cap(numberWord(unit.lit))} of ${numberWord(unit.total)} ${unit.total === 1 ? 'lamp is' : 'lamps are'} lit.`
  : `${unit.half === 1 ? 'One lamp is' : `${cap(numberWord(unit.half))} lamps are`} half way there.`);
