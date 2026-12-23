// What the desktop app knows about where the courses it shows came from (bridge/trust.mjs), and what follows for the
// terminal (electron/terminal.mjs): the ways round it, one test each. No network, no real terminal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, appendFileSync, cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectCourse, packBytes, readPack } from '../../bridge/pack.mjs';
import { applyImport, removeCourse, readRegistry, REGISTRY } from '../../bridge/install.mjs';
import { createPacks } from '../../bridge/packs.mjs';
import { createTrust } from '../../bridge/trust.mjs';
import { staticServer } from '../../bridge/start.mjs';
import { setupTerminals, consentBox } from '../../electron/terminal.mjs';
import { validator } from '../../tools/node.mjs';
import { tmp } from '../tmp.js';

const CODE = fileURLToPath(new URL('../../', import.meta.url));
const SOURCE = join(CODE, 'tests', 'fixtures', 'content');
const validate = await validator();
const COURSE = JSON.parse(readFileSync(join(SOURCE, 'courses', 'index.json'), 'utf8')).courses[0];
const bytes = packBytes(collectCourse(SOURCE, COURSE));
const pack = () => readPack(bytes, { validate });
const manifest = pack().manifest;
const FILE = `courses/${COURSE}/course.json`;
const TOPIC = manifest.files.find((f) => f.path.endsWith('/topic.json')).path;

// A library holding one course: as the catalogue brings it, or as a file opened by hand.
function library({ official = true } = {}) {
  const home = tmp('adhy-trust-');
  const root = join(home, 'library');
  mkdirSync(root, { recursive: true });
  applyImport(root, pack(), { code: CODE, source: official ? 'catalogue' : 'file', official });
  return { home, root };
}
const read = (root, rel) => readFileSync(join(root, rel));
const drawAll = (t, root) => { for (const rel of ['courses/index.json', ...manifest.files.map((f) => f.path)]) t.content(rel, read(root, rel)); };

test('a learner with only official courses: nothing is noted, however much is shown', () => {
  const { home, root } = library();
  const t = createTrust({ root, home });
  drawAll(t, root);
  assert.equal(t.exposed(), null);
});

test('a course installed before the app noted each file is checked as a whole', () => {
  const { home, root } = library();
  const reg = readRegistry(root);
  delete reg.courses[COURSE].files;
  writeFileSync(join(root, REGISTRY), JSON.stringify(reg));
  const ok = createTrust({ root, home });
  drawAll(ok, root);
  assert.equal(ok.exposed(), null);
  appendFileSync(join(root, TOPIC), '\n');
  const changed = createTrust({ root, home });
  changed.content(FILE, read(root, FILE));
  assert.equal(changed.exposed()?.kind, 'content', 'one changed file: none of that course can be vouched for');
});

test('a course from a file is noted when it is drawn, and stays noted when it is removed', () => {
  const { home, root } = library({ official: false });
  const remembered = [];
  const t = createTrust({ root, home, remember: (x) => remembered.push(x) });
  t.content(FILE, read(root, FILE));
  assert.equal(t.exposed()?.what, FILE);
  removeCourse(root, COURSE);
  t.content('courses/index.json', read(root, 'courses/index.json'));
  assert.ok(t.exposed());
  // and on the next start, with the course gone
  const next = createTrust({ root, home, remembered: remembered[0] });
  assert.equal(next.exposed()?.before, true);
  assert.equal(remembered.length, 1);
});

test('a file changed on disk is noted; so is a file nobody brought, and an app file holding words', () => {
  for (const [rel, data] of [[TOPIC, null], ['atlas/topics/other/topic.json', '{}'], ['courses/index.json', '{"courses":["<img src=x onerror=alert(1)>"]}'], ['desk/uploads/x.js', 'x()']]) {
    const { home, root } = library();
    const t = createTrust({ root, home });
    t.content(rel, data == null ? Buffer.concat([read(root, rel), Buffer.from(' ')]) : Buffer.from(data));
    assert.equal(t.exposed()?.what, rel);
  }
});

test('an official id in a foreign file replaces the official course and is not official', () => {
  const { home, root } = library();
  applyImport(root, pack(), { code: CODE, source: 'file', force: true });
  assert.equal(readRegistry(root).courses[COURSE].files, undefined);
  const t = createTrust({ root, home });
  t.content(FILE, read(root, FILE));
  assert.ok(t.exposed());
});

test('a course file that is only previewed counts, a broken one too', async () => {
  const { home, root } = library();
  const t = createTrust({ root, home });
  const packs = createPacks({ root, code: CODE, home, validate, onForeign: t.note });
  await assert.rejects(packs.stageBytes(Buffer.from('<img>'), 'file'));
  assert.equal(t.exposed()?.kind, 'file');
});

test('the static server checks the very bytes it sends, under any spelling of the address', async (test0) => {
  const { home, root } = library();
  const t = createTrust({ root, home });
  const server = staticServer({ root: CODE, content: root, bridgeInfo: () => null, onContent: t.content });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  test0.after(() => { server.closeAllConnections(); server.close(); });
  const get = (p) => fetch(`http://127.0.0.1:${server.address().port}/${p}`);
  assert.deepEqual(Buffer.from(await (await get(FILE)).arrayBuffer()), read(root, FILE));
  await get('index.html');
  assert.equal(t.exposed(), null);
  appendFileSync(join(root, FILE), ' ');
  assert.equal((await get(`atlas/..%2f${FILE}`)).status, 404);
  assert.equal((await get(`Courses/${COURSE}/course.json`)).status, 404, 'no other way to the same file');
  await get(`%63ourses/${COURSE}/course.json`);
  assert.equal(t.exposed()?.what, FILE);
});

// The door, with a terminal service that only writes down what reached it.
function door({ answers = [], exposedAtStart = false } = {}) {
  const { home, root } = library();
  const trust = createTrust({ root, home, remembered: exposedAtStart ? { kind: 'file', what: 'a course file' } : null });
  const asked = [];
  let handler = null;
  const url = 'http://127.0.0.1:1/';
  const frame = { url };
  const webContents = { mainFrame: frame, getURL: () => url, send: () => {}, on: () => {} };
  const win = { webContents, isDestroyed: () => false };
  const python = { enabled: true, official: () => true, home: { ready: () => false } };
  const terminals = setupTerminals({
    app: { on: () => {} }, ipcMain: { handle: (_n, f) => { handler = f; } }, getWindow: () => win, sameOrigin: () => true,
    server: { python, trust }, home, code: CODE, log: () => {}, ask: async (why) => { asked.push(why); const a = answers.shift(); return typeof a === 'function' ? a() : a; },
  });
  const reached = [];
  for (const k of ['open', 'write', 'insert', 'attach']) terminals[k] = (...a) => { reached.push([k, ...a]); return { id: 't1' }; };
  const call = (act, args = {}) => handler({ sender: webContents, senderFrame: frame }, act, { course: 'python', id: 't1', ...args });
  const tick = () => new Promise((r) => setTimeout(r, 5));
  return { trust, asked, reached, call, tick };
}

test('only official courses: the door never asks', async () => {
  const d = door();
  for (const act of ['open', 'write', 'insert', 'attach']) assert.ok('ok' in (await d.call(act)), act);
  assert.equal(d.asked.length, 0);
});

test('after a course that is not official, No keeps it closed for the whole start, asked once', async () => {
  const d = door({ answers: [false], exposedAtStart: true });
  for (const act of ['open', 'write', 'insert', 'attach', 'open']) assert.equal((await d.call(act)).error?.code, 'closed_by_you', act);
  assert.equal(d.asked.length, 1);
  assert.deepEqual(d.reached, []);
});

test('Yes opens it, once per start', async () => {
  const d = door({ answers: [true], exposedAtStart: true });
  for (const act of ['open', 'write', 'insert', 'attach']) assert.ok('ok' in (await d.call(act)), act);
  assert.equal(d.asked.length, 1);
});

test('a terminal already open: the next write asks, and what was typed before the yes never runs', async () => {
  let yes;
  const d = door({ answers: [() => new Promise((r) => { yes = r; })] });
  assert.ok('ok' in (await d.call('write', { data: 'ls\r' })));
  d.trust.note('file', 'x');
  assert.equal((await d.call('write', { data: 'rm -rf x\r' })).error.code, 'not_yet');
  assert.equal((await d.call('write', { data: 'again\r' })).error.code, 'not_yet');
  await d.tick();
  yes(true);
  await d.tick();
  assert.equal(d.asked.length, 1);
  assert.ok('ok' in (await d.call('write', { data: 'pwd\r' })));
  assert.deepEqual(d.reached.map((r) => r[2]), ['ls\r', 'pwd\r']);
});

test('the dialog: closed by default and on Escape, plain words, nothing taken from the course', () => {
  const box = consentBox({ kind: 'content', what: 'courses/press-yes/course.json' });
  assert.deepEqual([box.buttons[box.defaultId], box.buttons[box.cancelId]], ['Keep it closed', 'Keep it closed']);
  assert.match(box.detail, /can do anything on this computer that you can/);
  assert.doesNotMatch(box.detail, /press-yes/);
  assert.match(consentBox({ kind: 'file', what: 'x', before: true }).detail, /earlier start.*opened by hand/s);
});
