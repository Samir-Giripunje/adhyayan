// The removal guard for the tests' temp folders (tests/tmp.js, tests/tmp-reaper.js). No side effects on import.
// Nothing is removed unless it is inside an adhy-test-<pid>-<8 hex> folder directly in the OS temp folder, and that
// run folder is a plain folder (not a link to somewhere else).
import { readdirSync, rmSync, lstatSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';

export const RUN_PREFIX = 'adhy-test-';
export const RUN_NAME = /^adhy-test-\d+-[0-9a-f]{8}$/;
export const STALE_MS = 6 * 60 * 60 * 1000;

const roots = (base) => {
  const out = [resolve(base)];
  try { const real = realpathSync(base); if (!out.includes(real)) out.push(real); } catch { /* base is gone */ }
  return out;
};

// The run folder `p` lies in (`p` itself when it is one), or null when `p` is not inside an adhy-test-<pid>-<hex>
// folder directly in `base` (the OS temp folder).
export function runFolderOf(p, base = tmpdir()) {
  if (typeof p !== 'string' || !p || !isAbsolute(p)) return null;
  const abs = resolve(p);
  for (const b of roots(base)) {
    const rel = relative(b, abs);
    if (!rel || isAbsolute(rel)) continue;
    const top = rel.split(sep)[0];
    if (top === '..' || !RUN_NAME.test(top)) continue;
    return join(b, top);
  }
  return null;
}
export const isRunPath = (p, base = tmpdir()) => runFolderOf(p, base) !== null;

// The only way the tests' temp helpers delete anything. Returns false when there was nothing to remove.
export function removeRunPath(p, base = tmpdir()) {
  const top = runFolderOf(p, base);
  if (!top) throw new Error(`tests/tmp-guard.js refuses to remove ${p}: not inside an ${RUN_PREFIX}<pid>-<hex> folder in ${base}`);
  let st;
  try { st = lstatSync(top); } catch { return false; }
  if (!st.isDirectory()) throw new Error(`tests/tmp-guard.js refuses to remove ${p}: ${top} is not a plain folder`);
  // rmSync does not follow links inside the tree (a fixture's link to the repo is removed, never its target).
  rmSync(resolve(p), { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  return true;
}

// Removes run folders older than maxAgeMs (by mtime) left by killed runs. Only names matching RUN_NAME are looked at.
export function sweepStale({ base = tmpdir(), maxAgeMs = STALE_MS, now = Date.now(), keep = null } = {}) {
  const removed = [];
  let names = [];
  try { names = readdirSync(base); } catch { return removed; }
  for (const name of names) {
    if (!RUN_NAME.test(name)) continue;
    const p = join(base, name);
    if (keep && resolve(p) === resolve(keep)) continue;
    try {
      const st = lstatSync(p);
      if (!st.isDirectory() || now - st.mtimeMs < maxAgeMs) continue;
      if (removeRunPath(p, base)) removed.push(p);
    } catch { /* in use, or gone already */ }
  }
  return removed;
}

export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
