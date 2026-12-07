// The Mac update's swap helper (electron/mac-update.mjs SWAP_SCRIPT), run for real by /bin/sh on throwaway bundles in
// the test's temp folder: it waits for the app's pid to exit, then replaces the bundle and removes the old one and the
// staging folder; a move that fails puts the old bundle back; a pid that never exits changes nothing. macOS only (the
// helper is only ever started there); skipped elsewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { startSwap } from '../../electron/mac-update.mjs';
import { tmp } from '../tmp.js';

const skip = process.platform !== 'darwin' && 'the swap helper only runs on macOS';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, what, ms = 15000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 50)); } };

function bundle(path, version) {
  mkdirSync(join(path, 'Contents', 'MacOS'), { recursive: true });
  writeFileSync(join(path, 'Contents', 'Info.plist'), `<plist><dict><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`);
  writeFileSync(join(path, 'Contents', 'MacOS', 'Adhyayan'), version);
}
const versionOf = (app) => /<string>([^<]+)<\/string>/.exec(readFileSync(join(app, 'Contents', 'Info.plist'), 'utf8'))[1];

// A folder with the "installed" app, an updates folder with a staged newer one, and a process standing in for the app.
function world() {
  const root = tmp('adhy-swap-');
  const apps = join(root, 'Apps with spaces; and $(quotes)');
  const app = join(apps, 'Adhyayan.app');
  bundle(app, '0.2.1');
  const dir = join(root, 'updates');
  const stage = join(dir, 'staging-abc');
  bundle(join(stage, 'Adhyayan.app'), '0.2.2');
  writeFileSync(join(root, 'learner-data'), 'untouched');
  return { root, apps, app, dir, stage, staged: join(stage, 'Adhyayan.app') };
}
const standIn = () => spawn('/bin/sleep', ['30'], { stdio: 'ignore' });
const stop = (child) => new Promise((r) => { if (child.exitCode != null) return r(); child.once('exit', r); child.kill(); });

test('swap: after the app exits, the new bundle is in place, the old one and the staging folder are gone', { skip }, async () => {
  const w = world();
  const app = standIn();
  const helper = startSwap({ pid: app.pid, bundle: w.app, staged: w.staged, stage: w.stage, dir: w.dir, waitSecs: 20 });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(versionOf(w.app), '0.2.1', 'nothing moves while the app still runs');
  await stop(app);
  await until(() => !alive(helper), 'the helper finishes');
  assert.equal(versionOf(w.app), '0.2.2');
  assert.deepEqual(readdirSync(w.apps), ['Adhyayan.app'], 'the previous bundle is removed');
  assert.equal(existsSync(w.stage), false, 'the staging folder is removed');
  assert.equal(readFileSync(join(w.dir, 'swap-result'), 'utf8').trim(), 'ok');
  assert.match(readFileSync(join(w.dir, 'swap.log'), 'utf8'), /installed /);
  assert.equal(readFileSync(join(w.root, 'learner-data'), 'utf8'), 'untouched');
});

test('swap: when the new bundle cannot be moved in, the old one is put back', { skip }, async () => {
  const w = world();
  const app = standIn();
  await stop(app);
  const helper = startSwap({ pid: app.pid, bundle: w.app, staged: join(w.stage, 'Missing.app'), stage: w.stage, dir: w.dir, waitSecs: 20 });
  await until(() => !alive(helper), 'the helper finishes');
  assert.equal(versionOf(w.app), '0.2.1', 'the old version is back');
  assert.deepEqual(readdirSync(w.apps), ['Adhyayan.app']);
  assert.equal(readFileSync(join(w.dir, 'swap-result'), 'utf8').trim(), 'failed');
  assert.match(readFileSync(join(w.dir, 'swap.log'), 'utf8'), /the old version is back/);
});

test('swap: an app that never exits is left alone', { skip }, async () => {
  const w = world();
  const app = standIn();
  try {
    const helper = startSwap({ pid: app.pid, bundle: w.app, staged: w.staged, stage: w.stage, dir: w.dir, waitSecs: 1 });
    await until(() => !alive(helper), 'the helper gives up');
    assert.equal(versionOf(w.app), '0.2.1');
    assert.equal(versionOf(w.staged), '0.2.2');
    assert.deepEqual(readdirSync(w.apps), ['Adhyayan.app']);
    assert.equal(existsSync(join(w.dir, 'swap-result')), false, 'nothing to report: nothing was tried');
    assert.match(readFileSync(join(w.dir, 'swap.log'), 'utf8'), /gave up/);
  } finally { await stop(app); }
});
