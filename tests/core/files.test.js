// The learner's own files (bridge/files.mjs, its routes, and the browser's copy in app/files.js): never lost, never
// written over without a word, never outside their folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, readdirSync, mkdirSync, symlinkSync, existsSync, linkSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createFiles, reportsDir, versionsDir } from '../../bridge/files.mjs';
import { createBridge, listen } from '../../bridge/server.mjs';
import { browserStore } from '../../app/files.js';
import { MAX_VERSIONS, validName } from '../../app/core/files.js';
import { tmp } from '../tmp.js';

const make = (opts) => { const home = tmp('adhy-files-'); return { home, files: createFiles({ home, ...opts }), dir: reportsDir(home) }; };
const START = 'print("Report")\n';
const code = (e) => (err) => { assert.equal(err.code, e); return true; };

test('a starter is written once, and never over a file that is there, in any capitals', () => {
  const { files, dir } = make();
  const a = files.make('report.py', START);
  assert.deepEqual([a.created, a.file.text], [true, START]);
  writeFileSync(join(dir, 'report.py'), 'mine\n');
  assert.deepEqual([files.make('report.py', START).created, files.make('Report.py', START).created], [false, false]);
  assert.equal(readFileSync(join(dir, 'report.py'), 'utf8'), 'mine\n');
  assert.equal(files.read('REPORT.PY').name, 'report.py');
  assert.deepEqual(files.list().map((f) => f.name), ['report.py']);
});

test('a deleted file is not started again by itself: it can be brought back', () => {
  const { files, dir } = make();
  files.make('report.py', START);
  rmSync(join(dir, 'report.py'));
  assert.deepEqual(files.make('report.py', 'other\n'), { created: false, file: null, gone: true });
  const [v] = files.versions('report.py');
  assert.equal(files.restore('report.py', v.id).text, START);
  rmSync(join(dir, 'report.py'));
  assert.equal(files.make('report.py', 'other\n', { again: true }).file.text, 'other\n');
});

test('save writes only over the text it was made from; a change from outside is told and kept', () => {
  const { files, dir } = make();
  const { file } = files.make('report.py', START);
  const s1 = files.save('report.py', 'one\n', { base: file.hash });
  assert.equal(s1.saved, true);
  writeFileSync(join(dir, 'report.py'), 'from VS Code\n');
  const s2 = files.save('report.py', 'two\n', { base: s1.hash });
  assert.deepEqual([s2.saved, s2.changed, s2.disk.text], [false, true, 'from VS Code\n']);
  assert.equal(readFileSync(join(dir, 'report.py'), 'utf8'), 'from VS Code\n');
  assert.ok(files.versions('report.py').some((v) => files.version('report.py', v.id).text === 'from VS Code\n'));
  assert.equal(files.save('report.py', 'two\n', { base: s2.disk.hash }).saved, true);
  // deleted outside: told too
  rmSync(join(dir, 'report.py'));
  const s3 = files.save('report.py', 'three\n', { base: s2.disk.hash });
  assert.deepEqual([s3.saved, s3.changed, s3.disk], [false, true, null]);
  assert.equal(files.save('report.py', 'three\n', { base: null }).saved, true);
  assert.equal(files.save('report.py', 'four\n').saved, false, 'no base never writes over a file');
});

test('text written by someone else is kept before the app writes over it', () => {
  const { files, dir } = make();
  files.make('report.py', START);
  writeFileSync(join(dir, 'report.py'), 'outside\n');
  const seen = files.read('report.py');
  assert.equal(files.save('report.py', 'after\n', { base: seen.hash }).saved, true);
  assert.ok(files.versions('report.py').some((v) => files.version('report.py', v.id).text === 'outside\n'));
});

test('a run keeps a copy only when the text changed, at most 50, and putting one back keeps the present one', () => {
  let t = 1_700_000_000_000;
  const { files, home, dir } = make({ now: () => (t += 1000) });
  let base = files.make('report.py', 'v0\n').file.hash;
  assert.equal(files.keep('report.py').kept, false);
  for (let i = 1; i <= 60; i++) { base = files.save('report.py', `v${i}\n`, { base }).hash; assert.equal(files.keep('report.py').kept, true); }
  const vs = files.versions('report.py');
  assert.equal(vs.length, MAX_VERSIONS);
  assert.equal(readdirSync(join(versionsDir(home), 'report.py')).length, MAX_VERSIONS);
  assert.equal(files.version('report.py', vs[0].id).text, 'v60\n');
  writeFileSync(join(dir, 'report.py'), 'now\n');
  const oldest = vs[vs.length - 1];
  const oldText = files.version('report.py', oldest.id).text;
  assert.equal(files.restore('report.py', oldest.id).text, oldText);
  assert.ok(files.versions('report.py').some((v) => files.version('report.py', v.id).text === 'now\n'));
});

test('no path leaves the folder: dots, slashes, absolute names, links', () => {
  const { files, home, dir } = make();
  files.make('report.py', START);
  for (const bad of ['../x.py', '..', 'a/../b.py', 'a//b.py', '.venv/b.py', '__pycache__/b.py', 'a.egg-info/b.py', 'a/b/c/d/e/f.py', 'a\\b.py', '/etc/hosts', join(dir, 'report.py'), '.hidden.py', 'report', 'con.py', 'report .py', '', 'x.sh', null]) {
    if (!String(bad).includes('/')) assert.equal(validName(bad), false, String(bad));
    for (const act of [() => files.read(bad), () => files.make(bad, 'x'), () => files.save(bad, 'x'), () => files.keep(bad), () => files.versions(bad)]) assert.throws(act, code('bad_name'), String(bad));
  }
  const outside = join(home, 'secret.py');
  writeFileSync(outside, 'secret\n');
  symlinkSync(outside, join(dir, 'link.py'));
  assert.throws(() => files.read('link.py'), code('not_a_file'));
  assert.throws(() => files.save('link.py', 'x', { base: null }), code('not_a_file'));
  assert.throws(() => files.make('LINK.py', 'x'), code('not_a_file'));
  assert.equal(readFileSync(outside, 'utf8'), 'secret\n');
  // a hard link is replaced, never written through
  linkSync(outside, join(dir, 'hard.py'));
  files.save('hard.py', 'new\n', { base: files.read('hard.py').hash });
  assert.equal(readFileSync(outside, 'utf8'), 'secret\n');
  assert.throws(() => files.version('report.py', '../../report.py'), code('no_version'));
});

test('any folder a terminal opens, with files in subfolders; each file has its own history', () => {
  const { files, home, dir } = make();
  const py = join(home, 'python');
  const a = files.make('serve.py', 'one\n', { folder: 'dbwork' });
  assert.equal(readFileSync(join(py, 'dbwork', 'serve.py'), 'utf8'), 'one\n');
  assert.equal(files.read('serve.py'), null, 'reports is another folder');
  files.make('src/ticketkit/__init__.py', '', { folder: 'reports' });
  assert.equal(readFileSync(join(dir, 'src', 'ticketkit', '__init__.py'), 'utf8'), '');
  files.make('tests/test_x.py', 't\n', { folder: 'weekcheck' });
  assert.equal(files.read('Tests/Test_X.py', { folder: 'WeekCheck' }).name, 'tests/test_x.py', 'capitals are one file');
  assert.equal(files.save('serve.py', 'two\n', { folder: 'dbwork', base: a.file.hash }).saved, true);
  writeFileSync(join(py, 'dbwork', 'serve.py'), 'from another editor\n');
  const r = files.save('serve.py', 'three\n', { folder: 'dbwork', base: a.file.hash });
  assert.deepEqual([r.saved, r.disk.text], [false, 'from another editor\n']);
  assert.deepEqual(files.versions('serve.py', { folder: 'dbwork' }).map((v) => files.version('serve.py', v.id, { folder: 'dbwork' }).text), ['from another editor\n', 'one\n']);
  assert.equal(files.versions('serve.py').length, 0);
  assert.deepEqual(readdirSync(join(py, 'versions', 'dbwork', 'serve.py')).length, 2);
  assert.deepEqual(readdirSync(join(dir, '..', 'dbwork')), ['serve.py'], 'no temporary file is left');
  // reading a folder that is not there makes nothing
  assert.equal(files.read('x.py', { folder: 'kiosk' }), null);
  assert.equal(files.tree({ folder: 'kiosk' }).exists, false);
  assert.equal(existsSync(join(py, 'kiosk')), false);
  for (const folder of ['..', 'a/b/c/d', 'versions', 'Versions/reports', '.venv', '/tmp', 'a/../..', '~']) assert.throws(() => files.read('x.py', { folder }), code('bad_folder'), folder);
});

test('no link on the way: a linked folder or subfolder is refused', () => {
  const { files, home } = make();
  const elsewhere = tmp('adhy-elsewhere-');
  writeFileSync(join(elsewhere, 'x.py'), 'theirs\n');
  files.make('serve.py', 'x', { folder: 'dbwork' });
  symlinkSync(elsewhere, join(home, 'python', 'dbwork', 'linked'));
  symlinkSync(elsewhere, join(home, 'python', 'shop'));
  for (const [name, folder] of [['linked/x.py', 'dbwork'], ['x.py', 'shop'], ['x.py', 'dbwork/linked']]) {
    assert.throws(() => files.read(name, { folder }), code('not_a_folder'), `${folder} ${name}`);
    assert.throws(() => files.save(name, 'mine', { folder }), code('not_a_folder'));
    assert.throws(() => files.make(name, 'mine', { folder }), code('not_a_folder'));
  }
  assert.throws(() => files.tree({ folder: 'shop' }), code('not_a_folder'));
  assert.equal(readFileSync(join(elsewhere, 'x.py'), 'utf8'), 'theirs\n');
  assert.equal(files.tree({ folder: 'dbwork' }).entries.some((e) => e.path.startsWith('linked')), false);
});

test('the list of a folder: files and folders, what tools made only by name, never thousands', () => {
  const { files, home } = make();
  const at = join(home, 'python', 'shop');
  for (const d of ['.venv/lib', '__pycache__', '.pytest_cache', 'shop.egg-info', 'tests', '.git']) mkdirSync(join(at, d), { recursive: true });
  for (const f of ['.venv/lib/x.py', '__pycache__/a.pyc', 'tests/test_a.py', 'app.py', 'log.db', '.DS_Store']) writeFileSync(join(at, f), 'x');
  const t = files.tree({ folder: 'shop' });
  assert.deepEqual(t.entries.map((e) => `${e.path}${e.kind === 'folder' ? '/' : ''}${e.closed ? ' closed' : ''}${e.text === false ? ' no' : ''}`),
    ['__pycache__/ closed', '.pytest_cache/ closed', '.venv/ closed', 'app.py', 'log.db no', 'shop.egg-info/ closed', 'tests/', 'tests/test_a.py']);
  assert.equal(t.more, false);
  for (let i = 0; i < 6000; i++) writeFileSync(join(at, `f${i}.txt`), '');
  const began = Date.now();
  const big = files.tree({ folder: 'shop' });
  assert.deepEqual([big.entries.length, big.more], [200, true]);
  assert.ok(Date.now() - began < 1500, `${Date.now() - began} ms`);
  assert.equal(files.list({ folder: 'shop' }).length, 200);
  assert.deepEqual(files.newFolder('src/shopkit', { folder: 'shop' }), { made: 'shop/src/shopkit' });
});

test('on the website, folders are kept apart and reports stays where it was', async () => {
  const kept = new Map();
  const s = browserStore({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) });
  await s.make('report.py', 'r\n');
  await s.make('report.py', 'd\n', { folder: 'dbwork' });
  await s.make('tests/test_x.py', 't\n', { folder: 'dbwork' });
  assert.deepEqual(Object.keys(JSON.parse(kept.get('adhy.files.v1')).files).sort(), ['dbwork:report.py', 'dbwork:tests/test_x.py', 'report.py']);
  assert.equal((await s.read('report.py')).text, 'r\n');
  assert.deepEqual((await s.list()).map((f) => f.name), ['report.py']);
  assert.deepEqual((await s.tree('dbwork')).entries.map((e) => e.path), ['report.py', 'tests', 'tests/test_x.py']);
});

test('a linked reports folder is refused', () => {
  const home = tmp('adhy-files-');
  const elsewhere = tmp('adhy-elsewhere-');
  mkdirSync(join(home, 'python'));
  symlinkSync(elsewhere, reportsDir(home));
  const files = createFiles({ home });
  assert.throws(() => files.make('report.py', 'x'), code('not_a_folder'));
  assert.equal(existsSync(join(elsewhere, 'report.py')), false);
});

test('a file that is not UTF-8 is left alone; a byte order mark is kept', () => {
  const { files, dir } = make();
  files.make('report.py', START);
  writeFileSync(join(dir, 'latin.py'), Buffer.from([0x23, 0x20, 0xe9, 0x0a]));
  assert.throws(() => files.read('latin.py'), code('not_text'));
  assert.throws(() => files.save('latin.py', 'x', { base: null }), code('not_text'));
  assert.equal(readFileSync(join(dir, 'latin.py'))[2], 0xe9);
  writeFileSync(join(dir, 'bom.py'), '\uFEFFa = 1\n');
  const f = files.read('bom.py');
  assert.equal(f.text, 'a = 1\n');
  files.save('bom.py', 'a = 2\n', { base: f.hash });
  assert.equal(readFileSync(join(dir, 'bom.py'), 'utf8'), '\uFEFFa = 2\n');
});

test('the bridge serves the files to the page only, and keeps the folder closed', async () => {
  const { files } = make();
  const opened = [];
  const f2 = createFiles({ home: files.dir.replace(/\/python\/reports$/, ''), opener: (p) => opened.push(p) });
  const origin = 'http://127.0.0.1:1';
  const token = 'files-token-0123456789';
  const server = createBridge({ providers: {}, token, origins: [origin], files: f2 });
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  const api = async (method, path, body, headers = {}) => {
    const r = await fetch(url + path, { method, headers: { origin, authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    assert.equal((await api('POST', '/files/make', { name: 'report.py', text: START })).body.created, true);
    assert.equal((await api('GET', '/files/read?name=report.py')).body.file.text, START);
    assert.equal((await api('GET', '/files/read?name=..%2F..%2Fsecret.py')).status, 400);
    assert.equal((await api('POST', '/files/save', { name: 'report.py', text: 'x\n', base: 'nope' })).body.changed, true);
    assert.equal((await api('POST', '/files/keep', { name: 'report.py' })).status, 200);
    assert.equal((await api('GET', '/files/versions?name=report.py')).body.versions.length, 1);
    await api('POST', '/files/open', {});
    assert.deepEqual(opened, [files.dir]);
    assert.equal((await api('GET', '/files', null, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await api('GET', '/files', null, { authorization: 'Bearer wrong' })).status, 401);
  } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});

test('on the website the same rules hold in the browser', async () => {
  const kept = new Map();
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
  const s = browserStore(storage);
  const a = await s.make('report.py', START);
  assert.equal(a.created, true);
  assert.equal((await s.make('Report.py', 'other')).created, false);
  const one = await s.save('report.py', 'one\n', { base: a.file.hash });
  assert.equal((await s.save('report.py', 'two\n', { base: 'stale' })).disk.text, 'one\n');
  assert.equal((await s.keep('report.py')).kept, false, 'the conflict kept it already');
  await s.save('report.py', 'two\n', { base: one.hash });
  const vs = await s.versions('report.py');
  assert.equal((await s.restore('report.py', vs[vs.length - 1].id)).text, START);
  assert.ok((await Promise.all((await s.versions('report.py')).map((v) => s.version('report.py', v.id)))).some((v) => v.text === 'two\n'));
  await assert.rejects(() => s.read('../x.py'), code('bad_name'));
  kept.set('adhy.files.v1', 'not json');
  await s.make('tally.py', 'x');
  assert.equal(kept.get('adhy.files.v1.unreadable'), 'not json');
  // a full store drops old versions, never a file
  let limit = 700;
  const tight = browserStore({ getItem: storage.getItem, setItem: (k, v) => { if (String(v).length > limit) throw new Error('quota'); kept.set(k, String(v)); } });
  kept.clear();
  let base = (await tight.make('report.py', 'a\n')).file.hash;
  for (let i = 0; i < 12; i++) { base = (await tight.save('report.py', `line ${i}\n`, { base })).hash; await tight.keep('report.py'); }
  assert.equal((await tight.read('report.py')).text, 'line 11\n');
  limit = 10;
  await assert.rejects(() => tight.save('report.py', 'z'.repeat(50), { base }), code('full'));
});

test('.gitignore can be made, opened and edited; .env stays closed', () => {
  const { files, home } = make();
  const a = files.make('.gitignore', '.venv/\n', { folder: 'shop' });
  assert.equal(files.save('.gitignore', '.venv/\n.env\n', { folder: 'shop', base: a.file.hash }).saved, true);
  assert.equal(files.read('.gitignore', { folder: 'shop' }).text, '.venv/\n.env\n');
  writeFileSync(join(home, 'python', 'shop', '.env'), 'KEY=1\n');
  assert.deepEqual(files.tree({ folder: 'shop' }).entries.map((e) => [e.path, e.text]), [['.env', false], ['.gitignore', true]]);
  for (const bad of ['.env', '.gitignore/x.py', '.git/config.ini']) assert.throws(() => files.read(bad, { folder: 'shop' }), code('bad_name'), bad);
});
