import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { symlinkSync, cpSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { CODE } from './desk-fixture.js';
import { validator, readJson, at } from '../../tools/node.mjs';
import { tryitProblems, checkVerdicts, quoteIn, answerText, selfVerdicts, tryitDone, rounds, codeGraded, practiceReached, judgeSchema, covers } from '../../app/core/tryit.js';
import { KINDS, makeActivity, statusOf } from '../../app/kinds/index.js';
import { gateTryit, codeProblems } from '../../tools/tryit.mjs';
import { writeSection } from '../../tools/sections.mjs';
import { planChange } from '../../app/core/change.js';
import { foldEvidence, emptyEvidence } from '../../app/core/evidence.js';
import { coursePath, dueActivities, nextStep, routeTopics } from '../../app/core/next.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { JUDGE_SYSTEM, judgePrompt } from '../../bridge/prompt.mjs';
import { jargonHits } from '../../app/core/jargon.js';
import { loadCourse } from './course-fixtures.js';
import { CONTENT } from '../content.mjs';
import { tmp } from '../tmp.js';

const v = validator();
const PD = 'python-decorators', SD = 'system-design';
const sample = (c, t) => readJson(at('courses', c, 'sections', `${c}-tryit-${t}.json`));
const WRITTEN = sample(PD, 'pd-closures'), CODE_T = sample(PD, 'pd-decoration-time'), DESIGN = sample(SD, 'sd-dns-routing');
const ev = (type, x) => ({ type, ...x });

test('the three sample tasks (one per format) validate and pass every gate, the code one in python3', () => {
  for (const s of [WRITTEN, CODE_T, DESIGN]) {
    assert.deepEqual(v('section', s), [], s.id);
    assert.deepEqual(gateTryit(s, { course: readJson(at('courses', s.course, 'course.json')), topics: Object.fromEntries(s.brief.topics.map((t) => [t, readJson(at('atlas', 'topics', t, 'topic.json'))])) }), [], s.id);
    assert.ok(s.brief.kcs.length >= 2 && s.brief.minutes >= 10 && s.brief.minutes <= 25, `${s.id}: 2+ ideas, 10–25 minutes`);
    for (const t of s.brief.topics) assert.equal(readJson(at('atlas', 'topics', s.brief.topics.at(-1), 'topic.json')).status === 'stub', false, `${s.id} sits on a written lesson`);
    assert.deepEqual(jargonHits(`${s.title} ${s.blurb} ${KINDS['try-it'].preview(s)}`), [], s.id);
  }
  assert.deepEqual([WRITTEN, CODE_T, DESIGN].map((s) => s.tryit.format), ['written', 'code', 'design']);
});

test('gates reject a bad code task: a reference that fails, a starter that already passes, a starter that does not parse', () => {
  const ex = CODE_T.tryit.exercise;
  assert.deepEqual(codeProblems(ex), []);
  assert.match(codeProblems({ ...ex, solution: ex.starter }).join('\n'), /reference solution fails \d+ of 6 tests/);
  assert.match(codeProblems({ ...ex, starter: ex.solution }).join('\n'), /starter already passes every test/);
  assert.match(codeProblems({ ...ex, starter: 'def tracked(func:\n  pass' }).join('\n'), /starter code does not parse/);
  assert.match(codeProblems({ ...ex, solution: 'raise RuntimeError("boom")' }).join('\n'), /reference solution does not run: RuntimeError/);
  const bad = { ...CODE_T, tryit: { format: 'code', exercise: { ...ex, solution: ex.starter } } };
  assert.ok(gateTryit(bad).some((p) => /reference solution fails/.test(p)));
  assert.match(tryitProblems({ ...CODE_T, tryit: { format: 'code', exercise: { ...ex, tests: ex.tests.slice(0, 1) } } }).join('\n'), /at least 2 tests/);
});

test('gates reject a bad rubric: too few or too many points, two that say the same thing, a model answer that skips one', () => {
  const t = WRITTEN.tryit;
  const w = (tryit, brief = {}) => tryitProblems({ ...WRITTEN, brief: { ...WRITTEN.brief, ...brief }, tryit: { ...t, ...tryit } });
  assert.deepEqual(w({}), []);
  assert.match(w({ rubric: t.rubric.slice(0, 2) }).join('\n'), /2 criteria; a written task needs 3–5/);
  assert.match(w({ rubric: [...t.rubric, { id: 'c5', text: 'x five' }, { id: 'c6', text: 'x six' }] }).join('\n'), /6 criteria/);
  assert.match(w({ rubric: [...t.rubric.slice(0, 3), { id: 'c4', text: 'Predicts that it prints quit three times!' }] }).join('\n'), /criteria c1 and c4 say the same thing/);
  assert.match(w({ rubric: [...t.rubric.slice(0, 3), { id: 'c3', text: 'Something else entirely' }] }).join('\n'), /criterion id c3 is used twice/);
  assert.match(w({ rubric: [...t.rubric.slice(0, 3), { id: 'c4', text: 'Mentions the garbage collector and reference counting.' }] }).join('\n'), /does not address criterion c4/);
  assert.match(w({}, { minutes: 40 }).join('\n'), /10–25 minutes/);
  assert.match(w({ format: 'design' }).join('\n'), /plan says written/);
  const d = (tryit) => tryitProblems({ ...DESIGN, tryit: { ...DESIGN.tryit, ...tryit } });
  assert.deepEqual(d({}), []);
  assert.match(d({ rubric: DESIGN.tryit.rubric.slice(0, 2) }).join('\n'), /2 criteria; a design task needs 3–6/);
  assert.match(d({ estimates: [] }).join('\n'), /at least 1 number to estimate/);
  assert.ok(covers('Names the records: A, CNAME and NS', DESIGN.tryit.model_md));
});

test('AI verdicts: every quote must occur verbatim in the answer, else the verdict becomes "uncertain"', () => {
  const rubric = WRITTEN.tryit.rubric;
  const answer = 'It prints  quit three times.\nThe lambda keeps the variable, not the value, so it reads label later.';
  const out = { criteria: [
    { id: 'c1', verdict: 'pass', quote: 'It prints quit three times.' },
    { id: 'c2', verdict: 'pass', quote: 'The lambda keeps the variable, not the value' },
    { id: 'c3', verdict: 'pass', quote: 'uses a default argument label=label' },
    { id: 'c4', verdict: 'revise', quote: '' },
    { id: 'c1', verdict: 'revise', quote: 'ignored: second verdict for c1' },
  ], feedback: 'Good prediction and reason.\nSecond line is dropped.' };
  const r = checkVerdicts(rubric, answer, out);
  assert.deepEqual(r.verdicts.map((x) => [x.criterion, x.verdict]), [['c1', 'pass'], ['c2', 'pass'], ['c3', 'uncertain'], ['c4', 'revise']]);
  assert.equal(r.downgraded, 1);
  assert.equal(r.feedback, 'Good prediction and reason.');
  assert.equal(r.verdicts[0].quote, 'It prints quit three times.', 'whitespace runs are normalised, words are not');
  assert.deepEqual(checkVerdicts(rubric, answer, { criteria: [{ id: 'c1', verdict: 'pass', quote: '' }], feedback: '' }).verdicts.map((x) => x.verdict), ['uncertain', 'uncertain', 'uncertain', 'uncertain'], 'a pass needs a quote; a missing verdict is uncertain');
  assert.ok(quoteIn('it’s “late”', "it's \"late\" binding"), 'curly quotes match straight ones');
  assert.ok(!quoteIn('ab', 'ab'), 'a quote of a couple of letters proves nothing');
  assert.deepEqual(judgeSchema(['c1']).properties.criteria.items.properties.verdict.enum, ['pass', 'revise', 'uncertain']);
  assert.deepEqual(selfVerdicts(rubric, ['c2']).map((x) => x.verdict), ['revise', 'pass', 'revise', 'revise'], 'self-check: ticked passes, never uncertain');
  const text = answerText(DESIGN.tryit, { text: 'Latency routing.', estimates: { e1: '500' } });
  assert.match(text, /^Estimates:\ne1: 500 queries per second\ne2: \(blank\) seconds\n\nDesign:\nLatency routing\.$/);
  assert.match(JUDGE_SYSTEM, /verbatim/);
  assert.match(judgePrompt({ course: { title: 'System design' } }, DESIGN.tryit, text), /<<<ANSWER\nEstimates:/);
});

test('done rules per format: code when its tests pass on Submit; written and design once submitted and checked; skipping is not done', () => {
  const C = (s) => ({ events: [], course: s.course, pool: () => ({}) });
  const st = (s, events) => statusOf(s, { ...C(s), events });
  const ex = CODE_T.tryit.exercise.id;
  assert.deepEqual(st(CODE_T, []), { ready: true, done: false, minutes: 18 });
  assert.equal(st(CODE_T, [ev('exercise_submit', { ex, passed: false })]).done, false);
  assert.equal(st(CODE_T, [ev('exercise_submit', { ex, passed: true })]).done, true);
  assert.equal(st(CODE_T, [ev('exercise_run', { ex, passed: true })]).done, false, 'a Run of the visible tests is not a Submit');
  for (const s of [WRITTEN, DESIGN]) {
    const sub = (round) => ev('activity.submit', { course: s.course, activity: s.id, kind: 'try-it', format: s.tryit.format, round, text: 'x' });
    const chk = (round, by) => ev('activity.check', { course: s.course, activity: s.id, kind: 'try-it', round, by, verdicts: [] });
    assert.equal(st(s, [sub(1)]).done, false, 'submitted but not checked');
    assert.equal(st(s, [sub(1), chk(1, 'ai')]).done, true);
    assert.equal(st(s, [sub(1), chk(1, 'self')]).done, true, 'the self-check counts as checked');
    assert.equal(st(s, [ev('activity.skip', { course: s.course, activity: s.id, on: true })]).done, false);
    const r = rounds([sub(1), chk(1, 'ai'), sub(2), chk(2, 'ai'), chk(9, 'ai')], s.course, s.id);
    assert.deepEqual(r.map((x) => [x.round, x.checks.length]), [[1, 1], [2, 1]], '"Revise and check again" keeps every round');
  }
  const planned = makeActivity('try-it', { course: { id: SD, archetype: 'field', goal: { target: 'interview' } }, created: '2026-11-20', after: 'topic:sd-http', format: 'design' });
  assert.deepEqual(v('section', planned), []);
  assert.deepEqual([planned.brief.format, planned.brief.topics, planned.status], ['design', ['sd-http'], 'writing']);
  assert.deepEqual(statusOf(planned, C(planned)), { ready: false, done: false, minutes: null }, 'not written yet: not in Next');
  assert.ok(v('section', { ...planned, status: 'ready' }).length, 'a ready try-it carries its task');
  const env = { v: 1, id: 'e', dev: 'd', seq: 1, ts: 1, day: '2026-11-20' };
  assert.deepEqual(v('event', { ...env, type: 'activity.skip', course: SD, activity: DESIGN.id, kind: 'try-it', on: true }), []);
  assert.deepEqual(v('event', { ...env, type: 'activity.submit', course: SD, activity: DESIGN.id, kind: 'try-it', format: 'design', round: 1, text: 'x', estimates: { e1: '500' } }), []);
  assert.deepEqual(v('event', { ...env, type: 'activity.check', course: SD, activity: DESIGN.id, kind: 'try-it', round: 1, by: 'ai', verdicts: [{ criterion: 'c1', verdict: 'pass', quote: 'x y z' }], feedback: 'ok', provider: 'claude', model: null, effort: null }), []);
  assert.ok(v('event', { ...env, type: 'activity.check', course: SD, activity: DESIGN.id, round: 1, by: 'ai', verdicts: [{ criterion: 'c1', verdict: 'great', quote: '' }] }).length, 'only pass, revise or uncertain');
});

test('a passed code task emits the Lab’s graded event (ctx lab), so the code-practice rule applies unchanged; written and design answers change nothing', () => {
  const pd = loadCourse(PD);
  const kcsOf = (t) => pd.model.info[t]?.kcs || [];
  const g = codeGraded(CODE_T, { kcsOf, passed: true, hints: 1, first: true });
  assert.deepEqual(g.map((x) => [x.topic, x.kcs]), [['pd-decorator-syntax', ['kc-at-desugar']], ['pd-wrapper-functions', ['kc-pass-through-args']], ['pd-decoration-time', ['kc-decorators-run-at-definition', 'kc-wrapper-runs-per-call']]]);
  const LAB_KEYS = ['item', 'version', 'family', 'kind', 'cls', 'level', 'topic', 'kcs', 'ctx', 'ref', 'slot', 'correct', 'first', 'assisted', 'revealed', 'confidence', 'hints', 'seconds', 'misconception'];
  for (const x of g) { assert.deepEqual(Object.keys(x), LAB_KEYS, 'the same fields LabPage sends'); assert.equal(x.ctx, 'lab'); assert.equal(x.cls, 'code'); assert.equal(x.assisted, true); }
  const env = (i, day = '2026-11-20') => ({ v: 1, id: `e${i}`, dev: 'd', seq: i, ts: Date.UTC(2026, 10, 20, 12) + i, t: Date.UTC(2026, 10, 20, 12) + i, day });
  const E = foldEvidence(g.map((x, i) => ({ ...env(i), type: 'graded', ...x })), pd.model.info);
  assert.ok(E.topics['pd-decoration-time'].codePracticeDay != null, 'code practice is recorded by the existing rule');
  const failed = foldEvidence(codeGraded(CODE_T, { kcsOf, passed: false }).map((x, i) => ({ ...env(i), type: 'graded', ...x })), pd.model.info);
  assert.equal(failed.topics['pd-decoration-time'].codePracticeDay, null);
  const plain = (x) => JSON.stringify(x, (k, y) => (y instanceof Set ? [...y].sort() : y instanceof Map ? [...y.entries()] : y));
  const words = [ev('activity.submit', { course: PD, activity: WRITTEN.id, format: 'written', round: 1, text: 'x' }), ev('activity.check', { course: PD, activity: WRITTEN.id, round: 1, by: 'ai', verdicts: [{ criterion: 'c1', verdict: 'pass', quote: 'xyz' }] }), ev('activity.skip', { course: PD, activity: WRITTEN.id, on: true })].map((x, i) => ({ ...env(i), ...x }));
  assert.equal(plain(foldEvidence(words, pd.model.info)), plain(foldEvidence([], pd.model.info)), 'written and design answers are never evidence');
  assert.deepEqual(KINDS['try-it'].evidence(WRITTEN, {}), []);
});

test('Next: a try-it comes up right after its lesson’s practice and before the next lesson, never inside a test; skipped or switched off, it stays out', () => {
  const m = loadCourse(SD).model;
  const [t1, t2] = routeTopics(m);
  const E = emptyEvidence();
  E.topics[t1] = { ...(E.topics[t1] || {}), setDays: [], beats: new Set(), studiedDay: 3, practicedDay: null };
  assert.equal(practiceReached(E, t1, true), false, 'lesson read, practice not done yet: not yet');
  assert.equal(practiceReached(E, t1, false), true, 'a lesson with no practice questions: right after the lesson');
  E.topics[t1].setDays = [4];
  assert.equal(practiceReached(E, t1, true), true, 'its practice set was submitted');
  const act = (extra) => ({ id: 'tryit-1', kind: 'try-it', title: 'Try it', after: `topic:${t1}`, ready: true, done: false, min: 15, reached: true, ...extra });
  const due = (a) => dueActivities(coursePath(m, emptyEvidence(), null, [a])).map((x) => x.id);
  assert.deepEqual(due(act()), ['tryit-1']);
  assert.deepEqual(due(act({ reached: false })), [], 'not before its practice');
  assert.deepEqual(due(act({ skipped: true })), [], 'Skip for now leaves Next');
  assert.deepEqual(due(act({ off: true })), [], 'hands-on switched off: never in Next');
  const node = (a) => coursePath(m, emptyEvidence(), null, [a]).activities[0].state;
  assert.deepEqual([node(act({ skipped: true })), node(act({ off: true })), node(act({ skipped: true, done: true }))], ['skipped', 'off', 'done'], 'skipped is shown as skipped and can still be done later');
  const items = [{ kind: 'learn', topic: t2, ref: t2 }, { kind: 'activity', ref: 'tryit-1', title: 'Try it', min: 15 }, { kind: 'set', ref: 'set', topics: [{ id: t1 }] }];
  const done = new Set();
  const order = [];
  for (let it; (it = nextStep(items, { done: (x) => done.has(x.kind) })); done.add(it.kind)) order.push(it.kind);
  assert.deepEqual(order, ['set', 'activity', 'learn'], 'practice → try-it → next lesson');
  assert.equal(nextStep([...items, { kind: 'open-paper', ref: 'p1' }]).kind, 'open-paper', 'a test in progress comes first: never interrupted');
});

const ORIGIN = 'http://127.0.0.1:5998';
const TOKEN = 'judge-token-0123456789';
let server, port;
const judge = { connected: true, calls: [], behaviour: null };
before(async () => {
  const p = (id, connected) => ({
    async detect() { return { connected: id === 'claude' ? judge.connected : false, models: [{ id: 'm1', label: 'Model One', efforts: ['low', 'high'] }], defaultModel: 'm1' }; },
    async run(args) { judge.calls.push(args); return judge.behaviour(args); },
  });
  server = createBridge({ providers: { claude: p('claude'), codex: p('codex') }, token: TOKEN, origins: [ORIGIN], healthTtl: 0 });
  port = await listen(server, 0);
});
after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));

function post(path, body) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method: 'POST', path, headers: { origin: ORIGIN, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, json: () => JSON.parse(text) }));
    });
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}

const t = WRITTEN.tryit;
const judgeBody = (extra = {}) => ({ provider: 'claude', model: 'm1', effort: 'high', packet: { course: { id: PD, title: 'Python decorators' }, topic: { title: 'Closures' }, section: WRITTEN.title }, task: { format: 'written', question_md: t.question_md, model_md: t.model_md, rubric: t.rubric }, response: 'It prints quit three times, because each lambda keeps the variable.', round: 1, ...extra });

test('/judge with followup: the schema asks for one, the prompt says so, and the question comes back on its own line', async () => {
  judge.behaviour = () => ({ text: '', structured: { criteria: [{ id: 'c1', verdict: 'pass', quote: 'It prints quit three times' }, { id: 'c2', verdict: 'revise', quote: '' }, { id: 'c3', verdict: 'revise', quote: '' }, { id: 'c4', verdict: 'revise', quote: '' }], feedback: 'Say why.', followup: 'What would change if the loop variable were a default argument?\nExtra line.' }, model: 'm1', usage: { input: 1, cache_read: 0, cache_write: 0, output: 1 }, latency_ms: 5 });
  const r = await post('/judge', judgeBody({ task: { ...judgeBody().task, followup: true } }));
  assert.equal(r.status, 200);
  assert.equal(r.json().followup, 'What would change if the loop variable were a default argument?');
  const call = judge.calls.at(-1);
  assert.ok(call.schema.required.includes('followup') && call.schema.properties.followup);
  assert.match(call.prompt, /and one follow-up question \(followup\)\.$/m);
  const plain = await post('/judge', judgeBody());
  assert.equal(plain.json().followup, undefined, 'only when asked');
  assert.ok(!judge.calls.at(-1).schema.properties.followup);
  assert.match(JUDGE_SYSTEM, /followup \(only when the task asks for one\)/);
});

test('/judge: uses the chosen provider, model and effort; quotes are verified; refused while a test is open; quota and offline errors let the app fall back to the self-check', async () => {
  judge.behaviour = () => ({ text: '', structured: { criteria: [{ id: 'c1', verdict: 'pass', quote: 'It prints quit three times' }, { id: 'c2', verdict: 'pass', quote: 'because the lambda remembers the value' }, { id: 'c3', verdict: 'revise', quote: '' }, { id: 'c4', verdict: 'uncertain', quote: '' }], feedback: 'Now add the two fixes.' }, model: 'm1', usage: { input: 1, cache_read: 0, cache_write: 0, output: 1 }, latency_ms: 5 });
  const r = await post('/judge', judgeBody());
  assert.equal(r.status, 200);
  const j = r.json();
  assert.deepEqual(j.verdicts.map((x) => x.verdict), ['pass', 'uncertain', 'revise', 'uncertain'], 'an invented quote becomes uncertain');
  assert.equal(j.downgraded, 1);
  assert.deepEqual([j.provider, j.model, j.effort, j.feedback], ['claude', 'm1', 'high', 'Now add the two fixes.']);
  const call = judge.calls.at(-1);
  assert.deepEqual([call.model, call.effort], ['m1', 'high']);
  assert.match(call.prompt, /<<<ANSWER\nIt prints quit three times/);
  assert.deepEqual(call.schema.properties.criteria.items.properties.id.enum, ['c1', 'c2', 'c3', 'c4']);
  const n = judge.calls.length;
  for (const extra of [{ checkOpen: true }, { packet: { ...judgeBody().packet, attemptOpen: true } }, { isolated: true }]) {
    const x = await post('/judge', judgeBody(extra));
    assert.equal(x.status, 403);
    assert.equal(x.json().code, 'exam_isolation');
  }
  assert.equal(judge.calls.length, n, 'nothing reached the provider while a test was open');
  assert.equal((await post('/judge', judgeBody({ task: { ...judgeBody().task, rubric: t.rubric.slice(0, 2) } }))).status, 400);
  assert.equal((await post('/judge', judgeBody({ response: '   ' }))).status, 400);
  const { TutorError } = await import('../../bridge/env.mjs');
  judge.behaviour = () => { throw new TutorError('quota', 'usage limit reached', { resetsAt: Date.now() + 60e3 }); };
  const q = await post('/judge', judgeBody());
  assert.equal(q.status, 429);
  assert.equal(q.json().code, 'quota');
  assert.equal((await post('/judge', judgeBody())).json().code, 'quota', 'the next call is refused up front until the reset');
  const off = await post('/judge', judgeBody({ provider: 'codex' }));
  assert.equal(off.status, 503);
  assert.equal(off.json().code, 'not_connected');
});

test('change box: "add a design question after X" adds a try-it there through add_activity; "no hands-on" removes the try-its through remove_activity', () => {
  const course = readJson(at('courses', SD, 'course.json'));
  const bundle = { course, architect: [], topics: {}, sections: [DESIGN, { ...WRITTEN, course: SD, id: `${SD}-tryit-x`, after: 'topic:sd-dns' }] };
  const op = (o) => ({ topic: null, after: null, title: null, date: null, size: null, kind: null, format: null, kcs: [], introduces: [], uses: [], ideas: [], activity: null, anchor: null, scope: [], instruction: null, why: 'You asked for it.', ...o });
  const add = planChange(bundle, { reply: '', cannot: [], ops: [op({ op: 'add_activity', kind: 'try-it', format: 'design', anchor: 'topic:sd-http', scope: ['sd-dns-routing'] })] }, { today: '2026-11-20', prefix: 'sd' });
  assert.equal(add.sections.length, 1);
  const s = add.sections[0];
  assert.deepEqual([s.kind, s.after, s.title, s.brief.format, s.brief.topics, s.status], ['try-it', 'topic:sd-http', 'Try it: design it', 'design', ['sd-http', 'sd-dns-routing'], 'writing']);
  assert.deepEqual(v('section', s), []);
  assert.deepEqual(add.changes[0].to.format, 'design');
  const none = planChange(bundle, { reply: '', cannot: [], ops: bundle.sections.map((x) => op({ op: 'remove_activity', activity: x.id })) }, { today: '2026-11-20', prefix: 'sd' });
  assert.deepEqual(none.changes.map((c) => [c.op, c.section]), [['remove_section', DESIGN.id], ['remove_section', `${SD}-tryit-x`]]);
  const skill = readFileSync(join(CODE, 'desk', '.agents', 'skills', 'adhy-change', 'SKILL.md'), 'utf8');
  assert.match(skill, /"No hands-on"/);
  assert.match(skill, /`format: "design"`/);
});

test('the try-it writer: a good answer is saved; one whose code fails the python3 gate is refused and nothing is saved', async () => {
  const root = tmp('adhy-tryit-');
  symlinkSync(join(CODE, 'framework'), join(root, 'framework'));
  cpSync(join(CONTENT, 'courses', PD), join(root, 'courses', PD), { recursive: true });
  for (const t of Object.keys(readJson(at('courses', PD, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  const planned = { ...CODE_T, id: `${PD}-tryit-pd-decorator-syntax`, after: 'topic:pd-decorator-syntax', status: 'writing', brief: { ...CODE_T.brief, topics: ['pd-closures', 'pd-decorator-syntax'] } };
  delete planned.tryit;
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [PD], sections: { [PD]: [planned.id] } }));
  writeFileSync(join(root, 'courses', PD, 'sections', `${planned.id}.json`), JSON.stringify(planned));
  const ex = CODE_T.tryit.exercise;
  const out = (solution) => ({ title: 'Fix a decorator', kcs: ['kc-at-desugar', 'kc-closure-captures-variable'], minutes: 18, question_md: '', scenario_md: '', constraints: [], estimates: [], model_md: '', rubric: [], exercise: { title: ex.title, stage: 'debug', difficulty: 2, brief_md: ex.brief_md, starter: ex.starter, solution, tests: ex.tests.map((x) => ({ ...x, hidden: !!x.hidden })), hints: ex.hints } });
  const run = (outputs) => new Promise((resolve, reject) => {
    const script = `import { writeSection } from ${JSON.stringify(join(CODE, 'tools', 'sections.mjs'))};
      const outs = ${JSON.stringify(outputs)}; const seen = [];
      const agent = { calls: [], async run(job) { seen.push(job.input); return outs.shift(); } };
      try { await writeSection({ course: ${JSON.stringify(PD)}, id: ${JSON.stringify(planned.id)}, agent }); console.log(JSON.stringify({ ok: true, input: seen[0] })); } catch (e) { console.log(JSON.stringify({ ok: false, error: e.message, input: seen[0] })); }`;
    const c = spawn(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, ADHY_ROOT: root }, cwd: root });
    let s = '';
    c.stdout.on('data', (d) => { s += d; });
    c.on('close', () => { try { resolve(JSON.parse(s.trim().split('\n').at(-1))); } catch (e) { reject(new Error(s)); } });
  });
  const bad = await run([out(ex.starter)]);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /fails its checks:[\s\S]*reference solution fails/);
  assert.equal(readJson(join(root, 'courses', PD, 'sections', `${planned.id}.json`)).status, 'writing', 'nothing that fails a gate is saved');
  assert.deepEqual(bad.input.task, { format: 'code', minutes: 18, why: CODE_T.brief.why });
  assert.deepEqual(bad.input.practises.map((p) => [p.id, p.kcs.length > 0]), [['pd-closures', true], ['pd-decorator-syntax', true]], 'the writer reads the lessons it practises, with their ideas');
  const good = await run([out(ex.solution)]);
  assert.equal(good.ok, true, good.error);
  const saved = readJson(join(root, 'courses', PD, 'sections', `${planned.id}.json`));
  assert.deepEqual([saved.status, saved.tryit.format, saved.tryit.exercise.id, saved.brief.kcs], ['ready', 'code', 'ex-tryit-pd-decorator-syntax', ['kc-at-desugar', 'kc-closure-captures-variable']]);
  assert.deepEqual(v('section', saved), []);
  assert.ok(existsSync(join(root, 'courses', PD, 'sections', `${planned.id}.json`)));
});

test('generation hook: when a lesson is generated, its planned try-it is written in the same run, right after it', async () => {
  const { createLessons } = await import('../../bridge/lessons.mjs');
  const { mkdirSync } = await import('node:fs');
  const root = tmp('adhy-tryit-gen-');
  const course = readJson(at('courses', PD, 'course.json'));
  mkdirSync(join(root, 'courses', PD, 'sections'), { recursive: true });
  writeFileSync(join(root, 'courses', PD, 'course.json'), JSON.stringify(course));
  for (const t of Object.keys(course.placements)) { mkdirSync(join(root, 'atlas', 'topics', t), { recursive: true }); writeFileSync(join(root, 'atlas', 'topics', t, 'topic.json'), JSON.stringify(readJson(at('atlas', 'topics', t, 'topic.json')))); }
  const stub = 'pd-what-is-a-decorator';
  const planned = { ...WRITTEN, id: `${PD}-tryit-${stub}`, after: `topic:${stub}`, status: 'writing' };
  delete planned.tryit;
  writeFileSync(join(root, 'courses', PD, 'sections', `${planned.id}.json`), JSON.stringify(planned));
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [PD], sections: { [PD]: [planned.id, WRITTEN.id] } }));
  writeFileSync(join(root, 'courses', PD, 'sections', `${WRITTEN.id}.json`), JSON.stringify(WRITTEN));
  const log = join(root, 'calls.txt');
  const fake = join(root, 'fake-cli.mjs');
  writeFileSync(fake, `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');`);
  const lessons = createLessons({ root, cli: [process.execPath, fake], env: process.env, pollMs: 20 });
  try {
    const r = await lessons.start({ course: PD, topics: [stub] });
    assert.equal(r.error, undefined, JSON.stringify(r.body));
    for (let i = 0; i < 100 && !(existsSync(log) && /section write/.test(readFileSync(log, 'utf8'))); i++) await new Promise((x) => setTimeout(x, 50));
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    assert.match(calls[0], new RegExp(`^generate --course ${PD} --topics ${stub}`));
    assert.ok(calls.some((c) => c.startsWith(`section write --course ${PD} --section ${planned.id}`)), calls.join('\n'));
    assert.ok(!calls.some((c) => c.includes(WRITTEN.id)), 'a written try-it is not written again');
  } finally { await lessons.close(); }
});
