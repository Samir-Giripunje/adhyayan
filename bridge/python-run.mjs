// Runs Python on this computer for the page (the contract: authoring RUN-CONTRACT.md, app/py-real.js). One program at a
// time, and one >>> prompt beside it.
//
//   run      where:'mine' runs his file in its folder (<home>/python/<folder>/, reports when none is named), with that
//            folder's .venv if it has one of the app's making; 'practice' in a throwaway one. A file
//            that is there is never written; one that is missing is made from `code`. The program is started as
//            `python3 report.py` would start it, with bridge/python-side/sitecustomize.py telling what happens down a
//            fourth pipe. Events are handed on in batches. After 5,000 printed lines we stop reading, so the program
//            waits (no processor time) until more() or stop(). Stop interrupts, and after 1 s ends the whole process
//            group. There is no time limit; after 10 s one `long` event says it is still going.
//   check    the named tests again, in a temporary copy of the folder as it was before his run, his typed answers given
//            again, ended after 8 s. The harness is the Pyodide worker's own (app/py-worker.js), so both judge alike.
//   prompt   python -i over pipes.
//
// Nothing is left running: close() ends everything, the helper ends its program when its pipe breaks, and what a killed
// app left behind (<home>/runtime/running.json) is ended at the next start.
import { spawn, execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, realpathSync, renameSync, lstatSync } from 'node:fs';
import { mkdir, writeFile, readFile, readdir, stat, copyFile, rm, mkdtemp } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import { tmpdir, homedir } from 'node:os';
import { dirname, join, sep, delimiter } from 'node:path';
import { PythonError, pythonEnv, alive } from './python-home.mjs';
import { makeFolder, venvProblem } from './terminal.mjs';
import { closedDir, folderList, pathList, validPath } from '../app/core/files.js';
import { runOf } from '../app/core/command.js';

export const PAUSE_LINES = 5000;
export const PAUSE_CHARS = 1_000_000;
export const LONG_MS = 10_000;
export const STOP_MS = 1000;
export const CHECK_MS = 8000;
const BATCH_MS = 16;
const PROMPT_SETTLE_MS = 40;
const SNAPSHOT_MAX = 50 * 1024 * 1024;
const SNAPSHOT_FILE_MAX = 5 * 1024 * 1024;
const SNAPSHOT_FILES = 2000;
const NAME = /^(?!\.)[\p{L}\p{M}\p{N} _.-]{1,80}(\/(?!\.)[\p{L}\p{M}\p{N} _.-]{1,80})?$/u;

export const safeName = (name) => typeof name === 'string' && NAME.test(name) && !name.split('/').some((p) => p === '..' || p === '.' || /[ .]$/.test(p));

function checkFiles({ file, given = [], starter = null, where = 'practice' }) {
  const bad = (m) => new PythonError('bad_request', m);
  // the file may lie in a folder of its own (tests/test_x.py, stall/receipt.py): plain names only, as the app writes
  // them; \"..\", a path from the root and a backslash are not names
  if (where === 'mine' ? !validPath(file) || !file.endsWith('.py') : !safeName(file) || !file.endsWith('.py')) throw bad('that is not a file name Python can run here');
  if (!Array.isArray(given) || given.length > 20 || !given.every((g) => safeName(g?.name) && typeof g.code === 'string' && g.name !== file)) throw bad('the given files are not right');
  if (starter != null && !given.some((g) => g.name === starter && starter.endsWith('.py') && !starter.includes('/'))) throw bad('the given program to start is not among the given files');
}

// ── processes ────────────────────────────────────────────────────────────────────────────────────────────────────────
const windows = process.platform === 'win32';

// Ends a program and everything it started. Unix: the process group (we start each as its leader). Windows: the tree.
export function killTree(pid, signal = 'SIGKILL') {
  if (!pid) return;
  if (windows) { try { execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000, windowsHide: true }); } catch { /* gone */ } return; }
  try { process.kill(-pid, signal); } catch { try { process.kill(pid, signal); } catch { /* gone */ } }
}

const commandOf = (pid) => new Promise((resolve) => {
  const [cmd, args] = windows
    ? ['powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${+pid}).Path`]]
    : ['ps', ['-p', String(+pid), '-o', 'command=']];
  execFile(cmd, args, { timeout: 5000, windowsHide: true }, (e, out) => resolve(e ? '' : String(out)));
});

// ── what one program says, batched and held ──────────────────────────────────────────────────────────────────────────
// Raw items go in with push(); `emit(events)` gets them in order, at most one batch per 16 ms, neighbouring prints
// joined. After PAUSE_LINES printed lines it holds: hold(true) stops the reading, and the rest waits for more().
function channel({ emit, hold, lines = PAUSE_LINES, chars = PAUSE_CHARS }) {
  const queue = [];
  let batch = [], timer = null, paused = false, printed = 0, limit = lines, sent = 0, charLimit = chars, muted = false, total = 0, open = false;
  const flush = () => { clearTimeout(timer); timer = null; if (batch.length) { const b = batch; batch = []; emit(b); } };
  const soon = () => { timer ||= setTimeout(flush, BATCH_MS); };
  const add = (ev) => {
    const last = batch.at(-1);
    if (ev.type === 'out' && last?.type === 'out' && last.stream === ev.stream && last.line === ev.line && last.from === ev.from && last.text.length < 65536) last.text += ev.text;
    else batch.push(ev.type === 'out' ? { ...ev } : ev);
    soon();
  };
  const drain = () => {
    while (queue.length && !paused) {
      const ev = queue.shift();
      if (ev.type !== 'out') { add(ev); continue; }
      if (muted && ev.stream === 'o') continue;
      let text = ev.text, cut = -1;
      for (let at = text.indexOf('\n'), n = printed; at >= 0; at = text.indexOf('\n', at + 1)) if (++n >= limit) { cut = at + 1; break; }
      if (cut < 0 && sent + text.length > charLimit) cut = Math.max(1, charLimit - sent);
      if (cut >= 0 && cut < text.length) { queue.unshift({ ...ev, text: text.slice(cut) }); text = text.slice(0, cut); }
      const n = count(text);
      printed += n;
      total += n;
      if (text) open = !text.endsWith('\n');
      sent += text.length;
      add({ ...ev, text });
      if (printed >= limit || sent >= charLimit) { paused = true; add({ type: 'pause', lines: total }); hold(true); flush(); }
    }
  };
  return {
    push(ev) { queue.push(ev); drain(); },
    more() { if (!paused) return; paused = false; limit += lines; charLimit += chars; hold(false); drain(); },
    // Stop: what is still held is not shown; what Python says as it ends still is.
    release() { muted = true; queue.splice(0, queue.length, ...queue.filter((e) => e.type !== 'out' || e.stream === 'e')); if (paused) { paused = false; printed = sent = 0; hold(false); } drain(); },
    unmute() { muted = false; },
    get paused() { return paused; },
    get lines() { return total + (open ? 1 : 0); },
    finish(ev) { paused = false; drain(); if (ev) add(ev); flush(); },
  };
}
const count = (s) => { let n = 0; for (let at = s.indexOf('\n'); at >= 0; at = s.indexOf('\n', at + 1)) n++; return n; };

const readLines = (stream, on) => {
  const dec = new StringDecoder('utf8');
  let rest = '';
  stream.on('data', (chunk) => {
    const parts = (rest + dec.write(chunk)).split('\n');
    rest = parts.pop();
    for (const p of parts) if (p) on(p);
  });
};
const readText = (stream, on) => {
  const dec = new StringDecoder('utf8');
  stream.on('data', (chunk) => { const t = dec.write(chunk).replace(/\r\n/g, '\n'); if (t) on(t); });
};

export function createPyService({ home, code: codeRoot, python, log = () => {}, longMs = LONG_MS, checkMs = CHECK_MS, stopMs = STOP_MS, pauseLines = PAUSE_LINES }) {
  const live = new Set(); // every child, so close() ends them all
  let current = null, repl = null, snapshot = null, checks = Promise.resolve(), closed = false;
  const tag = () => randomBytes(5).toString('hex');
  const serviceId = tag();
  const noteFile = () => join(python.runtime, 'running.json');
  const note = () => {
    try {
      mkdirSync(python.runtime, { recursive: true });
      const tmp = `${noteFile()}.${process.pid}.tmp`;
      let others = [];
      try { others = JSON.parse(readFileSync(noteFile(), 'utf8')).filter((n) => n.by !== serviceId && alive(n.pid)); } catch { /* none yet */ }
      writeFileSync(tmp, JSON.stringify([...others, ...[...live].map((c) => ({ pid: c.pid, owner: process.pid, by: serviceId }))]));
      renameSync(tmp, noteFile());
    } catch { /* best effort */ }
  };

  // What an app that was killed left running: ended now, if the number still belongs to our Python.
  async function sweep() {
    let list = [];
    try { list = JSON.parse(readFileSync(noteFile(), 'utf8')); } catch { return; }
    for (const { pid, owner } of Array.isArray(list) ? list : []) {
      if (!Number.isInteger(pid) || (owner !== process.pid && Number.isInteger(owner) && alive(owner))) continue;
      if (alive(pid) && (await commandOf(pid)).includes(python.dir)) { killTree(pid); log(`[python] ended a program left from before (${pid})`); }
    }
  }
  const swept = sweep();

  // The helper and the check harness, written outside the app's archive, where Python can read them.
  let sideDir = null;
  function side() {
    if (sideDir && existsSync(join(sideDir, 'check.py'))) return sideDir;
    const helper = readFileSync(join(codeRoot, 'bridge', 'python-side', 'sitecustomize.py'), 'utf8');
    const harness = /\nconst HARNESS = `\n([\s\S]*?)\n`;\n/.exec(readFileSync(join(codeRoot, 'app', 'py-worker.js'), 'utf8'))?.[1];
    if (!harness) throw new PythonError('broken', 'the check harness is missing from the app');
    const check = `${harness}

if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as _f:
        _c = json.load(_f)
    sys.path[0] = os.getcwd()
    _r = __adhy_run(_c["prelude"], _c["code"], json.dumps(_c["tests"]), _c["file"], 1000, json.dumps(_c["given"]), _c["run"], 1)
    with open(sys.argv[2], "w", encoding="utf-8") as _f:
        _f.write(_r)
`;
    const dir = join(python.runtime, `helper-${createHash('sha256').update(helper + check).digest('hex').slice(0, 8)}`);
    mkdirSync(dir, { recursive: true });
    for (const [name, text] of [['sitecustomize.py', helper], ['check.py', check]]) {
      const to = join(dir, name);
      if (existsSync(to) && readFileSync(to, 'utf8') === text) continue;
      writeFileSync(`${to}.${process.pid}.tmp`, text);
      renameSync(`${to}.${process.pid}.tmp`, to);
    }
    sideDir = dir;
    return dir;
  }

  function start(exe, args, { cwd, env, stdio }) {
    const child = spawn(exe, args, { cwd, env, stdio, detached: !windows, windowsHide: true });
    if (child.pid) { live.add(child); note(); }
    const gone = () => { if (live.delete(child)) note(); };
    child.once('exit', gone);
    child.once('error', gone);
    child.stdin?.on('error', () => {});
    return child;
  }

  const writeNew = async (file, text) => {
    await mkdir(dirname(file), { recursive: true });
    try { await writeFile(file, text, { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  };

  // A copy of his folder, small files only, before the program can change them.
  async function copyFolder(from, to, budget = { left: SNAPSHOT_MAX, files: SNAPSHOT_FILES }) {
    await mkdir(to, { recursive: true });
    for (const e of await readdir(from, { withFileTypes: true })) {
      if (e.name.startsWith('.') || (e.isDirectory() && closedDir(e.name))) continue;
      if (budget.files <= 0) return;
      const a = join(from, e.name), b = join(to, e.name);
      if (e.isDirectory()) await copyFolder(a, b, budget);
      else if (e.isFile()) {
        const size = (await stat(a)).size;
        if (size > SNAPSHOT_FILE_MAX || size > budget.left) continue;
        budget.left -= size;
        budget.files -= 1;
        await copyFile(a, b);
      }
    }
  }

  const real = (p) => { try { return realpathSync(p); } catch { return p; } };

  // His folder for a run (made if needed), and the file in it. A link on the way is refused: it could lead anywhere.
  function ownPlace(folder, file) {
    let cwd;
    try { cwd = makeFolder(home, folderList(folder).join('/')); }
    catch (e) { if (e.code === 'bad_folder') throw new PythonError('bad_request', e.message); throw e; }
    let at = cwd;
    for (const part of pathList(file)) {
      at = join(at, part);
      try { if (lstatSync(at).isSymbolicLink()) throw new PythonError('bad_request', `${part} is a link, so it is not run`); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return cwd;
  }

  // The Python for a folder: its own .venv, when the learner made one there with the app's Python (what he installed
  // in it is then there when he presses Run, as in the terminal after `activate`). A .venv that is broken, or was made
  // by another Python, is not used, and the run says so.
  function pythonFor(folder, py) {
    const plain = { exe: py.exe, python: 'app', note: null, extra: {} };
    const venv = join(folder, '.venv');
    let cfg;
    try { cfg = readFileSync(join(venv, 'pyvenv.cfg'), 'utf8'); } catch { return plain; }
    const broken = venvProblem(folder);
    if (broken) return { ...plain, note: broken };
    const windows_ = process.platform === 'win32';
    const bin = join(venv, windows_ ? 'Scripts' : 'bin');
    const exe = join(bin, windows_ ? 'python.exe' : 'python3');
    const madeBy = /^home\s*=\s*(.+?)\s*$/m.exec(cfg)?.[1];
    if (!madeBy || real(madeBy) !== real(dirname(py.exe)) || !existsSync(exe)) return { ...plain, note: 'The .venv here was made by another Python, so Run used the app’s own. What you installed in the .venv is there in the terminal.' };
    const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
    return { exe, python: '.venv', note: null, extra: { VIRTUAL_ENV: venv, [key]: `${bin}${delimiter}${process.env[key] || ''}` } };
  }
  // The long folder path in what Python says: left out for a throwaway folder, else ~ for the home folder.
  // our helper's own lines, where an interrupt landed inside it, are not the learner's program
  const ownFrames = /^ {2}File "[^"\n]*[\\/]helper-[0-9a-f]{8}[\\/]sitecustomize\.py".*\n(?: {4}.*\n)*/gm;
  const shortener = (runDir, temporary) => {
    const pairs = [];
    if (temporary) pairs.push([real(runDir) + sep, ''], [runDir + sep, '']);
    pairs.push([real(python.dir) + sep, `python${sep}`], [homedir() + sep, `~${sep}`], [real(homedir()) + sep, `~${sep}`]);
    return (text) => pairs.reduce((t, [a, b]) => t.split(a).join(b), String(text).replace(ownFrames, ''));
  };

  // ── run ────────────────────────────────────────────────────────────────────────────────────────────────────────────
  async function run(spec, emit) {
    const { file, code = '', where = 'practice', folder, given = [], starter = null, trace = true } = spec;
    checkFiles({ file, given, starter, where });
    if (typeof code !== 'string') throw new PythonError('bad_request', 'no program');
    const py = await python.prepare();
    await swept;
    if (closed) throw new PythonError('closed', 'the app is closing');
    current?.end('replaced'); // a second run ends the first
    let stopped = null, gone = false; // stopped: why ('user' or 'replaced')
    const me = { id: tag(), stop: () => { stopped = 'user'; }, send: () => {}, more: () => {}, end: (why = 'user') => { stopped = why; gone = true; } };
    current = me;
    const mine = where === 'mine';
    const cwd = mine ? ownPlace(folder, file) : await mkdtemp(join(tmpdir(), 'adhy-py-run-'));
    let using;
    const throwAway = () => { if (!mine) rmSync(cwd, { recursive: true, force: true }); };
    try {
      await mkdir(cwd, { recursive: true });
      using = mine ? pythonFor(cwd, py) : { exe: py.exe, python: 'app', note: null, extra: {} };
      if (mine) await writeNew(join(cwd, file), code);
      else await mkdir(dirname(join(cwd, file)), { recursive: true }).then(() => writeFile(join(cwd, file), code));
      for (const g of given) await (mine ? writeNew : (p, t) => mkdir(dirname(p), { recursive: true }).then(() => writeFile(p, t)))(join(cwd, ...g.name.split('/')), g.code.endsWith('\n') ? g.code : `${g.code}\n`);
      for (const name of [...given.map((g) => g.name), ...(mine ? [] : [file])]) if (name.includes('/')) await writeNew(join(cwd, name.split('/')[0], '__init__.py'), '');
      if (mine) {
        const to = await mkdtemp(join(tmpdir(), 'adhy-py-before-'));
        await copyFolder(cwd, to);
        if (snapshot) await rm(snapshot.dir, { recursive: true, force: true });
        snapshot = { dir: to, file, folder: folderList(folder).join('/'), using };
      }
      side();
    } catch (e) { throwAway(); throw e; }
    if (stopped || gone || current !== me) { throwAway(); emit([{ type: 'start' }, { type: 'end', how: 'stopped', why: stopped || 'replaced', exit: false, error: null, ran: [], lines: 0, seconds: 0 }]); return me; }

    const shorten = shortener(cwd, !mine);
    const target = join(real(cwd), file);
    const env = pythonEnv({ PYTHONPATH: side(), ADHY_RUN: `3\n${trace ? 1 : 0}\n${target}`, ...using.extra });
    const began = Date.now();
    // (app/core/command.js: the line over the result says the same)
    const child = start(using.exe, runOf(file, { starter, mine }).split(' '), { cwd, env, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] });
    const streams = [child.stdout, child.stderr, child.stdio[3]].filter(Boolean);
    const ran = new Set();
    let chart = null; // what a given file handed over; it goes with the end of a run that went to its end
    let error = null, partial = false, done = false, spoke = false, longTimer = null, killTimer = null, waiting = null, waitTimer = null, ended = false;
    const out = channel({ emit, lines: pauseLines, hold: (yes) => { for (const s of streams) yes ? s.pause() : s.resume(); } });
    out.push({ type: 'start', ...(using.python !== 'app' ? { python: using.python } : {}), ...(using.note ? { note: using.note } : {}) });
    const long = () => { longTimer = setTimeout(() => { if (!waiting && !out.paused) out.push({ type: 'long', seconds: Math.round((Date.now() - began) / 1000) }); else long(); }, longMs); };
    long();
    // the question input() printed comes first, then the typing place
    const ask = () => { if (!waiting) return; clearTimeout(waitTimer); waitTimer = null; if (waiting.shown) return; waiting.shown = true; out.push({ type: 'wait', prompt: waiting.prompt }); };
    const text = (stream, t, line = null, from) => {
      spoke = true;
      out.push({ type: 'out', text: shorten(t), stream, line, ...(from != null ? { from } : {}) });
      if (waiting && !waiting.shown && t.endsWith(waiting.prompt)) ask();
    };
    const said = (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      spoke = true;
      if (m.t === 'out') text(m.s, m.x, m.l, m.f);
      else if (m.t === 'line') { ran.add(m.n); out.push({ type: 'line', n: m.n, ...(m.r ? { round: m.r } : {}) }); }
      else if (m.t === 'ran') ran.add(m.n);
      else if (m.t === 'names') out.push({ type: 'names', at: m.at, values: m.values });
      else if (m.t === 'wait') { waiting = { prompt: m.p, shown: false }; waitTimer = setTimeout(ask, PROMPT_SETTLE_MS); }
      else if (m.t === 'got') { clearTimeout(waitTimer); waiting = null; }
      else if (m.t === 'error') error = { type: m.type, message: shorten(m.message), line: m.line, col: m.col, endCol: m.endCol, from: m.from, round: m.round, traceback: shorten(m.traceback), ...(m.unread ? { unread: true } : {}) };
      else if (m.t === 'done') { done = true; partial = m.partial; if (typeof m.chart === 'string') chart = m.chart; for (const n of m.ran) ran.add(n); }
    };
    // what goes round sys.stdout (os.write, a program it starts) has no line of his
    if (child.stdout) readText(child.stdout, (t) => text('o', t));
    if (child.stderr) readText(child.stderr, (t) => text('e', t));
    if (child.stdio[3]) readLines(child.stdio[3], said);

    const finish = (how, message, exit = false) => {
      if (ended) return;
      ended = true;
      clearTimeout(longTimer); clearTimeout(killTimer); clearTimeout(waitTimer);
      for (const s of streams) s.destroy();
      const unread = !!error?.unread;
      const said = how === 'broken' ? { type: 'HarnessError', message } : error;
      out.finish({ type: 'end', how, why: how === 'stopped' ? stopped : null, exit, error: said, ran: unread ? [] : [...ran].sort((a, b) => a - b), lines: out.lines, seconds: (Date.now() - began) / 1000, ...(partial ? { partial: true } : {}), ...(how === 'done' && !exit && chart != null ? { chart } : {}), ...(message ? { message } : {}) });
      killTree(child.pid);
      throwAway();
      if (current === me) current = null;
    };
    const broken = 'Python could not run on this computer.';
    child.once('error', (e) => { log(`[python] could not start: ${e.message}`); finish('broken', broken); });
    // a program that has already ended can still be held after PAUSE_LINES: the run is over only when its words are shown
    let over = null;
    const closedUp = (exit, signal) => {
      if (stopped) return finish('stopped');
      if (out.paused) { over = [exit, signal]; return; }
      if (error) return finish('error');
      if (!done && signal) return finish('broken', `Python was ended by the computer (${signal}).`);
      if (!done && !spoke && exit !== 0) return finish('broken', broken);
      return finish('done', undefined, exit !== 0);
    };
    child.once('close', closedUp);
    // a program it started can hold the pipes open after Python has ended: give the last words a moment, then close
    child.once('exit', (exit, signal) => setTimeout(() => { if (!ended && !out.paused) closedUp(exit, signal); }, 1500));

    me.send = (t) => { if (ended) return; clearTimeout(waitTimer); waiting = null; child.stdin.write(`${String(t)}\n`); };
    me.more = () => { out.more(); if (over && !out.paused) closedUp(...over); };
    me.stop = () => {
      if (ended || stopped) return;
      stopped = 'user';
      out.release();
      if (over || child.exitCode != null) return finish('stopped');
      killTree(child.pid, 'SIGINT');
      killTimer = setTimeout(() => { killTree(child.pid); setTimeout(() => finish('stopped'), 500); }, stopMs);
    };
    me.end = (why = 'user') => { if (ended) return; stopped = why; out.release(); killTree(child.pid); finish('stopped'); };
    return me;
  }

  // ── check ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  async function checkNow(spec) {
    const { file, code = '', prelude = '', tests = [], where, folder, given = [], starter = null, typed = [] } = spec;
    checkFiles({ file, given, starter, where });
    const py = await python.prepare();
    const box = await mkdtemp(join(tmpdir(), 'adhy-py-check-'));
    try {
      const cwd = join(box, 'folder');
      // the check of his own file sees the folder as it was before the run, and has the Python the run had
      const ran = snapshot?.file === file && snapshot.folder === folderList(folder).join('/') && existsSync(snapshot.dir) ? snapshot : null;
      if (ran) await copyFolder(ran.dir, cwd);
      else await mkdir(cwd);
      await writeFile(join(box, 'job.json'), JSON.stringify({ prelude, code, tests: tests.map(({ id, code: c }) => ({ id, code: c })), file, given: given.map(({ name, code: c }) => ({ name, code: c })), run: starter || '' }));
      const answer = join(box, 'answer.json');
      const late = await new Promise((resolve, reject) => {
        const child = start(ran?.using.exe || py.exe, [join(side(), 'check.py'), join(box, 'job.json'), answer], { cwd, env: pythonEnv(ran?.using.extra), stdio: ['pipe', 'ignore', 'ignore'] });
        const timer = setTimeout(() => { killTree(child.pid); resolve(true); }, checkMs);
        child.once('error', (e) => { clearTimeout(timer); reject(e); });
        child.once('exit', () => { clearTimeout(timer); killTree(child.pid); resolve(false); });
        child.stdin?.end((Array.isArray(typed) ? typed : []).map((t) => `${t}\n`).join(''));
      });
      const shorten = shortener(cwd, true);
      if (late && !existsSync(answer)) return { tests: [], stdout: '', error: { type: 'Timeout', message: `It was still running after ${Math.round(checkMs / 1000)} seconds, so it was stopped.` } };
      let r;
      try { r = JSON.parse(await readFile(answer, 'utf8')); } catch { return { tests: [], stdout: '', error: { type: 'HarnessError', message: 'The check could not be run.' } }; }
      if (r.error?.traceback) r.error.traceback = shorten(r.error.traceback);
      return r;
    } finally { await rm(box, { recursive: true, force: true }).catch(() => {}); }
  }
  // one check at a time
  const check = (spec) => { const next = checks.then(() => checkNow(spec)); checks = next.catch(() => {}); return next; };

  // ── the >>> prompt ─────────────────────────────────────────────────────────────────────────────────────────────────
  async function prompt(emit) {
    const py = await python.prepare();
    await swept;
    if (closed) throw new PythonError('closed', 'the app is closing');
    repl?.close();
    const cwd = await mkdtemp(join(tmpdir(), 'adhy-py-prompt-'));
    const shorten = shortener(cwd, true);
    // the fourth pipe says when input() is waiting (python-side/sitecustomize.py): the line typed then is its answer
    const child = start(py.exe, ['-i', '-q', '-u'], { cwd, env: pythonEnv({ PYTHON_BASIC_REPL: '1', PYTHONPATH: side(), ADHY_ASK: '3' }), stdio: ['pipe', 'pipe', 'pipe', 'pipe'] });
    const streams = [child.stdout, child.stderr, child.stdio[3]];
    const out = channel({ emit, lines: pauseLines, hold: (yes) => { for (const s of streams) yes ? s.pause() : s.resume(); } });
    let ended = false, owed = 1, promptTimer = null, killTimer = null; // owed: prompts still to come, one per line sent
    let asking = false, askTimer = null;
    out.push({ type: 'start' });
    const finish = (how) => {
      if (ended) return;
      ended = true;
      clearTimeout(promptTimer); clearTimeout(killTimer); clearTimeout(askTimer);
      for (const s of streams) s.destroy();
      out.finish({ type: 'end', how, why: how === 'stopped' ? 'user' : null, exit: false, error: how === 'broken' ? { type: 'HarnessError', message: 'Python could not run on this computer.' } : null, ran: [], lines: out.lines, seconds: 0 });
      killTree(child.pid);
      rmSync(cwd, { recursive: true, force: true });
      if (repl === me) repl = null;
    };
    readText(child.stdout, (t) => out.push({ type: 'out', text: t, stream: 'o', line: null }));
    // the prompts come down the error pipe; they are a question, not something printed
    let held = '';
    readText(child.stderr, (t) => {
      clearTimeout(promptTimer);
      const all = held + t;
      const m = /(?:>>> |\.\.\. )+$/.exec(all);
      held = '';
      const body = (m ? all.slice(0, m.index) : all).replace(/^(?:>>> |\.\.\. )+/, '');
      if (body) out.push({ type: 'out', text: shorten(body), stream: 'e', line: null });
      if (m) {
        const mark = m[0].slice(-4);
        owed = Math.max(0, owed - m[0].length / 4);
        promptTimer = setTimeout(() => { if (!owed) clearTimeout(killTimer); out.unmute(); out.push({ type: 'wait', prompt: mark }); }, PROMPT_SETTLE_MS);
      }
    });
    readLines(child.stdio[3], (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      clearTimeout(askTimer);
      asking = m.t === 'wait';
      // the question it printed comes first, then the typing place
      if (asking) askTimer = setTimeout(() => out.push({ type: 'wait', prompt: m.p, asks: true }), PROMPT_SETTLE_MS);
    });
    child.once('error', () => finish('broken'));
    child.once('close', () => finish('done'));
    const me = {
      id: tag(),
      send(line) {
        if (ended) return;
        if (asking) asking = false; // an answer, not a line for >>>: no prompt of its own comes after it
        else { owed += 1; clearTimeout(promptTimer); }
        child.stdin.write(`${String(line)}\n`);
      },
      more: () => out.more(),
      // ends what is running at the prompt; a program that will not stop takes the prompt with it
      stop() {
        if (ended) return;
        out.release();
        clearTimeout(askTimer); asking = false;
        killTree(child.pid, 'SIGINT');
        if (windows) return finish('stopped');
        if (owed) killTimer = setTimeout(() => { if (owed) finish('stopped'); }, stopMs);
      },
      close() { finish('stopped'); },
      end() { finish('stopped'); },
    };
    repl = me;
    return me;
  }

  function close() {
    closed = true;
    current?.end();
    repl?.close();
    for (const c of [...live]) killTree(c.pid);
    live.clear();
    note();
    if (snapshot) rmSync(snapshot.dir, { recursive: true, force: true });
    process.off('exit', atExit);
  }
  const atExit = () => { for (const c of live) killTree(c.pid); };
  process.on('exit', atExit);

  return {
    run, check, prompt, close,
    get: (id) => (current?.id === id ? current : repl?.id === id ? repl : null),
    running: () => live.size > 0,
    swept: () => swept,
  };
}
