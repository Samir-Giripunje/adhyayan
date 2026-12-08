// tools/lesson-apply.mjs: a lesson written outside the queue goes through every deterministic gate a lesson job runs,
// and only then is written (drafted, version bumped on a rewrite, provenance noting the manual rewrite). Runs against
// copies of the fixture content in temp folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { CONTENT, REPO, flowLesson } from '../content.mjs';
import { tmp, childTmpEnv } from '../tmp.js';

const SD = 'system-design';
const T = 'sd-cache-basics';
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const exemplar = rj(join(REPO, 'framework', 'lesson-exemplar.json'));

// A content folder with the system-design course and its topics; `stub: true` turns sd-cache-basics back into a stub.
function content({ stub = false } = {}) {
  const root = tmp('adhy-lesson-apply-');
  const course = rj(join(CONTENT, 'courses', SD, 'course.json'));
  cpSync(join(CONTENT, 'courses', SD), join(root, 'courses', SD), { recursive: true });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD] }));
  for (const t of Object.keys(course.placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  // sd-cache-basics is the frozen flow lesson (tests/fixtures/lessons), whatever the content copy holds
  writeFileSync(join(root, 'atlas', 'topics', T, 'topic.json'), JSON.stringify(flowLesson()));
  if (stub) {
    const cur = rj(join(root, 'atlas', 'topics', T, 'topic.json'));
    const keep = ['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'];
    writeFileSync(join(root, 'atlas', 'topics', T, 'topic.json'), JSON.stringify({ ...Object.fromEntries(keep.filter((k) => cur[k] !== undefined).map((k) => [k, cur[k]])), status: 'stub' }));
  }
  return root;
}
// The author's output: the exemplar, its glossary spelled as the stub's `introduces`.
function output(root, edit = () => {}) {
  const out = structuredClone(exemplar);
  out.topic.glossary = out.topic.glossary.map((g) => (g.term === 'hit ratio' ? { ...g, term: 'cache hit ratio' } : g));
  edit(out.topic);
  const p = join(root, 'out.json');
  writeFileSync(p, JSON.stringify(out));
  return p;
}
const apply = (args) => spawnSync(process.execPath, [join(REPO, 'tools', 'lesson-apply.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, ...childTmpEnv(), ADHY_ROOT: '' } });
const snapshot = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true }).filter((f) => statSync(join(dir, f)).isFile()).map((f) => [f, readFileSync(join(dir, f), 'utf8')]));

test('lesson-apply writes a new flow lesson over a stub: drafted, version kept, provenance noting the manual rewrite, nothing else touched', () => {
  const root = content({ stub: true });
  const from = output(root);
  const before = snapshot(root);
  const r = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', from]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /new lesson from the stub · course system-design/);
  assert.match(r.stdout, /✓ every gate passes; wrote .*topic\.json \(drafted, version 1, 4 steps, 13 blocks\)/);
  const t = rj(join(root, 'atlas', 'topics', T, 'topic.json'));
  assert.equal(t.status, 'drafted');
  assert.equal(t.version, 1);
  assert.equal(t.flow.length, 4);
  assert.equal(t.provenance.origin, 'static');
  assert.match(t.provenance.note, /^manual rewrite applied with tools\/lesson-apply\.mjs from out\.json on \d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(t.exit_ticket, []);
  const after = snapshot(root);
  const changed = Object.keys(after).filter((f) => after[f] !== before[f]);
  assert.deepEqual(changed, [join('atlas', 'topics', T, 'topic.json')], 'only topic.json is written');
});

test('lesson-apply on a written lesson: the rewrite must change it, bumps the version, keeps the exit ticket; --dry never writes', () => {
  const root = content();
  const file = join(root, 'atlas', 'topics', T, 'topic.json');
  const cur = rj(file);
  const same = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', output(root, (t) => { t.glossary = rj(file).glossary; })]);
  assert.equal(same.status, 1);
  assert.match(same.stdout, /✗ G4 revision: the lesson came back unchanged; apply every note/);
  const from = output(root, (t) => { t.flow[0].title = 'A first read misses; a second read hits'; });
  const dry = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', from, '--dry']);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  assert.match(dry.stdout, /rewrite of version 1 \(drafted\)/);
  assert.match(dry.stdout, /✓ every gate passes \(4 steps, 13 blocks\); --dry: nothing written/);
  assert.deepEqual(rj(file), cur, '--dry wrote nothing');
  const r = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', from]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const t = rj(file);
  assert.equal(t.version, cur.version + 1);
  assert.equal(t.status, 'drafted');
  assert.deepEqual(t.exit_ticket, cur.exit_ticket);
  assert.equal(t.flow[0].title, 'A first read misses; a second read hits');
  assert.equal(t.parts[0].beats[0].blocks[3].block.title, 'A first read misses; a second read hits');
});

test('lesson-apply prints every failing gate row with its message and exits 1 without writing', () => {
  const root = content();
  const file = join(root, 'atlas', 'topics', T, 'topic.json');
  const cur = readFileSync(file, 'utf8');
  const from = output(root, (t) => {
    t.flow[0].title = 'The first read of a key misses and the second one hits';
    t.flow[1].md = Array.from({ length: 50 }, () => 'word').join(' ');
    t.flow[3].turn.id = 'tn-spot-misses';
    t.recap.points = ['Only one.'];
  });
  const r = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', from]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /✗ G1 flow: step 1 \(example “The first read of a key misses and the …”\): title is 12 words \(at most 8\): state the point in fewer words · step 2 \(try “Spot the misses”\): lead-in md is 50 words \(at most 40 for a try step\)/);
  assert.match(r.stdout, /✗ G1 turn: turn id tn-spot-misses is used twice/);
  assert.match(r.stdout, /✗ G1 recap: recap has 1 point \(need 2–3/);
  assert.match(r.stdout, /3 gate failure\(s\); nothing written\./);
  assert.equal(readFileSync(file, 'utf8'), cur);
  const v2 = join(root, 'v2.json');
  writeFileSync(v2, JSON.stringify({ topic: { answer: 'A cache hit is a read the cache answers.', example: 'x', how: { md: 'y' } } }));
  const old = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', v2]);
  assert.equal(old.status, 1);
  assert.match(old.stdout, /✗ G1 format: return a flow lesson .* this came back as an answer-first lesson/);
  const schema = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', output(root, (t) => { t.hook.guess.spec.options = [{ id: 'a', md: 'x' }]; t.hook.guess.form = 'pick'; })]);
  assert.equal(schema.status, 1);
  assert.match(schema.stdout, /✗ G0 schema \/hook\/guess/);
});

test('lesson-apply refuses bad arguments with exit 2', () => {
  const root = content();
  assert.equal(apply([]).status, 2);
  assert.match(apply([]).stderr, /usage: node tools\/lesson-apply\.mjs --atlas/);
  assert.match(apply(['--atlas', join(root, 'atlas'), '--topic', 'no-such-topic', '--from', output(root)]).stderr, /no topic no-such-topic/);
  assert.match(apply(['--atlas', root, '--topic', T, '--from', output(root)]).stderr, /has no topics\/ folder/);
  assert.match(apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', join(root, 'nope.json')]).stderr, /--from .* does not exist/);
  assert.match(apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', output(root), '--bogus']).stderr, /unknown argument --bogus/);
  mkdirSync(join(root, 'bad'), { recursive: true });
  writeFileSync(join(root, 'bad', 'x.json'), '{ not json');
  const bad = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', join(root, 'bad', 'x.json')]);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /the author output .* is not readable JSON/);
});

// Items on disk that cite another topic's KC and misconception, and a code item with held-out tests: a lesson rewrite
// and --check read the course's references and the held-out file, as the item gates do.
function withItems(root, { held = true } = {}) {
  const dir = join(root, 'atlas', 'topics', T);
  writeFileSync(join(dir, 'items.json'), JSON.stringify([
    { id: `${T}/p-1`, topic: T, kind: 'single', kcs: ['kc-cache-hit-miss', 'kc-dns-caching'], options: [{ id: 'a', md: 'x', correct: true }, { id: 'b', md: 'y', misconception: 'mc-root-knows-ip' }] },
    { id: `${T}/p-2`, topic: T, kind: 'code', kcs: ['kc-cache-hit-ratio'] },
  ]));
  if (held) writeFileSync(join(dir, 'held-out.json'), JSON.stringify({ [`${T}/p-2`]: [{ call: 'f()', expect: 1 }] }));
}

test('lesson-apply reads references course-wide: items citing another topic\'s KC and misconception, and held-out tests, pass', () => {
  const root = content();
  withItems(root);
  const from = output(root, (t) => { t.flow[0].title = 'A first read misses; a second read hits'; });
  const r = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', from, '--dry']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const check = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--check']);
  assert.equal(check.status, 0, check.stdout + check.stderr);
  const noHeld = content();
  withItems(noHeld, { held: false });
  const bad = apply(['--atlas', join(noHeld, 'atlas'), '--topic', T, '--check']);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /✗ G0 ref sd-cache-basics\/p-2: no held-out tests in held-out\.json/);
  assert.doesNotMatch(bad.stdout, /kc-dns-caching|mc-root-knows-ip/);
});

test('lesson-apply --check runs every gate on the topic.json on disk, writes nothing, and fails with the rows', () => {
  const root = content();
  const file = join(root, 'atlas', 'topics', T, 'topic.json');
  const before = snapshot(root);
  const ok = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--check']);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /lesson-apply --check · sd-cache-basics · version 1 \(drafted\) · course system-design\n {2}✓ every gate passes \(4 steps\); nothing written/);
  assert.deepEqual(snapshot(root), before, 'nothing written');
  const t = rj(file);
  t.flow[0].title = 'The first read of a key misses and the second one hits';
  writeFileSync(file, JSON.stringify(t));
  const bad = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--check']);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /✗ G1 flow: step 1 .*title is 12 words/);
  assert.match(bad.stdout, /✗ G1 skeleton: parts are not the skeleton/, 'the stored parts are checked as stored');
  assert.match(apply(['--atlas', join(root, 'atlas'), '--topic', T, '--check', '--dry']).stderr, /--check reads the topic\.json on disk/);
});

test('courseReport runs the lesson rows on every drafted flow lesson, and on old-shape lessons only once stocked', async () => {
  const { courseReport } = await import('../../tools/validate.mjs');
  const r = courseReport(SD);
  const ids = r.g1.map((g) => g.topic);
  assert.ok(ids.includes(T), 'the drafted flow lesson is checked');
  assert.ok(!ids.includes('sd-latency-throughput'), 'a drafted old-shape lesson is not');
  assert.ok(r.stocked.every((t) => ids.includes(t.id)));
  const cache = r.g1.find((g) => g.topic === T).checks;
  assert.ok(cache.some((c) => c.id === 'rhythm') && !cache.some((c) => c.id === 'practice'), 'lesson rows only, no stock quota for a drafted topic');
});

test('lesson-apply prints a clean message for malformed author output, never a stack trace', () => {
  const root = content();
  const nullStep = output(root, (t) => { t.flow[0] = null; });
  const r = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', nullStep]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /✗ G0 shape \/flow\/0: must be a step object/);
  assert.doesNotMatch(r.stdout + r.stderr, /at .*\.(m?js):\d+/);
  const arr = join(root, 'arr.json');
  writeFileSync(arr, '[1, 2]');
  const a = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', arr]);
  assert.equal(a.status, 2);
  assert.match(a.stderr, /is not an object/);
  assert.doesNotMatch(a.stderr, /at .*\.(m?js):\d+/);
});

test('lesson-apply writes a screen lesson over a stub that names its format; --dry and --check describe its screens', async () => {
  const { demoScreens, SCREENS } = await import('../../app/core/demo-screens.js');
  const root = content({ stub: true });
  const file = join(root, 'atlas', 'topics', T, 'topic.json');
  writeFileSync(file, JSON.stringify({ ...rj(file), format: 'design-walkthrough' }));
  const base = flowLesson();
  const { parts, schema, id, version, title, size, est_min, kcs, mode_hint, requires, suggests, confusable_with, introduces, uses, problem_ideas, sources, mode, exit_ticket, status, provenance, ...authored } = demoScreens(base);
  const from = join(root, 'screens.json');
  writeFileSync(from, JSON.stringify({ topic: authored }));
  const shape = `design-walkthrough, ${SCREENS.length} screens, \\d sitting\\(s\\), \\d+ blocks`;
  const dry = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', from, '--dry']);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  assert.match(dry.stdout, new RegExp(`✓ every gate passes \\(${shape}\\); --dry: nothing written`));
  assert.equal(rj(file).status, 'stub');
  const r = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--from', from]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`wrote .*topic\\.json \\(drafted, version 1, ${shape}\\)`));
  const t = rj(file);
  assert.equal(t.status, 'drafted');
  assert.equal(t.format, 'design-walkthrough');
  assert.equal(t.screens.length, SCREENS.length);
  assert.equal(t.flow, undefined);
  const check = apply(['--atlas', join(root, 'atlas'), '--topic', T, '--check']);
  assert.equal(check.status, 0, check.stdout + check.stderr);
  assert.match(check.stdout, new RegExp(`✓ every gate passes \\(design-walkthrough, ${SCREENS.length} screens, \\d sitting\\(s\\)\\); nothing written`));
});
