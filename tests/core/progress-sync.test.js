// The pure rules for progress saved on this computer (app/core/progress-sync.js): merging logs by id and the load-time
// reconcile, one test per migration case.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeEvents, reconcile, overlayTouched, hasProgress, toProgress, pickFields } from '../../app/core/progress-sync.js';

const ev = (id, ts, dev = 'dev-a', seq = 0) => ({ v: 1, id, dev, seq, ts, day: '2026-11-21', type: 'quiz' });
const ids = (list) => list.map((e) => e.id);
const local = (over = {}) => ({ format: 'adhy.progress/1', device: 'dev-a', seq: 0, created: 1000, events: [], cards: {}, notes: {}, drafts: {}, settings: { theme: 'system' }, ...over });
const remote = (over = {}) => ({ format: 'adhy.me/1', empty: false, rev: 3, srev: 2, epoch: 'ep-1', created: 900, updated: 0, events: [], cards: {}, notes: {}, drafts: {}, settings: {}, ...over });

test('hasProgress: events, notes, drafts or cards count; settings alone do not', () => {
  assert.equal(hasProgress(local()), false);
  assert.equal(hasProgress(local({ settings: { theme: 'dark' } })), false);
  assert.equal(hasProgress(local({ events: [ev('a', 1)] })), true);
  assert.equal(hasProgress(local({ notes: { k: { text: 'x', t: 1 } } })), true);
  assert.equal(hasProgress(local({ drafts: { k: 'x' } })), true);
  assert.equal(hasProgress(null), false);
});

test('mergeEvents: a log that already holds the other comes back unchanged, in its own order', () => {
  // Clock jumps (the demo clock) make times go backwards inside one log: its order still wins.
  const a = [ev('a', 50), ev('b', 10), ev('c', 60)];
  assert.deepEqual(ids(mergeEvents(a, a.slice(0, 2))), ['a', 'b', 'c']);
  assert.deepEqual(ids(mergeEvents(a.slice(0, 1), a)), ['a', 'b', 'c']);
  assert.deepEqual(ids(mergeEvents(a, [])), ['a', 'b', 'c']);
  assert.deepEqual(mergeEvents(), []);
});

test('mergeEvents: logs that diverged keep every event once, interleaved by time, each log in its own order', () => {
  const common = [ev('a', 1), ev('b', 2)];
  const x = [...common, ev('x1', 5), ev('x2', 9)];
  const y = [...common, ev('y1', 3, 'dev-b'), ev('y2', 7, 'dev-b')];
  const m = mergeEvents(x, y);
  assert.deepEqual(ids(m), ['a', 'b', 'y1', 'x1', 'y2', 'x2']);
  assert.deepEqual(ids(mergeEvents(y, x)), ids(m), 'the same result whichever side comes first');
  const three = mergeEvents(x, y, [ev('z', 4, 'dev-c')]);
  assert.equal(three.length, 7);
  assert.equal(new Set(ids(three)).size, 7, 'no duplicates');
  assert.deepEqual(ids(mergeEvents([ev('d', 1), ev('d', 1)])), ['d'], 'a duplicate inside one log is dropped once');
});

test('overlayTouched: the other side, with this tab\'s changed keys on top; a deleted key stays deleted', () => {
  const base = { settings: { theme: 'dark', plain: true }, notes: { n1: { text: 'theirs', t: 5 }, n2: { text: 'old', t: 1 } }, drafts: {}, cards: {} };
  const mine = { settings: { theme: 'light', plain: false }, notes: { n1: { text: 'mine', t: 4 } }, drafts: { d: 'typing' }, cards: {} };
  const out = overlayTouched(base, mine, { settings: ['theme'], notes: ['n2'], drafts: ['d'] });
  assert.deepEqual(out.settings, { theme: 'light', plain: true });
  assert.deepEqual(out.notes, { n1: { text: 'theirs', t: 5 } }, 'n2 was deleted here');
  assert.deepEqual(out.drafts, { d: 'typing' });
  assert.deepEqual(overlayTouched(base, mine, {}), pickFields(base));
});

test('migration case 1: files empty, browser has progress → upload it once, with the "saved" note', () => {
  const l = local({ events: [ev('a', 1), ev('b', 2)], notes: { n: { text: 'x', t: 1 } } });
  const r = reconcile({ local: l, remote: remote({ empty: true, epoch: null, srev: 0 }), mark: null });
  assert.equal(r.action, 'migrate');
  assert.equal(r.note, 'saved');
  assert.equal(r.state, l, 'the browser copy is uploaded as it is');
  assert.equal(reconcile({ local: l, remote: remote({ empty: true }), mark: { epoch: 'ep-0', device: 'dev-a', seq: 2 } }).action, 'migrate', 'also after the files were deleted');
});

test('migration case 2: files have progress, browser empty (another port, a cleared browser) → take the files, keep this browser\'s device', () => {
  const r = reconcile({ local: local({ device: 'dev-new', settings: { theme: 'system', plain: false } }), remote: remote({ events: [ev('a', 1), ev('b', 2)], notes: { n: { text: 'x', t: 1 } }, settings: { theme: 'dark' } }), mark: null });
  assert.equal(r.action, 'adopt');
  assert.equal(r.note, 'loaded');
  assert.deepEqual(ids(r.state.events), ['a', 'b']);
  assert.equal(r.state.device, 'dev-new');
  assert.deepEqual(r.state.settings, { theme: 'dark', plain: false });
  assert.deepEqual(r.state.notes, { n: { text: 'x', t: 1 } });
  assert.equal(r.state.created, 900, 'the earlier start date');
  assert.equal(r.push, false);
});

test('migration case 3: both have progress, first meeting → merged by event id, no event dropped; newer side\'s settings, every note', () => {
  const l = local({ events: [ev('a', 1), ev('l1', 3), ev('l2', 6)], updated: 500, settings: { theme: 'light' }, notes: { both: { text: 'browser', t: 10 }, mine: { text: 'b', t: 2 } }, drafts: { d1: 'x' } });
  const rm = remote({ events: [ev('a', 1), ev('r1', 4, 'dev-b')], updated: 900, settings: { theme: 'dark' }, notes: { both: { text: 'file', t: 5 }, theirs: { text: 'f', t: 3 } }, drafts: { d2: 'y' } });
  const r = reconcile({ local: l, remote: rm, mark: null });
  assert.equal(r.action, 'merge');
  assert.equal(r.note, 'merged');
  assert.deepEqual(ids(r.state.events), ['a', 'l1', 'r1', 'l2']);
  assert.deepEqual(r.state.settings, { theme: 'dark' }, 'the files were changed later');
  assert.deepEqual(Object.keys(r.state.notes).sort(), ['both', 'mine', 'theirs']);
  assert.equal(r.state.notes.both.text, 'browser', 'the later version of the same note');
  assert.deepEqual(r.state.drafts, { d1: 'x', d2: 'y' });
  assert.equal(r.push, true, 'the files lack the browser\'s events');
  const older = reconcile({ local: { ...l, updated: 2000 }, remote: rm, mark: null });
  assert.deepEqual(older.state.settings, { theme: 'light' }, 'the browser was changed later');
});

test('steady state: the same epoch merges by id, lays this browser\'s unsaved keys over the files, and pushes only when the files lack something', () => {
  const evs = [ev('a', 1, 'dev-a', 1), ev('b', 2, 'dev-a', 2)];
  const same = reconcile({ local: local({ events: evs, seq: 2, settings: { theme: 'dark' } }), remote: remote({ events: evs, settings: { theme: 'dark' } }), mark: { epoch: 'ep-1', device: 'dev-a', seq: 2, touched: {} } });
  assert.equal(same.action, 'merge');
  assert.equal(same.push, false);
  assert.equal(same.note, null, 'no note once this browser has saved before');
  // The tab closed before its last change reached the files.
  const ahead = reconcile({ local: local({ events: [...evs, ev('c', 3, 'dev-a', 3)], seq: 3, settings: { theme: 'light' } }), remote: remote({ events: evs, settings: { theme: 'dark', plain: true } }), mark: { epoch: 'ep-1', device: 'dev-a', seq: 2, touched: { settings: ['theme'] } } });
  assert.deepEqual(ids(ahead.state.events), ['a', 'b', 'c']);
  assert.deepEqual(ahead.state.settings, { theme: 'light', plain: true }, 'only the key this browser changed wins');
  assert.equal(ahead.push, true);
  // Another browser saved more: this one picks it up.
  const behind = reconcile({ local: local({ events: evs, seq: 2 }), remote: remote({ events: [...evs, ev('z', 9, 'dev-b', 1)] }), mark: { epoch: 'ep-1', device: 'dev-a', seq: 2, touched: {} } });
  assert.deepEqual(ids(behind.state.events), ['a', 'b', 'z']);
  assert.equal(behind.state.seq, 2);
  assert.equal(behind.push, false);
});

test('after a restore or fresh start elsewhere (new epoch): the files win, plus only what this browser wrote since its last save', () => {
  const old = [ev('a', 1, 'dev-a', 1), ev('b', 2, 'dev-a', 2)];
  const since = ev('c', 3, 'dev-a', 3);
  const r = reconcile({ local: local({ events: [...old, since], seq: 3 }), remote: remote({ epoch: 'ep-2', events: [ev('n', 5, 'dev-b', 1)] }), mark: { epoch: 'ep-1', device: 'dev-a', seq: 2, touched: {} } });
  assert.equal(r.action, 'adopt');
  assert.deepEqual(ids(r.state.events), ['c', 'n'], 'the replaced events stay gone; the unsaved one is kept');
  assert.equal(r.push, true);
});

test('nothing anywhere: nothing to do', () => {
  const r = reconcile({ local: local(), remote: remote({ empty: true, epoch: null }), mark: null });
  assert.equal(r.action, 'none');
  assert.equal(r.push, false);
});

test('toProgress: a snapshot becomes a file "Restore from a file" reads', () => {
  const p = toProgress(remote({ events: [ev('a', 1, 'dev-a', 1), ev('b', 2, 'dev-a', 7)], settings: { theme: 'dark' } }), { exported: '2026-11-21T00:00:00.000Z' });
  assert.equal(p.format, 'adhy.progress/1');
  assert.equal(p.device, 'dev-a');
  assert.equal(p.seq, 7);
  assert.equal(p.events.length, 2);
  assert.deepEqual(p.settings, { theme: 'dark' });
  assert.equal(p.exported, '2026-11-21T00:00:00.000Z');
});
