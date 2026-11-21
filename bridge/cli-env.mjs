// Finding the learner's own `claude` and `codex` CLIs, and the PATH their children need.
//
// An app opened from the Dock or Finder on macOS gets launchd's short PATH (/usr/bin:/bin:/usr/sbin:/sbin), not the
// one the learner's terminal builds in ~/.zshrc or ~/.bash_profile. So the desktop app asks the login shell once at
// start-up (`$SHELL -ilc env`, with a timeout), takes its PATH and a few variables that change where the CLIs keep
// their login (CLAUDE_CONFIG_DIR, CODEX_HOME) or how they reach the network (proxies, extra CA certificates), adds the
// usual install folders that exist, and puts the result in process.env before the bridge starts. Everything the
// bridge spawns (the tutor SDKs, tools/adhy.mjs and its workers) then finds the same `claude` and `codex` the
// terminal does. No other variable is taken from the shell; API keys are dropped later by subscriptionEnv anyway.
import { spawn } from 'node:child_process';
import { accessSync, constants, existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

export const SHELL_KEYS = ['PATH', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'all_proxy', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE'];
const START = '__ADHY_ENV_START__';
const END = '__ADHY_ENV_END__';

// The env lines a shell printed between the two markers (anything a ~/.zshrc echoes before or after is ignored).
export function parseEnv(text) {
  const s = String(text);
  const a = s.indexOf(START);
  const b = s.indexOf(END, a + 1);
  if (a < 0 || b < 0) return {};
  const out = {};
  let key = null;
  for (const line of s.slice(a + START.length, b).split('\n')) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (m) { key = m[1]; out[key] = m[2]; } else if (key && line) out[key] += `\n${line}`; // a value with a newline
  }
  return out;
}

// Runs the login shell once. Resolves {} on Windows, on a timeout, or when the shell fails: the caller then falls back
// to the known folders below.
export function loginShellEnv({ shell = process.env.SHELL, timeoutMs = 5000, platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32') return Promise.resolve({});
  const sh = shell && existsSync(shell) ? shell : existsSync('/bin/zsh') ? '/bin/zsh' : '/bin/bash';
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    let child;
    try {
      // -i and -l: the same files a terminal reads. DISABLE_AUTO_UPDATE keeps oh-my-zsh from asking to update. The shell
      // leads its own process group, so whatever its rc files start is stopped with it.
      child = spawn(sh, ['-ilc', `printf '\\n${START}\\n'; command env; printf '\\n${END}\\n'`], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...env, DISABLE_AUTO_UPDATE: 'true', ADHY_SHELL_PROBE: '1' }, detached: true });
    } catch { return resolve({}); }
    const group = (sig) => { try { process.kill(-child.pid, sig); } catch { try { child.kill(sig); } catch { /* gone */ } } };
    const timer = setTimeout(() => { group('SIGKILL'); finish({}); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; if (out.length > 4e6) group('SIGKILL'); });
    child.on('error', () => finish({}));
    child.on('close', () => { group('SIGTERM'); finish(parseEnv(out)); });
  });
}

// The folders the CLIs' own installers use, in this order, kept only when they exist. nvm: newest Node first.
export function knownDirs({ home = homedir(), platform = process.platform, env = process.env, exists = existsSync, list = safeList } = {}) {
  if (platform === 'win32') {
    const app = env.APPDATA || join(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA || join(home, 'AppData', 'Local');
    return [join(home, '.local', 'bin'), join(app, 'npm'), join(home, '.bun', 'bin'), join(local, 'Programs', 'claude'), join(home, 'scoop', 'shims'), join(local, 'Volta', 'bin')].filter(exists);
  }
  const nvm = join(env.NVM_DIR || join(home, '.nvm'), 'versions', 'node');
  const nodes = list(nvm).filter((v) => /^v\d/.test(v)).sort(byVersionDesc).map((v) => join(nvm, v, 'bin'));
  return [
    join(home, '.local', 'bin'), join(home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin', join(home, '.bun', 'bin'),
    join(home, '.npm-global', 'bin'), join(home, '.volta', 'bin'), join(home, '.local', 'share', 'pnpm'), join(home, 'Library', 'pnpm'), ...nodes,
    join(home, '.cargo', 'bin'), '/usr/bin', '/bin', '/usr/sbin', '/sbin',
  ].filter(exists);
}

function safeList(dir) { try { return readdirSync(dir); } catch { return []; } }
function byVersionDesc(a, b) {
  const pa = a.slice(1).split('.').map(Number), pb = b.slice(1).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pb[i] || 0) !== (pa[i] || 0)) return (pb[i] || 0) - (pa[i] || 0);
  return 0;
}

// The shell's PATH first (the learner's own order), then what the app already had, then the known folders; no repeats.
export function mergePath(...parts) {
  const seen = new Set();
  const out = [];
  for (const p of parts) for (const d of (Array.isArray(p) ? p : String(p || '').split(delimiter))) if (d && !seen.has(d)) { seen.add(d); out.push(d); }
  return out.join(delimiter);
}

// The first executable `name` on PATH (PATHEXT on Windows), or null.
export function findCli(name, { path = process.env.PATH, platform = process.platform, pathext = process.env.PATHEXT } = {}) {
  const exts = platform === 'win32' ? ['', ...String(pathext || '.EXE;.CMD;.BAT;.COM').split(';').map((e) => e.toLowerCase())] : [''];
  for (const dir of String(path || '').split(platform === 'win32' ? ';' : delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const f = join(dir, name + ext);
      try {
        if (!statSync(f).isFile()) continue;
        if (platform !== 'win32') accessSync(f, constants.X_OK);
        return f;
      } catch { /* not here */ }
    }
  }
  return null;
}

// Loads the login shell's environment into `env` (process.env by default) and reports what it found. Never throws.
export async function adoptLoginEnv({ env = process.env, platform = process.platform, home = homedir(), timeoutMs = 5000, shellEnv = loginShellEnv } = {}) {
  const t0 = Date.now();
  const got = await shellEnv({ shell: env.SHELL, timeoutMs, platform, env }).catch(() => ({}));
  const before = env.PATH || '';
  env.PATH = mergePath(got.PATH, before, knownDirs({ home, platform, env }));
  const taken = ['PATH'];
  for (const k of SHELL_KEYS) if (k !== 'PATH' && got[k] && !env[k]) { env[k] = got[k]; taken.push(k); }
  const where = (n) => findCli(n, { path: env.PATH, platform, pathext: env.PATHEXT });
  return { shell: !!got.PATH, ms: Date.now() - t0, taken, claude: where('claude'), codex: where('codex') };
}
