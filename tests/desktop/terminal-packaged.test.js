// The terminal in a built, unsigned app: it opens, python3 -m venv and activate work (and, with ADHY_PIP=1, pip and
// pytest from PyPI), the door holds, quitting leaves nothing, and a next start ends what a killed app left.
// ADHY_APP=<built app> (dist/mac-arm64/Adhyayan.app); skipped without it. HOME and ADHY_HOME are temporary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserEnv } from '../tmp-browser.js';
import { _electron as electron } from 'playwright';
import { descendants, processTable } from '../../electron/processes.mjs';
import { tmp } from '../tmp.js';
import { collectCourse, packBytes, readPack } from '../../bridge/pack.mjs';
import { applyImport, removeCourse, readRegistry } from '../../bridge/install.mjs';
import { validator } from '../../tools/node.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BUILT = process.env.ADHY_APP ? resolve(ROOT, process.env.ADHY_APP) : null;
const EXE = BUILT?.endsWith('.app') ? join(BUILT, 'Contents', 'MacOS', 'Adhyayan') : BUILT;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; !(await f());) { if (Date.now() > end) throw new Error('waited too long'); await sleep(100); } };

async function launch(user) {
  const home = join(user, 'Adhyayan');
  const env = browserEnv({ ...process.env, HOME: user, ADHY_HOME: home, ADHY_PYTHON: '1', ADHY_CATALOG: 'http://127.0.0.1:1/none' });
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: EXE, args: [], env, timeout: 90000 });
  const page = await app.firstWindow();
  page.setDefaultTimeout(90000);
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\//);
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  await page.evaluate(async () => {
    const term = await import('./app/term.js');
    window.seen = {};
    term.onEvent((e) => { if (e.type === 'data') { window.seen[e.id] = (window.seen[e.id] || '') + e.data; term.ack(e.id, e.data.length); } });
    window.term = term;
  });
  return { app, page, home };
}
const open = (page, name, folder) => page.evaluate(async ([name, folder]) => {
  const t = await window.term.open('python', { name, folder });
  const a = await window.term.attach(t.id);
  window.seen[t.id] = a.backlog + (window.seen[t.id] || '');
  return t;
}, [name, folder]);
const type = (page, id, s) => page.evaluate(([id, s]) => window.term.write(id, s), [id, s]);
const said = (page, id) => page.evaluate((id) => (window.seen[id] || '').replace(/\x1b\][^\x07]*\x07|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[=>]|\x1b[()][0-9A-Za-z]/g, ''), id);
const run = async (page, id, line, re, ms) => { await type(page, id, `${line}\r`); await until(async () => re.test(await said(page, id)), ms); };

test('the built app’s terminal', { skip: !BUILT && 'set ADHY_APP to a built app', timeout: 600000 }, async () => {
  const user = tmp('adhy-termapp-');
  const lib = join(user, 'Adhyayan', 'library');
  mkdirSync(join(lib, 'courses'), { recursive: true });
  writeFileSync(join(lib, '.courses.json'), JSON.stringify({ format: 'adhy.installed/1', courses: { python: { source: 'catalogue', official: true, sha256: 'x', version: 1 }, mine: { source: 'file', sha256: 'y', version: 1 } } }));

  let { app, page, home } = await launch(user);
  const t0 = Date.now();
  const tab = await open(page, 'shop', 'shop');
  await until(async () => /shop \$ /.test(await said(page, tab.id)));
  console.log('first terminal, Python unpacked on the way:', Date.now() - t0, 'ms');

  // the door
  const refused = await page.evaluate(async () => {
    const code = async (f) => { try { await f(); return 'opened'; } catch (e) { return e.code; } };
    return {
      other: await code(() => window.term.open('mine', {})), none: await code(() => window.term.open(undefined, {})),
      out: await code(() => window.term.open('python', { folder: '../..' })),
      act: (await window.adhyDesktop.terminal.call('closeAll', {})).error.code,
      http: (await fetch('term/open')).status, node: typeof window.require, frames: document.querySelectorAll('iframe').length,
    };
  });
  assert.deepEqual(refused, { other: 'not_offered', none: 'not_offered', out: 'bad_folder', act: 'refused', http: 404, node: 'undefined', frames: 0 });

  await run(page, tab.id, 'python3 -c "import sys, ssl, sqlite3; print(sys.executable)"', /runtime\/python-3\.13\/bin\/python3/);
  await run(page, tab.id, 'python3 -m venv .venv && source .venv/bin/activate && echo act-$VIRTUAL_ENV', /act-\/.*shop\/\.venv/);
  if (process.env.ADHY_PIP === '1') {
    await run(page, tab.id, 'python -m pip install pytest==9.2.0', /Successfully installed[^\n]*pytest-9\.2\.0/, 240000);
    writeFileSync(join(home, 'python', 'shop', 'test_a.py'), 'def test_a():\n    assert True\n');
    await run(page, tab.id, 'python -m pytest', /1 passed/);
  }

  // left running while the app quits: a server, and one that stepped away into the background
  writeFileSync(join(home, 'python', 'shop', 'stay.py'), 'import os, sys, time, signal\nsignal.signal(signal.SIGHUP, signal.SIG_IGN)\nopen(sys.argv[1], "w").write(str(os.getpid()))\ntime.sleep(300)\n');
  await type(page, tab.id, 'nohup python3 stay.py back.pid >/dev/null 2>&1 & python3 stay.py front.pid\r');
  const pidOf = (n) => join(home, 'python', 'shop', `${n}.pid`);
  await until(() => existsSync(pidOf('front')) && existsSync(pidOf('back')));
  await sleep(500);
  let pids = ['front', 'back'].map((n) => +readFileSync(pidOf(n), 'utf8'));
  let under = descendants(app.process().pid, processTable());
  await app.close();
  await sleep(500);
  assert.deepEqual([...pids, ...under].filter(alive), [], 'quitting left nothing');

  // the app is killed: what its terminals had goes with their pipes, the rest at the next start
  ({ app, page } = await launch(user));
  const two = await open(page, 'shop', 'shop');
  await until(async () => /shop \$ /.test(await said(page, two.id)));
  for (const n of ['front', 'back']) writeFileSync(pidOf(n), '');
  await type(page, two.id, 'nohup python3 stay.py back.pid >/dev/null 2>&1 & python3 stay.py front.pid\r');
  await until(() => readFileSync(pidOf('front'), 'utf8') && readFileSync(pidOf('back'), 'utf8'));
  await sleep(500);
  pids = ['front', 'back'].map((n) => +readFileSync(pidOf(n), 'utf8'));
  process.kill(app.process().pid, 'SIGKILL');
  await sleep(2500);
  console.log('alive 2.5 s after SIGKILL of the app:', pids.filter(alive).length, 'of 2');
  ({ app } = await launch(user));
  await sleep(1000);
  assert.deepEqual(pids.filter(alive), [], 'the next start ended them');
  await app.close();
});

// A course that is not official, in the built app: the system's dialog (stubbed here, in the main process, where no
// page can reach), one yes for Run and the terminal, No across a reload and a second window, Run going on in the page,
// and the memory of it, and of the tick, across restarts.
test('the built app asks before anything runs once it has shown a course that is not official', { skip: !BUILT && 'set ADHY_APP to a built app', timeout: 600000 }, async () => {
  const user = tmp('adhy-termask-');
  const lib = join(user, 'Adhyayan', 'library');
  mkdirSync(join(lib, 'courses'), { recursive: true });
  const SOURCE = join(ROOT, 'tests', 'fixtures', 'content');
  const id = JSON.parse(readFileSync(join(SOURCE, 'courses', 'index.json'), 'utf8')).courses[0];
  const validate = await validator();
  applyImport(lib, readPack(packBytes(collectCourse(SOURCE, id)), { validate }), { code: ROOT, source: 'file' });
  const reg = readRegistry(lib);
  reg.courses.python = { source: 'catalogue', official: true, sha256: 'x', version: 1 };
  writeFileSync(join(lib, '.courses.json'), JSON.stringify(reg));

  const stub = (app, response, tick = false) => app.evaluate(({ dialog }, a) => {
    global.asked = [];
    dialog.showMessageBox = async (_w, box) => { global.asked.push(box); return { response: a.response, checkboxChecked: a.tick }; };
  }, { response, tick });
  const asked = (app) => app.evaluate(() => global.asked.map((b) => b.message));
  const ready = (page) => page.evaluate(async () => {
    window.term = await import('./app/term.js');
    window.py = await import('./app/py.js');
    window.real = await import('./app/py-real.js');
  });
  const tryOpen = (page) => page.evaluate(async () => { try { await window.term.open('python', { name: 'a', folder: 'a' }); return 'opened'; } catch (e) { return e.code; } });
  // Run as a lesson does it: the computer's Python when it may be used; → [what was printed, the engine after]
  const run = (page, code) => page.evaluate(async (code) => {
    if (await window.real.connect('python')) window.py.useEngine(window.real);
    let out = '';
    await new Promise((done) => window.py.startRun({ file: 'a.py', code, where: 'practice', given: [], trace: false }, (e) => { if (e.type === 'out') out += e.text; if (e.type === 'end') done(); }));
    return [out.trim(), window.py.engine().kind];
  }, code);
  const WHERE = 'import sys; print(sys.platform)';

  let { app, page } = await launch(user);
  await ready(page);
  await stub(app, 0, true);
  assert.equal((await asked(app)).length, 0, 'opening the app asks nothing');
  assert.deepEqual(await run(page, WHERE), ['emscripten', 'pyodide'], 'No: the same Run, in the page');
  assert.equal(await page.getByTestId('py-closed').count(), 1);
  assert.equal(await tryOpen(page), 'closed_by_you');
  await page.reload();
  await page.locator('.topbar .brand').waitFor({ state: 'attached' });
  await ready(page);
  assert.deepEqual(await run(page, WHERE), ['emscripten', 'pyodide']);
  assert.equal(await tryOpen(page), 'closed_by_you', 'still closed after a reload');
  assert.equal(await page.evaluate(() => window.open(location.href)), null, 'no second window');
  assert.equal(app.windows().length, 1);
  assert.equal((await asked(app)).length, 1, 'asked once');
  await app.close();

  // yes, with the tick (a no is never remembered, whatever the tick said)
  ({ app, page } = await launch(user));
  await ready(page);
  await stub(app, 1, true);
  assert.deepEqual(await run(page, WHERE), ['darwin', 'real']);
  assert.equal(await tryOpen(page), 'opened');
  assert.deepEqual(await asked(app), ['May programs run on this computer?'], 'one question for both');
  await app.close();
  ({ app, page } = await launch(user));
  await ready(page);
  await stub(app, 0);
  assert.equal(await tryOpen(page), 'opened');
  assert.deepEqual(await run(page, WHERE), ['darwin', 'real']);
  assert.deepEqual(await asked(app), [], 'not asked again');
  await app.close();

  // a file changed on disk: asked again. The course removed: what it showed is remembered, and less does not ask
  appendFileSync(join(lib, 'courses', id, 'course.json'), ' ');
  ({ app, page } = await launch(user));
  await ready(page);
  await stub(app, 0);
  assert.equal(await tryOpen(page), 'closed_by_you');
  assert.equal((await asked(app)).length, 1);
  await app.close();
  removeCourse(lib, id);
  ({ app, page } = await launch(user));
  await ready(page);
  await stub(app, 0);
  assert.equal(await tryOpen(page), 'opened');
  assert.deepEqual(await asked(app), []);
  await app.close();
});
