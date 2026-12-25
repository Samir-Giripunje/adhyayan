import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shardParams, shardState, shardVars, shardReach, shardLayout, shardWords, askedWords, placedWords, W } from '../../app/core/shards.js';
import { checkVisual, visualStates, GENERIC_KINDS } from '../../app/core/vstate.js';
import { visualChecks } from '../../app/core/stock.js';
import { needsScreensApp } from '../../bridge/pack.mjs';

const block = () => JSON.parse(readFileSync(new URL('../fixtures/shard-boxes/same-accounts.json', import.meta.url), 'utf8'));
const P = shardParams(block().params);
const ask = (q) => ({ q });

test('the accounts stand where each rule says, and a question asks the boxes that hold its chips', () => {
  assert.deepEqual(shardState(P, 'range', ask('span')).asked, ['1', '2']);
  assert.deepEqual(shardState(P, 'hash', ask('span')).asked, ['1', '2', '3', '5']);
  assert.deepEqual(shardState(P, 'directory', ask('span')).asked, ['1', '2', '3', '5']);
  assert.deepEqual(shardState(P, 'range', null).there.map((b) => b.id), ['1', '2', '3', '4', '5']);
  assert.deepEqual(shardState(P, 'directory', ask('harbour')).asked, ['6']);
  assert.equal(shardVars(P, 'directory', ask('harbour')).alone, 1);
  assert.equal(shardVars(P, 'range', ask('harbour')).alone, 0);
  assert.equal(shardVars(P, 'hash', { c: '101' }).asked, 1);
  assert.equal(shardVars(P, 'range', null).asked, 0);
  assert.equal(shardVars(P, 'range', null).moved, 0);
  assert.equal(askedWords(P, 'range', ask('span')), 'Accounts 101 to 104: asks 2 of 5 shards (shard 1 and shard 2).');
  assert.equal(askedWords(P, 'directory', { c: '105' }), 'Account 105 (Harbour) is on shard 6: 1 of 6 shards is asked.');
  assert.equal(askedWords(P, 'hash', null), '');
  assert.match(placedWords(P, 'hash'), /^shard 1: 102, 108\. shard 2: 104, 106\. shard 3: 101, 110\. shard 4: 105 \(Harbour\), 109\. shard 5: 103, 107\.$/);
});

test('a question that names no key asks every box there is, sizes pile up against a limit, moves are counted', () => {
  const all = shardParams({ ...block().params, questions: [{ id: 'today', label: 'Everybody who paid today', chips: ['102', '108'], every: true }] });
  assert.deepEqual(shardState(all, 'range', ask('today')).asked, ['1', '2', '3', '4', '5']);
  assert.equal(shardVars(all, 'directory', ask('today')).asked, 6);
  assert.equal(shardVars(all, 'hash', ask('today')).asked_all, 1);
  assert.equal(askedWords(all, 'hash', ask('today')), 'Everybody who paid today: asks all 5 shards.');
  const sized = shardParams({ boxes: ['1', '2'], box_word: 'shard', chip_word: 'merchant', limit: 3500, unit: 'sales a second', chips: [{ id: 'Harbour', size: 1800 }, { id: 'others', size: 2600 }], rules: [{ label: 'hashed', holds: { 1: ['Harbour', 'others'] } }, { label: 'pinned', holds: { 1: ['others'], 2: ['Harbour'] } }] });
  assert.equal(shardVars(sized, 'hashed', null).most, 4400);
  assert.equal(shardVars(sized, 'hashed', null).over, 1);
  assert.equal(shardVars(sized, 'pinned', null).over, 0);
  assert.equal(shardVars(sized, 'pinned', null).moved, 1);
  assert.match(placedWords(sized, 'hashed'), /4,400 sales a second, over the limit/);
});

test('the gate takes the block, and says what is wrong with the params or an impossible task', () => {
  assert.ok(GENERIC_KINDS.includes('shard-boxes'));
  assert.deepEqual(checkVisual(block()), []);
  const bad = block();
  bad.tasks = [{ id: 'no', prompt: 'x', when: { all: [{ var: 'asked', op: '==', value: 9 }] } }, { id: 'now', prompt: 'x', when: { all: [{ var: 'asked', op: '==', value: 0 }] } }];
  assert.deepEqual(checkVisual(bad).map((x) => x.split(': ').slice(1).join(': ')), ['not reachable by any input the widget allows', 'true at the initial params (must start false)']);
  const wrong = (change, re) => {
    const p = block().params;
    change(p);
    assert.throws(() => shardParams(p), re);
  };
  wrong((p) => { p.rules[0].holds['1'] = ['101']; }, /102 is in no box/);
  wrong((p) => { p.rules[0].holds['1'].push('103'); }, /103 stands in two places/);
  wrong((p) => { p.rules[0].holds['6'] = []; p.rules[0].holds['6'].push('101'); p.rules[0].holds['1'] = ['102']; }, /left out by “without”/);
  wrong((p) => { p.questions[0].chips.push('999'); }, /999 is not one of the chips/);
  wrong((p) => { p.colour = 1; }, /is not a setting of shard-boxes/);
  wrong((p) => { p.boxes = ['1']; }, /2 to 8/);
  wrong((p) => { p.chips[0] = { id: '101', size: 4 }; }, /size to every chip or to none/);
  assert.deepEqual(visualChecks({ id: 't', screens: [{ id: 's', blocks: [{ ...block(), params: { ...block().params, boxes: [] } }] }] }, {}).filter((x) => /shard|boxes/.test(JSON.stringify(x))).length > 0, true);
  assert.ok(needsScreensApp({ screens: [], x: block() }));
  assert.ok(needsScreensApp({ x: { widget: 'shard-boxes' } }));
});

test('every value a task can meet is one the tool can show', () => {
  const reach = shardReach(P);
  assert.ok(reach.some((v) => v.question === 'span' && v.tried === 3 && v.asked === 2 && v.rule === 'range'));
  assert.ok(reach.every((v) => v.tried <= v.seen && (v.rule === 'range' || v.seen >= 2)));
  assert.deepEqual(visualStates('shard-boxes', block().params).initial, shardVars(P, 'range', null));
});

test('no chip leaves its box or lies on another, for one crowded box, eight boxes and slots', () => {
  const lay = (params) => {
    const p = shardParams(params), L = shardLayout(p);
    for (const r of p.rules) {
      const at = L.at(r.id), all = Object.entries(at);
      assert.equal(all.length, p.chips.length);
      for (const [id, a] of all) {
        const b = L.boxes.find((x) => x.id === r.at[id]);
        assert.ok(a.x >= b.x && a.x + L.cw <= b.x + b.w + 0.01 && a.y >= b.y && a.y + L.ch <= b.y + b.h, `${id} in ${b.id} under ${r.id}`);
        for (const [other, c] of all) if (other !== id) assert.ok(Math.abs(a.x - c.x) >= L.cw - 0.01 || Math.abs(a.y - c.y) >= L.ch - 0.01, `${id} on ${other}`);
      }
    }
    assert.ok(L.boxes.at(-1).x + L.bw <= W + 0.01);
    return L;
  };
  lay(block().params);
  const boxes = ['1', '2', '3', '4', '5', '6', '7', '8'], words = Array.from({ length: 24 }, (_, i) => `word${i}`);
  const spread = Object.fromEntries(boxes.map((b, i) => [b, words.filter((_, k) => k % 8 === i)]));
  lay({ boxes, chips: words, rules: [{ label: 'one', holds: { 1: words } }, { label: 'spread', holds: spread }] });
  lay({ boxes: ['A', 'B', 'C', 'D'], box_word: 'machine', chip_word: 'slot', count_moves: true, chips: Array.from({ length: 12 }, (_, i) => String(i)), rules: [{ label: 'Before', without: ['D'], holds: { A: ['0', '1', '2', '3'], B: ['4', '5', '6', '7'], C: ['8', '9', '10', '11'] } }, { label: 'After D joins', holds: { A: ['0', '1', '2'], B: ['4', '5', '6'], C: ['8', '9', '10'], D: ['3', '7', '11'] } }] });
});

test('in words: every rule and every question, for a reader without the picture', () => {
  const said = shardWords(block().params);
  assert.match(said, /10 accounts in shards/);
  assert.match(said, /Under “With a directory”: shard 1: 101, 106\./);
  assert.match(said, /“Accounts 101 to 104” \(the shards that hold 101, 102, 103, 104 are asked\)/);
  assert.equal(shardWords({}), '');
});
