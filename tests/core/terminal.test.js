// The terminals inside the desktop app (bridge/terminal.mjs, electron/terminal.mjs, app/term.js): names, the
// environment, the one door to them, and real shells in real pseudo-terminals. The real ones need the app's Python
// (npm run vendor) and macOS or Linux; skipped, saying so, where it is not there. No test reaches the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync, mkdirSync, symlinkSync, renameSync, readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPythonHome, findArchive, alive } from '../../bridge/python-home.mjs';
import { createTerminals, folderParts, okLine, okName, makeFolder, terminalEnv, shellFor, venvProblem, marked, MAX_TABS } from '../../bridge/terminal.mjs';
import { setupTerminals } from '../../electron/terminal.mjs';
import { cleanLine } from '../../app/term.js';
import { readManifest } from '../../tools/vendor.mjs';
import { tmp } from '../tmp.js';

const CODE = fileURLToPath(new URL('../../', import.meta.url));
const unix = process.platform !== 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('folders and tab names are plain ones; nothing leaves <home>/python', () => {
  assert.deepEqual(folderParts(''), []);
  assert.deepEqual(folderParts('dbwork'), ['dbwork']);
  assert.deepEqual(folderParts('reports/tests'), ['reports', 'tests']);
  for (const bad of ['..', '../x', 'a/../..', '/etc', 'a//b', 'a\\b', 'C:\\x', '~', '.ssh', 'a/b/c/d', 'x\ny', 'a ', 'a.', 7, {}, 'a;rm -rf /', '$(id)', '-x']) assert.throws(() => folderParts(bad), /folder/, String(bad));
  assert.ok(okName('shop') && okName('kiosk 2') && !okName('a/b') && !okName('x'.repeat(31)) && !okName('\x1b]0;x\x07'));
});

test('a folder that is a link is refused', { skip: !unix }, () => {
  const home = tmp('adhy-term-');
  mkdirSync(join(home, 'python'), { recursive: true });
  symlinkSync('/etc', join(home, 'python', 'out'));
  assert.throws(() => makeFolder(home, 'out'), /link/);
  assert.equal(makeFolder(home, 'shop'), join(home, 'python', 'shop'));
});

test('a line from a lesson can press no key', () => {
  for (const good of ['python3 add.py tea 30', 'python3 show.py "lunch with Meena" 240', 'echo ₹']) { assert.ok(okLine(good), good); assert.equal(cleanLine(`${good}\n`), good); }
  for (const bad of ['rm -rf x\n', 'a\rb', 'a\x03', '\x1b[A', 'a\tb', 'a\u2028b', 'a\u0085b', 'a\u202eb', '', 'x'.repeat(501), 7]) assert.equal(okLine(bad), false, JSON.stringify(bad));
  assert.equal(cleanLine('a\nb'), null);
});

test('the environment of a terminal: our Python first, nothing of the app’s own, no start-up hooks of the shell', () => {
  const base = { PATH: '/usr/bin', HOME: '/h', ADHY_BRIDGE_TOKEN: 's', ADHY_HOME: '/h/A', PYTHONHOME: '/x', PYTHONPATH: '/x', NODE_OPTIONS: '-r x', ELECTRON_RUN_AS_NODE: '1', VIRTUAL_ENV: '/v', ZDOTDIR: '/z', BASH_ENV: '/b', PROMPT_COMMAND: 'x', CONDA_PREFIX: '/c', EDITOR: 'vim' };
  const env = terminalEnv({ base, pythonDir: '/r/python-3.13', side: '/r/terminal/ab', mark: 'm', platform: 'darwin', shellPath: '/bin/zsh' });
  assert.equal(env.PATH, '/r/python-3.13/bin:/usr/bin');
  assert.equal(env.ZDOTDIR, '/r/terminal/ab');
  assert.equal(env.PIP_REQUIRE_VIRTUALENV, '1');
  assert.equal(env.EDITOR, 'vim');
  assert.equal(env.HOME, '/h');
  for (const k of ['ADHY_BRIDGE_TOKEN', 'ADHY_HOME', 'PYTHONHOME', 'PYTHONPATH', 'NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'VIRTUAL_ENV', 'BASH_ENV', 'PROMPT_COMMAND', 'CONDA_PREFIX']) assert.equal(env[k], undefined, k);
});

test('the shell: the system’s usual one; on Windows PowerShell, or Command Prompt when asked', () => {
  const has = (p) => p === '/bin/zsh' || p === '/bin/bash';
  assert.equal(shellFor({ platform: 'darwin', env: {}, side: '/s', exists: has }).name, 'zsh');
  assert.equal(shellFor({ platform: 'linux', env: {}, side: '/s', exists: has }).name, 'bash');
  assert.equal(shellFor({ platform: 'linux', env: { SHELL: '/usr/bin/zsh' }, side: '/s', exists: has }).name, 'zsh');
  assert.equal(shellFor({ platform: 'darwin', env: { SHELL: '/opt/homebrew/bin/fish' }, side: '/s', exists: has }).name, 'zsh');
  assert.equal(shellFor({ platform: 'win32', env: {}, side: 'C:\\s' }).name, 'powershell');
  assert.equal(shellFor({ platform: 'win32', kind: 'cmd', env: {}, side: 'C:\\s' }).name, 'cmd');
});

// ── the door ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test('the door: only our own window’s top frame at our own address, only an official course, no other act', async () => {
  const handlers = {};
  const mainFrame = { url: 'http://127.0.0.1:1/#/x' };
  const contents = { mainFrame, getURL: () => mainFrame.url, send: () => {}, on: () => {} };
  const win = { webContents: contents, isDestroyed: () => false };
  let prepared = 0;
  const server = { python: { enabled: true, official: (c) => c === 'python', home: { prepare: async () => { prepared += 1; throw new Error('not in this test'); } } } };
  const terminals = setupTerminals({ app: { on: () => {} }, ipcMain: { handle: (n, f) => { handlers[n] = f; } }, getWindow: () => win, sameOrigin: (u) => u.startsWith('http://127.0.0.1:1/'), server, home: tmp('adhy-door-'), code: CODE, log: () => {} });
  const call = (e, act, args) => handlers['adhy:term'](e, act, args);
  const ours = { sender: contents, senderFrame: mainFrame };
  assert.deepEqual(Object.keys(handlers), ['adhy:term']);
  for (const e of [{ sender: contents, senderFrame: { url: mainFrame.url } }, { sender: {}, senderFrame: mainFrame }, { sender: contents, senderFrame: null }]) assert.equal((await call(e, 'list', {})).error.code, 'refused');
  mainFrame.url = 'https://evil.example/';
  assert.equal((await call(ours, 'open', { course: 'python' })).error.code, 'refused');
  mainFrame.url = 'http://127.0.0.1:1/#/x';
  for (const act of ['constructor', '__proto__', 'toString', 'closeAll', 'spawn', undefined]) assert.equal((await call(ours, act, {})).error.code, 'refused', String(act));
  for (const course of ['mine', undefined, ['python'], 'python/../x']) assert.equal((await call(ours, 'open', { course })).error.code, 'not_offered');
  assert.equal((await call(ours, 'offered', { course: 'python' })).ok, true);
  server.python.enabled = false;
  assert.equal((await call(ours, 'open', { course: 'python' })).error.code, 'not_offered');
  assert.equal(prepared, 0, 'nothing was set up or started');
  assert.equal(terminals.running(), false);
});

test('there is no way in over the network: the bridge has no terminal route', () => {
  for (const f of ['bridge/server.mjs', 'bridge/start.mjs']) assert.doesNotMatch(readFileSync(join(CODE, f), 'utf8'), /terminal|\/term\b/i, f);
  assert.doesNotMatch(readFileSync(join(CODE, 'app/views/terminal.js'), 'utf8'), /useRoute|location\.(hash|search)|URLSearchParams/, 'nothing is taken from the address');
});

// ── real shells ──────────────────────────────────────────────────────────────────────────────────────────────────────
const manifest = readManifest().python;
const target = `${process.platform}-${process.arch}`;
const archive = unix && manifest.targets[target] && findArchive({ code: CODE, resources: null });
if (!archive && process.env.ADHY_PY_REQUIRE === '1' && unix) test('the real Python is here', () => assert.fail('run npm run vendor first'));

describe('with real shells', { skip: !archive && 'needs macOS or Linux and npm run vendor', concurrency: false }, () => {
  let base, home, python, T, events, userHome;
  const out = new Map(); // id → everything it showed
  const plain = (id) => (out.get(id) || '').replace(/\x1b\][^\x07]*\x07|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[=>]|\x1b[()][0-9A-Za-z]/g, '').replace(/ +\r/g, '\r').replace(/\r/g, '');
  const until = async (id, re, ms = 30000, from = 0) => {
    for (const end = Date.now() + ms; ;) {
      const t = plain(id).slice(from);
      if (re.test(t)) return t;
      if (Date.now() > end) throw new Error(`no ${re} in:\n${t.slice(-1500)}`);
      await sleep(30);
    }
  };
  const run = async (tab, line, re = /\$ $/) => { const from = plain(tab.id).length; T.write(tab.id, `${line}\r`); return until(tab.id, re, 60000, from + line.length); };
  const open = async (spec) => { const t = await T.open(spec); const a = T.attach(t.id); out.set(t.id, (out.get(t.id) || '') + a.backlog); if (!t.reused) await until(t.id, /\$ /); return t; };
  const make = (extra = {}) => createTerminals({ home, code: CODE, python, env: base, emit: (e) => { events.push(e); if (e.type === 'data') { out.set(e.id, (out.get(e.id) || '') + e.data); T.ack(e.id, e.data.length); } }, pollMs: 150, ...extra });

  before(async () => {
    userHome = tmp('adhy-user-');
    home = join(userHome, 'Adhyayan');
    writeFileSync(join(userHome, '.zshrc'), 'echo THEIR-ZSHRC; export PATH=/nowhere\n');
    writeFileSync(join(userHome, '.zshenv'), 'echo THEIR-ZSHENV\n');
    writeFileSync(join(userHome, '.bashrc'), 'echo THEIR-BASHRC\n');
    base = { ...process.env, HOME: userHome, ADHY_BRIDGE_TOKEN: 'secret' };
    python = createPythonHome({ home, pin: { ...manifest.targets[target], release: manifest.release }, archive });
    await python.prepare();
    events = [];
    T = make();
  });
  after(async () => { await T?.closeAll(); python?.close(); });

  test('a shell in the folder, with the app’s Python, a short prompt and nothing of the learner’s own start files', async () => {
    const t = await open({ folder: 'mycommand', cols: 200, rows: 40 });
    assert.equal(t.name, 'mycommand');
    assert.equal(t.path, join(home, 'python', 'mycommand'));
    assert.match(plain(t.id), /mycommand \$ /);
    assert.doesNotMatch(plain(t.id), /THEIR/);
    assert.match(await run(t, 'command -v python3 python pip'), new RegExp(`${python.dir}/bin/python3\n${python.dir}/bin/python\n${python.dir}/bin/pip`));
    assert.match(await run(t, 'echo "[$ADHY_BRIDGE_TOKEN$ADHY_HOME$PYTHONPATH]"'), /^\s*\[\]$/m);
    assert.match(await run(t, 'stty size'), /40 200/);
    T.resize(t.id, 90, 20);
    await sleep(100);
    assert.match(await run(t, 'stty size'), /20 90/);
    assert.match(await run(t, 'yes | head -1; echo done-pipe', /done-pipe\n[\s\S]*\$ $/), /^y\ndone-pipe/m); // SIGPIPE is the shell's own, not Python's ignored one
    writeFileSync(join(t.path, 'from-editor.py'), 'print("from the editor")\n');
    assert.match(await run(t, 'python3 from-editor.py'), /from the editor/);
    await run(t, 'echo terminal-wrote > from-terminal.txt');
    assert.equal(readFileSync(join(t.path, 'from-terminal.txt'), 'utf8'), 'terminal-wrote\n');
  });

  test('the size the page gives at once, while the shell is still starting, is the one that stays', async () => {
    const tabs = await Promise.all(['size1', 'size2', 'size3'].map((name) => T.open({ folder: 'mycommand', name, cols: 200, rows: 40 }).then((t) => { T.attach(t.id); T.resize(t.id, 61, 17); return t; })));
    for (const t of tabs) { await until(t.id, /\$ /); assert.match(await run(t, 'stty size'), /17 61/); await T.close(t.id, { force: true }); }
  });

  test('input(), the >>> prompt, Ctrl+C and arrow keys work as in any terminal', async () => {
    const t = await open({ folder: 'mycommand' });
    assert.equal(t.reused, true);
    await run(t, 'python3 -c \'print("Hi", input("Name? "))\'', /Name\? $/);
    assert.match(await run(t, 'Meera ₹'), /Hi Meera ₹/);
    await run(t, 'python3', />>> $/);
    assert.match(await run(t, '450 + 510', />>> $/), /960/);
    await run(t, 'exit()');
    await run(t, 'python3 -c "import time; print(1, flush=True); time.sleep(60)"', /1\n/);
    const from = plain(t.id).length;
    T.write(t.id, '\x03');
    assert.match(await until(t.id, /\$ $/, 10000, from), /KeyboardInterrupt/);
    await run(t, 'echo again');
    assert.match(await run(t, '\x1b[A'), /\nagain\n/);
  });

  test('a line from a lesson is typed and not run; pressing twice does not double it', async () => {
    const t = await open({ folder: 'mycommand' });
    T.insert(t.id, 'echo sent-$((1+1))');
    T.insert(t.id, 'echo sent-$((1+1))');
    await sleep(300);
    assert.doesNotMatch(plain(t.id), /sent-2/);
    assert.match(await run(t, ''), /sent-2/);
    assert.doesNotMatch(plain(t.id), /sent-2echo/);
    assert.throws(() => T.insert(t.id, 'echo no\r'), /one plain line/);
  });

  test('several at once; busy is shown; closing asks first; then everything started in it ends, also what stepped away', async () => {
    const shop = await open({ name: 'shop', folder: 'dbwork' });
    const kiosk = await open({ name: 'kiosk', folder: 'dbwork' });
    assert.notEqual(shop.id, kiosk.id);
    writeFileSync(join(shop.path, 'stay.py'), 'import os, sys, time, signal\nsignal.signal(signal.SIGHUP, signal.SIG_IGN)\nopen(sys.argv[1], "w").write(str(os.getpid()))\ntime.sleep(300)\n');
    await run(shop, 'python3 stay.py a.pid & nohup python3 stay.py b.pid >/dev/null 2>&1 & python3 -c "import os,time; os.fork() or (os.setsid(), os.fork() or os.execvp(\'python3\', [\'python3\', \'stay.py\', \'c.pid\']))"');
    await sleep(500);
    T.write(shop.id, 'python3 stay.py d.pid\r');
    for (let i = 0; i < 100 && !['a', 'b', 'c', 'd'].every((n) => existsSync(join(shop.path, `${n}.pid`))); i++) await sleep(50);
    await sleep(500);
    const pids = ['a', 'b', 'c', 'd'].map((n) => +readFileSync(join(shop.path, `${n}.pid`), 'utf8'));
    assert.equal(T.list().find((x) => x.id === shop.id).busy, true);
    assert.equal(T.list().find((x) => x.id === kiosk.id).busy, false);
    const asked = await T.close(shop.id);
    assert.equal(asked.closed, false);
    assert.ok(asked.running);
    assert.ok(pids.every(alive), 'asking ends nothing');
    assert.deepEqual(await T.close(shop.id, { force: true }), { closed: true });
    await sleep(200);
    assert.deepEqual(pids.filter(alive), []);
    assert.deepEqual(await T.close(kiosk.id), { closed: true }, 'an idle one closes without asking');
  });

  test('a shell that is left with exit: the tab says ended, and opening it again starts a new one', async () => {
    const t = await open({ name: 'bye' });
    T.write(t.id, 'exit 3\r');
    for (let i = 0; i < 200 && !T.list().find((x) => x.id === t.id).ended; i++) await sleep(30);
    assert.equal(T.list().find((x) => x.id === t.id).code, 3);
    assert.equal(T.write(t.id, 'x'), false);
    const again = await open({ name: 'bye' });
    assert.notEqual(again.id, t.id);
    await T.close(again.id, { force: true });
  });

  test('a flood that nobody has drawn yet is held, and Ctrl+C still gets through', async () => {
    let seen = 0;
    const F = make({ emit: (e) => { if (e.type === 'data') seen += e.data.length; } }); // never acks
    const t = await F.open({ name: 'flood' });
    F.attach(t.id);
    await sleep(500);
    F.write(t.id, 'yes\r');
    await sleep(1500);
    const held = seen;
    await sleep(700);
    assert.equal(seen, held, 'reading stopped');
    assert.ok(held < 1_000_000, `${held} characters`);
    F.write(t.id, '\x03');
    await sleep(200);
    F.ack(t.id, seen);
    for (let i = 0; i < 300 && seen === held; i++) await sleep(20);
    F.ack(t.id, seen);
    await sleep(800);
    assert.deepEqual(await F.close(t.id), { closed: true }, 'the shell is at its prompt again');
    await F.closeAll();
  });

  test('bash (Linux’s usual shell): the same folder, prompt, Python and line, and none of the learner’s .bashrc', async () => {
    const B = createTerminals({ home, code: CODE, python, env: { ...base, SHELL: '/bin/bash' }, emit: (e) => { if (e.type === 'data') out.set(e.id, (out.get(e.id) || '') + e.data); } });
    const t = await B.open({ name: 'sh', folder: 'sh' });
    assert.equal(t.shell, 'bash');
    out.set(t.id, B.attach(t.id).backlog);
    await until(t.id, /sh \$ /);
    B.insert(t.id, 'command -v python3; echo nope');
    B.insert(t.id, 'command -v python3; python3 -V');
    B.write(t.id, '\r');
    const said = await until(t.id, /Python 3\.13[\s\S]*\$ $/);
    assert.match(said, new RegExp(`${python.dir}/bin/python3\n`));
    assert.doesNotMatch(said, /THEIR|nope\n/);
    await B.closeAll();
  });

  test('no more than eight, and a name or folder that is not plain opens nothing', async () => {
    for (const bad of [{ folder: '../..' }, { folder: '/etc' }, { name: 'a/b' }, { name: '$(touch /tmp/x)' }]) await assert.rejects(T.open(bad), /folder|name/);
    const F = make({ emit: () => {} });
    for (let i = 0; i < MAX_TABS; i++) await F.open({ name: `t${i}` });
    await assert.rejects(F.open({ name: 'one more' }), /close one first/);
    await F.closeAll();
    await assert.rejects(F.open({ name: 'late' }), /closing/);
  });

  test('a .venv: it holds when the app’s Python is replaced in place; a moved folder is told plainly, and --clear mends it', async () => {
    const t = await open({ name: 'v', folder: 'proj' });
    assert.equal(t.notice, null);
    await run(t, 'python3 -m venv .venv && source .venv/bin/activate', /\(\.venv\).*\$ $/);
    assert.equal(venvProblem(t.path), null);
    await T.close(t.id, { force: true });
    // an update of the app: a new build unpacked beside the old one and swapped into the same place
    renameSync(python.dir, `${python.dir}.was`);
    renameSync(`${python.dir}.was`, python.dir);
    assert.equal(venvProblem(t.path), null);
    renameSync(t.path, join(home, 'python', 'proj2'));
    const moved = await open({ name: 'v', folder: 'proj2' });
    assert.match(moved.notice, /moved or renamed[\s\S]*venv --clear \.venv/);
    await run(moved, 'python3 -m venv --clear .venv');
    assert.equal(venvProblem(moved.path), null);
    writeFileSync(join(moved.path, '.venv', 'pyvenv.cfg'), 'home = /gone/python/bin\n');
    assert.match(venvProblem(moved.path), /no longer there/);
    await T.close(moved.id, { force: true });
  });

  test('a package cannot land in the app’s own Python by mistake', async () => {
    const t = await open({ name: 'p' });
    assert.match(await run(t, 'pip install nothing-here'), /Could not find an activated virtualenv/);
    await T.close(t.id);
  });

  test('closing all leaves nothing; the next start ends what a killed app left', async () => {
    const F = make({ emit: () => {} });
    const t = await F.open({ name: 'q', folder: 'q' });
    await sleep(500);
    F.write(t.id, 'python3 -c "import os,time; open(\'p\',\'w\').write(str(os.getpid())); time.sleep(300)"\r');
    for (let i = 0; i < 100 && !existsSync(join(t.path, 'p')); i++) await sleep(50);
    await sleep(100);
    const pid = +readFileSync(join(t.path, 'p'), 'utf8');
    const mark = marked().find((m) => m.pid === pid).mark;
    await F.closeAll();
    assert.equal(alive(pid), false);
    // as if the app had been killed: a program still carrying the mark, its app process gone
    const dead = spawn(process.execPath, ['-e', '0']);
    await new Promise((r) => dead.once('exit', r));
    const [tag, , id] = mark.split(':');
    const left = spawn(join(python.dir, 'bin', 'python3'), ['-c', 'import time; time.sleep(300)'], { env: { ADHYAYAN_TERMINAL: `${tag}:${dead.pid}:${id}` }, stdio: 'ignore', detached: true });
    const stranger = spawn(join(python.dir, 'bin', 'python3'), ['-c', 'import time; time.sleep(300)'], { env: { ADHYAYAN_TERMINAL: `00000000:${dead.pid}:${id}` }, stdio: 'ignore', detached: true });
    await sleep(500);
    const G = make({ emit: () => {} });
    await sleep(500);
    assert.equal(alive(left.pid) && left.exitCode === null && left.signalCode === null, false, 'ours is ended');
    assert.equal(stranger.signalCode, null, 'another learner folder’s is left alone');
    stranger.kill('SIGKILL');
    await G.closeAll();
  });
});
