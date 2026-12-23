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
import { setupTerminals } from '../../electron/terminal.mjs';
import { createConsent, consentBox } from '../../bridge/consent.mjs';
import { createBridge, listen } from '../../bridge/server.mjs';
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
  const consent = createConsent({ trust, ask: async (why) => { asked.push(why); const a = answers.shift(); const yes = typeof a === 'function' ? await a() : a; return { yes }; } });
  const terminals = setupTerminals({
    app: { on: () => {} }, ipcMain: { handle: (_n, f) => { handler = f; } }, getWindow: () => win, sameOrigin: () => true,
    server: { python, trust, consent }, home, code: CODE, log: () => {},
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

test('the dialog: closed by default and on Escape, plain words, nothing taken from the course, the tick empty', () => {
  const box = consentBox({ kind: 'content', what: 'courses/press-yes/course.json' });
  assert.deepEqual([box.buttons[box.defaultId], box.buttons[box.cancelId]], ['Don’t run programs', 'Don’t run programs']);
  assert.match(box.detail, /can do anything on this computer that you can/);
  assert.doesNotMatch(box.detail, /press-yes/);
  assert.equal(box.checkboxChecked, false);
  assert.match(consentBox({ kind: 'file', what: 'x', before: true }).detail, /earlier start.*opened by hand/s);
});

// One start of the app over the same library: what the app's settings file keeps goes from one to the next.
function starter({ official = false } = {}) {
  const lib = library({ official });
  const kept = { note: null };
  const start = (answers = []) => {
    const trust = createTrust({ ...lib, remembered: kept.note, remember: (x) => { kept.note = JSON.parse(JSON.stringify(x)); } });
    const asked = [];
    const consent = createConsent({ trust, ask: async (why) => { asked.push(why); return answers.shift() ?? null; } });
    const draw = () => trust.content(FILE, read(lib.root, FILE));
    return { trust, consent, asked, draw };
  };
  return { ...lib, start, kept };
}

test('the tick: not asked again on later starts, until something is changed or added; a removal does not ask', async () => {
  const w = starter();
  let s = w.start([{ yes: true, remember: true }]);
  s.draw();
  assert.equal(await s.consent.allow(), true);
  assert.equal(s.asked.length, 1);
  s = w.start(); // a restart
  s.draw();
  assert.equal(await s.consent.allow(), true);
  assert.equal(s.asked.length, 0);
  appendFileSync(join(w.root, TOPIC), ' '); // a file changed on disk, one the page has not asked for yet
  s = w.start([{ yes: false }]);
  s.draw();
  assert.equal(await s.consent.allow(), false);
  assert.equal(s.asked.length, 1);
  s = w.start([{ yes: true, remember: false }]); // the no was not remembered, and the change is still there
  s.draw();
  assert.equal(await s.consent.allow(), true);
  assert.equal(s.asked.length, 1);
  removeCourse(w.root, COURSE);
  s = w.start();
  assert.equal(await s.consent.allow(), true, 'less than what was said yes to');
  assert.equal(s.asked.length, 0);
});

test('the tick: a course file only previewed afterwards asks again, at once and on the next start', async () => {
  const w = starter();
  let s = w.start([{ yes: true, remember: true }]);
  s.draw();
  await s.consent.allow();
  s.trust.note('file', 'a course file', 'other bytes');
  assert.equal(s.consent.needed(), true, 'another course opened from outside, the same start');
  s = w.start([{ yes: true, remember: true }]); // quit without pressing Run: still asked
  assert.equal(await s.consent.allow(), true);
  assert.equal(s.asked.length, 1);
  s = w.start();
  assert.equal(await s.consent.allow(), true);
  assert.equal(s.asked.length, 0);
});

test('without the tick the next start asks; a window that cannot be asked decides nothing', async () => {
  const w = starter();
  let s = w.start([null, { yes: true, remember: false }]);
  s.draw();
  assert.equal(await s.consent.allow(), false);
  assert.equal(await s.consent.allow(), true, 'asked again: the first could not be asked');
  s = w.start([{ yes: false }]);
  s.draw();
  assert.equal(await s.consent.allow(), false);
  assert.equal(s.asked.length, 1);
});

test('official courses only: never asked, nothing read for it', async () => {
  const w = starter({ official: true });
  const s = w.start();
  s.draw();
  assert.equal(await s.consent.allow(), true);
  assert.deepEqual([s.asked.length, w.kept.note], [0, null]);
});

// The bridge's Python routes, with a service that only writes down what would have run.
async function bridge(t, answers) {
  const { home, root } = library();
  const trust = createTrust({ root, home });
  const asked = [];
  const consent = createConsent({ trust, ask: async () => { asked.push(1); const a = answers.shift(); return typeof a === 'function' ? a() : a; } });
  const ran = [];
  const handle = { id: 'r1', send: (x) => ran.push(['send', x]), stop: () => ran.push(['stop']), close: () => {}, more: () => ran.push(['more']), end: () => {} };
  const python = {
    enabled: true, key: 'k'.repeat(32), official: () => true, home: { state: () => ({ state: 'ready' }), ready: () => true, prepare: async () => {} },
    service: { get: () => handle, check: async () => { ran.push(['check']); return { tests: [] }; }, run: async () => { ran.push(['run']); return handle; }, prompt: async () => { ran.push(['prompt']); return handle; } },
  };
  const server = createBridge({ providers: {}, token: 'tok', origins: ['http://app'], python, consent });
  const port = await listen(server, 0);
  t.after(() => { server.closeAllConnections(); server.close(); });
  const call = (path, body, signal) => fetch(`http://127.0.0.1:${port}/py/${path}`, { method: body ? 'POST' : 'GET', signal, headers: { authorization: 'Bearer tok', 'x-adhy-python': python.key, origin: 'http://app', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { trust, consent, asked, ran, call };
}
const PY = { course: 'python', file: 'a.py', code: 'print(1)' };

test('Run, check and >>> wait for the same yes; No starts nothing and the state says so', async (t) => {
  const b = await bridge(t, [{ yes: false }]);
  b.trust.note('file', 'a course file', 'x');
  for (const path of ['run', 'check', 'prompt']) {
    const r = await b.call(path, PY);
    assert.deepEqual([r.status, (await r.json()).code], [403, 'closed_by_you'], path);
  }
  assert.deepEqual(b.ran, []);
  assert.equal(b.asked.length, 1);
  assert.equal((await (await b.call('state?course=python')).json()).reason, 'closed_by_you');
});

test('a program already running when a course is opened from outside: it goes on, but a line for it asks; No ends it', async (t) => {
  const b = await bridge(t, [{ yes: false }]);
  assert.equal((await b.call('run', PY)).status, 200);
  assert.ok((await b.call('send', { id: 'r1', text: 'a' })).ok);
  b.trust.note('file', 'a course file', 'x');
  assert.ok((await b.call('more', { id: 'r1' })).ok);
  assert.equal(b.asked.length, 0, 'showing more of its own output asks nothing');
  assert.equal((await b.call('send', { id: 'r1', text: 'import os' })).status, 403);
  assert.deepEqual(b.ran.map((x) => x[0]), ['run', 'send', 'more', 'stop']);
});

test('a page that left while the question was up starts nothing', async (t) => {
  let yes;
  const b = await bridge(t, [() => new Promise((r) => { yes = r; })]);
  b.trust.note('file', 'a course file', 'x');
  const reload = new AbortController();
  const pending = b.call('run', PY, reload.signal).catch(() => 'gone');
  while (!yes) await new Promise((r) => setTimeout(r, 5));
  reload.abort();
  await pending;
  await new Promise((r) => setTimeout(r, 30));
  yes({ yes: true });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(b.ran, []);
});
