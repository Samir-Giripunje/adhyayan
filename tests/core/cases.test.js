// The cases of a practice task are told from the checks its authors wrote, by the real Python where there is one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { holdsData, casesTest, readCases, caseRows, caseName, givenLines, casesSaid, looksAtText } from '../../app/core/cases.js';

const byName = { id: 'v1', name: 'It works for other values', fail_md: 'With 59 seconds there is no whole minute.', code: `
REF = 'seconds = 200\\nprint(seconds // 60)\\nprint(seconds % 60)'
DATA = [[('seconds', 59)], [('seconds', 60)]]
def _same(a, b):
    return a.split() == b.split()
_src = 'x'
if _src:
    pass` };
const byLine = { id: 'v2', name: 'It keeps the changes', code: `
REF = 'trays = 6\\nprint(trays)\\ntrays = 8\\nprint(trays)'
START = ['trays = 6', '', 'trays = 8', '']
LOCK = [1, 3]
NAMES = ['trays']
DATA = [{}, {1: 'trays = 2'}]
def _variant(src, lines):
    out = src.split('\\n')
    for n, text in lines.items():
        out[n - 1] = text
    return '\\n'.join(out)
def _same(a, b):
    return a.split() == b.split()
_src = 'x'
if _src:
    pass` };

let python = null;
for (const p of ['python3', '/opt/homebrew/bin/python3.12']) { try { execFileSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 10)'], { stdio: 'ignore' }); python = p; break; } catch { /* the next one */ } }
// what the engine does with a check: runs it, and gives back the message of what it raised
function told(tests, src) {
  const t = casesTest(tests, src);
  const out = execFileSync(python, ['-c', `import sys\ntry:\n    exec(sys.stdin.read(), {'__name__': 'c'})\nexcept AssertionError as e:\n    print(e)`], { input: t.code, encoding: 'utf8' });
  return readCases({ message: out.trim() });
}

test('which checks hold data, and which look at the text', () => {
  assert.ok(holdsData(byName) && holdsData(byLine));
  assert.ok(!holdsData({ code: "assert 'x' in _out" }));
  assert.equal(casesTest([{ code: 'assert True' }], ''), null);
  assert.ok(looksAtText({ code: "assert '//' in _src" }));
});

test('every case is told, wrong ones too, each with what came and what its names held', { skip: !python }, () => {
  const cases = told([byName], 'seconds = 200\nminutes = seconds // 60\nprint(minutes)\nprint(20)');
  assert.deepEqual(cases.map((c) => c.given), [[['seconds', '200']], [['seconds', '59']], [['seconds', '60']]]);
  assert.deepEqual(cases.map((c) => c.ok), [true, false, false]);
  assert.equal(cases[1].want, '0\n59\n');
  assert.deepEqual(cases[1].rows, [{ text: '0', line: 3 }, { text: '20', line: 4 }]);
  assert.equal(cases[1].names.minutes, '0');
});

test('a program that breaks in a case says where; a line he took away is told, not raised', { skip: !python }, () => {
  const broke = told([byName], 'seconds = 200\nprint(minuts)');
  assert.deepEqual([broke[0].error.type, broke[0].error.line], ['NameError', 2]);
  const gone = told([byName], 'print(3)\nprint(20)');
  assert.match(gone[0].kept, /Keep the line that sets seconds/);
});

test('a name that is set twice is told with its line', { skip: !python }, () => {
  const cases = told([byLine], 'trays = 6\nprint(trays)\ntrays = 8\nprint(trays)');
  assert.deepEqual(givenLines(cases[0].given), ['trays = 6  # line 1', 'trays = 8  # line 3']);
  assert.equal(caseName(cases[0], 1), 'Case 1');
  assert.ok(cases.every((c) => c.ok));
});

const row = (given, ok) => ({ test: 'v1', given: [['seconds', given]], want: 'x', ok });
const passed = (id) => ({ id, passed: true });
const failed = (id, message = '') => ({ id, passed: false, message });
test('the rows: the cases, what is still open, then the values nobody saw', () => {
  const visible = [{ id: 'p', name: 'It prints two lines', fail_md: 'Print two lines.', code: 'x' }, byName, { id: 's', name: 'It uses //', fail_md: 'Use //.', code: "assert '//' in _src" }];
  const held = [{ ...byName, id: 'h' }];
  const all = [row('200', true), row('59', true)];
  const before = caseRows({ visible, told: all });
  assert.deepEqual(before.rows.map((r) => r.is), ['open', 'open']);
  const wrong = caseRows({ visible, held, results: [passed('p'), failed('v1'), failed('s'), failed('h')], told: [row('200', true), row('59', false)] });
  assert.equal(wrong.right, false);
  assert.equal(wrong.rows.length, 2);                                // one thing at a time: not yet what the text should hold
  assert.equal(wrong.rows[1].say, byName.fail_md);
  assert.match(wrong.more, /seconds = 59/);
  const open = caseRows({ visible, held, results: [passed('p'), passed('v1'), failed('s'), passed('h')], told: all });
  assert.deepEqual([open.right, open.rows.at(-1).kind, open.rows.at(-1).say], [false, 'check', 'Use //.']);
  const unseen = caseRows({ visible, held, results: [passed('p'), passed('v1'), passed('s'), failed('h')], told: all, toldHeld: [row('0', false)] });
  assert.deepEqual([unseen.right, unseen.rows.length, unseen.rows[2].is], [false, 3, 'ne']);
  const right = caseRows({ visible, held, results: [passed('p'), passed('v1'), passed('s'), passed('h')], told: all, toldHeld: [row('0', true)] });
  assert.deepEqual([right.right, right.head], [true, 'Both cases are right']);
  assert.match(right.more, /one more set of values/);
  assert.equal(caseRows({ visible, held: [], results: [passed('p'), passed('v1'), passed('s')], told: all }).right, false, 'without the unseen checks nothing counts');
});

test('the sentence over the cases', () => {
  const of = (...ok) => casesSaid(ok.map((x) => ({ ok: x }))).head;
  assert.equal(of(true, true, true), 'All three cases are right');
  assert.equal(of(true, true, false), 'Two cases are right, one is not');
  assert.equal(of(false, false), 'Neither case is right yet');
});

// A task with checks only ("It prints four lines"): its rows are counted like cases, so all right is said to be all right.
test('a task with checks and no cases says how many of them are right', () => {
  const visible = [{ id: 'a', name: 'It prints two lines', code: 'x' }, { id: 'b', name: 'It uses //', code: 'x' }];
  const open = caseRows({ visible, held: [], told: [] });
  assert.deepEqual(open.rows.map((r) => [r.kind, r.is, r.ok]), [['check', 'open', undefined], ['check', 'open', undefined]]);
  const some = caseRows({ visible, held: [], results: [passed('a'), failed('b')], told: [] });
  assert.equal(some.head, 'One check is right, one is not');
  const all = caseRows({ visible, held: [{ id: 'h', name: 'h', code: 'x' }], results: [passed('a'), passed('b'), passed('h')], told: [] });
  assert.deepEqual([all.right, all.head], [true, 'Both checks are right']);
});

test('a task with nothing to check says nothing about checks', () => {
  assert.deepEqual(caseRows({ visible: [], results: [], sure: true }), { rows: [], right: true, head: '', more: '', is: 'idle' });
  assert.equal(caseRows({ visible: [], results: [] }).right, false, 'checks that could not be read never count');
});

test('where every check is one nobody sees, a right program is not told "all no checks"', () => {
  const held = [{ id: 'h', name: 'h', code: 'assert True' }];
  const x = caseRows({ visible: [], held, results: [{ id: 'h', passed: true }], sure: true });
  assert.deepEqual([x.rows.length, x.right, x.head], [0, true, 'It does what it should']);
});
