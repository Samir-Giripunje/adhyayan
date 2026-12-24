import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CODE } from './desk-fixture.js';
import { sdSections, SD } from './section-fixtures.js';
import { loadCourse } from './course-fixtures.js';
import Ajv2020 from 'ajv/dist/2020.js';
import { validator, readJson, at, code } from '../../tools/node.mjs';
import { SCHEMA_NAMES, SCHEMA_BASE } from '../../app/core/lint.js';
import { KIND_LIST, KINDS, KIND_IDS, PARTS, kindIssues, sectionSchema, makeActivity, defaultActivities, ARCHETYPE_SECTIONS, WRITABLE, statusOf } from '../../app/kinds/index.js';
import { PLAN_SCHEMA } from '../../app/core/change.js';
import { WRITE_SCHEMAS } from '../../tools/sections.mjs';
import { jargonHits } from '../../app/core/jargon.js';
import { foldEvidence, evidenceState } from '../../app/core/evidence.js';
import { makeWalker } from '../../app/core/walk.js';
import { dayIndex } from '../../app/core/cal.js';

const v = validator();
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const SKILL = readFileSync(join(CODE, 'desk', '.agents', 'skills', 'adhy-sections', 'SKILL.md'), 'utf8');
const course = (over = {}) => ({ id: 'c', archetype: 'syllabus', goal: { target: 'exam' }, ...over });
const ctx = (events = []) => ({ events, course: 'c', pool: () => ({ banks: {}, courseItems: [] }) });

test('registry completeness: every registered kind declares every part; a kind missing one is caught', () => {
  assert.deepEqual(kindIssues(), []);
  assert.deepEqual(KIND_IDS, ['question-bank', 'mock-exam', 'case-study', 'projects', 'build-task', 'try-it']);
  for (const p of PARTS) {
    const broken = { ...KINDS['build-task'] };
    delete broken[p];
    assert.ok(kindIssues([broken]).some((x) => x.includes(`missing ${p}`)), p);
  }
  assert.ok(kindIssues([{ ...KINDS.projects, done: true }]).some((x) => /done is not a function/.test(x)));
  assert.ok(kindIssues([{ ...KINDS.projects, writer: { mode: 'x' } }]).some((x) => /writer needs/.test(x)));
  assert.ok(kindIssues([KINDS.projects, KINDS.projects]).some((x) => /registered twice/.test(x)));
  assert.ok(kindIssues([KINDS.projects, { ...KINDS['case-study'], id: 'other', schema: { ...KINDS['case-study'].schema, properties: { projects: {} } } }]).some((x) => /declared by two kinds/.test(x)));
});

test('registry completeness: every kind has one skill paragraph, and every writer mode its own section in adhy-sections', () => {
  for (const k of KIND_LIST) {
    assert.match(SKILL, new RegExp(`^\\| \`${k.id}\` \\|`, 'm'), `${k.id}: a row in the kinds table`);
    if (k.writer) assert.match(SKILL, new RegExp(`^## Mode \`${k.writer.mode}\` → `, 'm'), `${k.id}: ## Mode \`${k.writer.mode}\``);
  }
});

test('everything per kind is derived from the registry: schema enum and blocks, plan ops, writer modes, archetype defaults', () => {
  const base = readJson(code('schemas', 'section.json'));
  assert.equal(base.properties.kind.enum, undefined, 'the file on disk does not repeat the kinds');
  const s = sectionSchema(base);
  assert.deepEqual(s.properties.kind.enum, KIND_IDS);
  assert.equal(s.allOf.length, KIND_LIST.length);
  for (const k of KIND_LIST) for (const d of Object.keys(k.schema.defs)) assert.ok(s.$defs[d], `${k.id} def ${d}`);
  assert.deepEqual(PLAN_SCHEMA.properties.ops.items.properties.kind.enum, [...KIND_IDS, null]);
  assert.deepEqual(Object.keys(WRITE_SCHEMAS).sort(), KIND_LIST.filter((k) => k.writer).map((k) => k.writer.mode).sort());
  assert.deepEqual([...WRITABLE].sort(), ['build-task', 'case-study', 'projects', 'try-it']);
  for (const list of Object.values(ARCHETYPE_SECTIONS)) for (const x of list) assert.ok(KINDS[x.kind], x.kind);
});

test('existing section files stay valid, and every anchor form is accepted', () => {
  const S = sdSections();
  for (const x of Object.values(S).filter((y) => y.schema)) assert.deepEqual(v('section', x), [], x.id);
  for (const dir of readdirSync(at('courses'), { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const sdir = at('courses', dir.name, 'sections');
    if (!existsSync(sdir)) continue;
    for (const f of readdirSync(sdir).filter((x) => x.endsWith('.json'))) assert.deepEqual(v('section', rj(join(sdir, f))), [], `${dir.name}/${f}`);
  }
  for (const after of ['end', `topic:${S.topics[0]}`, 'unit:sd-u1', 'stage:s1', 'sd-s1']) assert.deepEqual(v('section', { ...S.cases, after }), [], after);
  for (const after of ['', 'lesson:x', 'topic:', 'End']) assert.ok(v('section', { ...S.cases, after }).length, after);
  assert.ok(v('section', { ...S.cases, kind: 'not-a-kind' }).length);
  assert.ok(v('section', { ...S.cases, scope: {} }).length, 'an empty scope is not a scope');
  assert.deepEqual(v('section', { ...S.mocks, scope: { units: ['sd-u1'] } }), []);
});

test('every kind: a new instance validates, reads in plain words, is not done with no events, and never counts as evidence', () => {
  for (const k of KIND_LIST) {
    const s = makeActivity(k.id, { course: course(), created: '2026-11-19' });
    assert.deepEqual(v('section', s), [], k.id);
    assert.equal(s.after, 'end');
    const words = `${s.title} ${s.blurb} ${k.noun} ${k.label} ${k.preview(s, {})}`;
    assert.deepEqual(jargonHits(words), [], words);
    assert.equal(statusOf(s, ctx()).done, false, k.id);
    assert.deepEqual(k.evidence(s, ctx()), [], `${k.id}: the evidence hook counts nothing`);
  }
  for (const c of [course(), course({ archetype: 'tool' }), course({ archetype: 'concept' }), course({ goal: { target: 'interview' } })]) for (const s of defaultActivities(c, { created: '2026-11-19' })) assert.deepEqual(v('section', s), [], s.id);
});

test('done rules: papers, mocks, cases, projects and build tasks each finish from the learner’s own events', () => {
  const { bank, mocks, cases } = sdSections();
  const c = { events: [], course: SD, pool: () => ({ banks: { [bank.id]: bank }, courseItems: [] }) };
  const paper = (section, set, mode = 'practice', type = 'activity.paper') => ({ type, course: SD, [type === 'bank.paper' ? 'section' : 'activity']: section, set, mode, items: [], correct: 0, total: 0 });
  const mark = (activity, part, check, on = true) => ({ type: 'activity.mark', course: SD, activity, part, check, on });
  assert.deepEqual(statusOf(bank, c), { ready: true, done: false, minutes: 5 });
  assert.equal(statusOf(bank, { ...c, events: [paper(bank.id, 'round-1', 'test', 'bank.paper'), paper(bank.id, 'my-notes')] }).done, true, 'every paper tried once; the old event name still counts');
  assert.equal(statusOf(mocks, c).ready, true);
  assert.equal(statusOf(mocks, { ...c, events: [paper(mocks.id, 'mock-1', 'test')] }).done, false, 'one of two mocks');
  assert.equal(statusOf(mocks, { ...c, events: [paper(mocks.id, 'mock-1', 'test'), paper(mocks.id, 'mock-2', 'practice')] }).done, false, 'a mock counts when taken as a test');
  assert.equal(statusOf(mocks, { ...c, events: [paper(mocks.id, 'mock-1', 'test'), paper(mocks.id, 'mock-2', 'test')] }).done, true);
  assert.equal(statusOf(cases, { ...c, events: [mark(cases.id, 'slow-site', null)] }).done, true);
  assert.equal(statusOf(cases, { ...c, events: [mark(cases.id, 'slow-site', null), mark(cases.id, 'slow-site', null, false)] }).done, false, 'unticking undoes it');
  const projects = { ...makeActivity('projects', { course: { id: SD, archetype: 'tool', goal: { target: 'job' } }, created: '2026-11-19' }), status: 'ready', projects: [{ id: 'p1', title: 'P', brief_md: 'x', steps: ['a'], done_when: ['one', 'two'], topics: ['sd-dns'], minutes: 30 }] };
  assert.deepEqual(v('section', projects), []);
  assert.equal(statusOf(projects, { ...c, events: [mark(projects.id, 'p1', 0)] }).done, false);
  assert.equal(statusOf(projects, { ...c, events: [mark(projects.id, 'p1', 0), mark(projects.id, 'p1', 1)] }).done, true);
  const build = makeActivity('build-task', { course: { id: SD, archetype: 'concept', goal: { target: 'interview' } }, created: '2026-11-19', after: 'topic:sd-dns' });
  assert.deepEqual(statusOf(build, c), { ready: false, done: false, minutes: null }, 'not written yet: not ready, not in Next');
  assert.ok(v('section', { ...build, status: 'ready' }).length, 'a ready build task must carry its task');
  const ready = { ...build, status: 'ready', task: { brief_md: 'Build it.', steps: ['a'], done_when: ['it runs', 'it caches'], topics: ['sd-dns'], minutes: 20 } };
  assert.deepEqual(v('section', ready), []);
  assert.deepEqual(statusOf(ready, c), { ready: true, done: false, minutes: 20 });
  assert.equal(statusOf(ready, { ...c, events: [mark(ready.id, 'task', 0), mark(ready.id, 'task', 1)] }).done, true);
  assert.equal(statusOf(ready, { ...c, events: [mark(ready.id, 'task', 0), mark('other', 'task', 1)] }).done, false, 'marks belong to one activity');
});

test('what a kind hands to the page: rows with their state and their ways on, or that it still has to be written', () => {
  const { bank, cases } = sdSections();
  const ctx2 = (events = []) => ({ marks: { events, course: SD }, pool: () => ({ banks: { [bank.id]: bank }, courseItems: [] }), missing: () => 0 });
  for (const k of Object.values(KINDS)) assert.equal(typeof k.page, 'function', k.id);
  const papers = KINDS['question-bank'].page(bank, ctx2());
  assert.ok(papers.rows.length && papers.rows.every((r) => !r.done && r.title && r.ways.map((w) => w.mode).join() === 'test,practice'));
  const done = KINDS['question-bank'].page(bank, ctx2([{ type: 'activity.paper', course: SD, activity: bank.id, set: papers.rows[0].id, mode: 'test', items: [], correct: 3, total: 5 }]));
  assert.ok(done.rows[0].done);
  assert.match(done.rows[0].say, /Last time: 3 of 5/);
  assert.equal(KINDS['question-bank'].page({ ...bank, sets: [] }, ctx2()).wantsPapers, true);
  assert.equal(KINDS['case-study'].page(cases, ctx2()).rows[0].tick.part, cases.cases[0].id);
  assert.equal(KINDS['case-study'].page({ ...cases, cases: [] }, ctx2()).toWrite, true);
  const task = { brief_md: 'Build it.', steps: ['a', 'b'], done_when: ['it runs', 'it caches'], topics: ['sd-dns'], minutes: 20 };
  const build = { ...makeActivity('build-task', { course: { id: SD, archetype: 'concept', goal: { target: 'interview' } }, created: '2026-11-19', after: 'topic:sd-dns' }), status: 'ready', task };
  const page = KINDS['build-task'].page(build, ctx2([{ type: 'activity.mark', course: SD, activity: build.id, part: 'task', check: 0, on: true }]));
  assert.deepEqual([page.rows.map((r) => r.no), page.checks, page.done], [[1, 2], { part: 'task', list: task.done_when }, false]);
});

test('activity events are declared in the event schema and leave evidence, XP and review cards exactly as they were', () => {
  const env = { v: 1, id: 'e', dev: 'd', seq: 1, ts: 1, day: '2026-11-19', t: 1, rules: 'r' };
  assert.deepEqual(v('event', { ...env, type: 'activity.mark', course: SD, activity: `${SD}-build`, kind: 'build-task', part: 'task', check: 0, on: true }), []);
  assert.deepEqual(v('event', { ...env, type: 'activity.paper', course: SD, activity: `${SD}-asked`, set: 'round-1', mode: 'test', title: 'x', items: [{ item: 'bank-x', topic: 'sd-dns', correct: true, blank: false }], correct: 1, total: 1, minutes: 2, flags: [] }), []);
  assert.deepEqual(v('event', { ...env, type: 'activity.answer', course: SD, item: 'bank-x', topic: 'sd-dns', correct: true }), []);
  assert.deepEqual(v('event', { ...env, type: 'bank.paper', course: SD, section: `${SD}-asked`, set: 'round-1', mode: 'practice', title: 'x', items: [], correct: 0, total: 0 }), [], 'the legacy name is declared');
  assert.ok(v('event', { ...env, type: 'activity.mark', course: SD }).length, 'typed: a mark without its fields is refused');

  const emb = loadCourse('embeddings-semantic-search');
  const w = makeWalker({ model: emb.model, items: emb.items, sealed: emb.sealed, learner: {} });
  const d0 = dayIndex(Date.UTC(2026, 10, 23, 12));
  for (let d = d0; d < d0 + 10; d++) w.studyDay(d);
  const topic = emb.model.order[0];
  const extra = [
    { ...env, seq: 10001, type: 'activity.mark', course: emb.course.id, activity: 'x-build', kind: 'build-task', part: 'task', check: 0, on: true },
    { ...env, seq: 10002, type: 'activity.paper', course: emb.course.id, activity: 'x-papers', set: 's1', mode: 'test', title: 'x', items: [{ item: 'bank-x', topic, correct: true, blank: false }], correct: 1, total: 1 },
    { ...env, seq: 10003, type: 'activity.answer', course: emb.course.id, item: 'bank-x', topic, correct: true },
    { ...env, seq: 10004, type: 'bank.paper', course: emb.course.id, section: 'x-papers', set: 's1', mode: 'test', items: [{ item: 'bank-y', topic, correct: false }], correct: 0, total: 1 },
  ];
  const plain = (E) => JSON.stringify(E, (k, x) => (x instanceof Set ? [...x].sort() : x instanceof Map ? [...x.entries()] : x));
  const E0 = foldEvidence(w.log, emb.model.info);
  const E1 = foldEvidence([...w.log, ...extra], emb.model.info);
  assert.equal(plain(E1), plain(E0), 'activity events change nothing the engine derives');
  for (const t of emb.model.order) assert.equal(evidenceState(E1, t, emb.model.info[t]), evidenceState(E0, t, emb.model.info[t]));
});

test('adding a kind is one registry entry: a throwaway kind built from the parts is complete and composes into the schema', () => {
  const quiz = { ...KINDS['build-task'], id: 'reading-list', noun: 'reading list', label: 'Reading', template: { id: 'reading', title: 'Further reading', blurb: 'A few pages to read next.' }, schema: { properties: { reading: { type: 'array', items: { type: 'string' } } }, then: { required: ['reading'] }, defs: {} }, make: () => ({ status: 'ready', reading: [] }), writer: null };
  assert.deepEqual(kindIssues([...KIND_LIST, quiz]), []);
  const base = readJson(code('schemas', 'section.json'));
  assert.ok(!sectionSchema(base).properties.kind.enum.includes('reading-list'), 'only registered kinds are valid');
  const schemas = Object.fromEntries(SCHEMA_NAMES.map((n) => [n, readJson(code('schemas', `${n}.json`))]));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  ajv.addSchema(readJson(code('topic-schema.json')));
  for (const [n, x] of Object.entries(schemas)) ajv.addSchema(n === 'section' ? sectionSchema(x, [...KIND_LIST, quiz]) : x);
  const check = ajv.getSchema(`${SCHEMA_BASE}section.json`);
  const make = (k, extra) => ({ schema: 'adhy.section/1', id: 'c-reading', course: 'c', kind: k, title: 'Further reading', blurb: 'A few pages to read next.', after: 'unit:c-u1', origin: 'learner', created: '2026-11-19', status: 'ready', ...extra });
  assert.equal(check(make('reading-list', { reading: ['a'] })), true, JSON.stringify(check.errors));
  assert.equal(check(make('reading-list', {})), false, 'its own required fields apply');
});
