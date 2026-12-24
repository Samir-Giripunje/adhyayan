const PAID_OR_NESTED = /^(ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|ANTHROPIC_BASE_URL|OPENAI_API_KEY|OPENAI_BASE_URL|CODEX_API_KEY|CLAUDECODE|CLAUDE_CODE_USE_(BEDROCK|VERTEX|FOUNDRY)|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|CHILD_SESSION|SESSION_ATTENDED|EXECPATH)|CLAUDE_CODE_MESSAGING_.*|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_AGENT_SDK_VERSION|CLAUDE_PLUGIN_DATA|CODEX_COMPANION_SESSION_ID)$/;

export function subscriptionEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([k, v]) => v != null && !PAID_OR_NESTED.test(k)));
}

export class TutorError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

export const epochMs = (x) => (x == null ? null : x < 1e12 ? x * 1000 : x);

export function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new TutorError('timeout', `${what} timed out after ${ms / 1000}s`)), ms); })]).finally(() => clearTimeout(t));
}

// A path inside a packaged Electron app's app.asar, moved to app.asar.unpacked: binaries can only be run from there
// (electron-builder's asarUnpack puts them there). Any other path is returned as it is.
export const unpacked = (p) => String(p).replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');

// Stops the bridge's child processes (tools/adhy.mjs and everything it started: each is spawned detached, so it leads
// its own process group). SIGTERM to every group, a wait of up to graceMs for them to exit, then SIGKILL for any group
// still there. Resolves when they are gone (or after the last short wait).
export async function stopChildren(children, { graceMs = 10e3, killWaitMs = 2000 } = {}) {
  const list = [...children].filter((c) => c && c.pid && c.exitCode == null && c.signalCode == null);
  if (!list.length) return;
  const signal = (c, sig) => { try { process.kill(-c.pid, sig); } catch { try { c.kill(sig); } catch { /* already gone */ } } };
  // Still there: the leader, or anything left in its group after the leader has gone (Windows has no groups to ask).
  const there = (c) => { if (c.exitCode == null && c.signalCode == null) return true; if (process.platform === 'win32') return false; try { process.kill(-c.pid, 0); return true; } catch { return false; } };
  const waitAll = async (ms) => { const until = Date.now() + ms; while (list.some(there) && Date.now() < until) await new Promise((r) => setTimeout(r, 20)); };
  for (const c of list) signal(c, 'SIGTERM');
  await waitAll(graceMs);
  const left = list.filter(there);
  for (const c of left) signal(c, 'SIGKILL');
  if (left.length) await waitAll(killWaitMs);
}
