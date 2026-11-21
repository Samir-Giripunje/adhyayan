import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CODE } from './desk-fixture.js';
import { pollMs, POLL_MS } from '../../app/core/poll.js';
import { workerPollMs } from '../../tools/worker.mjs';

// Every source file the app, the bridge and the CLI ship, without the tests.
function sources(dir, out = []) {
  for (const name of readdirSync(join(CODE, dir))) {
    const rel = join(dir, name);
    if (statSync(join(CODE, rel)).isDirectory()) sources(rel, out);
    else if (/\.(m?js|html)$/.test(name)) out.push(rel);
  }
  return out;
}
const SHIPPED = [...sources('app'), ...sources('bridge'), ...sources('tools'), 'index.html'];

test('test-only hook: the page polls every 1.5 s while work runs and 15 s otherwise unless a test sets window.__adhyTestPoll', () => {
  assert.deepEqual(POLL_MS, { live: 1500, idle: 15000 });
  assert.equal(globalThis.__adhyTestPoll, undefined);
  assert.equal(pollMs(true), 1500, 'no hook: the production interval');
  assert.equal(pollMs(false), 15000);
  assert.equal(pollMs(true, {}), 1500);
  assert.equal(pollMs(false, {}), 15000);
  assert.equal(pollMs(true, null), 1500);
  assert.equal(pollMs(true, { __adhyTestPoll: { idle: 50 } }), 1500, 'only the value a test names changes');
  assert.equal(pollMs(false, { __adhyTestPoll: { live: 50, idle: 'soon' } }), 15000, 'a value that is not a positive number is ignored');
  assert.equal(pollMs(true, { __adhyTestPoll: { live: 0 } }), 1500);
  assert.equal(pollMs(true, { __adhyTestPoll: { live: 80, idle: 400 } }), 80);
  assert.equal(pollMs(false, { __adhyTestPoll: { live: 80, idle: 400 } }), 400);
  const setters = SHIPPED.filter((f) => /__adhyTestPoll\s*=/.test(readFileSync(join(CODE, f), 'utf8')));
  assert.deepEqual(setters, [], 'nothing the app ships sets the hook');
});

test('test-only hook: the background worker idles 3 s between looks unless ADHY_TEST_WORKER_POLL_MS is set', () => {
  assert.equal(process.env.ADHY_TEST_WORKER_POLL_MS, undefined, 'the test runner itself does not set it');
  assert.equal(workerPollMs(), 3000);
  assert.equal(workerPollMs({}), 3000);
  assert.equal(workerPollMs({ ADHY_TEST_WORKER_POLL_MS: '' }), 3000);
  assert.equal(workerPollMs({ ADHY_TEST_WORKER_POLL_MS: 'fast' }), 3000);
  assert.equal(workerPollMs({ ADHY_TEST_WORKER_POLL_MS: '5' }), 3000, 'too short to be meant');
  assert.equal(workerPollMs({ ADHY_TEST_WORKER_POLL_MS: '100' }), 100);
  const setters = SHIPPED.filter((f) => /ADHY_TEST_WORKER_POLL_MS/.test(readFileSync(join(CODE, f), 'utf8')) && f !== join('tools', 'worker.mjs'));
  assert.deepEqual(setters, [], 'only the worker reads it, and nothing the app ships sets it');
});
