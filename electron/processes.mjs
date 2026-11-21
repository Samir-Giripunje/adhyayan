// The last step of quitting: no process this app started may outlive it. The bridge already stops its own children
// (bridge/env.mjs stopChildren); this finds anything still under the app's process (by parent pid, through `ps`), apart
// from Electron's own helper processes, and stops it by pid: SIGTERM, a short wait, then SIGKILL. Never a name match.
import { execFileSync } from 'node:child_process';

export function processTable() {
  if (process.platform === 'win32') return [];
  try {
    return execFileSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', timeout: 5000 })
      .split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s*(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: +m[1], ppid: +m[2], name: m[3].split('/').pop() }));
  } catch { return []; }
}

// Every process below `root` in the table, children before their own children.
export function descendants(root, table = processTable()) {
  const kids = new Map();
  for (const { pid, ppid } of table) { if (!kids.has(ppid)) kids.set(ppid, []); kids.get(ppid).push(pid); }
  const out = [];
  const queue = [...(kids.get(root) || [])];
  const seen = new Set([root]);
  while (queue.length) {
    const p = queue.shift();
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(p);
    queue.push(...(kids.get(p) || []));
  }
  return out;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Stops the leftovers under `root`, sparing `keep` (Electron's renderer, GPU and utility processes). Returns them as
// { pid, name }. The `ps` that listed them has exited by then, so it is not among them.
export async function reapDescendants({ root = process.pid, keep = [], waitMs = 1500, table = processTable } = {}) {
  const spare = new Set(keep);
  const rows = table();
  const names = new Map(rows.map((r) => [r.pid, r.name]));
  const left = descendants(root, rows).filter((p) => !spare.has(p) && alive(p));
  if (!left.length) return [];
  for (const p of left) { try { process.kill(p, 'SIGTERM'); } catch { /* gone */ } }
  const until = Date.now() + waitMs;
  while (Date.now() < until && left.some(alive)) await sleep(100);
  for (const p of left.filter(alive)) { try { process.kill(p, 'SIGKILL'); } catch { /* gone */ } }
  return left.map((pid) => ({ pid, name: names.get(pid) || '?' }));
}
