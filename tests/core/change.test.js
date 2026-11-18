import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, cpSync, symlinkSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CODE, fakeEnv } from './desk-fixture.js';
import { planModel } from '../../app/core/model.js';
import { foldEvidence, evidenceState } from '../../app/core/evidence.js';
import { makeWalker } from '../../app/core/walk.js';
import { withDepth } from '../../app/core/diffs.js';
import { lint, blocking } from '../../app/core/lint.js';
import { jargonHits } from '../../app/core/jargon.js';
import { digest, planChange, applyChange, previewOf, weeksLine } from '../../app/core/change.js';
import { createChanges, linksIn } from '../../bridge/change.mjs';

const run = promisify(execFile);
const SD = 'system-design';
const TODAY = '2026-11-18';
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const ADHY = join(CODE, 'tools', 'adhy.mjs');

function sdRoot() {
  const root = mkdtempSync(join(tmpdir(), 'adhy-change-'));
  symlinkSync(join(CODE, 'framework'), join(root, 'framework'));
  cpSync(join(CODE, 'courses', SD), join(root, 'courses', SD), { recursive: true });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD] }));
  const course = rj(join(CODE, 'courses', SD, 'course.json'));
  for (const t of Object.keys(course.placements)) cpSync(join(CODE, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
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

const op = (o) => ({ topic: null, after: null, title: null, date: null, size: null, kind: null, kcs: [], introduces: [], uses: [], ideas: [], why: 'You asked for it.', ...o });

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
