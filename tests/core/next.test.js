import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStep, stepCopy, levelsOf, coursePath, lessonNumber, routeTopics } from '../../app/core/next.js';
import { emptyEvidence } from '../../app/core/evidence.js';
import { makeWalker } from '../../app/core/walk.js';
import { loadCourse } from './course-fixtures.js';
import { dayIndex } from '../../app/core/cal.js';

const emb = loadCourse('embeddings-semantic-search');
const sd = loadCourse('system-design');

test('Next picks one item: open work, then recall → practice → lesson → test → fix-up', () => {
  const items = [{ kind: 'learn', topic: 'a', ref: 'a' }, { kind: 'repair', ref: 'r' }, { kind: 'paper', ref: 'p' }, { kind: 'set', ref: 'set', topics: [] }, { kind: 'review', ref: 'reviews', kcs: [] }, { kind: 'debrief', ref: 'debrief' }];
  const kinds = [];
  const done = new Set();
  for (let it; (it = nextStep(items, { done: (x) => done.has(x.kind) })); done.add(it.kind)) kinds.push(it.kind);
  assert.deepEqual(kinds, ['review', 'set', 'learn', 'paper', 'repair'], 'the day closes itself: debrief is never a Next');
  assert.equal(nextStep([...items, { kind: 'analysis', ref: 'x' }]).kind, 'analysis', 'an unfinished test result comes first');
  assert.equal(nextStep(items, { ready: (x) => x.kind !== 'set' && x.kind !== 'review' }).kind, 'learn', 'practice waits until its lesson is read');
  assert.equal(nextStep(items, { done: () => true }), null);
});

test('Next lines are plain: lesson numbers follow the route, tests name their unit', () => {
  const m = emb.model;
  const [t1, t2] = routeTopics(m);
  assert.equal(lessonNumber(m, t2), 2);
  assert.deepEqual(stepCopy({ kind: 'learn', topic: t2, min: 14.6 }, m), { group: 'lesson', title: `Lesson 2 · ${m.info[t2].title}`, min: 15, resume: false });
  assert.equal(stepCopy({ kind: 'learn', topic: t1, retryExit: true, min: 3 }, m).title, `Quick check · ${m.info[t1].title}`);
  assert.equal(stepCopy({ kind: 'set', topics: [{ id: t1 }], min: 8 }, m).title, `Practice · ${m.info[t1].title}`);
  assert.equal(stepCopy({ kind: 'review', kcs: ['a', 'b', 'c'], min: 3 }, m).title, 'Quick recall · 3 questions');
  const u = m.unitOrder[0];
  assert.equal(stepCopy({ kind: 'paper', ob: { kind: 'unit', unit: u }, min: 20 }, m).title, `Unit test · ${m.units[u].title}`);
});

test('levels: stages map to Basics → Core → Advanced → Interview; a one-stage course maps its units', () => {
  const l = levelsOf(sd.model);
  assert.deepEqual(l.map((x) => x.name), ['Basics', 'Core', 'Advanced', 'Interview']);
  assert.deepEqual(l.flatMap((x) => x.units), sd.model.unitOrder, 'every unit once, in order');
  assert.deepEqual(l.at(-1).units, sd.course.stages.at(-1).units, 'the case studies and mocks are the Interview level');
  const e = levelsOf(emb.model);
  assert.deepEqual(e.map((x) => x.name), ['Basics', 'Core', 'Advanced'], 'not an interview course: no Interview level');
  assert.deepEqual(e.flatMap((x) => x.units), emb.model.unitOrder);
});

test('the course path ticks Practiced topics and highlights the first one left', () => {
  const fresh = coursePath(emb.model, emptyEvidence());
  assert.equal(fresh.done, 0);
  assert.equal(fresh.current, routeTopics(emb.model)[0]);
  assert.equal(fresh.position, 1);
  const w = makeWalker({ model: emb.model, items: emb.items, sealed: emb.sealed, learner: {} });
  const d0 = dayIndex(Date.UTC(2026, 10, 23, 12));
  let d = d0;
  while (!Object.values(w.E.topics).some((t) => t.practicedDay != null) && d < d0 + 20) w.studyDay(d++);
  const p = coursePath(emb.model, w.E);
  const flat = p.levels.flatMap((l) => l.units.flatMap((u) => u.topics));
  assert.ok(p.done >= 1);
  assert.equal(flat.filter((x) => x.state === 'done').length, p.done);
  assert.equal(flat.filter((x) => x.state === 'current').length, 1);
  assert.equal(flat.find((x) => x.state === 'current').id, p.current);
  assert.equal(flat.length, p.total);
  assert.equal(coursePath(emb.model, w.E, flat.at(-1).id).current, flat.at(-1).id, 'Next can choose the highlighted topic');
});

test('the course path marks lessons that are not written yet', () => {
  const pd = loadCourse('python-decorators');
  const flat = coursePath(pd.model, emptyEvidence()).levels.flatMap((l) => l.units.flatMap((u) => u.topics));
  const unwritten = flat.filter((t) => t.unwritten);
  assert.ok(unwritten.length > 0 && unwritten.length < flat.length, 'some written, some not written yet');
  for (const t of flat) assert.equal(t.unwritten, !pd.model.info[t.id].stocked, t.id);
  assert.equal(flat[0].unwritten, false, 'the first lesson is written');
});
