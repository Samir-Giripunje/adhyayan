import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { othersOf } from '../../bridge/lessons.mjs';
import { makeRoot, readRoot, COURSE, U1 } from './desk-fixture.js';
import { setup, client, watch, jobsOf, status, close, sleep } from './genstate-fixture.js';

const C = 'c1';
const T = { id: 't1', unit: 'u1', status: 'stub' };
const row = (x) => ({ course: C, unit: null, topic: null, ...x });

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
  let busy = true, looks = 0;
  const real = othersOf({ status: () => (busy ? { id: COURSE, state: 'ready', stocking: 'running', unit: 'other-unit' } : { state: 'idle' }) }, { status: () => null });
  const others = () => { if (busy) looks += 1; return real(); };
  const b = setup(root, { opts: { others } });
  const call = await client(b.server);
  try {
    assert.equal((await call('GET', `/lessons?course=${COURSE}`)).body.topics['emb-features'].state, 'none');
    await call('POST', '/lessons', { course: COURSE, topics: ['emb-features'] });
    // The runner checks for the build every pollMs (50 ms): once it has looked three more times and still waits, nothing ran.
    const seen = looks;
    for (const t0 = Date.now(); looks < seen + 3; await sleep(10)) assert.ok(Date.now() - t0 < 10e3, 'the runner keeps checking for the build');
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
