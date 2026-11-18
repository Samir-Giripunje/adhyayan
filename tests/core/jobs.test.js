import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAP, KINDS, ROLES, newSpec, initialState, pickNext, lease, expire, reject, release, stale, unbindable, accept, submit, validating, summary, workerStatus, quarantined, servable, passRates, totals } from '../../app/core/jobs.js';
import { validator } from '../../tools/node.mjs';

const T0 = Date.parse('2026-11-18T09:00:00Z');
const mk = (id, kind, priority, at = T0) => ({ spec: newSpec({ id, kind, course: 'c', topic: 't', inputs: {}, priority, created: new Date(at).toISOString() }), state: initialState(at) });

test('every job kind maps to a role from F.2; background eligibility follows the role and never covers P0', () => {
  for (const [kind, k] of Object.entries(KINDS)) assert.ok(ROLES[k.role], `${kind} → ${k.role}`);
  assert.equal(mk('a', 'lesson', 1).spec.background_ok, true);
  assert.equal(mk('b', 'forge', 0).spec.background_ok, false, 'Forge is interactive (P0)');
  for (const r of ['adhy-intake', 'adhy-examiner', 'adhy-analyst', 'adhy-coach', 'adhy-work']) assert.equal(ROLES[r].bg, false, r);
  const v = validator();
  assert.deepEqual(v('job', mk('lesson-t', 'lesson', 1).spec), [], 'specs validate against adhy.job/1 (§13.13)');
  assert.equal(mk('s', 'solve', 1).spec.lease_min, 10, 'blind solve leases 10 minutes');
});

test('the 4-job cap holds across interactive and background leases', () => {
  let jobs = Array.from({ length: 7 }, (_, i) => mk(`j${i}`, 'lesson', 1, T0 + i));
  for (let i = 0; i < 4; i++) {
    const p = pickNext(jobs, { now: T0, background: i % 2 === 0 });
    assert.ok(p.job, `lease ${i}`);
    jobs = jobs.map((j) => (j.spec.id === p.job.spec.id ? lease(j, { now: T0, by: i % 2 ? 'adhy-work' : 'worker', background: i % 2 === 0 }) : j));
  }
  for (const background of [true, false]) {
    const p = pickNext(jobs, { now: T0, background });
    assert.equal(p.job, null);
    assert.match(p.reason, /cap: 4 jobs already running across interactive and background work/);
  }
  assert.equal(CAP, 4);
  assert.equal(summary(jobs, T0).running, 4);
});

test('priorities: P0 first for /adhy-work; the background worker never leases P0; FIFO within a priority', () => {
  const jobs = [mk('late-p1', 'lesson', 1, T0 + 5), mk('p3', 'forms', 3), mk('early-p1', 'stock', 1, T0 + 1), mk('forge', 'forge', 0, T0 + 9)];
  assert.equal(pickNext(jobs, { now: T0, interactive: true }).job.spec.id, 'forge');
  assert.equal(pickNext(jobs, { now: T0, background: true }).job.spec.id, 'early-p1');
  assert.equal(pickNext(jobs, { now: T0, role: 'adhy-setter', background: true }).job.spec.id, 'early-p1');
});

test('states: leased → expired → queued; rejected twice re-queues with the note; a third failure blocks with a visible gap', () => {
  let j = lease(mk('x', 'stock', 1), { now: T0, by: 'w' });
  assert.equal(j.state.lease_until, T0 + 20 * 60e3);
  j = expire([j], T0 + 21 * 60e3)[0];
  assert.deepEqual(j.state.history.slice(-2).map((h) => h.state), ['expired', 'queued']);
  for (let a = 0; a < 2; a++) {
    j = validating(submit(lease(j, { now: T0, by: 'w' }), { now: T0 }), { now: T0 });
    j = reject(j, { now: T0, failures: [`G1 practice short (${a})`] });
    assert.equal(j.state.state, 'queued');
    assert.equal(j.state.attempt, a + 1);
    assert.match(j.state.note, /G1 practice short/);
  }
  j = reject(validating(submit(lease(j, { now: T0, by: 'w' }), { now: T0 }), { now: T0 }), { now: T0, failures: ['G2 key does not reproduce'] });
  assert.equal(j.state.state, 'blocked');
  assert.deepEqual(j.state.gap, ['G2 key does not reproduce']);
  assert.equal(summary([j], T0).gaps[0].id, 'x');
  const r = release(lease(mk('q', 'lesson', 1), { now: T0, by: 'w' }), { now: T0, note: 'quota-out' });
  assert.equal(r.state.state, 'queued');
  assert.equal(r.state.attempt, 0, 'a quota-out return is not an attempt');
  const s = stale(lease(mk('s', 'lesson', 1), { now: T0, by: 'w' }), { now: T0, inputs: ['topic'] });
  assert.equal(s.state.state, 'queued');
  assert.equal(accept(s, { now: T0 }).state.state, 'accepted');
  const u = unbindable(lease(mk('u', 'lesson', 1), { now: T0, by: 'w' }), { now: T0, inputs: ['topic'] });
  assert.equal(u.state.state, 'blocked', 'a stale job that cannot be re-bound stops instead of looping');
  assert.match(u.state.gap[0], /no request to re-bind/);
});

test('the worker chip: on · n running, off, paused (quota), unavailable (fallback message), none', () => {
  assert.equal(workerStatus({ state: 'on', cli: 'claude', heartbeat: T0, running: 2 }, T0 + 1000).label, 'Background stocking · on · 2 running');
  assert.equal(workerStatus({ state: 'on', want: 'off', cli: 'claude', heartbeat: T0 }, T0).state, 'off');
  assert.equal(workerStatus({ state: 'on', cli: 'claude', heartbeat: T0 }, T0 + 10 * 60e3).state, 'stopped', 'a stale heartbeat is not "on"');
  assert.match(workerStatus({ state: 'paused', cli: 'claude', until: T0 + 3600e3 }, T0).label, /paused \(quota\) until/);
  const u = workerStatus({ state: 'unavailable', cli: 'claude', message: 'Background stocking unavailable for claude: stocking runs while /adhy-work is open' }, T0);
  assert.match(u.label, /Background stocking unavailable for claude/);
  assert.match(u.detail, /stocking runs while \/adhy-work is open/);
  assert.equal(workerStatus(null, T0).label, 'No agent connected');
});

test('G7 in use: one flag quarantines a generated item; pass rates outside 60–85% are reported', () => {
  const events = [{ type: 'item.flag', item: 'sd-dns/forge-1', generated: true, reason: 'wrong' }, { type: 'item.flag', item: 'sd-dns/set-1', generated: false }];
  const q = quarantined(events);
  assert.deepEqual([...q], ['sd-dns/forge-1'], 'a static item is not quarantined by one flag');
  assert.deepEqual(servable({ 'sd-dns': [{ id: 'sd-dns/forge-1' }, { id: 'sd-dns/set-1' }] }, q)['sd-dns'].map((x) => x.id), ['sd-dns/set-1']);
  const graded = Array.from({ length: 6 }, (_, i) => ({ type: 'graded', item: 'g1', first: true, correct: i < 5 }));
  assert.deepEqual(passRates(graded, new Set(['g1'])), [{ item: 'g1', n: 6, rate: 5 / 6, outside: false }]);
  assert.equal(passRates([...graded, ...graded], new Set(['g1']))[0].outside, false);
  assert.equal(passRates(Array.from({ length: 5 }, () => ({ type: 'graded', item: 'g2', first: true, correct: true })), new Set(['g2']))[0].outside, true);
});

test('token totals sum every call of a job', () => {
  assert.deepEqual(totals([{ input: 2, cache_read: 10, cache_write: 5, output: 7, ms: 100 }, { input: 1, cache_read: 0, cache_write: 0, output: 3, ms: 50 }]), { input: 3, cache_read: 10, cache_write: 5, output: 10, calls: 2, ms: 150 });
});

test('app/core/jobs.js stays free of Node and browser globals', () => {
  assert.doesNotMatch(readFileSync(new URL('../../app/core/jobs.js', import.meta.url), 'utf8'), /node:|process\.|require\(/);
});

test('skill contracts: every F.2 skill exists in desk/.agents/skills, is symlinked for Claude, and documents every mode its jobs use', async () => {
  const { readdirSync, lstatSync, readlinkSync, readFileSync: read } = await import('node:fs');
  const { code } = await import('../../tools/node.mjs');
  const F2 = ['adhy-intake', 'adhy-scout', 'adhy-architect', 'adhy-critic', 'adhy-author', 'adhy-visual', 'adhy-setter', 'adhy-examiner', 'adhy-solver', 'adhy-analyst', 'adhy-coach', 'adhy-repair', 'adhy-curator', 'adhy-work'];
  assert.deepEqual(Object.keys(ROLES).sort(), [...F2].sort());
  for (const s of F2) {
    const text = read(code('desk', '.agents', 'skills', s, 'SKILL.md'), 'utf8');
    assert.match(text, new RegExp(`^---\\nname: ${s}\\n`), s);
    const link = code('desk', '.claude', 'skills', s);
    assert.ok(lstatSync(link).isSymbolicLink(), `${s} symlinked into desk/.claude/skills`);
    assert.equal(readlinkSync(link), `../../.agents/skills/${s}`);
  }
  for (const [kind, k] of Object.entries(KINDS)) assert.match(read(code('desk', '.agents', 'skills', k.role, 'SKILL.md'), 'utf8'), new RegExp(`\`${k.mode}\``), `${k.role} documents mode ${k.mode} (job kind ${kind})`);
  const hook = JSON.parse(read(code('desk', '.claude', 'settings.json'), 'utf8'));
  assert.match(hook.hooks.SessionStart[0].hooks[0].command, /job list --pending/);
});

test('Forge requests carry concrete target rungs: same, harder (rung + 1) and mix (rung ± 1), clamped to L1–L5', async () => {
  const { forgeLevels } = await import('../../app/core/jobs.js');
  assert.deepEqual(forgeLevels(4, 'harder'), [5]);
  assert.deepEqual(forgeLevels(5, 'harder'), [5]);
  assert.deepEqual(forgeLevels(1, 'mix'), [1, 2]);
  assert.deepEqual(forgeLevels(3, 'same'), [3]);
  assert.deepEqual(forgeLevels(undefined, 'same'), [2], 'a topic starts at L2 (S5-4)');
});
