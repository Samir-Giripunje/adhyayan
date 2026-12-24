// The terminals inside the desktop app: a real shell in a pseudo-terminal, in the learner's own folder, with the app's
// Python first on PATH. No bridge route and no network: only the Electron main process holds this (electron/terminal.mjs),
// so no website and no other program on the computer can ask for one.
//
//   open({folder, name, shell, cols, rows})   a tab. The same name and folder again gives the tab that is there.
//   write(id, data)   insert(id, text)        what was typed; one line put on the shell's line, never with Enter
//   resize(id, cols, rows)   close(id, {force})   list()   attach(id) / detach(id) / ack(id, n)   closeAll()
//   onEvent: {type:'data',id,data} {type:'state',id,busy,running} {type:'exit',id,code} {type:'tabs',tabs}
//
// The pseudo-terminal is bridge/term-side/term.py, run by the app's Python (no native module to build or to sign).
// Nothing is left running: closing a tab and quitting end everything that was started in it, what stepped away from its
// shell included (each shell carries a mark in its environment), and the next start ends what a killed app left.
import { spawn, execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, lstatSync, renameSync, readdirSync, realpathSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { createHash, randomBytes } from 'node:crypto';
import { join, delimiter, basename } from 'node:path';
import { alive, exeIn } from './python-home.mjs';

export const MAX_TABS = 8;
export const BACKLOG = 200_000;       // characters kept for a pane that comes back
export const HIGH = 400_000, LOW = 100_000; // unshown characters: stop reading, and read again
const MAX_WRITE = 65536;
const MAX_LINE = 500;
const MARK = 'ADHYAYAN_TERMINAL';

export class TerminalError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// ── names ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PART = /^[A-Za-z0-9_][A-Za-z0-9 _.-]{0,39}$/;
// A folder below <home>/python/: '' or up to three plain names.
export function folderParts(folder) {
  if (folder == null || folder === '') return [];
  if (typeof folder !== 'string') throw new TerminalError('bad_folder', 'that is not a folder name');
  const parts = folder.split('/');
  if (parts.length > 3 || !parts.every((p) => PART.test(p) && !/[ .]$/.test(p))) throw new TerminalError('bad_folder', 'that is not a folder a terminal can be opened in');
  return parts;
}
export const okName = (n) => typeof n === 'string' && /^[\p{L}\p{M}\p{N} _.-]{1,30}$/u.test(n);
// One line of printable text: nothing that presses a key (no Enter, Ctrl+C, Escape, Tab).
export const okLine = (t) => typeof t === 'string' && t.length > 0 && t.length <= MAX_LINE && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(t);

// The folder, made if it is not there. A link below <home> is refused: it could lead anywhere.
export function makeFolder(home, folder) {
  let dir = home;
  mkdirSync(home, { recursive: true });
  for (const part of ['python', ...folderParts(folder)]) {
    dir = join(dir, part);
    try { mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const st = lstatSync(dir);
    if (!st.isDirectory()) throw new TerminalError('bad_folder', `${part} is a link or a file, so no terminal is opened there`);
  }
  return dir;
}

// ── the environment and the shell ────────────────────────────────────────────────────────────────────────────────────
const DROP = /^(PYTHON|ADHY_|ADHYAYAN_|ELECTRON_|CONDA_|npm_|ITERM|TERM_PROGRAM|TERM_SESSION|__PYVENV)/i;
const DROP_EXACT = new Set(['NODE_OPTIONS', 'VIRTUAL_ENV', 'VIRTUAL_ENV_PROMPT', 'ZDOTDIR', 'BASH_ENV', 'ENV', 'PROMPT_COMMAND', 'PROMPT', 'PS1', 'RPROMPT', 'HISTFILE', 'PYENV_VERSION']);

export const pathBin = (pythonDir, platform) => (platform === 'win32' ? [pythonDir, join(pythonDir, 'Scripts')] : [join(pythonDir, 'bin')]);

export function terminalEnv({ base = process.env, pythonDir, side, mark, platform = process.platform, shellPath }) {
  const env = {};
  for (const [k, v] of Object.entries(base)) if (!DROP.test(k) && !DROP_EXACT.has(k)) env[k] = v;
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const bins = [...(platform === 'win32' ? [join(side, 'bin')] : []), ...pathBin(pythonDir, platform)];
  env[pathKey] = [...bins, env[pathKey] || ''].join(platform === 'win32' ? ';' : delimiter);
  Object.assign(env, {
    TERM: 'xterm-256color', COLORTERM: 'truecolor', [MARK]: mark,
    ADHYAYAN_PYTHON_BIN: bins.join(platform === 'win32' ? ';' : delimiter),
    ADHYAYAN_HISTORY: join(side, '..', 'history'),
    PYTHON_HISTORY: join(side, '..', 'python_history'),
    PYTHONNOUSERSITE: '1',
    // a package installed outside a .venv would go into the app's own Python, and be gone at its next update
    PIP_REQUIRE_VIRTUALENV: '1',
    PIP_DISABLE_PIP_VERSION_CHECK: '1',
  });
  if (platform !== 'win32') {
    env.SHELL = shellPath;
    env.ZDOTDIR = side;
    env.BASH_SILENCE_DEPRECATION_WARNING = '1';
    if (!env.LANG && !env.LC_ALL && !env.LC_CTYPE) env.LANG = 'en_US.UTF-8';
  }
  return env;
}

// What the shell reads instead of the learner's own start files: PATH with our Python first, a short prompt (the folder;
// `activate` puts "(.venv) " before it), line editing keys, a history of its own. Theirs are neither read nor changed.
export const RC = {
  '.zshenv': '',
  '.zshrc': [
    'export PATH="$ADHYAYAN_PYTHON_BIN:$PATH"',
    'typeset -U path',
    'HISTFILE="$ADHYAYAN_HISTORY"; SAVEHIST=1000; HISTSIZE=1000',
    'bindkey -e',
    'unsetopt beep',
    "PROMPT='%F{blue}%1~%f $ '",
    "PROMPT_EOL_MARK=''", // output without a line end: the next prompt still begins a line, but zsh's own % is not shown
    "RPROMPT=''",
    '',
  ].join('\n'),
  bashrc: [
    'export PATH="$ADHYAYAN_PYTHON_BIN:$PATH"',
    'HISTFILE="$ADHYAYAN_HISTORY"',
    "PS1='\\[\\e[34m\\]\\W\\[\\e[0m\\] \\$ '",
    '',
  ].join('\n'),
  'rc.ps1': [
    '$env:PATH = "$env:ADHYAYAN_PYTHON_BIN;$env:PATH"',
    'function global:prompt { "PS " + (Split-Path -Leaf (Get-Location)) + "> " }',
    '',
  ].join('\r\n'),
  'rc.cmd': ['@echo off', 'set "PATH=%ADHYAYAN_PYTHON_BIN%;%PATH%"', 'prompt $P$G', ''].join('\r\n'),
  // Windows has only python.exe: python3 and py are the same one, or the active .venv's
  'bin/python3.cmd': ['@echo off', 'if defined VIRTUAL_ENV ("%VIRTUAL_ENV%\\Scripts\\python.exe" %*) else (python.exe %*)', ''].join('\r\n'),
  'bin/py.cmd': ['@echo off', 'if "%~1"=="-3" shift', 'if defined VIRTUAL_ENV ("%VIRTUAL_ENV%\\Scripts\\python.exe" %1 %2 %3 %4 %5 %6 %7 %8 %9) else (python.exe %1 %2 %3 %4 %5 %6 %7 %8 %9)', ''].join('\r\n'),
};

export function shellFor({ kind = 'default', platform = process.platform, env = process.env, side, exists = existsSync }) {
  if (platform === 'win32') {
    if (kind === 'cmd') return { name: 'cmd', argv: [env.ComSpec || 'cmd.exe', '/D', '/K', join(side, 'rc.cmd')] };
    return { name: 'powershell', argv: [join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), '-NoLogo', '-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-NoExit', '-Command', `. '${join(side, 'rc.ps1').replace(/'/g, "''")}'`] };
  }
  const zsh = ['/bin/zsh', '/usr/bin/zsh'].find((p) => exists(p));
  const bash = ['/bin/bash', '/usr/bin/bash'].find((p) => exists(p));
  const theirs = basename(env.SHELL || '');
  const want = theirs === 'zsh' || theirs === 'bash' ? theirs : platform === 'darwin' ? 'zsh' : 'bash';
  if (zsh && (want === 'zsh' || !bash)) return { name: 'zsh', argv: [zsh, '-i'] };
  if (bash) return { name: 'bash', argv: [bash, '--noprofile', '--rcfile', join(side, 'bashrc'), '-i'] };
  throw new TerminalError('no_shell', 'this computer has no zsh or bash');
}

// ── a .venv that no longer works ─────────────────────────────────────────────────────────────────────────────────────
// A .venv holds the address of the Python that made it and its own address. An update of the app keeps both (the same
// runtime folder, patch builds included). A folder that was moved or renamed, or a Python that is gone, does not.
export function venvProblem(cwd, platform = process.platform) {
  const dir = join(cwd, '.venv');
  let cfg;
  try { cfg = readFileSync(join(dir, 'pyvenv.cfg'), 'utf8'); } catch { return null; }
  const again = `Make it again with:  ${platform === 'win32' ? 'python' : 'python3'} -m venv --clear .venv  and then install what you need once more. Your own files stay.`;
  const home = /^home\s*=\s*(.+?)\s*$/m.exec(cfg)?.[1];
  const exe = platform === 'win32' ? 'python.exe' : 'python3';
  if (!home || !existsSync(join(home, exe))) return `The .venv here was made with a Python that is no longer there. ${again}`;
  let script = '';
  try { script = readFileSync(join(dir, platform === 'win32' ? 'Scripts/activate.bat' : 'bin/activate'), 'utf8'); } catch { return null; }
  const was = (platform === 'win32' ? /set "?VIRTUAL_ENV=([^"\r\n]+)/i : /^\s*(?:export )?VIRTUAL_ENV=["']?(\/[^"'\n]+?)["']?\s*$/m).exec(script)?.[1];
  const same = (a, b) => { try { return realpathSync(a) === realpathSync(b); } catch { return false; } };
  if (was && !same(was, dir)) return `This folder was moved or renamed after its .venv was made, so the .venv points to the old place. ${again}`;
  return null;
}

// ── processes ────────────────────────────────────────────────────────────────────────────────────────────────────────
function psRows(args) {
  return new Promise((resolve) => execFile('ps', args, { encoding: 'utf8', timeout: 5000, maxBuffer: 16 * 1024 * 1024 }, (e, out) => resolve(e ? [] : out.split('\n'))));
}
export async function processList(platform = process.platform) {
  if (platform === 'win32') return [];
  return (await psRows(['-A', '-o', 'pid=,ppid=,comm='])).map((l) => /^\s*(\d+)\s+(\d+)\s*(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: +m[1], ppid: +m[2], name: basename(m[3]) }));
}
export function below(root, table) {
  const out = [];
  const queue = [root];
  while (queue.length) {
    const p = queue.shift();
    for (const r of table) if (r.ppid === p && r.pid !== root && !out.some((x) => x.pid === r.pid)) { out.push(r); queue.push(r.pid); }
  }
  return out;
}
// Every process whose environment carries our mark: {pid, mark}. This is how what stepped away from its shell (nohup,
// a server put in the background of a script) is still found. macOS hides the environment of the system's own programs
// (/bin/sleep), so those are found only while they are still below their shell.
export function marked(platform = process.platform) {
  const out = [];
  const re = new RegExp(`${MARK}=([0-9a-f]{8}:\\d+:[0-9a-f]+)`);
  if (platform === 'linux') {
    for (const name of readdirSync('/proc')) {
      if (!/^\d+$/.test(name)) continue;
      try { const m = re.exec(readFileSync(`/proc/${name}/environ`, 'utf8')); if (m) out.push({ pid: +name, mark: m[1] }); } catch { /* not ours to read */ }
    }
  } else if (platform === 'darwin') {
    try {
      for (const l of execFileSync('ps', ['-A', '-E', '-ww', '-o', 'pid=,command='], { encoding: 'utf8', timeout: 5000, maxBuffer: 32 * 1024 * 1024 }).split('\n')) {
        const m = re.exec(l);
        if (m) out.push({ pid: parseInt(l, 10), mark: m[1] });
      }
    } catch { /* no ps */ }
  }
  return out.filter((p) => p.pid !== process.pid);
}
const signalAll = (pids, sig) => { for (const p of pids) { try { process.kill(p, sig); } catch { /* gone */ } } };

// ── the service ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function createTerminals({ home, code, python, log = () => {}, emit = () => {}, platform = process.platform, env = process.env, pollMs = 700, killMs = 700 }) {
  const tabs = new Map();
  const tag = createHash('sha256').update(home).digest('hex').slice(0, 8); // this learner folder's terminals
  const windows = platform === 'win32';
  let poll = null, side = null, closed = false;

  // What an app that was killed left behind: marked with our folder, by an app that is no longer running.
  function sweep() {
    const left = marked(platform).filter((p) => { const [t, app] = p.mark.split(':'); return t === tag && +app !== process.pid && !alive(+app); });
    if (left.length) log(`[terminal] ending ${left.length} program(s) left from before`);
    signalAll(left.map((p) => p.pid), 'SIGKILL');
    return left.length;
  }
  if (!windows) setImmediate(sweep);

  // term.py and the shell's start files, written outside the app's archive where Python and the shell can read them.
  function sideDir() {
    if (side && existsSync(join(side, 'term.py'))) return side;
    const files = { 'term.py': readFileSync(join(code, 'bridge', 'term-side', 'term.py'), 'utf8'), ...RC };
    const dir = join(home, 'runtime', 'terminal', createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 8));
    mkdirSync(join(dir, 'bin'), { recursive: true });
    for (const [name, text] of Object.entries(files)) {
      const to = join(dir, ...name.split('/'));
      if (existsSync(to) && readFileSync(to, 'utf8') === text) continue;
      writeFileSync(`${to}.${process.pid}.tmp`, text);
      renameSync(`${to}.${process.pid}.tmp`, to);
    }
    side = dir;
    return dir;
  }

  const shown = (t) => ({ id: t.id, name: t.name, folder: t.folder, path: t.path, shell: t.shell, busy: !!t.running, running: t.running, ended: t.ended, code: t.code, notice: t.notice });
  const list = () => [...tabs.values()].map(shown);
  const tabsChanged = () => emit({ type: 'tabs', tabs: list() });
  const get = (id) => { const t = tabs.get(id); if (!t) throw new TerminalError('no_tab', 'that terminal is closed'); return t; };

  async function look() {
    const table = await processList(platform);
    for (const t of tabs.values()) {
      if (t.ended || !t.shellPid) continue;
      const running = below(t.shellPid, table)[0]?.name?.replace(/^python3\.\d+$/, 'python3') || null;
      if (running === t.running) continue;
      t.running = running;
      emit({ type: 'state', id: t.id, busy: !!running, running });
    }
  }
  const watch = () => {
    const live = [...tabs.values()].some((t) => !t.ended);
    if (live && !poll && !windows) { poll = setInterval(() => look().catch(() => {}), pollMs); poll.unref?.(); }
    if (!live && poll) { clearInterval(poll); poll = null; }
  };

  function flow(t) {
    if (!t.child) return;
    if (!t.held && t.attached && t.unshown > HIGH) { t.held = true; t.child.stdout.pause(); }
    else if (t.held && (!t.attached || t.unshown < LOW)) { t.held = false; t.child.stdout.resume(); }
  }

  const sizeOf = (n, min, max, d) => (Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : d);

  async function open(spec = {}) {
    if (closed) throw new TerminalError('closed', 'the app is closing');
    const folder = folderParts(spec.folder).join('/');
    const name = spec.name == null || spec.name === '' ? folder.split('/').pop() || 'python' : spec.name;
    if (!okName(name)) throw new TerminalError('bad_name', 'that is not a name for a terminal');
    const shellKind = spec.shell === 'cmd' ? 'cmd' : 'default';
    const same = () => [...tabs.values()].find((t) => t.name === name && t.folder === folder);
    let had = same();
    if (had && !had.ended) return { ...shown(had), reused: true };
    const py = await python.prepare();
    had = same(); // another call may have opened it while Python was set up
    if (had && !had.ended) return { ...shown(had), reused: true };
    if (closed) throw new TerminalError('closed', 'the app is closing');
    if (had) tabs.delete(had.id);
    if (tabs.size >= MAX_TABS) throw new TerminalError('too_many', `${MAX_TABS} terminals are open: close one first`);
    const cwd = makeFolder(home, folder);
    const dir = sideDir();
    const shell = shellFor({ kind: shellKind, platform, env, side: dir });
    const id = randomBytes(6).toString('hex');
    const mark = `${tag}:${process.pid}:${id}`;
    const childEnv = terminalEnv({ base: env, pythonDir: py.dir, side: dir, mark, platform, shellPath: shell.argv[0] });
    const cols = sizeOf(spec.cols, 10, 500, 80), rows = sizeOf(spec.rows, 2, 200, 24);
    const child = spawn(py.exe || exeIn(py.dir, platform), ['-I', '-B', join(dir, 'term.py'), String(cols), String(rows), ...shell.argv], { cwd, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const t = { id, name, folder, path: cwd, shell: shell.name, mark, child, shellPid: 0, running: null, ended: false, code: null, notice: venvProblem(cwd, platform), backlog: [], size: 0, cols, attached: false, unshown: 0, held: false };
    tabs.set(id, t);
    const out = new StringDecoder('utf8');
    const put = (data) => {
      if (!data) return;
      t.backlog.push(data);
      t.size += data.length;
      while (t.size > BACKLOG && t.backlog.length > 1) t.size -= t.backlog.shift().length;
      if (t.attached) { t.unshown += data.length; emit({ type: 'data', id, data }); flow(t); }
    };
    child.stdout.on('data', (chunk) => put(out.write(chunk)));
    let said = '';
    child.stderr.on('data', (chunk) => {
      said = (said + chunk).slice(-4000);
      const m = /^pid (\d+)$/m.exec(said);
      if (m && !t.shellPid) t.shellPid = +m[1];
    });
    child.stdin.on('error', () => {});
    const over = (exit) => {
      if (t.ended) return;
      put(out.end());
      t.ended = true;
      t.running = null;
      t.code = exit;
      t.child = null;
      if (!t.shellPid && said.trim()) { log(`[terminal] could not start: ${said.trim()}`); t.notice = 'The terminal could not start on this computer.'; }
      if (tabs.has(id)) { emit({ type: 'exit', id, code: exit }); tabsChanged(); }
      watch();
    };
    child.once('error', (e) => { log(`[terminal] could not start: ${e.message}`); over(null); });
    child.once('close', (exit) => over(exit));
    watch();
    tabsChanged();
    return { ...shown(t), reused: false };
  }

  const send = (t, kind, data) => {
    if (!t.child) return false;
    const body = Buffer.from(data);
    const head = Buffer.alloc(5);
    head.write(kind, 0);
    head.writeUInt32BE(body.length, 1);
    t.child.stdin.write(Buffer.concat([head, body]));
    return true;
  };
  function write(id, data) {
    if (typeof data !== 'string' || data.length > MAX_WRITE) throw new TerminalError('bad_input', 'that cannot be typed');
    return send(get(id), 'i', data);
  }
  // A line from a lesson, put where the learner types. Never with Enter. It replaces what was half typed there (Ctrl+U:
  // zsh, bash, >>> and input() all clear the line with it), so that two presses do not give the command twice.
  function insert(id, text) {
    if (!okLine(text)) throw new TerminalError('bad_input', 'only one plain line can be put on the terminal’s line');
    const t = get(id);
    return send(t, 'i', `${windows ? '\x1b' : '\x15'}${text}`); // Windows: Esc clears the line
  }
  function resize(id, cols, rows) {
    const t = get(id);
    if (!Number.isInteger(cols) || !Number.isInteger(rows)) return false;
    t.cols = sizeOf(cols, 10, 500);
    return send(t, 'r', `${sizeOf(cols, 10, 500)} ${sizeOf(rows, 2, 200)}`);
  }

  // Everything on one terminal: what is below its shell, what carries its mark, and the shell.
  async function inside(ts) {
    const table = await processList(platform);
    const marks = new Set(ts.map((t) => t.mark));
    const pids = new Set(marked(platform).filter((p) => marks.has(p.mark)).map((p) => p.pid));
    for (const t of ts) {
      if (!t.child) continue;
      for (const r of below(t.child.pid, table)) pids.add(r.pid);
    }
    return [...pids];
  }
  async function end(ts) {
    if (!ts.length) return;
    const pids = await inside(ts);
    signalAll(pids, 'SIGHUP');
    for (const t of ts) t.child?.stdin.end();
    const until = Date.now() + killMs;
    while (Date.now() < until && (pids.some(alive) || ts.some((t) => t.child))) await new Promise((r) => setTimeout(r, 40));
    signalAll([...new Set([...pids, ...(await inside(ts))])], 'SIGKILL');
    for (const t of ts) if (t.child) { try { t.child.kill('SIGKILL'); } catch { /* gone */ } }
  }

  // Closing a tab in which something runs asks first: without `force` it only says what is running.
  async function close(id, { force = false } = {}) {
    const t = tabs.get(id);
    if (!t) return { closed: true };
    if (!force && !t.ended) {
      await look();
      if (t.running) return { closed: false, running: t.running };
    }
    tabs.delete(id);
    await end([t]);
    watch();
    tabsChanged();
    return { closed: true };
  }

  function attach(id) {
    const t = get(id);
    t.attached = true;
    t.unshown = 0;
    flow(t);
    return { ...shown(t), cols: t.cols, backlog: t.backlog.join('') };
  }
  function detach(id) { const t = tabs.get(id); if (t) { t.attached = false; t.unshown = 0; flow(t); } }
  function detachAll() { for (const id of tabs.keys()) detach(id); }
  function ack(id, n) { const t = tabs.get(id); if (t && Number.isInteger(n) && n > 0) { t.unshown = Math.max(0, t.unshown - n); flow(t); } }

  async function closeAll() {
    closed = true;
    const ts = [...tabs.values()];
    tabs.clear();
    watch();
    await end(ts);
    process.off('exit', atExit);
  }
  // if the app process is ending without a quit: closing the pipes makes each term.py hang its terminal up
  const atExit = () => { for (const t of tabs.values()) { try { t.child?.stdin.end(); } catch { /* gone */ } } };
  process.on('exit', atExit);

  return { open, write, insert, resize, close, list, attach, detach, detachAll, ack, closeAll, sweep, running: () => [...tabs.values()].some((t) => !t.ended) };
}
