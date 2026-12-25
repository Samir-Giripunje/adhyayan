// What the pictures of a course show (app/core/house.js): worked out from the course and the learner's own record,
// the same for every look.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planModel } from '../../app/core/model.js';
import { coursePath } from '../../app/core/next.js';
import { courseStory, lamp, placeOf, roomLamps, finishedSay, finishedExtra, homeLead, whereLine, greeting, part, tonight } from '../../app/core/house.js';
import { foldEvidence, emptyEvidence } from '../../app/core/evidence.js';
import { projectState } from '../../app/core/project.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { synthCourse } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const spec = { D: 60, units: [{ id: 'u1', topics: [{ id: 'a', n: 2, min: 20 }, { id: 'b', n: 2, min: 20 }] }, { id: 'u2', topics: [{ id: 'c', n: 2, min: 30 }, { id: 'd', n: 2, min: 30 }] }] };
const c = synthCourse(spec);
const units = { u1: { id: 'u1', title: 'First steps', topics: [], capstone: { prompt_md: '**A report**\n\nWrite it.', uses: [] } }, u2: { id: 'u2', title: 'Two', topics: [] } };
const model = planModel({ course: c.course, units, topics: c.topics, writtenOnly: true });

let seq = 0;
const ev = (type, payload) => { const ts = atDay(MONDAY) + ++seq * 1000; return { v: 1, id: `e${seq}`, dev: 't', seq, ts, t: ts, rules: 'adhy-core@1', day: dateOf(MONDAY), type, ...payload }; };
const read = (id) => ev('lesson.beat', { topic: id, beat: `${id}-b`, part: 'p', kcs: [], minutes: 5 });
// a practice finished under the earlier rule (no rule on the set) made its lessons done: old records keep that
const oldDone = (id) => [ev('set.frozen', { manifest: { id: `s-${id}`, items: [{ item: `i-${id}`, slot: 'x' }], scope: { topics: [{ id, kcs: [] }] } } }), ev('set.submitted', { set: `s-${id}` })];
const story = (events, extra = {}) => {
  const E = foldEvidence(events, model.info);
  return courseStory({ model, E, path: coursePath(model, E), title: 'A course', project: (u) => projectState(E, model.id, u), ...extra });
};

test('a lesson beside the way has its place and its own light, and counts for nothing', () => {
  const made = synthCourse({ D: 60, units: [{ id: 'u1', topics: [{ id: 'z', n: 2, min: 20, tier: 'optional' }, { id: 'a', n: 2, min: 20 }, { id: 'y', n: 2, min: 20, tier: 'optional' }, { id: 'b', n: 2, min: 20 }, { id: 'x', n: 2, min: 20, tier: 'optional', status: 'stub' }] }] });
  const m = planModel({ course: made.course, units, topics: made.topics, writtenOnly: true });
  const E = foldEvidence([read('y'), ...oldDone('y')], m.info);
  const s = courseStory({ model: m, E, path: coursePath(m, E), title: 'A course', project: (u) => projectState(E, m.id, u) });
  assert.deepEqual(s.byId.u1.extras.map((x) => [x.id, x.after, x.lamp]), [['z', null, 0], ['y', 'a', 1]], 'an unwritten one is not offered');
  assert.deepEqual([s.byId.u1.total, s.byId.u1.lit, s.lit, s.total], [2, 0, 0, 2]);
});

test('a lamp is dark, half lit once the lesson is begun, lit once it is done', () => {
  assert.equal(lamp(model, emptyEvidence(), 'a'), 0);
  assert.equal(lamp(model, foldEvidence([read('a')], model.info), 'a'), 0.5);
  assert.equal(lamp(model, foldEvidence([read('a'), ...oldDone('a')], model.info), 'a'), 1);
});

test('a brand-new learner: nothing lit, the first unit is here, the lamp stands at its first lesson', () => {
  const s = story([]);
  assert.equal(s.started, false);
  assert.equal(s.lit, 0);
  assert.equal(s.total, 4);
  assert.equal(s.here.id, 'u1');
  assert.deepEqual(s.stands, { unit: 'u1', spot: 'lesson', id: 'a' });
  assert.match(homeLead(s), /first one is waiting/);
});

test('one lesson done, one begun: the counts, the words and the place of the next step', () => {
  const s = story([read('a'), ...oldDone('a'), read('b')], { next: { item: { kind: 'learn', topic: 'b' } } });
  assert.equal(s.lit, 1);
  assert.equal(s.half, undefined);
  assert.equal(s.byId.u1.half, 1);
  assert.deepEqual(s.current, { unit: 'u1', spot: 'lesson', id: 'b' });
  assert.equal(whereLine(s, s.current), 'First steps, lesson 2 of 2, half done');
  assert.equal(homeLead(s), 'One lamp is lit in your first room, and another is half way there. Every lesson lights one more.');
  assert.equal(s.byId.u1.project.title, 'A report');
  assert.equal(s.byId.u1.done, false);
  assert.equal(s.byId.u1.canPractise, true);
});

test('the whole course done: every lamp lit, and a finished project stays finished', () => {
  const s = story([...['a', 'b', 'c', 'd'].flatMap((id) => [read(id), ...oldDone(id)]), ev('project.finish', { course: model.id, unit: 'u1' })]);
  assert.equal(s.finished, true);
  assert.equal(s.byId.u1.project.state, 'done');
  assert.match(homeLead(s), /All 4 lamps/);
  assert.equal(s.stands, null);
});

test('where each kind of next step stands', () => {
  assert.deepEqual(placeOf({ kind: 'learn', topic: 'c' }, model), { unit: 'u2', spot: 'lesson', id: 'c' });
  assert.equal(placeOf({ kind: 'set', topics: [{ id: 'a' }] }, model).spot, 'practice');
  assert.equal(placeOf({ kind: 'project', ref: 'u1' }, model).spot, 'project');
  assert.equal(placeOf({ kind: 'revision', ref: 'unit:u2' }, model).spot, 'test');
  assert.equal(placeOf({ kind: 'review' }, model), null);
  assert.equal(placeOf(null, model), null);
});

test('a room with a lamp for each lesson, the stove and the door takes them as they are; another lights in turn', () => {
  const u = story([read('a'), ...oldDone('a'), read('b')]).byId.u1;
  assert.deepEqual(roomLamps(u, 4), [1, 0.5, 0, 0]);
  assert.deepEqual(roomLamps(u, 3), [1, 1, 0.45]);
  // a unit with more lessons than the room has lamps: each one finished adds light
  const many = (lit) => roomLamps({ lessons: Array.from({ length: 13 }, () => ({})), lit, half: 0 }, 4).reduce((a, v) => a + v, 0);
  for (let k = 0; k < 13; k++) assert.ok(many(k + 1) > many(k), `lesson ${k + 1} adds light`);
  assert.equal(many(13), 4);
  assert.deepEqual(roomLamps(u, 0), []);
});

test('words of time follow the clock', () => {
  assert.equal(part(8), 'morning');
  assert.equal(part(14), 'afternoon');
  assert.equal(part(2), 'evening');
  assert.equal(greeting(8, 'Ravi'), 'Good morning, Ravi.');
  assert.equal(tonight(20), 'tonight');
  assert.equal(tonight(9), 'today');
});

test('an old record draws the same house: events the House does not know change nothing, and none is written', () => {
  const old = [read('a'), ...oldDone('a'), ev('handson.done', { unit: 'u1', ref: 'x', kind: 'lab', minutes: 10 }), ev('mystery.event', {}), ev('project.later', { course: model.id, unit: 'u1', on: true })];
  const before = JSON.stringify(old);
  const s = story(old);
  assert.equal(s.lit, 1);
  assert.equal(s.byId.u1.project.state, 'later');
  assert.equal(JSON.stringify(old), before);
});

test('the finished moment says no more than the record shows, three points at a time', () => {
  const u = story([read('a'), ...oldDone('a'), read('b')]).byId.u1;
  const done = finishedSay(u, 'a', ['one', 'two', 'three', 'four']);
  assert.deepEqual(done.title, ['The first', 'lamp is lit.']);
  assert.equal(done.after, '. The first lamp in First steps is lit. What you can do now:');
  assert.deepEqual([done.points.length, done.more], [3, ['four']]);
  const half = finishedSay(u, 'b', ['one']);
  assert.deepEqual(half.title, ['The second', 'lamp is half way.']);
  assert.deepEqual(half.points, []);
});

test('the first room has a lamp and a plate for each of the seven lessons of Python unit 1, then the stove and the door', async () => {
  const { ROOMS } = await import('../../app/looks/house/art.js');
  const R = ROOMS[1];
  assert.equal(R.plates.length, 7);
  assert.equal(R.lamps.length, R.plates.length + 2, 'so roomLamps takes the lessons, the project and the test as they are');
});

// the words of tests/smoke/pages.test.js, which serves them over the fixture
const LINES = ['See where matching words misses what you meant.', 'Describe meaning with numbers a computer can compare.', 'Measure how close two meanings point, with `cosine`.'];

test('a lesson may carry one line for the unit list: text of at most 90 characters, nothing else', async () => {
  const { validator } = await import('../../tools/node.mjs');
  const { readFileSync } = await import('node:fs');
  const unit = JSON.parse(readFileSync(new URL('../fixtures/content/courses/embeddings-semantic-search/units/emb-u1-meaning.json', import.meta.url), 'utf8'));
  for (const [t, line] of unit.topics.slice(0, 3).map((x, i) => [x, LINES[i]])) t.line = line;
  assert.deepEqual(validator()('unit', unit), [], 'a unit with lines is a good unit');
  const long = structuredClone(unit);
  long.topics[0].line = 'word '.repeat(19);
  assert.ok(validator()('unit', long).length > 0, 'a line over 90 characters is refused');
  const empty = structuredClone(unit);
  empty.topics[0].line = '';
  assert.ok(validator()('unit', empty).length > 0, 'an empty line is refused');
});

test('an extra lesson is said to be read, and no lamp is said to be lit for it', () => {
  const x = finishedExtra('Lambda', true, ['one', 'two', 'three', 'four']);
  assert.deepEqual([x.lit, x.title.join(' '), x.name], [true, 'You read an extra lesson.', 'Lambda']);
  assert.equal(x.points.length + x.more.length, 4);
  assert.doesNotMatch(JSON.stringify(x), /lamp/i);
  assert.deepEqual(finishedExtra('Lambda', false, ['one']).points, []);
});
