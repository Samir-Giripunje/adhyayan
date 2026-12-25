import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paperBlockIssues, paperLines, paperText, paperIssues } from '../../app/core/paper.js';
import { boardOf } from '../../app/core/board.js';
import { validator } from '../../tools/node.mjs';
import { besideIssues } from '../../app/core/desk-layout.js';

const sheet = (lines, more = {}) => ({ type: 'paper', form: 'page', title: 'Page', lines, ...more });
const before = { name: 'Version 1', now: 'Version 2' };

test('a sheet that is right says nothing; a fault is said in a sentence', () => {
  assert.deepEqual(paperBlockIssues(sheet([{ id: 'a', md: 'One' }, { head: 'Then' }, { label: 'Blank' }])), []);
  assert.deepEqual(paperBlockIssues({ type: 'paper', form: 'letter', from: 'A', lines: [{ md: 'Dear B' }] }), []);
  const said = (b) => paperBlockIssues(b).join(' | ');
  assert.match(said({ type: 'paper', form: 'letter', lines: [{ md: 'x' }] }), /a letter needs from/);
  assert.match(said({ type: 'paper', form: 'card', lines: [{ md: 'x' }] }), /needs a title/);
  assert.match(said(sheet([{ id: 'a', md: 'x' }, { id: 'a', md: 'y' }])), /id of an earlier line/);
  assert.match(said(sheet([{ md: 'x', was: 'y' }])), /needs before/);
  assert.match(said(sheet([{ md: 'x', new: true, was: 'y' }], { before })), /cannot be changed/);
  assert.match(said(sheet([{ md: 'x' }], { before })), /nothing to show/);
  assert.match(said(sheet([{ label: 'A', values: ['1'] }])), /only a card has values/);
  assert.match(said({ type: 'paper', form: 'card', title: 't', fields: ['a', 'b'], lines: [{ label: 'A', values: ['1'] }] }), /1 values, and the card names 2/);
  assert.match(said({ type: 'paper', form: 'talk', title: 't', sign: 'You', lines: [{ md: 'x' }] }), /only a page or a letter is signed/);
});

test('before shows the sheet as it was, now what is new, changed and gone; a sheet pointed at marks nothing', () => {
  const b = sheet([{ id: 'a', md: 'two', was: 'one' }, { id: 'b', md: 'added', new: true }, { id: 'c', md: 'old', gone: true }], { before });
  assert.deepEqual(paperLines(b).map((l) => [l.id, l.state, l.md]), [['a', 'changed', 'two'], ['b', 'new', 'added'], ['c', 'gone', 'old']]);
  assert.deepEqual(paperLines(b, { view: 'before' }).map((l) => [l.id, l.state, l.md]), [['a', null, 'one'], ['c', null, 'old']]);
  const lit = paperLines(b, { lit: ['b'] });
  assert.deepEqual(lit.map((l) => [l.lit, l.quiet, l.state]), [[false, true, null], [true, false, null], [false, true, 'gone']]);
  assert.match(paperText(b), /two \(changed, was: one\)/);
});

test('it is a thing to look at, so a later screen can keep it beside its words and light its lines', () => {
  const s = sheet([{ id: 'a', md: 'One' }]);
  const { pieces } = boardOf([{ id: 'x', block: { ...s, form: 'talk' } }]);
  assert.deepEqual([pieces[0].name, pieces[0].is], ['The talk', 'paper']);
  const topic = { screens: [{ id: 's-a', blocks: [s] }, { id: 's-b', md: 'Words', beside: 's-a', lit: ['a'] }, { id: 's-c', md: 'Words', beside: 's-a', lit: ['z'] }] };
  assert.deepEqual(besideIssues(topic), []);
  assert.match(paperIssues(topic).join(), /screen 3: lit names “z”/);
});

test('the schema takes the block and the lit field, and refuses a stray one', async () => {
  const validate = await validator();
  const topic = { id: 'py-running-python', title: 'T', status: 'drafted', size: 'small', screens: [
    { id: 's-a', title: 'A', blocks: [sheet([{ id: 'a', md: 'One', opens: 'answered' }], { sign: 'You', sign_opens: 'answered', before: { name: 'B', now: 'N', by: 'X' } })] },
    { id: 's-b', title: 'B', md: 'Words', beside: 's-a', lit: ['a'] }] };
  const faults = (t) => validate('topic', t).filter((e) => e.startsWith('/screens/'));
  assert.deepEqual(faults(topic), []);
  topic.screens[0].blocks[0].lines[0].colour = 'red';
  assert.notDeepEqual(faults(topic), []);
});
