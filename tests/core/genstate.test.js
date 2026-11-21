import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createBridge } from '../../bridge/server.mjs';
import { AUTHOR_NOTE } from '../../bridge/lessons.mjs';
import { lessonState, lessonStates, sectionState, workerLive, nextLessonLine, unwrittenOf, LESSON_STATES } from '../../app/core/genstate.js';
import { jargonHits } from '../../app/core/jargon.js';
import { makeRoot, readRoot, COURSE, U1, U1_TOPICS } from './desk-fixture.js';
import { setup, client, watch, jobsOf, status, close, ORIGIN, TOKEN } from './genstate-fixture.js';

const C = 'c1';
const T = { id: 't1', unit: 'u1', status: 'stub' };
const row = (x) => ({ course: C, unit: null, topic: null, ...x });

test('lesson states come only from the real queue and the run: ready, writing, queued, paused, failed, not written yet', () => {
  const now = 1e12;
  const run = { course: C, state: 'running', topics: ['t1'], failed: {} };
  assert.equal(lessonState({ ...T, status: 'drafted' }, { course: C }).state, 'ready');
  assert.equal(lessonState({ ...T, status: 'stocked' }, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'blocked' })] }).state, 'ready', 'a written lesson opens whatever its jobs say');
  assert.equal(lessonState(T, { course: C }).state, 'none', 'nothing asked for, nothing writing');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'queued' })] }).state, 'none', 'a job left in the queue with no one to run it is not “being written”');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'leased' })], live: false }).state, 'none', 'a lease held by a worker that is gone is not writing');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'leased' })], live: true }).state, 'writing', 'a leased job and a live worker: writing');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'validating' })], live: true }).state, 'writing');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'queued' })], live: true, run }).state, 'queued');
  assert.equal(lessonState(T, { course: C, jobs: [], live: true, run: { ...run, state: 'waiting' } }).state, 'queued', 'asked for, waiting for the other build');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'outline', unit: 'u1', state: 'leased' })], live: true, run }).state, 'writing', 'its unit outline is part of writing a requested lesson');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'outline', unit: 'u1', state: 'leased' })], live: true }).state, 'none', 'but an outline alone does not make every lesson in the unit “writing”');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'queued' })], live: false, run: { ...run, state: 'paused', resetsAt: now + 6e5 } }).state, 'paused');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'blocked' })], run }).state, 'failed', 'a job that ran out of attempts');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'outline', unit: 'u1', state: 'blocked' })] }).state, 'failed', 'its unit outline could not be written');
  assert.equal(lessonState(T, { course: C, jobs: [], run: { ...run, state: 'done', failed: { t1: true } } }).state, 'failed', 'the run ended without writing it');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'blocked' }), row({ kind: 'lesson', topic: 't1', state: 'queued' })], run }).state, 'queued', 'Try again: queued again');
  assert.equal(lessonState(T, { course: 'c2', jobs: [row({ kind: 'lesson', topic: 't1', state: 'queued' })], run }).state, 'none', 'another course’s jobs never count');
  assert.equal(lessonState(T, { course: C, jobs: [row({ kind: 'lesson', topic: 't1', state: 'queued' })], held: new Set(['t1']) }).state, 'queued', 'a course build that is writing this unit holds it');
  assert.deepEqual(Object.keys(lessonStates([T, { id: 't2', unit: 'u1', status: 'drafted' }], { course: C })), ['t1', 't2']);
  assert.deepEqual(unwrittenOf({ a: { state: 'none' }, b: { state: 'failed' }, c: { state: 'queued' } }, ['a', 'b', 'c', 'd']), ['a', 'b', 'd']);

  assert.equal(workerLive({ state: 'on', heartbeat: now - 1000, pid: 7 }, now, () => true), true);
  assert.equal(workerLive({ state: 'on', heartbeat: now - 120e3 }, now), false, 'a stale heartbeat');
  assert.equal(workerLive({ state: 'on', heartbeat: now, pid: 7 }, now, () => false), false, 'a dead process');
  assert.equal(workerLive({ state: 'paused', heartbeat: now }, now), false);
  assert.equal(workerLive({ state: 'on', want: 'off', heartbeat: now }, now), false);

  const sec = { id: 's1', kind: 'projects', status: 'writing' };
  assert.equal(sectionState(sec, { course: C }).state, 'none');
  assert.equal(sectionState(sec, { course: C, run: { course: C, state: 'running', sections: ['s1'] } }).state, 'queued');
  assert.equal(sectionState(sec, { course: C, run: { course: C, state: 'running', sections: ['s1'], writingSection: 's1' } }).state, 'writing');
  assert.equal(sectionState(sec, { course: C, run: { course: C, state: 'done', sections: [], sectionFailed: { s1: true } } }).state, 'failed');
  assert.equal(sectionState({ id: 'm', kind: 'mock-exam' }, { course: C, run: { course: C, state: 'running', sectionTopics: { m: ['t1'] } }, topicStates: { t1: { state: 'writing' } } }).state, 'writing');

  const lines = ['none', 'queued', 'writing', 'paused', 'failed'].flatMap((s) => [nextLessonLine(s, true), nextLessonLine(s, false)]);
  assert.equal(nextLessonLine('none', true), 'Your next lesson isn’t written yet. Meanwhile, practice what you have learned.');
  assert.equal(nextLessonLine('writing', false), 'Your next lesson is being written.');
  assert.deepEqual(jargonHits([...lines, 'Not written yet', 'Queued', 'Writing…', 'Paused · continues when your usage limit resets', 'Couldn’t write this lesson', 'Generate this unit', 'Start the app with to write new lessons.'].join(' ')), [], 'every state line is plain words');
  assert.deepEqual(LESSON_STATES, ['ready', 'writing', 'queued', 'paused', 'failed', 'none']);
});

test('Generate one lesson: the unit outline first, then the lesson, its practice and the unit-test forms, through the real worker (fake CLI); nothing else is written', async () => {
  const root = makeRoot({ stubUnit: true });
  const b = setup(root, { FAKE_SLOW_MS: '150' });
  const call = await client(b.server);
  try {
    const before = (await call('GET', `/lessons?course=${COURSE}`)).body;
    assert.ok(U1_TOPICS.every((t) => before.topics[t].state === 'none'), 'every unwritten lesson starts as “not written yet”');
    const r = await call('POST', '/lessons', { course: COURSE, topics: ['emb-features'], provider: 'codex', efforts: { claude: 'medium', codex: 'high' } });
    assert.equal(r.status, 202, JSON.stringify(r.body));
    assert.equal(r.body.topics['emb-features'].state, 'queued', 'queued straight away');
    assert.equal(r.body.topics['emb-keyword-gap'].state, 'none');
    assert.equal(r.body.run.note, AUTHOR_NOTE);
    const seen = await watch(call, (s) => s.run.state === 'done');
    const path = [...new Set(seen.map((s) => s.topics['emb-features'].state))];
    assert.deepEqual(path, ['queued', 'writing', 'ready'], `states seen: ${path.join(' → ')}`);
    assert.ok(seen.every((s) => U1_TOPICS.filter((t) => t !== 'emb-features').every((t) => s.topics[t].state === 'none')), 'the other lessons never claim to be written');
    const js = jobsOf(root);
    assert.deepEqual(js.map((j) => j.spec.kind), ['outline', 'lesson', 'stock', 'forms', 'solve'], 'unit-level job first, then the lesson, practice, forms and their check');
    assert.ok(js.every((j) => j.state.state === 'accepted'), JSON.stringify(js.map((j) => [j.spec.id, j.state.state])));
    assert.ok(js.filter((j) => j.spec.topic).every((j) => j.spec.topic === 'emb-features'));
    assert.ok(js.every((j) => j.state.usage.every((u) => u.vendor === 'claude' && u.effort === 'medium')), 'the Settings effort reaches every call; Codex falls back to Claude as the author');
    assert.equal(status(root, 'emb-features'), 'drafted');
    for (const t of U1_TOPICS.filter((x) => x !== 'emb-features')) assert.equal(status(root, t), 'stub', t);
    assert.ok(readRoot(root, 'atlas', 'topics', 'emb-features', 'items.json').some((x) => x.use === 'set'), 'practice items');
    assert.ok(readRoot(root, 'atlas', 'topics', 'emb-features', 'sealed', 'A.json').length > 0, 'unit-test forms');
    assert.ok(b.lines.some((l) => /generate emb-features \(claude; effort claude medium, codex high; Using Claude/.test(l)), b.lines.join('\n'));
    assert.equal(readRoot(root, 'desk', 'worker.json').state, 'off', 'the worker stopped when the lesson was done');
    assert.deepEqual(readRoot(root, 'desk', 'signal.json')[COURSE].requested, ['emb-features']);
  } finally { await close(b); }
});

test('Generate this unit: one outline, then every unwritten lesson of the unit in path order, at most 4 at once', async () => {
  const root = makeRoot({ stubUnit: true });
  const b = setup(root, { FAKE_SLOW_MS: '120' });
  const call = await client(b.server);
  try {
    const r = await call('POST', '/lessons', { course: COURSE, unit: U1 });
    assert.equal(r.status, 202);
    assert.ok(U1_TOPICS.every((t) => r.body.topics[t].state === 'queued'), JSON.stringify(r.body.topics));
    const other = await call('POST', '/lessons', { course: 'system-design', topics: ['sd-rest'] });
    assert.equal(other.status, 404, 'an unknown course is refused');
    const again = await call('POST', '/lessons', { course: COURSE, unit: U1 });
    assert.equal(again.status, 202, 'asking again while it runs adds nothing new');
    await watch(call, (s) => s.run.state === 'done', 120e3);
    const js = jobsOf(root);
    assert.equal(js.filter((j) => j.spec.kind === 'outline').length, 1);
    assert.equal(js[0].spec.kind, 'outline');
    assert.deepEqual(js.filter((j) => j.spec.kind === 'lesson').map((j) => j.spec.topic), U1_TOPICS, 'lessons queued in path order');
    for (const t of U1_TOPICS) assert.equal(status(root, t), 'drafted', t);
    assert.ok(!js.some((j) => ['novice', 'review', 'lab', 'sections', 'probe'].includes(j.spec.kind)), 'Generate writes lessons, practice and forms only');
    const core = js.filter((j) => ['outline', 'lesson', 'stock'].includes(j.spec.kind));
    assert.equal(core.length, 1 + 2 * U1_TOPICS.length);
    assert.ok(core.every((j) => j.state.state === 'accepted'), JSON.stringify(core.filter((j) => j.state.state !== 'accepted').map((j) => [j.spec.id, j.state.state])));
    const max = +readRoot(root, '.fake-state', 'max');
    assert.ok(max >= 2 && max <= 4, `ran ${max} at once (cap 4)`);
  } finally { await close(b); }
});

test('without a lessons runner the bridge answers null, so the page shows how to start the app', async () => {
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const server = createBridge({ providers, token: TOKEN, origins: [ORIGIN] });
  const call = await client(server);
  try {
    assert.equal((await call('GET', `/lessons?course=${COURSE}`)).body, null);
    const r = await call('POST', '/lessons', { course: COURSE, topics: ['x'] });
    assert.equal(r.status, 404);
    assert.equal(r.body.code, 'not_found');
  } finally { await new Promise((r) => { server.closeAllConnections(); server.close(r); }); }
});
