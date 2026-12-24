import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, symlinkSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Ajv2020 from 'ajv/dist/2020.js';
import { CODE, fakeEnv } from './desk-fixture.js';
import { sdSections, SD } from './section-fixtures.js';
import { createValidator, SCHEMA_NAMES } from '../../app/core/lint.js';
import { gradeItem } from '../../app/core/items.js';
import { jargonHits } from '../../app/core/jargon.js';
import { setItems, bankItem, mockPaper, dedupe, compareSolve, topicMisses, topicQuestions, banksOf, lastAttempt, answeredBank } from '../../app/core/sections.js';
import { defaultActivities as defaultSections, makeActivity as makeSection, ARCHETYPE_SECTIONS } from '../../app/kinds/index.js';
import { CONTENT } from '../content.mjs';
import { tmp } from '../tmp.js';

const run = promisify(execFile);
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const ADHY = join(CODE, 'tools', 'adhy.mjs');
const schemas = Object.fromEntries(SCHEMA_NAMES.map((n) => [n, rj(join(CODE, 'schemas', `${n}.json`))]));
const v = createValidator(Ajv2020, schemas, rj(join(CODE, 'topic-schema.json')));
const course = (over = {}) => ({ id: 'c', archetype: 'syllabus', goal: { target: 'exam' }, ...over });

test('section kinds: one schema for all four; every fixture and every archetype default validates', () => {
  const s = sdSections();
  for (const k of ['bank', 'mocks', 'cases', 'projects']) assert.deepEqual(v('section', s[k]), [], k);
  const kinds = (c) => defaultSections(c, { created: '2026-11-18' }).map((x) => [x.kind, x.title, x.status]);
  assert.deepEqual(kinds(course()), [['question-bank', 'Previous year questions and sample papers', 'empty'], ['mock-exam', 'Timed mock exams', 'ready']]);
  assert.deepEqual(kinds(course({ archetype: 'field', goal: { target: 'interview' } })), [['question-bank', 'Asked in interviews', 'empty'], ['mock-exam', 'Mock interviews', 'ready']]);
  assert.deepEqual(kinds(course({ archetype: 'tool', goal: { target: 'job' } })), [['projects', 'Projects', 'writing']]);
  assert.deepEqual(kinds(course({ archetype: 'concept', goal: { target: 'curious' } })), [['mock-exam', 'Mixed practice', 'ready'], ['case-study', 'Case studies', 'writing']]);
  for (const c of [course(), course({ archetype: 'tool' }), course({ archetype: 'concept', goal: { target: 'interview' } }), course({ archetype: 'pattern-track' })]) for (const x of defaultSections(c, { created: '2026-11-18' })) assert.deepEqual(v('section', x), [], `${c.archetype} ${x.kind}`);
  const exam = defaultSections(course(), { created: '2026-11-18' });
  assert.deepEqual(exam[1].mock.from, ['bank:c-papers', 'course'], 'mocks draw from the bank and the course');
  for (const k of Object.keys(ARCHETYPE_SECTIONS)) for (const t of ARCHETYPE_SECTIONS[k]) assert.deepEqual(jargonHits(`${t.title} ${t.blurb}`), [], t.title);
  assert.equal(makeSection('projects', { course: course(), created: '2026-11-18' }).status, 'writing');
});

test('question banks play in the runner: questions become gradable items mapped to lessons; mocks mix banks and the course', () => {
  const { bank, mocks, topics } = sdSections();
  const items = setItems(bank, 'round-1');
  assert.equal(items.length, 3);
  for (const it of items) assert.ok(it.prompt_md && it.options.every((o) => o.md && o.why_md) && it.solution_md && it.class === 'mcq' && it.use === 'set', it.id);
  assert.equal(gradeItem(items[0], 'a').correct, true);
  assert.equal(gradeItem(items[2], ['a', 'c']).correct, true);
  assert.equal(gradeItem(items[2], ['a']).correct, false);
  assert.equal(items[2].bank.flagged, true, 'a key the blind solve disputed is marked');
  assert.equal(items[0].topic, topics[1]);
  const course = [{ ...items[0], id: 'sd-x/set-1', bank: undefined, use: 'set', class: 'mcq' }, { id: 'sd-x/test-a1', use: 'test', class: 'mcq' }];
  const p1 = mockPaper(mocks, 1, { banks: banksOf([bank]), courseItems: course });
  const p1b = mockPaper(mocks, 1, { banks: banksOf([bank]), courseItems: course });
  assert.equal(p1.items.length, 6, 'five bank questions and one course practice question; no test-form items');
  assert.deepEqual(p1.items.map((x) => x.id), p1b.items.map((x) => x.id), 'the same mock is the same paper');
  assert.ok(!p1.items.some((x) => x.id === 'sd-x/test-a1'));
  assert.equal(p1.minutes, 9);
  const misses = topicMisses(items, { [items[0].id]: { correct: false }, [items[1].id]: { correct: true } }, (t) => `title of ${t}`);
  assert.equal(misses[0].topic, topics[1]);
  assert.equal(topicQuestions([bank], topics[0]).length, 2, 'Asked before: both questions mapped to that lesson');
  const events = [{ type: 'bank.paper', course: SD, section: bank.id, set: 'round-1', items: [{ item: items[0].id, correct: true }], correct: 1, total: 3 }, { type: 'bank.answer', item: items[1].id, correct: true }];
  assert.equal(lastAttempt(events, SD, bank.id, 'round-1').correct, 1);
  assert.deepEqual([...answeredBank(events)].sort(), [items[0].id, items[1].id].sort());
});

test('import helpers: near-duplicate questions are dropped against each other and the existing bank; a blind solve is compared with the key', () => {
  const { bank } = sdSections();
  const again = { ...bank.questions[1], id: 'x-1', stem_md: 'How many bits are in an **IPv4** address?' };
  const fresh = { ...bank.questions[0], id: 'x-2', stem_md: 'Which record maps a name to an IPv6 address?', options: [{ id: 'a', md: 'AAAA' }, { id: 'b', md: 'MX' }] };
  const { kept, dropped } = dedupe([again, fresh, { ...fresh, id: 'x-3' }], bank.questions);
  assert.deepEqual(kept.map((x) => x.id), ['x-2']);
  assert.deepEqual(dropped.map((d) => [d.q.id, d.of.id]), [['x-1', bank.questions[1].id], ['x-3', 'x-2']]);
  const multi = bank.questions[2];
  assert.deepEqual(compareSolve(multi, { response: ['c', 'a'], confidence: 'sure' }), { solved: ['a', 'c'], agree: true, confidence: 'sure' });
  assert.equal(compareSolve(multi, { response: ['a'] }).agree, false);
  assert.equal(compareSolve(bank.questions[0], { response: 'b', note: 'hmm' }).agree, false);
});

function sdRoot() {
  const root = tmp('adhy-sections-');
  symlinkSync(join(CODE, 'framework'), join(root, 'framework'));
  cpSync(join(CONTENT, 'courses', SD), join(root, 'courses', SD), { recursive: true, filter: (src) => !src.startsWith(join(CONTENT, 'courses', SD, 'sections')) });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD] }));
  for (const t of Object.keys(rj(join(CONTENT, 'courses', SD, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  return root;
}
const op = (o) => ({ topic: null, after: null, title: null, date: null, size: null, kind: null, format: null, kcs: [], introduces: [], uses: [], ideas: [], activity: null, anchor: null, scope: [], instruction: null, why: 'You asked for it.', ...o });

test('sections through Change this course: mocks and projects are added at the end, written, and listed in the index; an exact twin (same kind, place and title) is refused', async () => {
  const root = sdRoot();
  const route = rj(join(root, 'courses', SD, 'course.json')).committed_route.topics;
  const file = join(root, 'script.json');
  writeFileSync(file, JSON.stringify({
    plan: { reply: 'I’ll add timed mock interviews and a few projects at the end.', cannot: [], ops: [op({ op: 'add_activity', anchor: 'end', kind: 'mock-exam', title: 'Mock interviews' }), op({ op: 'add_activity', anchor: 'end', kind: 'projects' }), op({ op: 'add_activity', anchor: 'end', kind: 'projects' })] },
    projects: { projects: [{ id: 'url shortener', title: 'Design a URL shortener', brief_md: 'Sketch a service that turns long links into short ones.', steps: ['Write the API', 'Pick the storage'], done_when: ['You can explain the read path'], topics: [route[0], 'sd-not-real'], minutes: 90 }, { id: 'p2', title: 'Nothing real', brief_md: 'x', steps: ['x'], done_when: ['x'], topics: ['nope'], minutes: 30 }] },
  }));
  const env = fakeEnv(root, { ADHY_TODAY: '2026-11-18', FAKE_ARCHITECT: file });
  const req = join(root, 'req.json');
  writeFileSync(req, JSON.stringify({ text: 'add mock interviews and projects at the end', files: [], links: [] }));
  await run(process.execPath, [ADHY, 'change', 'propose', '--course', SD, '--request', req], { env, cwd: root });
  const rec = rj(join(root, 'courses', SD, 'changes', '1.json'));
  assert.deepEqual(rec.diff.changes.map((c) => [c.op, c.to.kind]), [['add_section', 'mock-exam'], ['add_section', 'projects']]);
  assert.ok(rec.cannot.some((x) => /You already have “Projects” there/.test(x)));
  const lines = rec.preview.lines.map((l) => l.text);
  assert.deepEqual(lines, ['Adds a section at the end: “Mock interviews”: 2 timed papers of up to 10 questions, mixed from your course.', 'Adds a section at the end: “Projects”, written for this course.']);
  assert.ok(!existsSync(join(root, 'courses', SD, 'sections')), 'nothing written before Apply');
  const { stdout } = await run(process.execPath, [ADHY, 'change', 'apply', '--course', SD, '--id', '1'], { env, cwd: root });
  assert.match(stdout, new RegExp(`^sections: ${SD}-projects$`, 'm'));
  assert.deepEqual(rj(join(root, 'courses', 'index.json')).sections[SD], [`${SD}-mock-interviews`, `${SD}-projects`]);
  assert.equal(rj(join(root, 'courses', SD, 'sections', `${SD}-projects.json`)).status, 'writing');
  await run(process.execPath, [ADHY, 'section', 'write', '--course', SD], { env, cwd: root });
  const p = rj(join(root, 'courses', SD, 'sections', `${SD}-projects.json`));
  assert.equal(p.status, 'ready');
  assert.deepEqual(p.projects.map((x) => [x.id, x.topics]), [['url-shortener', [route[0]]]], 'lessons that do not exist are dropped, and so is a project left with none');
  const { stdout: val } = await run(process.execPath, [ADHY, 'validate', '--course', SD, '--phase', 'S'], { env, cwd: root });
  assert.doesNotMatch(val, /sections\/.*✗|✗ section/);
  await run(process.execPath, [ADHY, 'change', 'propose', '--course', SD, '--request', req], { env, cwd: root });
  const again = rj(join(root, 'courses', SD, 'changes', '2.json'));
  assert.equal(again.status, 'empty');
  assert.equal(again.cannot.filter((x) => /You already have/.test(x)).length, 3);
});

test('hands-on work left open is left for today only, and only in its own unit and course', async () => {
  const { handsOnId, leftToday } = await import('../../app/core/sections.js');
  const events = [{ type: 'activity.skip', course: 'c', activity: handsOnId('u1'), on: true, day: '2026-11-17' }];
  assert.equal(leftToday(events, 'c', 'u1', '2026-11-17'), true);
  assert.equal(leftToday(events, 'c', 'u1', '2026-11-18'), false);
  assert.equal(leftToday(events, 'c', 'u2', '2026-11-17'), false);
  assert.equal(leftToday(events, 'd', 'u1', '2026-11-17'), false);
});
