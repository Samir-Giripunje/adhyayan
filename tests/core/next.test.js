import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { nextStep, stepCopy, levelsOf, coursePath, lessonNumber, routeTopics, aheadOf, dueActivities, nextTarget, isNextRoute } from '../../app/core/next.js';
import { emptyEvidence } from '../../app/core/evidence.js';
import { makeWalker } from '../../app/core/walk.js';
import { loadCourse } from './course-fixtures.js';
import { dayIndex } from '../../app/core/cal.js';

const emb = loadCourse('embeddings-semantic-search');
const sd = loadCourse('system-design');

test('Next picks one item: open work, then recall → practice → fix-up → lesson → test', () => {
  const items = [{ kind: 'learn', topic: 'a', ref: 'a' }, { kind: 'repair', ref: 'r' }, { kind: 'paper', ref: 'p' }, { kind: 'set', ref: 'set', topics: [] }, { kind: 'review', ref: 'reviews', kcs: [] }, { kind: 'debrief', ref: 'debrief' }];
  const kinds = [];
  const done = new Set();
  for (let it; (it = nextStep(items, { done: (x) => done.has(x.kind) })); done.add(it.kind)) kinds.push(it.kind);
  assert.deepEqual(kinds, ['review', 'set', 'repair', 'learn', 'paper'], 'the day closes itself: debrief is never a Next');
  assert.equal(nextStep([...items, { kind: 'analysis', ref: 'x' }]).kind, 'analysis', 'an unfinished test result comes first');
  assert.equal(nextStep(items, { ready: (x) => !['set', 'review', 'repair'].includes(x.kind) }).kind, 'learn', 'practice waits until its lesson is read');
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

test('activities are path nodes anchored after a lesson, a unit, a stage or the end; an anchor off the path falls back, never vanishes', () => {
  const m = sd.model;
  const route = routeTopics(m);
  const x = route[2];
  const ux = m.info[x].unit;
  const unitAfter = m.unitOrder.find((u) => u !== ux && m.units[u].route.length);
  const stage = m.stages[1];
  const lastOfStage = [...stage.units].reverse().find((u) => m.units[u].route.length);
  const off = m.order.find((id) => !m.route.has(id) && m.info[id]);
  const act = (id, after, extra = {}) => ({ id, kind: 'build-task', title: id, after, ready: true, done: false, min: 20, ...extra });
  const acts = [act('a-topic', `topic:${x}`), act('a-unit', `unit:${unitAfter}`), act('a-stage', `stage:${stage.id}`), act('a-legacy-stage', stage.id), act('a-end', 'end'), act('a-off', `topic:${off}`), act('a-gone', 'topic:sd-no-such-lesson'), act('a-done', `topic:${x}`, { done: true }), act('a-wait', 'end', { ready: false })];
  const p = coursePath(m, emptyEvidence(), null, acts);
  const units = p.levels.flatMap((l) => l.units);
  const nodes = (u) => units.find((y) => y.id === u).nodes.map((n) => (n.type === 'lesson' ? n.id : n.type === 'test' ? 'TEST' : n.id));
  const nx = nodes(ux);
  assert.deepEqual(nx.slice(nx.indexOf(x), nx.indexOf(x) + 3), [x, 'a-topic', 'a-done'], 'right after its lesson, before the next one');
  assert.deepEqual(nodes(unitAfter).slice(nodes(unitAfter).indexOf('TEST')).slice(0, 2), ['TEST', 'a-unit'], 'after the unit and its unit test');
  assert.deepEqual(nodes(lastOfStage).slice(-2), ['a-stage', 'a-legacy-stage'], 'after the last unit of the stage; a bare stage id still works');
  assert.deepEqual(p.end.map((n) => n.id), ['a-end', 'a-gone'], 'unknown anchors land at the end; a task not written yet is not a step');
  assert.ok(off, 'system design has lessons off the path');
  assert.ok(nodes(m.info[off].unit).slice(nodes(m.info[off].unit).indexOf('TEST')).includes('a-off'), 'a lesson off the path → after its unit');
  const all = [...units.flatMap((u) => u.nodes.filter((n) => n.type === 'activity')), ...p.end];
  assert.equal(all.length, acts.length - 1, 'every activity that can be opened is rendered exactly once');
  for (const u of units) assert.equal(u.nodes.filter((n) => n.type === 'test').length, 1, 'the unit test is one node per unit');
  for (const u of units) assert.deepEqual(u.nodes.filter((n) => n.type === 'lesson').map((n) => n.id), u.topics.map((t) => t.id));
  const plain = coursePath(m, emptyEvidence());
  assert.deepEqual([p.total, p.done, p.current, p.position], [plain.total, plain.done, plain.current, plain.position], 'activities never move progress');
  assert.equal(all.find((n) => n.id === 'a-done').state, 'done');
  assert.deepEqual(dueActivities(p), [], 'nothing is due before its place on the path is reached');
});

test('Next: a build task after a lesson comes up once that lesson is done, before the next lesson; done tasks drop out', () => {
  const m = emb.model;
  const w = makeWalker({ model: m, items: emb.items, sealed: emb.sealed, learner: {} });
  const d0 = dayIndex(Date.UTC(2026, 10, 23, 12));
  for (let d = d0; d < d0 + 30 && !coursePath(m, w.E).done; d++) w.studyDay(d);
  const first = routeTopics(m).find((id) => coursePath(m, w.E).levels.some((l) => l.units.some((u) => u.topics.some((t) => t.id === id && t.state === 'done'))));
  assert.ok(first, 'a lesson is done');
  const acts = [{ id: 'build-1', kind: 'build-task', title: 'Build it yourself', after: `topic:${first}`, ready: true, done: false, min: 20 }, { id: 'build-later', kind: 'build-task', title: 'Later', after: 'end', ready: true, done: false, min: 20 }];
  const due = dueActivities(coursePath(m, w.E, null, acts));
  assert.deepEqual(due.map((a) => a.id), ['build-1']);
  const items = [{ kind: 'learn', topic: routeTopics(m).at(-1), ref: 'x' }, ...due.map((a) => ({ kind: 'activity', ref: a.id, title: a.title, min: a.min }))];
  const it = nextStep(items);
  assert.equal(it.kind, 'activity', 'the task comes before the next lesson');
  assert.deepEqual(stepCopy(it, m), { group: 'activity', title: 'Build it yourself', min: 20 });
  assert.equal(nextStep([{ kind: 'review', ref: 'r', kcs: [] }, ...items]).kind, 'review', 'recall still comes first');
  assert.deepEqual(dueActivities(coursePath(m, w.E, null, [{ ...acts[0], done: true }])), [], 'a done task is not Next');
});

test('Next opens a step, or asks for the unwritten lesson; it never points at itself or at the screen that sent the learner', () => {
  const C = 'c1';
  const path = `#/c/${C}`;
  assert.deepEqual(nextTarget(null, C), { to: '#/' }, 'no such course: home');
  assert.deepEqual(nextTarget({ item: { kind: 'learn' }, href: `${path}/t/a` }, C), { to: `${path}/t/a` });
  assert.deepEqual(nextTarget({ item: null, later: { href: `${path}/t/b` }, href: `${path}/t/b` }, C), { to: `${path}/t/b` }, 'done for today: the lesson for next time');
  assert.deepEqual(nextTarget({ item: null, href: path }, C), { to: path }, 'nothing left: the course');
  assert.deepEqual(nextTarget({ item: null, unwritten: true, upcoming: 't3', href: path }, C), { prompt: 't3' }, 'an unwritten next lesson is asked for, not opened');
  assert.deepEqual(nextTarget({ item: null, unwritten: true, upcoming: 't3', practice: `#/practice/done/${C}`, href: `#/practice/done/${C}` }, C), { prompt: 't3' }, 'practice is offered in the prompt, not forced');
  assert.deepEqual(nextTarget({ item: { kind: 'hands-on' }, unwritten: false, upcoming: null, href: `${path}/u/u1/lab` }, C), { to: `${path}/u/u1/lab` }, 'a step to do comes before the prompt');
  for (const href of [`#/next/${C}`, '#/next', '#/next/', '#/next/other', '', null, undefined, 'https://example.com', 'javascript:void 0']) {
    assert.deepEqual(nextTarget({ item: { kind: 'set' }, href }, C), { to: path }, `${href} → the course`);
  }
  assert.equal(isNextRoute('#/nextdoor'), false);
  assert.deepEqual(nextTarget({ item: { kind: 'set' }, href: `#/practice/start/${C}` }, C, `#/practice/start/${C}`), { to: path }, 'the screen that just sent the learner here is not opened again');
  assert.deepEqual(nextTarget({ item: { kind: 'learn' }, href: `${path}/t/a` }, C, `${path}/t/a/3`), { to: path }, 'nor the lesson he is in the middle of');
  assert.deepEqual(nextTarget({ item: { kind: 'learn' }, href: `${path}/t/a` }, C, `${path}/t/ab/3`), { to: `${path}/t/a` });
  assert.deepEqual(nextTarget({ item: { kind: 'set' }, href: `#/practice/start/${C}` }, C, `${path}/t/a`), { to: `#/practice/start/${C}` });
});

test('the hang: a step whose screen bounces straight back to Next ends on the course after one hop, whatever the step', () => {
  const C = 'c1';
  for (const step of [`#/practice/start/${C}`, `#/c/${C}/t/a`, '#/review', `#/check/${C}/a`]) {
    const n = { item: { kind: 'set' }, href: step };
    let at = `#/next/${C}`, from = '', hops = 0;
    for (; hops < 20 && (isNextRoute(at) || at === step); hops++) {
      const to = isNextRoute(at) ? nextTarget(n, C, from).to : `#/next/${C}`;
      from = at;
      at = to;
    }
    assert.equal(at, `#/c/${C}`, step);
    assert.equal(hops, 3, 'Next → the step → Next → the course');
  }
});

test('Next skips a step that cannot be served: practice with no problems, a read lesson with no quick check', () => {
  const plan = [{ kind: 'learn', topic: 'a', ref: 'a', beats: ['b1'], exit: true }, { kind: 'set', ref: 'set', topics: [{ id: 'a' }] }, { kind: 'hands-on', ref: 'u1' }];
  const problems = { a: 0 };
  const ready = (x) => x.kind !== 'set' || x.topics.some((t) => problems[t.id] > 0);
  assert.equal(nextStep(plan, { ready }).kind, 'learn');
  assert.equal(nextStep(plan, { ready, done: (x) => x.kind === 'learn' }).kind, 'hands-on', 'not the practice that has nothing in it');
  assert.equal(nextStep(plan, { ready, done: (x) => x.kind !== 'set' }), null, 'nothing left to do: the caller offers the next lesson');
  problems.a = 4;
  assert.equal(nextStep(plan, { ready, done: (x) => x.kind === 'learn' }).kind, 'set');
});

test('no screen sends the learner to Next by itself: only a click does, so Next cannot be part of a redirect loop', () => {
  const dir = new URL('../../app/', import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.js'));
  assert.ok(files.length > 20);
  const auto = files.filter((f) => /location\.replace\(\s*[`'"]#\/next\b/.test(readFileSync(new URL(String(f), dir), 'utf8')));
  assert.deepEqual(auto, []);
});


test('jumped ahead: what follows is the lesson after theirs, never when the plan is ahead or beside them', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  const model = { order, route: new Set(order), info: Object.fromEntries(order.map((id) => [id, { stocked: id !== 'd' }])) };
  assert.equal(aheadOf(model, 'a', 'c'), 'e', 'an unwritten lesson is passed over');
  assert.equal(aheadOf(model, 'a', ['b', 'c']), 'e', 'the furthest of several');
  assert.equal(aheadOf(model, 'a', 'c', (id) => id === 'e'), null, 'nothing left after it: the plan stands');
  assert.equal(aheadOf(model, 'd', 'c'), null, 'the plan is ahead: it stands');
  assert.equal(aheadOf(model, 'c', 'c'), null);
  assert.equal(aheadOf(model, 'a', 'zz'), null);
});

test('a due unit test comes before a new lesson; repetition, practice and a begun lesson stay ahead of it', () => {
  const test_ = { kind: 'paper', ref: 'unit:u1', ob: { kind: 'unit', unit: 'u1' } };
  const recap = { kind: 'revision', ref: 'unit:u1' };
  const fresh = { kind: 'learn', topic: 'b' };
  const order = (items) => { const done = new Set(); const out = []; for (let it; (it = nextStep(items, { done: (x) => done.has(x) })); done.add(it)) out.push(it); return out; };
  assert.deepEqual(order([fresh, recap, test_]), [recap, test_, fresh]);
  const review = { kind: 'review', ref: 'r' }, set = { kind: 'set', ref: 's' }, begun = { kind: 'learn', topic: 'a', continued: true }, quick = { kind: 'learn', topic: 'a', retryExit: true };
  assert.deepEqual(order([test_, fresh, begun, quick, set, review]), [review, set, begun, quick, test_, fresh]);
  assert.deepEqual(order([{ kind: 'paper', ref: 'weekly', ob: { kind: 'weekly' } }, fresh]).map((x) => x.kind), ['learn', 'paper'], 'other tests keep their place');
});
