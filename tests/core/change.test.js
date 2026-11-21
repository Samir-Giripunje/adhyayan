import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, cpSync, symlinkSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CODE, fakeEnv } from './desk-fixture.js';
import { planModel } from '../../app/core/model.js';
import { foldEvidence, evidenceState, emptyEvidence } from '../../app/core/evidence.js';
import { makeWalker } from '../../app/core/walk.js';
import { withDepth } from '../../app/core/diffs.js';
import { lint, blocking } from '../../app/core/lint.js';
import { jargonHits } from '../../app/core/jargon.js';
import { digest, planChange, applyChange, previewOf, weeksLine, attachPapers } from '../../app/core/change.js';
import { sdSections } from './section-fixtures.js';
import { statusOf } from '../../app/kinds/index.js';
import { coursePath } from '../../app/core/next.js';
import { createChanges, linksIn } from '../../bridge/change.mjs';
import { CONTENT } from '../content.mjs';

const run = promisify(execFile);
const SD = 'system-design';
const TODAY = '2026-11-18';
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const ADHY = join(CODE, 'tools', 'adhy.mjs');

function sdRoot() {
  const root = mkdtempSync(join(tmpdir(), 'adhy-change-'));
  symlinkSync(join(CODE, 'framework'), join(root, 'framework'));
  cpSync(join(CONTENT, 'courses', SD), join(root, 'courses', SD), { recursive: true });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD] }));
  const course = rj(join(CONTENT, 'courses', SD, 'course.json'));
  for (const t of Object.keys(course.placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  return root;
}

function picks(root) {
  const course = rj(join(root, 'courses', SD, 'course.json'));
  const route = course.committed_route.topics;
  const order = Object.entries(course.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
  const unitN = (u) => order.filter((id) => course.placements[id].unit === u).length;
  const off = order.find((id) => !route.includes(id));
  const anchor = route.find((id, i) => i > 20 && unitN(course.placements[id].unit) < 8);
  const unitOf = (id) => course.placements[id].unit;
  const dir = join(root, 'courses', SD);
  const stub = Object.fromEntries(rj(join(dir, 'course-pass.json')).stages.flatMap((s) => rj(join(dir, 'architect', `${s.id}.json`)).topics.map((t) => [t.id, t])));
  const safe = (a, b) => !stub[b].uses.some((u) => stub[a].introduces.includes(u)) && !stub[b].requires.some((r) => r.topic === a);
  const sameUnit = (id, i) => i > 8 && unitOf(route[i + 1]) === unitOf(id) && unitOf(route[i + 2]) === unitOf(id);
  const moving = route.find((id, i) => sameUnit(id, i) && safe(id, route[i + 1]));
  const behind = route[route.indexOf(moving) + 1];
  const unsafe = route.find((id, i) => sameUnit(id, i) && !safe(id, route[i + 1]));
  return { course, route, off, anchor, skip: route[30], moving, behind, unsafe, unsafeBehind: route[route.indexOf(unsafe) + 1] };
}

const op = (o) => ({ topic: null, after: null, title: null, date: null, size: null, kind: null, format: null, kcs: [], introduces: [], uses: [], ideas: [], activity: null, anchor: null, scope: [], instruction: null, why: 'You asked for it.', ...o });

function script(root, p) {
  const file = join(root, 'plan-script.json');
  writeFileSync(file, JSON.stringify({ extract: { bySource: { 'notes.txt': { title: 'My notes', publisher: null, year: null, kind: 'set', questions: [] } } }, plan: { reply: 'I will skip one lesson, bring one back, add one, move one and set your exam date.', cannot: [], ops: [
    op({ op: 'skip', topic: p.skip, why: 'You already know this.' }),
    op({ op: 'restore', topic: p.off, why: 'You want more depth here.' }),
    op({ op: 'add', after: p.anchor, title: 'Cache stampedes and how to stop them', size: 'standard', kcs: ['A cache stampede is many requests missing the cache at once and all hitting the database.', 'Request coalescing lets one request refill a key while the others wait for it.'], introduces: ['cache stampede', 'request coalescing'], uses: ['cache-aside', 'a term nobody taught'], ideas: ['one', 'two', 'three', 'four', 'five', 'six'], why: 'You asked to go deeper on caching.' }),
    op({ op: 'move', topic: p.moving, after: p.behind, why: 'You want this one a little later.' }),
    op({ op: 'deadline', date: '2026-12-20', why: 'Your interview is on 20 Dec.' }),
    op({ op: 'skip', topic: 'sd-not-a-topic', why: 'x' }),
    ...(p.unsafe ? [op({ op: 'move', topic: p.unsafe, after: p.unsafeBehind, why: 'Later, please.' })] : []),
  ] } }));
  return file;
}

const adhy = (root, args, extra = {}) => run(process.execPath, [ADHY, ...args], { env: fakeEnv(root, { ADHY_TODAY: TODAY, ...extra }), cwd: root });

function bundleOf(root) {
  const dir = join(root, 'courses', SD);
  const course = rj(join(dir, 'course.json'));
  const coursePass = rj(join(dir, 'course-pass.json'));
  const architect = coursePass.stages.map((s) => rj(join(dir, 'architect', `${s.id}.json`)));
  const units = Object.fromEntries(course.stages.flatMap((s) => s.units).filter((u) => existsSync(join(dir, 'units', `${u}.json`))).map((u) => [u, rj(join(dir, 'units', `${u}.json`))]));
  const topics = Object.fromEntries(Object.keys(course.placements).map((t) => [t, rj(join(root, 'atlas', 'topics', t, 'topic.json'))]));
  return { course, coursePass, architect, units, topics };
}

test('change plan: a request becomes plan-change ops; the preview is plain words; nothing is written until Apply', async () => {
  const root = sdRoot();
  const p = picks(root);
  const before = readFileSync(join(root, 'courses', SD, 'course.json'), 'utf8');
  const req = join(root, 'req.json');
  writeFileSync(req, JSON.stringify({ text: 'skip one, more caching, exam 20 Dec', files: [], links: [] }));
  const { stdout } = await adhy(root, ['change', 'propose', '--course', SD, '--request', req, '--effort', 'medium'], { FAKE_ARCHITECT: script(root, p) });
  assert.match(stdout, /^change: 1$/m);
  assert.match(stdout, /tokens: in \d+ \+ cache read \d+ \+ cache write \d+, out \d+/);
  const rec = rj(join(root, 'courses', SD, 'changes', '1.json'));
  assert.equal(rec.status, 'proposed');
  assert.deepEqual(rec.diff.changes.map((c) => c.op).sort(), ['add', 'deadline', 'move', 'remove', 'retier']);
  assert.equal(rec.diff.origin, 'learner');
  assert.equal(readFileSync(join(root, 'courses', SD, 'course.json'), 'utf8'), before, 'course untouched by a preview');
  assert.ok(!existsSync(join(root, 'atlas', 'topics', rec.topics[0].id)), 'no lesson file before Apply');
  const text = [rec.reply, ...rec.preview.lines.map((l) => l.text), rec.preview.time, rec.preview.kept, ...rec.cannot].join('\n');
  assert.deepEqual(jargonHits(text), [], text);
  assert.ok(rec.preview.lines.some((l) => l.kind === 'add' && /Adds 1 lesson after/.test(l.text)));
  assert.ok(rec.preview.lines.some((l) => l.kind === 'remove' && /^Skips 1 lesson/.test(l.text)));
  assert.ok(rec.preview.lines.some((l) => /20 Dec 2026/.test(l.text)));
  assert.equal(rec.preview.kept, 'Your progress is kept.');
  assert.ok(rec.cannot.some((x) => /could not find/.test(x)), 'an unknown lesson is reported, not applied');
  assert.ok(p.unsafe && rec.cannot.some((x) => /is left as it is: it would use a term before a lesson teaches it\./.test(x)), 'a move that would teach a term after its first use is left out and reported');
  assert.ok(!rec.diff.changes.some((c) => c.topic === p.unsafe));
  assert.equal(rec.topics[0].uses.length, 2, 'the record keeps what was asked; Apply drops untaught terms');
});

test('change apply: progress is kept, the course re-compiles with no new lint failures, and new lessons are queued for writing', async () => {
  const root = sdRoot();
  const p = picks(root);
  const b0 = bundleOf(root);
  const lint0 = lint({ course: b0.course, architect: b0.architect }, { phases: ['S'] });
  const m0 = planModel({ course: b0.course, units: b0.units, topics: b0.topics });
  const w = makeWalker({ model: m0, items: Object.fromEntries(Object.keys(b0.course.placements).map((t) => [t, existsSync(join(root, 'atlas', 'topics', t, 'items.json')) ? rj(join(root, 'atlas', 'topics', t, 'items.json')) : []])), dev: 'change' });
  for (let d = 20600; d < 20614; d++) w.studyDay(d);
  const E0 = foldEvidence(w.log, m0.info);
  const studied = m0.order.filter((id) => evidenceState(E0, id, m0.info[id]) !== 'new');
  assert.ok(studied.length >= 3, 'the learner has real progress to keep');

  const req = join(root, 'req.json');
  writeFileSync(req, JSON.stringify({ text: 'x', files: [], links: [] }));
  await adhy(root, ['change', 'propose', '--course', SD, '--request', req], { FAKE_ARCHITECT: script(root, p) });
  const { stdout } = await adhy(root, ['change', 'apply', '--course', SD, '--id', '1']);
  const added = rj(join(root, 'courses', SD, 'changes', '1.json')).topics[0].id;
  assert.match(stdout, new RegExp(`^writing: ${added}$`, 'm'));

  const b1 = bundleOf(root);
  const rec = rj(join(root, 'courses', SD, 'changes', '1.json'));
  assert.equal(rec.status, 'accepted');
  assert.equal(b1.course.version, b0.course.version + 1);
  const route = b1.course.committed_route.topics;
  assert.ok(!route.includes(p.skip) && b1.course.placements[p.skip].status === 'skipped');
  assert.ok(route.includes(p.off) && route.includes(added));
  assert.equal(route[route.indexOf(p.anchor) + 1], added, 'the new lesson sits right after the one it extends');
  assert.ok(route.indexOf(p.moving) > route.indexOf(p.behind), 'moved later');
  assert.equal(b1.course.budget.deadline, '2026-12-20');
  assert.ok(b1.course.committed_route.from.diffs.includes('learner-1'));
  assert.equal(b1.topics[added].status, 'stub');
  assert.deepEqual(b1.topics[added].uses, ['cache-aside'], 'terms no earlier lesson taught are dropped');
  for (const u of Object.values(b1.units)) assert.ok(u.topics.length <= 8);
  const lint1 = lint({ course: b1.course, architect: b1.architect }, { phases: ['S'] });
  const keys = (r) => new Set(blocking(r).flatMap((x) => x.failures.map((f) => `${x.id}|${f.target}`)));
  assert.deepEqual([...keys(lint1)].filter((k) => !keys(lint0).has(k)), [], 'no new blocking lint failure');
  const { stdout: v } = await adhy(root, ['validate', '--course', SD, '--phase', 'S']);
  assert.doesNotMatch(v, /✗ (course|architect|unit|topic)/);

  const m1 = planModel({ course: b1.course, units: b1.units, topics: b1.topics });
  const E1 = foldEvidence(w.log, m1.info);
  for (const id of m0.order) assert.equal(evidenceState(E1, id, m1.info[id]), evidenceState(E0, id, m0.info[id]), `evidence for ${id} is unchanged`);
  assert.equal(E1.xp, E0.xp, 'XP unchanged');
  assert.deepEqual(Object.keys(E1.kcs).sort(), Object.keys(E0.kcs).sort(), 'review cards unchanged');
  assert.ok(!withDepth(b1.course, 'deep').committed_route.topics.includes(p.skip), 'a skipped lesson stays skipped when the learner changes depth');
  await assert.rejects(adhy(root, ['change', 'apply', '--course', SD, '--id', '1']), /is accepted, not waiting/);
});

test('change cancel: a cancelled preview changes nothing; a stale preview is refused after the course moved on', async () => {
  const root = sdRoot();
  const p = picks(root);
  const req = join(root, 'req.json');
  writeFileSync(req, JSON.stringify({ text: 'x', files: [], links: [] }));
  const before = readFileSync(join(root, 'courses', SD, 'course.json'), 'utf8');
  await adhy(root, ['change', 'propose', '--course', SD, '--request', req], { FAKE_ARCHITECT: script(root, p) });
  await adhy(root, ['change', 'cancel', '--course', SD, '--id', '1']);
  assert.equal(rj(join(root, 'courses', SD, 'changes', '1.json')).status, 'rejected');
  assert.equal(readFileSync(join(root, 'courses', SD, 'course.json'), 'utf8'), before);
  await assert.rejects(adhy(root, ['change', 'apply', '--course', SD, '--id', '1']), /is rejected/);
  await adhy(root, ['change', 'propose', '--course', SD, '--request', req], { FAKE_ARCHITECT: script(root, p) });
  await adhy(root, ['change', 'propose', '--course', SD, '--request', req], { FAKE_ARCHITECT: script(root, p) });
  await adhy(root, ['change', 'apply', '--course', SD, '--id', '3']);
  await assert.rejects(adhy(root, ['change', 'apply', '--course', SD, '--id', '2']), /course changed after you asked/);
});

test('change ops are checked against the course: full parts, unknown lessons and bad dates are reported in plain words', () => {
  const root = sdRoot();
  const b = bundleOf(root);
  const order = Object.entries(b.course.placements).sort((a, c) => a[1].order - c[1].order).map(([id]) => id);
  const full = Object.entries(b.course.placements).find(([, x]) => order.filter((id) => b.course.placements[id].unit === x.unit).length >= 8)?.[0];
  const out = { reply: '', cannot: [], ops: [op({ op: 'deadline', date: '2020-01-01' }), op({ op: 'move', topic: 'nope', after: order[3] }), ...(full ? [op({ op: 'add', after: full, title: 'One more', size: 'micro', kcs: ['x'] })] : [])] };
  const r = planChange(b, out, { today: TODAY, prefix: 'sd' });
  assert.equal(r.changes.length, 0);
  assert.equal(r.cannot.length, out.ops.length);
  for (const line of r.cannot) assert.deepEqual(jargonHits(line), []);
  assert.equal(weeksLine(0.3), 'About the same time to finish.');
  assert.equal(weeksLine(-2.4), 'About 2 weeks less to finish.');
  assert.ok(JSON.stringify(digest(b, { today: TODAY })).length < 40000, 'the course outline sent to the model stays compact');
  const preview = previewOf(b, { diff: { changes: [] }, topics: [] }, { weeksBefore: 1, weeksAfter: 1, titleOf: (x) => x });
  assert.equal(preview.headline, 'Nothing to change');
  assert.deepEqual(linksIn('see https://a.example/x.pdf, and https://b.example/q?a=1.'), ['https://a.example/x.pdf', 'https://b.example/q?a=1']);
  assert.ok(applyChange);
});

async function until(f, ms = 20000) {
  const t0 = Date.now();
  for (;;) { const v = f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 50)); }
}

test('change bridge: one change at a time, preview then Apply, Cancel drops it, and the course reads as being built while it updates', async () => {
  const root = sdRoot();
  const p = picks(root);
  const env = fakeEnv(root, { ADHY_TODAY: TODAY, FAKE_ARCHITECT: script(root, p) });
  const lines = [];
  const changes = createChanges({ root, cli: [process.execPath, ADHY], env, log: (l) => lines.push(l) });
  try {
    assert.equal(changes.start({ course: 'nope', text: 'x' }).error, 404);
    assert.equal(changes.start({ course: SD, text: '  ' }).error, 400);
    const s = changes.start({ course: SD, text: 'skip one', files: [{ name: 'notes.txt', type: 'text/plain', data: Buffer.from('my notes').toString('base64') }], provider: 'claude', effort: 'high' });
    assert.equal(s.body.state, 'thinking');
    assert.deepEqual(s.body.links, []);
    assert.equal(readFileSync(s.body.files[0].path, 'utf8'), 'my notes', 'the learner’s own file is stored in full, outside the course');
    assert.equal(changes.start({ course: SD, text: 'again' }).error, 409, 'one change at a time');
    const ready = await until(() => ['ready', 'failed'].includes(changes.status(SD)?.state) && changes.status(SD));
    assert.equal(ready.state, 'ready', JSON.stringify(ready));
    assert.ok(ready.preview.lines.length >= 4);
    assert.ok(ready.cannot.some((x) => /“notes\.txt”: no new questions/.test(x)), 'a file with no questions in it is reported');
    assert.ok(ready.tokens.plan.output > 0, 'tokens are tracked');
    assert.equal(changes.status('other'), null);
    changes.cancel({ course: SD });
    await until(() => changes.status(SD).state === 'cancelled');
    await until(() => rj(join(root, 'courses', SD, 'changes', '1.json')).status === 'rejected');

    changes.start({ course: SD, text: 'skip one', provider: 'claude' });
    await until(() => changes.status(SD).state === 'ready');
    const states = new Set();
    changes.apply({ course: SD });
    await until(() => { states.add(changes.status(SD).state); return ['done', 'failed'].includes(changes.status(SD).state); }, 60000);
    assert.equal(changes.status(SD).state, 'done', JSON.stringify(changes.status(SD)));
    assert.ok(states.has('writing') || states.has('applying'), [...states].join(','));
    assert.equal(rj(join(root, 'courses', SD, 'changes', '2.json')).status, 'accepted');
    assert.ok(changes.status(SD).scope?.length === 1, 'the new lesson is queued for writing');
    assert.ok(lines.some((l) => /change 2 applied, writing 1/.test(l)));
  } finally { await changes.close(); }
});

function withActivities(root) {
  const S = sdSections();
  const dir = join(root, 'courses', SD, 'sections');
  mkdirSync(dir, { recursive: true });
  for (const s of [S.bank, S.mocks, S.cases]) writeFileSync(join(dir, `${s.id}.json`), JSON.stringify(s));
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD], sections: { [SD]: [S.bank.id, S.mocks.id, S.cases.id] } }));
  return S;
}

function activityScript(root, b, extra = []) {
  const route = b.course.committed_route.topics;
  const x = route[1], r0 = route[0];
  const unit = b.course.placements[route[3]].unit;
  const stage = b.course.stages[1];
  const stub = Object.keys(b.course.placements).find((t) => b.topics[t].status === 'stub');
  const file = join(root, 'activity-script.json');
  writeFileSync(file, JSON.stringify({
    plan: { reply: 'I’ll add a build task and a unit check, drop the case studies, move the mocks and give that lesson more examples.', cannot: [], ops: [
      op({ op: 'add_activity', kind: 'build-task', anchor: `topic:${x}`, title: 'Build a tiny name lookup', why: 'You want to try it yourself right after.' }),
      op({ op: 'add_activity', kind: 'mock-exam', anchor: `unit:${unit}`, scope: [unit, 'not-a-thing'], title: 'Unit check', why: 'A test on just this unit.' }),
      op({ op: 'remove_activity', activity: `${SD}-cases`, why: 'You don’t want case studies.' }),
      op({ op: 'move_activity', activity: `${SD}-mock-interviews`, anchor: `stage:${stage.id}`, why: 'Mocks earlier.' }),
      op({ op: 'revise_lesson', topic: r0, instruction: 'Add two more worked examples.', why: 'You asked for more examples.' }),
      op({ op: 'add_activity', kind: 'build-task', anchor: 'topic:sd-nope', title: 'Lost', why: 'x' }),
      op({ op: 'remove_activity', activity: 'sd-nothing', why: 'x' }),
      op({ op: 'revise_lesson', topic: stub, instruction: 'simpler', why: 'x' }),
      ...extra,
    ] },
    build: { task: { brief_md: 'Write a tiny function that turns a name into an address from a table, and caches what it found.', steps: ['Make a table of three names', 'Look one up', 'Look it up again'], done_when: ['The second lookup does not read the table', 'An unknown name says so'], topics: [x, 'sd-not-real'], minutes: 25 } },
  }));
  return { file, x, r0, unit, stage, stub };
}

test('activity ops: add (a build task between two lessons, a mock scoped to one unit), remove, move and revise a lesson: plan → dry-run → preview → apply', async () => {
  const root = sdRoot();
  const S = withActivities(root);
  const b0 = bundleOf(root);
  const sc = activityScript(root, b0);
  const env = { FAKE_ARCHITECT: sc.file };
  const req = join(root, 'req.json');
  writeFileSync(req, JSON.stringify({ text: 'after the second lesson add a build task; a test on that unit; no case studies; mocks earlier; more examples in lesson one', files: [], links: [] }));
  const before = readFileSync(join(root, 'courses', SD, 'course.json'), 'utf8');
  await adhy(root, ['change', 'propose', '--course', SD, '--request', req], env);
  const rec = rj(join(root, 'courses', SD, 'changes', '1.json'));
  assert.equal(rec.status, 'proposed');
  assert.deepEqual(rec.diff.changes.map((c) => c.op), ['add_section', 'add_section', 'remove_section', 'move_section', 'revise'], 'activity ops survive the dry run');
  const t = (id) => b0.topics[id].title;
  const unitTitle = b0.units[sc.unit].title;
  assert.deepEqual(rec.preview.lines.map((l) => [l.kind, l.text]), [
    ['section', `Adds a build task after “${t(sc.x)}”: “Build a tiny name lookup”, written for this course.`],
    ['section', `Adds a section after the unit “${unitTitle}”: “Unit check”: 2 timed papers of up to 10 questions, mixed from “${unitTitle}”.`],
    ['remove', 'Removes “Case studies” from your path.'],
    ['move', `Moves “Mock interviews” to just after “${sc.stage.title}”.`],
    ['revise', `Rewrites the lesson “${t(sc.r0)}”: Add two more worked examples.`],
  ]);
  assert.ok(rec.cannot.includes('I could not find where to put “Lost”.'));
  assert.ok(rec.cannot.includes('Something I could not find to remove (sd-nothing).'));
  assert.ok(rec.cannot.includes(`“${t(sc.stub)}” is not written yet, so there is nothing in it to change.`));
  const text = [rec.reply, ...rec.preview.lines.map((l) => l.text), rec.preview.time, rec.preview.kept, ...rec.cannot].join('\n');
  assert.deepEqual(jargonHits(text), [], text);
  assert.equal(rec.preview.time, 'About the same time to finish.');
  assert.equal(readFileSync(join(root, 'courses', SD, 'course.json'), 'utf8'), before, 'a preview writes nothing');
  assert.ok(!existsSync(join(root, 'desk', 'jobs')), 'no lesson job before Apply');
  assert.ok(existsSync(join(root, 'courses', SD, 'sections', `${SD}-cases.json`)));

  const { stdout } = await adhy(root, ['change', 'apply', '--course', SD, '--id', '1'], env);
  const build = `${SD}-build`, check = `${SD}-mock-interviews-2`;
  assert.match(stdout, new RegExp(`^writing: ${sc.r0}$`, 'm'), 'the revised lesson is queued for writing');
  assert.match(stdout, new RegExp(`^sections: ${build}$`, 'm'));
  const dir = join(root, 'courses', SD, 'sections');
  const bt = rj(join(dir, `${build}.json`));
  assert.deepEqual([bt.kind, bt.after, bt.status, bt.change], ['build-task', `topic:${sc.x}`, 'writing', 1]);
  const mk = rj(join(dir, `${check}.json`));
  assert.deepEqual([mk.after, mk.scope, mk.mock.from], [`unit:${sc.unit}`, { units: [sc.unit] }, [`bank:${S.bank.id}`, 'course']]);
  assert.equal(rj(join(dir, `${S.mocks.id}.json`)).after, `stage:${sc.stage.id}`);
  assert.ok(!existsSync(join(dir, `${S.cases.id}.json`)) && existsSync(join(dir, 'removed', `${S.cases.id}@1.json`)), 'a removed activity is archived, not deleted');
  assert.deepEqual(rj(join(root, 'courses', 'index.json')).sections[SD], [S.bank.id, S.mocks.id, build, check]);
  const jobs = readdirSync(join(root, 'desk', 'jobs')).map((j) => rj(join(root, 'desk', 'jobs', j, 'spec.json')));
  assert.deepEqual(jobs.map((j) => [j.kind, j.topic]), [['lesson', sc.r0]]);
  const inputs = rj(join(root, jobs[0].inputs.inputs.path));
  assert.deepEqual(inputs.revise.notes, ['The learner asked for this change: Add two more worked examples.']);
  assert.ok(inputs.revise.lesson.answer || inputs.revise.lesson.parts, 'the current lesson goes to the author’s revise mode');
  const b1 = bundleOf(root);
  assert.deepEqual(b1.course.committed_route.topics, b0.course.committed_route.topics, 'no lesson moved, so progress maps one to one');
  assert.equal(b1.course.version, b0.course.version + 1);
  const rec1 = rj(join(root, 'courses', SD, 'changes', '1.json'));
  assert.deepEqual(rec1.applied.writing, [build, sc.r0]);
  const { stdout: val } = await adhy(root, ['validate', '--course', SD, '--phase', 'S']);
  assert.doesNotMatch(val, /✗ (course|section|change)/);

  await adhy(root, ['section', 'write', '--course', SD, '--section', build], env);
  const written = rj(join(dir, `${build}.json`));
  assert.equal(written.status, 'ready');
  assert.deepEqual(written.task.topics, [sc.x], 'lessons that do not exist are dropped');
  assert.equal(written.task.minutes, 25);
  const b2 = bundleOf(root);
  const m2 = planModel({ course: b2.course, units: b2.units, topics: b2.topics });
  const sections = rj(join(root, 'courses', 'index.json')).sections[SD].map((id) => rj(join(dir, `${id}.json`)));
  const acts = (events) => sections.map((s) => ({ id: s.id, kind: s.kind, title: s.title, after: s.after, ...statusOf(s, { events, course: SD, pool: () => ({ banks: {}, courseItems: [] }) }) }));
  const nodesOf = (p) => p.levels.flatMap((l) => l.units).find((u) => u.id === b2.course.placements[sc.x].unit).nodes;
  const ids = nodesOf(coursePath(m2, emptyEvidence(), null, acts([]))).map((n) => n.id);
  assert.equal(ids[ids.indexOf(sc.x) + 1], build, 'the build task sits between the two lessons on the path');
  assert.equal(nodesOf(coursePath(m2, emptyEvidence(), null, acts([]))).find((n) => n.id === build).state, 'todo');
  const ticks = written.task.done_when.map((_, i) => ({ type: 'activity.mark', course: SD, activity: build, kind: 'build-task', part: 'task', check: i, on: true }));
  assert.equal(nodesOf(coursePath(m2, emptyEvidence(), null, acts(ticks))).find((n) => n.id === build).state, 'done', 'ticking every check marks it done on the path');

  const { stdout: ran } = await adhy(root, ['job', 'run', jobs[0].id], env);
  assert.match(ran, new RegExp(`✓ ${jobs[0].id}: ${sc.r0}: drafted`), ran);
  const revised = rj(join(root, 'atlas', 'topics', sc.r0, 'topic.json'));
  assert.equal(revised.status, 'drafted', 'the revision went through the lesson gates and now waits for its checks again');
  assert.match(revised.recap.pitfall, /revision 1/);
});

test('activity ops: Cancel leaves sections, jobs and the course untouched; a second build task of the same kind is allowed, an exact twin is not', async () => {
  const root = sdRoot();
  withActivities(root);
  const b0 = bundleOf(root);
  const route = b0.course.committed_route.topics;
  const sc = activityScript(root, b0, [
    op({ op: 'add_activity', kind: 'build-task', anchor: `topic:${route[4]}`, title: 'Another build', why: 'More practice.' }),
    op({ op: 'add_activity', kind: 'build-task', anchor: `topic:${route[1]}`, title: 'Build a tiny name lookup', why: 'Twice.' }),
  ]);
  const snapshot = () => JSON.stringify([readdirSync(join(root, 'courses', SD, 'sections')).sort(), readFileSync(join(root, 'courses', 'index.json'), 'utf8'), readFileSync(join(root, 'courses', SD, 'course.json'), 'utf8')]);
  const before = snapshot();
  const req = join(root, 'req.json');
  writeFileSync(req, JSON.stringify({ text: 'x', files: [], links: [] }));
  await adhy(root, ['change', 'propose', '--course', SD, '--request', req], { FAKE_ARCHITECT: sc.file });
  const rec = rj(join(root, 'courses', SD, 'changes', '1.json'));
  const builds = rec.diff.changes.filter((c) => c.op === 'add_section' && c.to.kind === 'build-task');
  assert.deepEqual(builds.map((c) => [c.section, c.to.after]), [[`${SD}-build`, `topic:${route[1]}`], [`${SD}-build-2`, `topic:${route[4]}`]]);
  assert.ok(rec.cannot.includes('You already have “Build a tiny name lookup” there.'));
  await adhy(root, ['change', 'cancel', '--course', SD, '--id', '1']);
  assert.equal(rj(join(root, 'courses', SD, 'changes', '1.json')).status, 'rejected');
  assert.equal(snapshot(), before);
  assert.ok(!existsSync(join(root, 'desk', 'jobs')), 'no revision queued');
  await assert.rejects(adhy(root, ['change', 'apply', '--course', SD, '--id', '1']), /is rejected/);
});

test('activity ops in the plan: unknown kinds and places are reported in plain words; a moved bank still takes attached papers', () => {
  const root = sdRoot();
  const S = withActivities(root);
  const b = { ...bundleOf(root), sections: [S.bank, S.mocks, S.cases] };
  const route = b.course.committed_route.topics;
  const out = { reply: '', cannot: [], ops: [
    op({ op: 'add_activity', kind: null, title: 'A quiz' }),
    op({ op: 'move_activity', activity: S.cases.id, anchor: 'end' }),
    op({ op: 'move_activity', activity: S.bank.id, anchor: `topic:${route[2]}` }),
    op({ op: 'revise_lesson', topic: route[0], instruction: '   ' }),
    op({ op: 'revise_lesson', topic: route[0], instruction: 'Simpler, please!' }),
    op({ op: 'revise_lesson', topic: route[0], instruction: 'twice' }),
  ] };
  const r = planChange(b, out, { today: TODAY, prefix: 'sd' });
  assert.deepEqual(r.changes.map((c) => c.op), ['move_section', 'revise'], 'moving to where it already is changes nothing; one revision per lesson');
  assert.equal(r.changes[1].to.instruction, 'Simpler, please');
  assert.ok(r.cannot.includes('Something I could not add (“A quiz”).'));
  assert.ok(r.cannot.some((x) => /I could not tell how to change/.test(x)));
  for (const line of r.cannot) assert.deepEqual(jargonHits(line), []);
  const papers = { sets: [{ ...S.bank.sets[0], id: 'new-set', questions: ['new-set-q1'] }], questions: [{ ...S.bank.questions[0], id: 'new-set-q1', set: 'new-set' }] };
  const withPapers = attachPapers(r, b, papers, { today: TODAY });
  const bank = withPapers.sections.filter((s) => s.id === S.bank.id);
  assert.equal(bank.length, 1, 'one copy of the bank');
  assert.deepEqual([bank[0].after, bank[0].sets.length], [`topic:${route[2]}`, 3], 'moved and filled in one change');
  const d = digest(b, { today: TODAY });
  assert.deepEqual(d.activities.map((a) => [a.id, a.anchor]), [[S.bank.id, 'end'], [S.mocks.id, 'end'], [S.cases.id, 'end']]);
  assert.deepEqual(d.kinds.map((k) => k.kind), ['question-bank', 'mock-exam', 'case-study', 'projects', 'build-task', 'try-it']);
});
