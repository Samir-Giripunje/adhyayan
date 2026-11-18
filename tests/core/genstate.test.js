import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createLessons, othersOf, AUTHOR_NOTE } from '../../bridge/lessons.mjs';
import { lessonState, lessonStates, sectionState, workerLive, nextLessonLine, unwrittenOf, LESSON_STATES } from '../../app/core/genstate.js';
import { jargonHits } from '../../app/core/jargon.js';
import { makeRoot, fakeEnv, readRoot, CODE, COURSE, U1, U1_TOPICS } from './desk-fixture.js';

const ORIGIN = 'http://127.0.0.1:9999';
const TOKEN = 'generate-test-token-0123456789';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

function setup(root, extra = {}) {
  const lines = [];
  const env = fakeEnv(root, extra);
  const lessons = createLessons({ root, cli: [process.execPath, join(CODE, 'tools', 'adhy.mjs')], env, log: (m) => lines.push(m), pollMs: 50, graceMs: 0, ...extra.opts });
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const server = createBridge({ providers, token: TOKEN, origins: [ORIGIN], lessons });
  return { lessons, server, lines };
}

async function client(server) {
  const port = await listen(server, 0);
  return (method, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { origin: ORIGIN, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ status: r.status, body: await r.json() }));
}

async function watch(call, until, ms = 60e3) {
  const seen = [];
  const t0 = Date.now();
  for (;;) {
    const s = (await call('GET', `/lessons?course=${COURSE}`)).body;
    seen.push(s);
    if (until(s)) return seen;
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${JSON.stringify(s).slice(0, 600)}`);
    await sleep(40);
  }
}

const jobsOf = (root) => (existsSync(join(root, 'desk', 'jobs')) ? readdirSync(join(root, 'desk', 'jobs')).map((id) => ({ spec: readRoot(root, 'desk', 'jobs', id, 'spec.json'), state: readRoot(root, 'desk', 'jobs', id, 'state.json') })) : []).sort((a, b) => a.spec.created.localeCompare(b.spec.created));
const status = (root, t) => readRoot(root, 'atlas', 'topics', t, 'topic.json').status;
const close = async ({ lessons, server }) => { await lessons.close(); await new Promise((r) => { server.closeAllConnections(); server.close(r); }); };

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

test('a lesson that keeps failing shows “Couldn’t write this lesson”; Try again writes it', async () => {
  const root = makeRoot({ stubUnit: false, stubTopics: ['emb-features'] });
  mkdirSync(join(root, '.fake-state'), { recursive: true });
  writeFileSync(join(root, '.fake-state', 'fail-lesson'), '1');
  const b = setup(root);
  const call = await client(b.server);
  try {
    await call('POST', '/lessons', { course: COURSE, topics: ['emb-features'] });
    const end = (await watch(call, (s) => s.run.state === 'done')).at(-1);
    assert.equal(end.topics['emb-features'].state, 'failed');
    const lesson = jobsOf(root).find((j) => j.spec.kind === 'lesson');
    assert.equal(lesson.state.state, 'blocked', 'three attempts, then a visible gap');
    assert.equal(status(root, 'emb-features'), 'stub');
    rmSync(join(root, '.fake-state', 'fail-lesson'));
    const retry = await call('POST', '/lessons', { course: COURSE, topics: ['emb-features'], retry: true });
    assert.equal(retry.body.topics['emb-features'].state, 'queued');
    const done = (await watch(call, (s) => s.run.state === 'done')).at(-1);
    assert.equal(done.topics['emb-features'].state, 'ready');
    assert.equal(jobsOf(root).find((j) => j.spec.kind === 'lesson').state.history.some((h) => /Try again/.test(h.note || '')), true);
  } finally { await close(b); }
});

test('a usage limit pauses the asked-for lessons until the reset, without using up an attempt', async () => {
  const root = makeRoot({ stubUnit: false, stubTopics: ['emb-features'] });
  const b = setup(root, { FAKE_MODE: 'quota-jobs' });
  const call = await client(b.server);
  try {
    await call('POST', '/lessons', { course: COURSE, topics: ['emb-features'] });
    const s = (await watch(call, (x) => x.run.state === 'paused')).at(-1);
    assert.equal(s.topics['emb-features'].state, 'paused');
    assert.ok(s.run.resetsAt > Date.now() + 30 * 60e3, 'the reset time comes from the message');
    assert.equal(jobsOf(root).find((j) => j.spec.kind === 'lesson').state.attempt, 0, 'not counted as an attempt');
  } finally { await close(b); }
});

test('Generate waits while a course is being built or changed, and a build that is writing a unit holds its lessons as queued', async () => {
  const root = makeRoot({ stubUnit: false, stubTopics: ['emb-features', 'emb-cosine'] });
  let busy = true;
  const others = othersOf({ status: () => (busy ? { id: COURSE, state: 'ready', stocking: 'running', unit: 'other-unit' } : { state: 'idle' }) }, { status: () => null });
  const b = setup(root, { opts: { others } });
  const call = await client(b.server);
  try {
    assert.equal((await call('GET', `/lessons?course=${COURSE}`)).body.topics['emb-features'].state, 'none');
    await call('POST', '/lessons', { course: COURSE, topics: ['emb-features'] });
    await sleep(300);
    const s = (await call('GET', `/lessons?course=${COURSE}`)).body;
    assert.equal(s.run.state, 'waiting');
    assert.equal(s.topics['emb-features'].state, 'queued');
    assert.ok(!jobsOf(root).some((j) => j.state.history.some((h) => h.state === 'leased')), 'nothing runs while the build writes');
    busy = false;
    const end = (await watch(call, (x) => x.run.state === 'done')).at(-1);
    assert.equal(end.topics['emb-features'].state, 'ready');
    assert.equal(end.topics['emb-cosine'].state, 'none');
    const held = othersOf({ status: () => ({ id: COURSE, state: 'ready', stocking: 'running', unit: U1 }) }, { status: () => null })();
    assert.equal(held.busy, true);
    assert.deepEqual(held.held, [{ course: COURSE, units: [U1], sections: 'all' }]);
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

test('sections: case studies are written on Generate; an empty mock exam asks for practice on the written lessons that have none', async () => {
  const root = makeRoot({ stubUnit: false, stubTopics: [] });
  const t = 'emb-features';
  const topic = readRoot(root, 'atlas', 'topics', t, 'topic.json');
  writeFileSync(join(root, 'atlas', 'topics', t, 'topic.json'), JSON.stringify({ ...topic, status: 'drafted', exit_ticket: [] }));
  for (const f of ['items.json', 'sealed/A.json', 'sealed/B.json']) writeFileSync(join(root, 'atlas', 'topics', t, f), '[]');
  const sec = (kind, id, extra) => ({ schema: 'adhy.section/1', id: `${COURSE}-${id}`, course: COURSE, kind, title: id, blurb: 'x', after: 'end', origin: 'default', created: '2026-11-18', ...extra });
  const cases = sec('case-study', 'cases', { status: 'writing', cases: [] });
  const mixed = sec('mock-exam', 'mixed', { status: 'ready', mock: { papers: 1, questions: 15, minutes: 25, from: ['course'] } });
  mkdirSync(join(root, 'courses', COURSE, 'sections'), { recursive: true });
  for (const s of [cases, mixed]) writeFileSync(join(root, 'courses', COURSE, 'sections', `${s.id}.json`), JSON.stringify(s));
  const idx = readRoot(root, 'courses', 'index.json');
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ ...idx, sections: { [COURSE]: [cases.id, mixed.id] } }));
  const script = join(root, 'script.json');
  writeFileSync(script, JSON.stringify({ cases: { cases: [{ id: 'c1', title: 'Search that misses synonyms', brief_md: 'A shop search returns nothing for “sofa”.', topics: [t], questions: ['What would you change first?'], minutes: 20 }] } }));
  const b = setup(root, { FAKE_ARCHITECT: script });
  const call = await client(b.server);
  try {
    const before = (await call('GET', `/lessons?course=${COURSE}`)).body;
    assert.equal(before.sections[cases.id].state, 'none');
    assert.equal(before.sections[mixed.id].state, 'none');
    const r = await call('POST', '/lessons', { course: COURSE, section: cases.id });
    assert.equal(r.status, 202);
    assert.ok(['queued', 'writing'].includes(r.body.sections[cases.id].state));
    await watch(call, (s) => s.run.state === 'done');
    const written = readRoot(root, 'courses', COURSE, 'sections', `${cases.id}.json`);
    assert.equal(written.status, 'ready');
    assert.deepEqual(written.cases.map((c) => c.topics), [[t]]);
    const m = await call('POST', '/lessons', { course: COURSE, section: mixed.id });
    assert.equal(m.status, 202);
    assert.equal(m.body.sections[mixed.id].state, 'queued');
    assert.equal(m.body.topics[t].state, 'ready', 'the lesson itself is already written');
    const end = (await watch(call, (s) => s.run.state === 'done')).at(-1);
    assert.equal(end.sections[mixed.id].state, 'none', 'nothing left to write');
    assert.ok(readRoot(root, 'atlas', 'topics', t, 'items.json').some((x) => x.use === 'set'), 'the mock now has practice to mix');
    assert.deepEqual(jobsOf(root).map((j) => j.spec.kind), ['stock', 'forms', 'solve'], 'only that lesson’s practice, forms and their check');
    const nothing = await call('POST', '/lessons', { course: COURSE, section: mixed.id });
    assert.equal(nothing.status, 409);
    assert.equal(nothing.body.code, 'nothing');
  } finally { await close(b); }
});
