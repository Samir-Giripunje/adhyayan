// Hands-on work of a unit: its exercises, one after the other, and a program to write for each of its lessons he has
// had and not written yet. The page is the desk's own run of tasks (app/views/desk/task.js); what was passed before
// stays passed, and once everything is, all of it can be done again.
import { html, useState, useEffect } from '../lib.js';
import { useStore, emit, emitMany, getDerived, getDraft } from '../store.js';
import { practicePool, codeMinutes } from '../core/assemble.js';
import { exerciseItem, exerciseEvents } from '../core/exercise.js';
import { answerRow, answersName } from '../core/task.js';
import { handsOnId } from '../core/sections.js';
import { servableItems } from '../plan.js';
import { courseNext } from '../learner.js';
import { setCtx, cheerDiya } from './tutor.js';
import { Runner, graded, withMore } from './runner.js';
import { Nowhere } from './chrome/nowhere.js';
import { Ending } from './desk/ending.js';
import { Note } from './desk/note.js';
import { wayTo } from './desk/ways.js';

const place = { no: null, name: 'Hands-on' };

function rowsOf(content, model, derived, courseId, unitId) {
  const unit = model.units[unitId];
  const topic = unit.route.find((x) => model.info[x].mode === 'code') || unit.route[0];
  const all = (content.courses.courses[courseId].labs?.[unitId]?.exercises || []).map((ex) => ({ key: `ex:${ex.id}`, item: exerciseItem(ex, topic, getDraft(`code:${ex.id}`)), ex, topic, done: !!derived.ex[ex.id]?.passT }));
  const E = derived.E;
  for (const id of unit.topics.filter((t) => model.info[t]?.mode === 'code' && E.topics[t]?.studiedDay != null)) {
    const code = practicePool(servableItems(content), id, { includeCode: true }).filter((x) => x.class === 'code');
    const item = code.find((x) => !E.items[x.id]?.everCorrect) || code[0];
    if (item) all.push({ key: `lab:${item.id}`, item, topic: id, label: model.info[id].title, done: E.topics[id].codePracticeDay != null });
  }
  const open = all.filter((r) => !r.done);
  return open.length ? open : all;
}

export function HandsOnPage({ courseId, unitId }) {
  const { derived, content } = useStore();
  const model = derived.models[courseId];
  const unit = model?.units[unitId];
  const [rows] = useState(() => (unit ? rowsOf(content, model, getDerived(), courseId, unitId) : []));
  const [done, setDone] = useState(null);
  useEffect(() => setCtx({ topic: null, course: courseId, section: 'Hands-on', beat: null, beatTitle: '', item: null }), []);
  if (!unit) return html`<${Nowhere} title="This unit is not here">It may have left the course.</${Nowhere}>`;
  const name = unit.title.split(':')[0];
  if (!rows.length) return html`<${Note} courseId=${courseId} topicId=${unit.route[0]} place=${place} title="Nothing to write here yet" testid="no-hands-on" says=${[`A program to write appears for each lesson of **${name}** once you have had it.`]} />`;
  if (done) {
    const way = courseNext(courseId, unit.route, { leaving: unitId });
    const list = rows.map((r) => withMore(r.item, answerRow(r.item, done.answered[r.key] && { correct: done.answered[r.key].correct })));
    const right = list.filter((x) => x.is === 'ok').length;
    const all = right === rows.length;
    return html`<${Ending} courseId=${courseId} topicId=${rows[0].topic} place=${place} kicker=${name} title=${all ? 'You wrote all of it.' : right ? `${right} of ${rows.length} work` : 'Saved'}
      says=${[all ? 'Every program here does what it should, with values you had not seen too.' : 'What is still open waits for you here, just as you left it.']} onward=${wayTo(courseId, way.label, way.href, 'result-next')} answers=${list} name=${answersName(list.length)} />`;
  }
  const onAnswer = (row, r, meta) => {
    if (r.correct) cheerDiya();
    if (row.ex) { emitMany(exerciseEvents(row.ex, row.topic, r, meta, getDerived().ex[row.ex.id])); return []; }
    emitMany([['graded', graded(row.item, { topic: row.topic, ctx: 'lab', ref: `lab:${unitId}`, slot: null, correct: !!r.correct, revealed: !!meta.revealed, assisted: meta.assisted, hints: meta.hints, seconds: meta.seconds })],
      ['handson.done', { unit: unitId, ref: row.item.id, kind: 'code-practice', minutes: codeMinutes(row.item) }]]);
    return [];
  };
  const onDone = (x) => {
    if (rows.some((r) => !x.answered[r.key]?.correct)) emit('activity.skip', { course: courseId, activity: handsOnId(unitId), kind: 'hands-on', on: true });
    setDone(x);
  };
  return html`<${Runner} title=${`Hands-on · ${name}`} rows=${rows} onAnswer=${onAnswer} onDone=${onDone} testid="hands-on" ref="lab" resumes />`;
}
