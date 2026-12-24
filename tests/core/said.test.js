// The sentence over the result (app/core/said.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRecord, newPlay, take } from '../../app/core/run-record.js';
import { said } from '../../app/core/said.js';

const REPORT = 'print("Ticket time report")\nPrint("Total minutes:")\nprint(450 + 510 + 390)';
const out = (text, line, more = {}) => ({ type: 'out', text, stream: 'o', line, ...more });
const line = (n) => ({ type: 'line', n });
const end = (how, more = {}) => ({ type: 'end', how, why: null, error: null, ran: null, lines: 0, seconds: 0.1, ...more });
const NAME_ERROR = { type: 'NameError', message: "name 'Print' is not defined", line: 2, col: 0, endCol: 5, traceback: 'Traceback (most recent call last):\n  File "report.py", line 2, in <module>\n    Print("Total minutes:")\n    ^^^^^\nNameError: name \'Print\' is not defined\n' };
function played(code, events, { steps = false } = {}) {
  const rec = newRecord({ file: 'report.py', code });
  const play = newPlay(rec, { steps });
  for (const e of [{ type: 'start' }, ...events]) take(rec, e);
  play.tick(16);
  return play;
}
const broke = () => played(REPORT, [line(1), out('Ticket time report\n', 1), line(2), end('error', { error: NAME_ERROR, ran: [1, 2], lines: 1 })]);

test('the sentence over the result says only what is known', () => {
  assert.equal(said({ play: null, idle: 'Press Run.' }).is, 'idle');
  const s = said({ play: broke() });
  assert.deepEqual([s.is, s.line], ['bad', 2]);
  assert.match(s.head, /line 2/);
  assert.equal(said({ play: played('print(1)', [line(1), out('1\n', 1), end('done', { ran: [1], lines: 1 })]) }).is, 'ok');
  assert.notEqual(said({ play: played('print(1)', [line(1)]) }).is, 'ok', 'a run that goes on has not succeeded');
});

test('a program that goes on: only "while True" is said to never end by itself; after ten seconds Stop is offered calmly', () => {
  const forever = 'n = 0\nwhile True:\n    n = n + 1';
  const job = 'for n in range(10):\n    print(n)';
  const going = (code, long) => { const p = played(code, [line(1), line(2)]); p.rec.long = long; return p; };
  assert.match(said({ play: going(forever), loop: { from: 2, to: 3 } }).more, /will not stop by itself/);
  assert.doesNotMatch(said({ play: going(job), loop: { from: 1, to: 2 } }).more, /will not stop/);
  assert.match(said({ play: going(job, true), loop: { from: 1, to: 2 } }).more, /ten seconds.*nothing is lost/);
  assert.match(said({ play: going('sum(range(10**9))\nprint(1)', true) }).more, /ten seconds/, 'one long line, no loop');
});

test('stopped: how much he saw and how much Python had printed stand in one sentence, when they are far apart', () => {
  const stopped = (printed, saw) => { const p = played('while True:\n    print(1)', [line(1), out('1\n'.repeat(printed), 2), end('stopped', { why: 'user', lines: printed })]); p.saw = saw; return said({ play: p }).more; };
  assert.match(stopped(5000, 200), /You had seen 200 lines of it\. Python is much faster than this page can show: it had already printed 5,000\./);
  assert.match(stopped(60, 60), /It had printed 60 lines\./);
  assert.match(stopped(60, undefined), /It had printed 60 lines\./);
});

test('a line that was never printed is not there yet; what a check without words looks for is said to be missing', async () => {
  const { judged } = await import('../../app/core/said.js');
  const of = (diff) => judged({ g: { passed: false, diff }, block: {} }).head;
  assert.equal(of({ line: 1, expected: '450.0', got: '' }), 'The first line is not there yet');
  assert.equal(of({ line: 1, expected: '450.0', got: '450' }), 'The first line is not finished yet');
  assert.equal(of({ line: 1, expected: '450.0', got: '7' }), 'The first line is different');
  assert.equal(judged({ g: { passed: false, failed: { name: 'afternoon is a name for 20' } }, block: {} }).md, 'Still missing: afternoon is a name for 20.');
});

test('a check that stops on an error still says the author\'s sentence, with Python\'s line beside it', async () => {
  const { judged } = await import('../../app/core/said.js');
  const failed = { name: 'bad input', fail_md: 'Catch the `ValueError` and go on.', message: 'ValueError: nope', raised: { type: 'ValueError', message: 'nope', line: 3 } };
  const v = judged({ g: { passed: false, failed }, block: {} });
  assert.equal(v.md, failed.fail_md);
  assert.match(v.python, /ValueError: nope/);
  assert.equal(judged({ g: { passed: false, failed, note: 'Ours for this error.' }, block: {} }).md, 'Ours for this error.');
});

test('after a run: a change in the program and a change in a file beside it are told apart', () => {
  assert.equal(said({ play: broke(), stale: true }).head, 'You have changed the program');
  assert.equal(said({ play: broke(), stale: 'file' }).head, 'You have changed another file');
});
