// courses/index.local.json: sections registered on this computer only (papers you own and may not share). The app's
// loader (app/course-loader.js) and the command-line tools (tools/node.mjs, adhy validate, section registration) add
// them to the course's own; course files and the catalogue never read them (bridge/pack.mjs, tools/publish.mjs). A mock
// exam whose bank is missing still validates and draws from the course's own questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { withLocalSections, mockPaper, banksOf } from '../../app/core/sections.js';
import { loadCourses, forgetCourseIndex } from '../../app/course-loader.js';
import { validator } from '../../tools/node.mjs';
import { collectCourse } from '../../bridge/pack.mjs';
import { staticServer } from '../../bridge/start.mjs';
import { listen } from '../../bridge/server.mjs';
import { CONTENT, REPO } from '../content.mjs';

const run = promisify(execFile);
const v = validator();
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };
const AWS = 'aws-certified-cloud-practitioner-clf2';
const PAPERS = `${AWS}-papers`;
const MOCKS = `${AWS}-mocks`;
const mocks = { schema: 'adhy.section/1', id: MOCKS, course: AWS, kind: 'mock-exam', title: 'Timed mock exams', blurb: 'Full papers under exam time, mixed from across the course.', after: 'end', origin: 'default', created: '2026-11-18', status: 'ready', mock: { papers: 2, questions: 10, minutes: 15, from: [`bank:${PAPERS}`, 'course'] } };

// A course repository checkout with the AWS course as it is published: the papers file is on disk (gitignored) and
// listed only in courses/index.local.json; the tracked index lists a mock exam that names the papers bank.
function checkout({ local = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'adhy-local-index-'));
  cpSync(join(CONTENT, 'courses', AWS), join(root, 'courses', AWS), { recursive: true });
  for (const t of Object.keys(rj(join(CONTENT, 'courses', AWS, 'course.json')).placements)) if (existsSync(join(CONTENT, 'atlas', 'topics', t))) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  const ix = rj(join(CONTENT, 'courses', 'index.json'));
  wj(join(root, 'courses', 'index.json'), { courses: [AWS], sections: { [AWS]: [MOCKS] }, practice: (ix.practice || []).filter((x) => x === AWS), findings: ix.findings?.[AWS] ? { [AWS]: ix.findings[AWS] } : {} });
  wj(join(root, 'courses', AWS, 'sections', `${MOCKS}.json`), mocks);
  if (local) wj(join(root, 'courses', 'index.local.json'), { sections: { [AWS]: [PAPERS] } });
  wj(join(root, 'published.json'), { title: 'Test', courses: [{ id: AWS, tags: [] }], lists: [] });
  return root;
}
// Runs `code` (an ES module body with tools/node.mjs imported) over ADHY_ROOT=root and returns its JSON output.
async function inRoot(root, code) {
  const { stdout } = await run(process.execPath, ['--input-type=module', '-e', `import * as N from ${JSON.stringify(join(REPO, 'tools', 'node.mjs'))}; import * as S from ${JSON.stringify(join(REPO, 'tools', 'sections.mjs'))}; ${code}`], { env: { ...process.env, ADHY_ROOT: root }, cwd: tmpdir() });
  return JSON.parse(stdout);
}

test('withLocalSections: adds the local sections after the course’s own, once each; nothing else is read; a bad file changes nothing', () => {
  const index = { courses: ['a', 'b'], sections: { a: ['a-1'], b: ['b-1'] }, practice: ['a'] };
  const merged = withLocalSections(index, { courses: ['zzz'], practice: ['b'], sections: { a: ['a-local', 'a-1'], c: ['c-local'], b: 'nope' } });
  assert.deepEqual(merged, { courses: ['a', 'b'], sections: { a: ['a-1', 'a-local'], b: ['b-1'], c: ['c-local'] }, practice: ['a'] });
  assert.deepEqual(index.sections.a, ['a-1'], 'the course list itself is not changed');
  for (const bad of [null, undefined, {}, { sections: [] }, { sections: 'x' }, 'text']) assert.equal(withLocalSections(index, bad), index);
  assert.deepEqual(withLocalSections(null, { sections: { a: ['x'] } }), { courses: [], sections: { a: ['x'] } });
});

test('the app’s loader adds courses/index.local.json sections; without the file the course has only its own', async () => {
  const root = checkout();
  const serve = (local) => async (path) => {
    const rel = String(path).replace(/^\.?\//, '');
    const file = rel.startsWith('framework/') ? join(REPO, rel) : join(root, rel);
    if (rel === 'courses/index.local.json' && !local) return { ok: false, status: 404, json: async () => { throw new Error('404'); } };
    if (!existsSync(file)) return { ok: false, status: 404, json: async () => { throw new Error('404'); } };
    return { ok: true, status: 200, json: async () => rj(file) };
  };
  const real = globalThis.fetch;
  try {
    globalThis.fetch = serve(true);
    forgetCourseIndex();
    const withLocal = await loadCourses();
    assert.deepEqual(withLocal.courses[AWS].sections.map((s) => s.id), [MOCKS, PAPERS], 'the papers work in development');
    globalThis.fetch = serve(false);
    forgetCourseIndex();
    const shared = await loadCourses();
    assert.deepEqual(shared.courses[AWS].sections.map((s) => s.id), [MOCKS], 'a fresh clone or an installed course has no papers');
  } finally { globalThis.fetch = real; forgetCourseIndex(); }
});

test('the command-line tools: loadCourseBundle adds local sections (not with local: false); registering keeps them out of the shared list; removing takes them out of both', async () => {
  const root = checkout();
  const r = await inRoot(root, `console.log(JSON.stringify({ all: N.loadCourseBundle(${JSON.stringify(AWS)}).sections.map((s) => s.id), shared: N.loadCourseBundle(${JSON.stringify(AWS)}, { local: false }).sections.map((s) => s.id), index: N.readCourseIndex().sections, tracked: N.readCourseIndex({ local: false }).sections }))`);
  assert.deepEqual(r.all, [MOCKS, PAPERS]);
  assert.deepEqual(r.shared, [MOCKS]);
  assert.deepEqual(r.index, { [AWS]: [MOCKS, PAPERS] });
  assert.deepEqual(r.tracked, { [AWS]: [MOCKS] });
  await inRoot(root, `S.registerSections(${JSON.stringify(AWS)}, [${JSON.stringify(PAPERS)}, 'aws-extra']); console.log('{}')`);
  assert.deepEqual(rj(join(root, 'courses', 'index.json')).sections[AWS], [MOCKS, 'aws-extra'], 'a section listed locally is never added to the shared list');
  await inRoot(root, `S.unregisterSections(${JSON.stringify(AWS)}, [${JSON.stringify(PAPERS)}, 'aws-extra']); console.log('{}')`);
  assert.deepEqual(rj(join(root, 'courses', 'index.json')).sections[AWS], [MOCKS]);
  assert.deepEqual(rj(join(root, 'courses', 'index.local.json')).sections[AWS], []);
});

test('the AWS course without its papers bank: adhy validate passes with and without index.local.json, the mock exam draws from the course, and course files leave the papers out', async () => {
  for (const local of [true, false]) {
    const root = checkout({ local });
    const out = await run(process.execPath, [join(REPO, 'tools', 'adhy.mjs'), 'validate', '--course', AWS], { env: { ...process.env, ADHY_ROOT: root }, cwd: tmpdir() });
    assert.match(out.stdout, /blocking lints: 0 · schema errors: 0/, `local ${local}`);
    const c = collectCourse(root, AWS);
    assert.ok(!c.entries.some((e) => e.path.includes(PAPERS)), 'the papers are never packed');
    assert.deepEqual(c.manifest.index.sections, [MOCKS]);
    const pub = await run(process.execPath, [join(REPO, 'tools', 'publish.mjs'), '--root', root, '--check'], { cwd: tmpdir() });
    assert.match(pub.stdout, new RegExp(`✓ ${AWS} r\\d+ `), `local ${local}`);
  }
  assert.deepEqual(v('section', mocks), []);
  const course = rj(join(CONTENT, 'courses', AWS, 'course.json'));
  const topics = Object.keys(course.placements).filter((t) => existsSync(join(CONTENT, 'atlas', 'topics', t, 'items.json')) && rj(join(CONTENT, 'atlas', 'topics', t, 'topic.json')).status !== 'stub');
  const courseItems = topics.flatMap((t) => rj(join(CONTENT, 'atlas', 'topics', t, 'items.json')));
  const paper = mockPaper(mocks, 1, { banks: banksOf([mocks]), courseItems, unitOf: (t) => course.placements[t]?.unit });
  assert.ok(paper.items.length > 0 && paper.items.every((it) => !it.bank), 'no bank: the mock is made from the course’s own questions');
  const papers = rj(join(CONTENT, 'courses', AWS, 'sections', `${PAPERS}.json`));
  const both = mockPaper(mocks, 1, { banks: banksOf([mocks, papers]), courseItems });
  assert.ok(both.items.some((it) => it.bank?.section === PAPERS), 'with the local bank, the mock mixes it in');
});

test('the app’s server answers a missing courses/index.local.json with an empty list (no failed request), and serves the file when there is one', async () => {
  const root = checkout({ local: false });
  const server = staticServer({ root: REPO, content: root, bridgeInfo: () => null });
  const base = `http://127.0.0.1:${await listen(server, 0)}`;
  try {
    const none = await fetch(`${base}/courses/index.local.json`);
    assert.deepEqual([none.status, await none.json()], [200, {}]);
    assert.equal((await fetch(`${base}/courses/missing.json`)).status, 404, 'other missing files are still 404');
    wj(join(root, 'courses', 'index.local.json'), { sections: { [AWS]: [PAPERS] } });
    assert.deepEqual(await (await fetch(`${base}/courses/index.local.json`)).json(), { sections: { [AWS]: [PAPERS] } });
  } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
