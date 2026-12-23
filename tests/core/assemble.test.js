import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freezeSet, freezeHalfway, forge, matchStudied, reviewItem, practicePool, codeTasks, codeMinutes, mixRows } from '../../app/core/assemble.js';
import { foldEvidence, emptyEvidence, applyEvent } from '../../app/core/evidence.js';
import { atDay, dateOf } from '../../app/core/cal.js';
import { loadCourse, MONDAY } from './course-fixtures.js';
import { validator } from '../../tools/node.mjs';
import { seed, synthCourse, synthStock } from './synth.js';

const c = loadCourse('embeddings-semantic-search');
const m = c.model;
const d = MONDAY;
const ev = (type, payload, seq) => ({ v: 1, id: `e${seq}`, dev: 't', seq, ts: atDay(d) + seq, day: dateOf(d), type, ...payload });

test('F6: a started set is frozen; reload gives the same items, versions and seed; newly studied topics go to a new set', () => {
  const E0 = seed(m, { topics: { 'emb-features': { studied: d } } });
  const args = { id: 'set-a', created: new Date(atDay(d)).toISOString(), day: d, scope: [{ id: 'emb-features', kcs: m.info['emb-features'].kcs }], model: m, E: E0, items: c.items, seed: 'seed-1', S: 15 };
  const manifest = freezeSet(args);
  assert.deepEqual(validator()('set', manifest), []);
  const events = [ev('set.frozen', { manifest }, 1)];
  const E1 = foldEvidence(events, m.info);
  assert.deepEqual(E1.sets['set-a'].manifest.items, manifest.items, 'reload: the frozen manifest is the source, not a re-draw');
  const reopened = E1.sets['set-a'].manifest;
  assert.equal(reopened.seed, 'seed-1');
  assert.deepEqual(reopened.items.map((x) => [x.item, x.version]), manifest.items.map((x) => [x.item, x.version]));
  const E2 = seed(m, { topics: { 'emb-features': { studied: d }, 'emb-keyword-gap': { studied: d } } }, E1);
  const next = freezeSet({ ...args, id: 'set-b', E: E2, scope: [{ id: 'emb-keyword-gap', kcs: m.info['emb-keyword-gap'].kcs }], seed: 'seed-2' });
  assert.ok(next.items.every((x) => !manifest.items.some((y) => y.item === x.item)), 'the new topic goes to a new set; the started set never changes');
  assert.deepEqual(E1.sets['set-a'].manifest.items, manifest.items);
});

test('first set on a std-3 topic takes ≤ 50% of pre-built stock (6), at the rung with 1 above once the exit ticket passes, ≥ 2 kinds, unseen first; m_set 9', () => {
  const E = seed(m, { topics: { 'emb-model': { studied: d } } });
  E.topics['emb-model'].setKcs.clear();
  E.topics['emb-model'].exitPassedDay = d;
  const s = freezeSet({ id: 's', created: 'x', day: d, scope: [{ id: 'emb-model', kcs: m.info['emb-model'].kcs }], model: m, E, items: c.items, seed: 1, S: 30 });
  const cur = s.items.filter((x) => x.slot === 'current').map((x) => c.items['emb-model'].find((i) => i.id === x.item));
  assert.equal(s.scope.topics[0].c_t, 6);
  assert.equal(cur.length, 6);
  assert.equal(s.minutes, 9);
  assert.ok(new Set(cur.map((x) => x.kind)).size >= 2);
  assert.ok(cur.filter((x) => x.level === 3).length >= 1, 'one item above the rung');
  assert.ok(m.info['emb-model'].kcs.every((k) => cur.some((x) => x.kcs.includes(k))), 'coverage: every KC gets an application item');
  const stuffed = freezeSet({ id: 's2', created: 'x', day: d, scope: ['emb-model', 'emb-features', 'emb-search'].map((id) => ({ id, kcs: m.info[id].kcs })), model: m, E: seed(m, {}), items: c.items, seed: 1, S: 15 });
  // a written answer (and code) sits on top of the share, so only the questions are held to S
  const onTop = stuffed.items.map((x) => Object.values(c.items).flat().find((i) => i.id === x.item)).reduce((a, i) => a + (i.class === 'judged' ? Math.round(i.est_seconds / 60) : i.class === 'code' ? codeMinutes(i) : 0), 0);
  assert.ok(stuffed.minutes - onTop <= 15, 'over S: interleave, stretch, then current items cut to 3 a topic');
});

test('the halfway check draws 6–8 unseen L2–L3 practice items over topics 1…⌈n/2⌉, ≥ 1 per topic, plus an integration item', () => {
  const topics = ['emb-keyword-gap', 'emb-features', 'emb-cosine'];
  const h = freezeHalfway({ id: 'h', created: '2026-11-23T09:00:00.000Z', unit: 'emb-u1-meaning', topics, model: m, E: emptyEvidence(), items: c.items, seed: 1 });
  assert.ok(h.items.length >= 6 && h.items.length <= 8, `${h.items.length}`);
  assert.ok(topics.every((t) => h.items.some((x) => x.item.startsWith(`${t}/`))));
  const code = h.items.map((x) => c.items[x.item.split('/')[0]].find((i) => i.id === x.item)).filter((i) => i.class === 'code');
  assert.equal(code.length, 1, 'one code task takes the place of one question');
  assert.equal(h.minutes, 8 + codeMinutes(code[0]), 'its minutes are counted');
  assert.ok(h.items.every((x) => x.slot === 'halfway'));
  assert.deepEqual(validator()('set', h), []);
});

test('Forge serves unseen stock first and says "queued" with no agent when the rung is empty', () => {
  const E = emptyEvidence();
  const f = forge({ topics: ['emb-cosine'], level: 'same', count: 5, model: m, E, items: c.items, seed: 1 });
  assert.ok(f.items.length > 0);
  for (const id of practicePool(c.items, 'emb-chunking')) E.exposure.add(id.id);
  const q = forge({ topics: ['emb-chunking'], level: 'same', count: 5, model: m, E, items: c.items, seed: 1 });
  assert.equal(q.items.length, 0);
  assert.match(q.text, /No unseen items at this level; queued/);
});

test('"Log what I studied" maps free text to topics with a local matcher; review items follow the topic mode', () => {
  assert.deepEqual(matchStudied('watched a video on cosine similarity and the dot product', m).slice(0, 1), ['emb-cosine']);
  assert.ok(matchStudied('HNSW graphs and efSearch tuning', m).includes('emb-hnsw'));
  assert.equal(reviewItem(c.items['emb-model'], 'kc-embedding-def', 'quiz', emptyEvidence()).class, 'mcq');
  assert.equal(reviewItem(c.items['emb-search'], m.info['emb-search'].kcs[0], 'prediction', emptyEvidence()).class, 'predict');
});

test('a lesson whose questions have all been seen still gets practice that can finish it', () => {
  const c = synthCourse({ units: [{ id: 'u1', topics: [{ id: 'A' }] }] });
  const st = synthStock(c.model);
  const items = { A: st.items.A.filter((x) => x.use === 'set').slice(0, 6) };
  const info = c.model.info.A;
  const day = MONDAY + 3;
  const E = seed(c.model, { topics: { A: { studied: day - 2 } } });
  for (const x of items.A) { E.exposure.add(x.id); E.items[x.id] = { attempts: 1, lastDay: day - 2, everCorrect: !x.kcs.includes(info.kcs[0]) }; }
  const manifest = freezeSet({ id: 's', created: '', day, scope: [{ id: 'A', kcs: info.kcs }], model: c.model, E, items, seed: 'x' });
  const picked = manifest.items.map((r) => items.A.find((x) => x.id === r.item));
  assert.ok(picked.length >= Math.min(4, items.A.length), `a set of ${picked.length}`);
  for (const k of info.kcs) assert.ok(picked.some((x) => x.kcs.includes(k)), `${k} is asked again`);
  assert.equal(picked[0].kcs.includes(info.kcs[0]), true, 'the one never answered right comes first');
});

test('a question is never mixed in from a confusable lesson the learner has not had', () => {
  const c = synthCourse({ units: [{ id: 'u1', topics: [{ id: 'A' }, { id: 'B' }] }] });
  const st = synthStock(c.model);
  c.model.info.A.confusable = ['B'];
  const day = MONDAY + 3;
  const set = (topics) => freezeSet({ id: 's', created: '', day, scope: [{ id: 'A', kcs: c.model.info.A.kcs }], model: c.model, E: seed(c.model, { topics }), items: st.items, seed: 'x' });
  assert.equal(set({ A: { studied: day } }).items.filter((r) => r.item.startsWith('B/')).length, 0);
  assert.ok(set({ A: { studied: day }, B: { studied: day - 1 } }).items.some((r) => r.item.startsWith('B/')), 'once had, it is mixed in');
});

test('a practice mixes: no three of one kind while another is left, and writing stands between reading', () => {
  const r = (kind, cls = 'mcq') => ({ it: { kind, class: cls } });
  const rows = [r('single'), r('single'), r('single'), r('single'), r('predict_output'), r('single'), r('predict_output'), r('code', 'code'), r('code', 'code')];
  const out = mixRows(rows).map((x) => x.it.kind);
  assert.equal(out.length, rows.length);
  for (let i = 2; i < 7; i++) assert.ok(!(out[i] === out[i - 1] && out[i] === out[i - 2]) || out.slice(i).every((k) => k === out[i] || k === 'code'), out.join(' '));
  const at = out.flatMap((k, i) => (k === 'code' ? [i] : []));
  assert.ok(at[0] > 0 && at[1] < out.length - 1 && at[1] - at[0] > 1, out.join(' '));
});

test('of a lesson’s two tasks in a set one is written and one is mended, where it has both', () => {
  const task = (id, kind, level) => ({ id: `T/${id}`, kind, class: 'code', level, use: 'set', kcs: ['k'], topic: 'T' });
  const items = { T: [task('a', 'code', 1), task('b', 'code', 2), task('c', 'debug', 3)] };
  const E = { sets: {}, exposure: new Set(), items: {} };
  assert.deepEqual(codeTasks(items, 'T', E).map((x) => x.id), ['T/a', 'T/c']);
  assert.deepEqual(codeTasks(items, 'T', E, { max: 1 }).map((x) => x.id), ['T/a']);
});
