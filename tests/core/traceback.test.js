import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTraceback, tracebackIssues, tracebackText, readTarget, targetKey, labelKey, sourceOf, lineText, baseName } from '../../app/core/traceback.js';
import { TRACEBACK, TRACEBACK_LINES } from '../../app/core/demo-pictures.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

test('a real Python 3.12 traceback parses into its header, entries (code and markers) and error, line for line', () => {
  const T = parseTraceback(TRACEBACK.spec.text);
  assert.deepEqual(T.problems, []);
  assert.equal(T.header, 0);
  assert.deepEqual(T.entries.map((e) => [e.n, baseName(e.file), e.line, e.func, e.from, e.to]), [[1, 'sales.py', 19, '<module>', 1, 3], [2, 'sales.py', 15, 'totals_by_item', 4, 6], [3, 'sales.py', 10, 'parse', 7, 9]]);
  assert.equal(T.entries[2].code, 'return item, int(amount)');
  assert.equal(T.entries[2].marks, '             ^^^^^^^^^^^');
  assert.deepEqual(T.error, { at: 10, type: 'ValueError', message: "invalid literal for int() with base 10: ''" });
  // the text is kept exactly: every line, every space
  assert.equal(T.lines.join('\n'), TRACEBACK.spec.text);
  // `~` markers, and an entry Python printed with no marker line
  const U = parseTraceback(TRACEBACK_LINES.spec.text);
  assert.deepEqual(U.entries.map((e) => e.marks == null), [true, false, false]);
  assert.match(U.entries[2].marks, /^ +~+\^~+$/);
  assert.deepEqual(U.error, { at: 9, type: 'ZeroDivisionError', message: 'division by zero' });
  // recursion: "[Previous line repeated N more times]" belongs to the entry above it
  const R = parseTraceback('Traceback (most recent call last):\n  File "r.py", line 2, in f\n    return f(n)\n           ^^^^\n  [Previous line repeated 996 more times]\nRecursionError: maximum recursion depth exceeded');
  assert.deepEqual(R.problems, []);
  assert.equal(R.entries[0].to, 4);
});

test('what is not a traceback Python prints is named', () => {
  const p = (t) => parseTraceback(t).problems.join(' | ');
  assert.match(p('ValueError: x'), /no entries/);
  assert.match(p('  File "a.py", line 1, in f\n    x()\nValueError: x'), /first line must be "Traceback/);
  assert.match(p('Traceback (most recent call last):\n  File "a.py", line 1, in f\n    x()'), /no error line/);
  assert.match(p('Traceback (most recent call last):\n  File "a.py", line 1, in f\n    x()\nValueError: x\nmore'), /not part of a traceback/);
  assert.match(p('Traceback (most recent call last):\n  File "a.py", line 1, in f\n    x()\n    ^^^^^^^^\nValueError: x'), /markers run past the end/);
});

test('the gate: both demo tracebacks pass; a quote that differs from the source, a missing line and bad labels fail', () => {
  assert.deepEqual(tracebackIssues(TRACEBACK.spec), []);
  assert.deepEqual(tracebackIssues(TRACEBACK_LINES.spec), []);
  const quote = clone(TRACEBACK.spec);
  quote.sources[0].code = quote.sources[0].code.replace('return item, int(amount)', 'return item, float(amount)');
  assert.deepEqual(tracebackIssues(quote), ['entry 3 quotes "return item, int(amount)", but sales.py line 10 is "return item, float(amount)"']);
  const short = clone(TRACEBACK.spec);
  short.sources[0].code = short.sources[0].code.split('\n').slice(0, 12).join('\n');
  assert.match(tracebackIssues(short).join(' | '), /entry 1 points at sales\.py line 19, which the source does not have/);
  assert.match(tracebackIssues({ ...TRACEBACK.spec, sources: [] }).join(' | '), /no sources/);
  assert.match(tracebackIssues({ ...TRACEBACK.spec, sources: [{ file: 'other.py', code: 'x = 1' }] }).join(' | '), /entry 1 is in sales\.py, which is not one of the sources shown/);
  // a source shown from a later line on: `first` numbers its lines
  const from8 = clone(TRACEBACK.spec);
  from8.sources[0] = { file: 'sales.py', first: 8, code: from8.sources[0].code.split('\n').slice(7).join('\n') };
  assert.equal(lineText(from8.sources[0], 10), '    return item, int(amount)');
  assert.deepEqual(tracebackIssues(from8), []);
  const labels = clone(TRACEBACK.spec);
  labels.labels.push({ part: 4, text: 'F' }, { part: 'error', text: 'a long label here' });
  assert.deepEqual(tracebackIssues(labels).filter((m) => /label/.test(m)), [
    '7 labels (at most 6)',
    'label "F" is on part 4: use "header", "error" or an entry number from 1 to 3',
    'two labels on error',
    'label "a long label here" is over 12 characters: a gutter label is a letter or a word',
  ]);
});

test('the tap question: a single pick turn whose every option taps a different, real place of one sort', () => {
  const ask = (fn) => { const s = clone(TRACEBACK.spec); fn(s.ask, s); return tracebackIssues(s).filter((m) => m.startsWith('ask:')); };
  assert.deepEqual(ask(() => {}), []);
  assert.deepEqual(ask((a) => { a.turn.form = 'order'; }), ['ask: the question is a pick turn whose options are the parts to tap']);
  assert.deepEqual(ask((a) => { a.targets.c = 'entry:7'; }), ['ask: option c targets entry 7; the traceback has 3']);
  assert.deepEqual(ask((a) => { a.targets.c = 'entry:2'; }), ['ask: options b and c tap the same place']);
  assert.deepEqual(ask((a) => { delete a.targets.c; }), ['ask: option c has no target (what tapping it means: "entry:2", "line:19", "error" or "header")']);
  assert.deepEqual(ask((a) => { a.targets.c = 'the bottom'; }), ['ask: option c targets "the bottom" (use "entry:N", "line:N", "line:FILE:N", "error" or "header")']);
  assert.deepEqual(ask((a) => { a.targets.c = 'line:40'; }), ['ask: option c targets sales.py line 40, which the source does not have', 'ask: tap either parts of the traceback or lines of the source, not both in one question']);
  assert.deepEqual(ask((a) => { a.targets.d = 'error'; }), ['ask: a target for option d, which the question does not have']);
  assert.ok(ask((a) => { a.turn.spec.options.forEach((o) => { delete o.correct; }); }).length > 0, 'the turn rules apply: one option is correct');
});

test('targets and keys: what the view lights for each', () => {
  assert.deepEqual(['header', 'error', 'entry:2', 'line:19', 'line:stats.py:2', 'x'].map(readTarget), [{ kind: 'header' }, { kind: 'error' }, { kind: 'entry', n: 2 }, { kind: 'line', file: null, n: 19 }, { kind: 'line', file: 'stats.py', n: 2 }, null]);
  assert.deepEqual(['header', 'entry:3', 'line:19'].map((t) => targetKey(TRACEBACK.spec, t)), ['tb:header', 'tb:e3', 'src:sales.py:19']);
  assert.equal(targetKey(TRACEBACK_LINES.spec, 'line:stats.py:2'), 'src:stats.py:2');
  assert.deepEqual([{ part: 'header' }, { part: 2 }, { part: 'x' }].map(labelKey), ['tb:header', 'tb:e2', null]);
  // an entry's full path finds the source by its file name
  assert.equal(sourceOf(TRACEBACK.spec, '/Users/you/reports/sales.py').file, 'sales.py');
});

test('the text version reads the chain from the top and ends with the error', () => {
  assert.deepEqual(tracebackText(TRACEBACK.spec), [
    'In the script itself, sales.py line 19: print(totals_by_item(rows))',
    'In totals_by_item(), sales.py line 15: item, amount = parse(row)',
    'In parse(), sales.py line 10: return item, int(amount) (where it stopped)',
    "The error: ValueError: invalid literal for int() with base 10: ''",
  ]);
});
