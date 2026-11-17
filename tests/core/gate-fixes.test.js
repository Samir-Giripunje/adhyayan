import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planDay } from '../../app/core/planner.js';
import { obligations } from '../../app/core/obligations.js';
import { proposeActions } from '../../app/core/analysis.js';
import { freezeSet } from '../../app/core/assemble.js';
import { nextStudyDay } from '../../app/core/cal.js';
import { synthCourse, seed } from './synth.js';
import { MONDAY } from './course-fixtures.js';

const unit = (ids, n = 2) => ({ id: 'u1', topics: ids.map((id) => ({ id, n, min: n === 3 ? 25 : 19 })) });
const item = (topic, id, kc, level) => ({ id: `${topic}/${id}`, version: 1, family: `${topic}-${id}`, kind: 'single', class: 'mcq', scaffold: 'independent', level, topic, kcs: [kc], use: 'set', origin: 'static', seal: 'public', est_seconds: 60, prompt_md: id, options: [{ id: 'a', md: 'a', correct: true, why_md: '' }], hints: ['', ''], solution_md: '', provenance: { origin: 'static' } });

test('gate fix 1: a set covers a KC whose only unseen items sit three rungs below the topic pointer (§7.2 item 6)', () => {
  const c = synthCourse({ units: [unit(['a', 'b', 'c'], 3)] });
  const d = MONDAY + 7;
  const E = seed(c.model, { topics: { a: { studied: d - 2 } } });
  E.topics.a.ladder.rung = 4;
  const items = { a: [item('a', 'k1-1', 'a-k1', 1), item('a', 'k1-2', 'a-k1', 1), ...[0, 1, 2, 3].flatMap((i) => [item('a', `k2-${i}`, 'a-k2', 4), item('a', `k3-${i}`, 'a-k3', 4)])] };
  const m = freezeSet({ id: 's1', created: 'x', day: d, scope: [{ id: 'a', kcs: c.model.info.a.kcs }], model: c.model, E, items, seed: 'x' });
  assert.ok(m.items.some((x) => x.item.startsWith('a/k1-')), JSON.stringify(m.items));
  assert.deepEqual(m.pending_coverage, []);
});

test('gate fix 2: with more than 3 failed topics, every failed topic still gets its repair → retest (§9.5 item 4)', () => {
  const c = synthCourse({ units: [unit(['a', 'b', 'c', 'd', 'e'])] });
  const byTopic = ['a', 'b', 'c', 'd'].map((t) => ({ topic: t, qualification: 'concept', pass: false })).concat([{ topic: 'e', qualification: 'concept', pass: true }]);
  const actions = proposeActions({ paper: {}, losses: [], byTopic, model: c.model });
  assert.deepEqual(actions.filter((a) => a.retest).map((a) => a.target), ['a', 'b', 'c', 'd']);
  assert.ok(actions.every((a) => a.auto));
});

test('gate fix 3: a stuck topic takes its contract as a retest once Practiced, and again after a failed retest and its repair (§6.4)', () => {
  const c = synthCourse({ units: [unit(['a', 'b', 'c'])] });
  const study = c.model.budget.study;
  const d0 = MONDAY + 7;
  const E = seed(c.model, { topics: { a: { practiced: d0, proof: d0 + 2 }, b: { practiced: d0, proof: d0 + 2 }, c: { studied: d0 } } });
  E.topics.c.setsBeforePracticed = 2;
  E.papers['unit-1'] = { attempt: 'unit-1', kind: 'unit', status: 'done', doneDay: d0 + 2, day: d0 + 2, meta: { obligation: 'unit:u1' }, manifest: { topics: [] }, parts: [], voided: new Set(), graded: {}, flags: [], reviewPass: {}, causes: {}, assisted: false, analysisDone: true };
  E.topics.c.practicedDay = d0 + 5;
  const due = nextStudyDay(d0 + 5, study);
  assert.ok(obligations(c.model, E, due).list.some((o) => o.id === 'retest:c'), 'stuck retest due the study day after Practiced');
  E.papers['retest-1'] = { attempt: 'retest-1', kind: 'retest', status: 'done', doneDay: due, day: due, meta: { obligation: 'retest:c' }, manifest: { topics: [] }, parts: [], voided: new Set(), graded: {}, flags: [], reviewPass: {}, causes: {}, assisted: false, analysisDone: true };
  E.topics.c.failed.push({ attempt: 'retest-1', day: due, kind: 'retest' });
  E.topics.c.lastFailDay = due;
  const later = nextStudyDay(due, study);
  assert.ok(!obligations(c.model, E, later).list.some((o) => o.id === 'retest:c'), 'waits for the repair');
  E.actions.push({ kind: 'repair', target: 'c', minutes: 12, status: 'done', doneDay: later, day: due, attempt: 'retest-1', index: 0 });
  assert.ok(obligations(c.model, E, nextStudyDay(later, study)).list.some((o) => o.id === 'retest:c'), 'a second retest after the repair');
});

test('gate fix 4: at D_day 30 a 12-minute repair runs cut to P = 10, so the retest that needs it can follow (§6.1, §6.2 step 3)', () => {
  const c = synthCourse({ D: 30, units: [unit(['a', 'b', 'c'])] });
  const d = MONDAY + 7;
  const E = seed(c.model, { topics: { a: { practiced: d - 3 } } });
  E.actions.push({ kind: 'repair', target: 'a', minutes: 12, status: 'accepted', day: d - 1, attempt: 'unit-1', index: 0, reason: 'contract not passed' });
  const p = planDay({ model: c.model, E, day: d });
  const r = p.items.find((x) => x.kind === 'repair');
  assert.equal(r.min, 10);
  assert.match(r.why, /cut to 10 min/);
  assert.ok(p.total <= 30);
});
