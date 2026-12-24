// A run written down once, and played back (app/core/run-record.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRecord, answer, ownRows, newPlay, take, fates, loopAt, blockEnd, foldRows, traceParts, insideOf, namesOn, TAPE_MAX, ROWS_MAX, SHOW_MS } from '../../app/core/run-record.js';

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

test('what stands on each line comes from the run: ran, stopped, never ran', () => {
  assert.deepEqual([...fates(broke())].sort(), [[1, 'ran'], [2, 'stop'], [3, 'never']]);
  const unread = played('print("a)\nprint(1)', [end('error', { error: { type: 'SyntaxError', message: '', line: 1, col: 6, unread: true, traceback: 'SyntaxError: x\n' }, ran: [] })]);
  assert.deepEqual([...fates(unread)], [[1, 'stop']], 'a file Python cannot read ran nothing: no other line has a mark');
  const inside = played('def f(x):\n    return 1 / x\nf(0)\nprint(1)', [line(1), line(3), line(2), end('error', { error: { type: 'ZeroDivisionError', message: '', line: 2, from: 3, traceback: '' }, ran: [1, 2, 3] })]);
  assert.deepEqual([...fates(inside)].sort(), [[1, 'ran'], [2, 'stop'], [3, 'from'], [4, 'never']]);
});

test('a finished run is shown line by line, and never for longer than a second', () => {
  const rec = newRecord({ file: 'a.py', code: 'print(1)\n'.repeat(400) });
  const play = newPlay(rec);
  take(rec, { type: 'start' });
  for (let n = 1; n <= 400; n++) { take(rec, line(n)); take(rec, out(`${n}\n`, n)); }
  take(rec, end('done'));
  let ms = 0;
  let last = 0;
  while (!play.arrived && ms < 5000) { play.tick(16); ms += 16; assert.ok(play.printed >= last); last = play.printed; }
  assert.ok(ms <= SHOW_MS + 100, `${ms} ms`);
  assert.equal(play.printed, 400);
});

test('Stop goes at once to where Python really is', () => {
  const rec = newRecord({ file: 'tick.py', code: 'while True:\n    print("Tick")' });
  const play = newPlay(rec);
  take(rec, { type: 'start' });
  for (let i = 0; i < 3000; i++) { take(rec, line(1)); take(rec, line(2)); take(rec, out('Tick\n', 2)); }
  play.tick(500);
  assert.ok(play.printed < 200, 'shown slowly at first');
  take(rec, end('stopped', { why: 'user' }));
  play.finish();
  assert.deepEqual([play.arrived, play.printed], [true, 3000]);
  assert.deepEqual(loopAt(play), { from: 1, to: 2, round: 3000 });
});

test('the loop on the page is the one Python is in, also when only its prints tell where it is', () => {
  const code = 'for i in range(4000):\n    print(i)\nfor i in range(9):\n    print("last", i)';
  const events = [];
  for (let i = 0; i < 1000; i++) events.push(line(1), line(2), out(`${i}\n`, 2));
  const first = played(code, events);
  assert.equal(loopAt(first).from, 1);
  const second = played(code, [...events, ...Array.from({ length: 5 }, (_, i) => out(`last ${i}\n`, 4))]);
  assert.equal(loopAt(second), null, 'not the first loop any more');
  assert.deepEqual([...fates(second)].sort(), [[1, 'ran'], [2, 'ran'], [3, 'ran'], [4, 'now']]);
  // a function called from the loop does not end it
  const call = 'def f():\n    print("x")\nwhile True:\n    f()';
  const calls = [];
  for (let i = 0; i < 20; i++) calls.push(line(3), line(4), line(2), out('x\n', 2));
  assert.deepEqual(loopAt(played(call, calls)), { from: 3, to: 4, round: 20 });
  assert.equal(blockEnd(['while x:', '    a', '', '    # end', 'b'], 1), 2);
});

test('a very long run stays small, and its last lines are kept', () => {
  const rec = newRecord({ file: 'a.py', code: 'while True:\n    print(1)' });
  for (let i = 0; i < 60000; i++) { take(rec, line(2)); take(rec, out(`${i}\n`, 2)); }
  assert.ok(rec.rows.length <= ROWS_MAX && rec.tape.length <= TAPE_MAX);
  assert.equal(rec.rows[0].text, '0');
  assert.equal(rec.rows.at(-1).text, '59999');
  assert.equal(rec.rows.length + rec.letGo, rec.printed);
});

test('pieces of a line are one line; the answer to input() stands behind its question', () => {
  const play = played('print("a", end="")\nprint("b")', [out('a', 1), out('b\nc', 2), end('done')]);
  assert.deepEqual(play.rec.rows.map((r) => r.text), ['ab', 'c']);
});

test('a long message keeps its first call, his own last line and the last call; its last line is always apart', () => {
  const frames = Array.from({ length: 9 }, (_, i) => `  File "a.py", line ${i + 1}, in f${i}\n    f${i + 1}()`).join('\n');
  const t = traceParts(`Traceback (most recent call last):\n${frames}\nValueError: no: really\n`);
  assert.equal(t.last, 'ValueError: no: really');
  assert.deepEqual(t.parts.map((p) => p.folded || 0), [0, 7, 0]);
  assert.ok(t.parts[0].lines.join().includes('line 1,') && t.parts[2].lines.join().includes('line 9,') && t.parts[1].lines.length === 14);
  // his line in the middle of calls inside Python's own files
  const deep = [['week.py', 1], ['week.py', 2], ['json.py', 5], ['json.py', 6], ['json.py', 7]].map(([f, n]) => `  File "${f}", line ${n}, in x\n    code()`).join('\n');
  const d = traceParts(`Traceback (most recent call last):\n${deep}\nValueError: no\n`);
  assert.deepEqual(d.parts.map((p) => p.folded || 0), [0, 2, 0]);
  assert.ok(d.parts[0].lines.join().includes('"week.py", line 2,'));
  assert.equal(insideOf(frames), 'f8');
  assert.equal(insideOf('  File "a.py", line 2, in <module>'), null);
  assert.equal(traceParts(NAME_ERROR.traceback).parts.length, 1);
  assert.equal(traceParts('KeyError\n').last, 'KeyError');
  assert.deepEqual(foldRows(16, { error: true }), { from: 0, to: 15 });
  assert.equal(foldRows(5, { error: true }), null);
  const rec = newRecord({ file: 'a', code: 'x = day + "day"' });
  take(rec, { type: 'names', values: { day: { repr: '3', type: 'int' } } });
  assert.deepEqual(namesOn(rec, 1), [{ name: 'day', repr: '3', type: 'int' }]);
});

test('what he typed at input() stays on the page, and the program printed only its own words', () => {
  const rec = newRecord({ file: 'report.py', code: 'x = input("Day: ")\nprint("Total", x)' });
  take(rec, { type: 'out', text: 'Start\nDay: ', stream: 'o', line: 1 });
  take(rec, { type: 'wait', prompt: 'Day: ' });
  answer(rec, 'Thu, 480');
  take(rec, { type: 'out', text: 'Total 1\n', stream: 'o', line: 2 });
  take(rec, { type: 'out', text: 'Ask:\n', stream: 'o', line: 1 }); // a question on a line of its own
  answer(rec, 'no');
  take(rec, { type: 'end', how: 'done', ran: [] });
  assert.deepEqual(rec.rows.map((r) => r.text), ['Start', 'Day: Thu, 480', 'Total 1', 'Ask:', 'no']);
  assert.deepEqual(ownRows(rec).map((r) => r.text), ['Start', 'Day: Total 1', 'Ask:'], 'as Python wrote it, which is what a check compares');
  assert.equal(rec.asked, true);
});
