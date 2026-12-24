// A file open in an editor (app/filedoc.js): on disk before anything runs it, and never written over a change from
// outside. The store here is the browser's (the same rules as the disk's), with an outside editor writing beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useStore, browserStore } from '../../app/files.js';
import { openDoc, flushAll, SAVE_MS } from '../../app/filedoc.js';
import * as term from '../../app/term.js';

const sent = [];
globalThis.window = { addEventListener() {}, removeEventListener() {}, adhyDesktop: { terminal: { call: async (act, args) => { sent.push({ act, ...args, disk: (await store.read('serve.py', { folder: 'dbwork' }))?.text ?? null }); return { ok: true }; }, on: () => () => {} } } };
globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };

const kept = new Map();
const store = browserStore({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) });
useStore(store);
const disk = () => store.read('serve.py', { folder: 'dbwork' }).then((f) => f?.text ?? null);
const outside = async (text) => store.save('serve.py', text, { folder: 'dbwork', base: (await store.read('serve.py', { folder: 'dbwork' }))?.hash ?? null });

test('no file until the learner types; then an Enter waits for the disk, however fast they are', async () => {
  const doc = openDoc({ folder: 'dbwork', path: 'serve.py' });
  await doc.ready;
  await doc.flush();
  assert.equal(await disk(), null);
  let typed = '';
  for (const c of 'print("Ravi")\n') { typed += c; doc.edit(typed); term.write('t1', c === '\n' ? 'p' : c); }
  await term.write('t1', '\r');
  const enter = sent.at(-1);
  assert.deepEqual([enter.data, enter.disk], ['\r', typed]);
  assert.equal(sent.map((s) => s.data).join(''), 'print("Ravi")p\r', 'what is typed keeps its order');
  doc.edit(`${typed}# more\n`);
  await new Promise((r) => setTimeout(r, SAVE_MS + 100));
  assert.equal(await disk(), `${typed}# more\n`, 'saved by itself a moment after the last key');
  await doc.close();
});

test('changed outside: with nothing unsaved it is taken; with unsaved text nothing is written and Enter is held once', async () => {
  const doc = openDoc({ folder: 'dbwork', path: 'serve.py' });
  await doc.ready;
  doc.edit('mine\n');
  await outside('theirs\n');
  sent.length = 0;
  await term.write('t1', 'ls\r');
  assert.deepEqual(sent.map((s) => s.data), ['ls'], 'the line stays; the Enter does not go');
  assert.equal(doc.state.status, 'conflict');
  assert.equal(await disk(), 'theirs\n');
  await term.write('t1', '\r');
  assert.equal(sent.at(-1).data, '\r', 'asked for a second time, it goes');
  assert.equal(await flushAll(), null);
  await doc.takeTheirs();
  assert.deepEqual([doc.state.status, doc.state.text], ['ready', 'theirs\n']);
  const texts = await Promise.all((await store.versions('serve.py', { folder: 'dbwork' })).map(async (v) => (await store.version('serve.py', v.id, { folder: 'dbwork' })).text));
  assert.ok(texts.includes('mine\n'), 'what was not kept is an earlier version');
  doc.edit('mine again\n');
  await outside('theirs again\n');
  await doc.flush();
  await doc.keepMine();
  assert.equal(await disk(), 'mine again\n');
  await doc.close();
});

test('a lesson’s starter is made when it is first used, not when it is shown', async () => {
  const read = async (name) => (await store.read(name, { folder: 'weekcheck' }))?.text ?? null;
  const tools = openDoc({ folder: 'weekcheck', path: 'week_tools.py', code: 'def f(): pass\n' });
  const tests = openDoc({ folder: 'weekcheck', path: 'test_week.py', code: 'top\n' });
  await Promise.all([tools.ready, tests.ready]);
  assert.deepEqual([tools.state.text, tools.state.exists], ['def f(): pass\n', false]);
  await flushAll();
  await tools.flush();
  assert.equal(await read('week_tools.py'), null, 'leaving the tab or the window makes nothing');
  sent.length = 0;
  await term.write('t1', 'l');
  assert.equal(await read('week_tools.py'), null, 'typing in the terminal is not yet a command');
  await term.write('t1', '\r');
  assert.deepEqual([await read('week_tools.py'), await read('test_week.py')], ['def f(): pass\n', 'top\n'], 'every file of the screen');
  assert.equal(tools.state.exists, true);
  await Promise.all([tools.close(), tests.close()]);
  const typed = openDoc({ folder: 'kiosk', path: 'a.py', code: 'start\n' });
  await typed.ready;
  typed.edit('start\nmore\n');
  await typed.flush();
  assert.equal((await store.read('a.py', { folder: 'kiosk' })).text, 'start\nmore\n');
  await typed.close();
  const left = openDoc({ folder: 'kiosk', path: 'b.py' });
  await left.ready;
  left.edit('typed as the window closed\n');
  left.leave();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await store.read('b.py', { folder: 'kiosk' })).text, 'typed as the window closed\n');
  await left.close();
});

test('a lesson’s starter is made once; a deleted file is not started again by itself', async () => {
  const a = openDoc({ folder: 'kiosk', path: 'src/__init__.py', code: '' });
  await a.ready;
  await a.use();
  assert.equal((await store.read('src/__init__.py', { folder: 'kiosk' })).text, '');
  await a.close();
  const s = JSON.parse(kept.get('adhy.files.v1'));
  delete s.files['kiosk:src/__init__.py'];
  kept.set('adhy.files.v1', JSON.stringify(s));
  const b = openDoc({ folder: 'kiosk', path: 'src/__init__.py', code: 'x' });
  await b.ready;
  assert.equal(b.state.status, 'gone');
  await b.startAgain();
  assert.equal(b.state.text, 'x');
  await b.close();
});

test('look(): a file a program makes, also one that was deleted, is there; deleted under unsaved text, nothing is made', async () => {
  const where = { folder: 'made' };
  const read = async () => (await store.read('out.txt', where))?.text ?? null;
  const write = async (text) => store.save('out.txt', text, { ...where, base: (await store.read('out.txt', where))?.hash ?? null });
  const drop = () => { const s = JSON.parse(kept.values().next().value); for (const k of Object.keys(s.files)) if (k.endsWith('out.txt')) delete s.files[k]; kept.set(kept.keys().next().value, JSON.stringify(s)); };
  const first = openDoc({ path: 'out.txt', code: 'starter\n', ...where });
  await first.ready;
  await write('by the program\n');
  await first.look();
  assert.deepEqual([first.state.text, first.state.exists], ['by the program\n', true], 'the starter gives way to the file');
  await first.close();
  await store.keep('out.txt', where);
  drop();
  const doc = openDoc({ path: 'out.txt', code: 'starter\n', ...where });
  await doc.ready;
  assert.equal(doc.state.status, 'gone');
  await write('made again\n');
  await doc.look();
  assert.deepEqual([doc.state.status, doc.state.text], ['ready', 'made again\n']);
  doc.edit('typed\n');
  drop();
  await doc.flush();
  assert.deepEqual([doc.state.status, await read()], ['conflict', null], 'they choose; it is not made by itself');
  await doc.close();
});
