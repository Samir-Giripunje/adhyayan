// node tests/tmp-reaper.js <owner pid> <run folder> <os temp folder>
// Started (detached, in its own process group) by the process that owns a test run's temp folder (tests/tmp.js).
// It waits for that process to end, however it ends (a normal exit, Ctrl-C, SIGTERM, SIGKILL of its whole group),
// then removes the run folder. Test files and the fake CLI may still be finishing and write into it for a moment
// after the owner is gone, so it removes again until the folder has stayed gone for a few seconds (at most a minute).
import { existsSync } from 'node:fs';
import { removeRunPath, runFolderOf, alive } from './tmp-guard.js';

const [pidArg, run, base] = process.argv.slice(2);
const owner = Number(pidArg);
if (!Number.isInteger(owner) || owner <= 0 || !base || runFolderOf(run, base) !== run) process.exit(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

while (alive(owner)) await sleep(500);
const end = Date.now() + 60000;
let quiet = 0;
while (Date.now() < end && quiet < 4) {
  if (existsSync(run)) {
    quiet = 0;
    try { removeRunPath(run, base); } catch { /* something still writing: next round */ }
  } else quiet += 1;
  await sleep(750);
}
