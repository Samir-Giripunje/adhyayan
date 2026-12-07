// A forms (or transfer) job sends only its own items' held-out tests. The Referee's gates also look at the practice set,
// whose code and debug items have their held-out tests on file already: a new forms job must not be rejected for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRoot, fakeEnv, CODE, COURSE } from './desk-fixture.js';

const T = 'emb-cosine';

function formsFailures(mutate = () => {}) {
  const root = makeRoot({ stubTopics: [], stubUnit: false });
  const dir = join(root, 'atlas', 'topics', T);
  const rj = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const sealed = { A: rj('sealed/A.json'), B: rj('sealed/B.json') };
  const held = rj('held-out.json');
  // The topic has its practice set (two code/debug items with held-out tests) and no forms yet.
  for (const f of ['A', 'B']) writeFileSync(join(dir, 'sealed', `${f}.json`), '[]\n');
  const formsHeld = Object.fromEntries(Object.entries(held).filter(([k]) => k.includes('/lab-')));
  writeFileSync(join(dir, 'held-out.json'), `${JSON.stringify(Object.fromEntries(Object.entries(held).filter(([k]) => !k.includes('/lab-'))), null, 2)}\n`);
  const out = { A: sealed.A, B: sealed.B, held_out: formsHeld };
  mutate({ dir, out });
  const script = `
    import { HANDLERS } from ${JSON.stringify(join(CODE, 'tools', 'referee.mjs'))};
    const job = { spec: { id: 'forms-${T}', kind: 'forms', topic: '${T}', course: '${COURSE}' }, state: { state: 'validating' } };
    const r = HANDLERS.forms(job, JSON.parse(process.argv[1]));
    console.log(JSON.stringify(r.failures || []));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(out)], { env: fakeEnv(root), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

test('a forms job is not rejected for the practice set\'s code items, whose held-out tests are on file', () => {
  const failures = formsFailures();
  assert.deepEqual(failures.filter((f) => /no held-out tests/.test(f)), [], failures.join('\n'));
});

test('a forms job still needs held-out tests for its own code items', () => {
  const failures = formsFailures(({ out }) => { out.held_out = {}; });
  assert.ok(failures.some((f) => /lab-[ab]\d*: no held-out tests/.test(f)), failures.join('\n'));
  assert.ok(!failures.some((f) => /set-\d+: no held-out tests/.test(f)), failures.join('\n'));
});
