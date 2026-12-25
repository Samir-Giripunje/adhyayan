import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validator } from '../../tools/node.mjs';
import { demoScreens } from '../../app/core/demo-screens.js';
import { flowLesson } from '../content.mjs';
import { cellIssues } from '../../app/core/cell.js';
import { lessonCellFailures } from '../../tools/referee.mjs';

// `run`: Run starts the given program it names, which imports the learner's file.
const lesson = () => {
  const t = demoScreens(flowLesson());
  const cell = t.screens.find((s) => s.id === 's-count-in-code').blocks[0];
  Object.assign(cell, {
    file: 'cuts.py',
    code: 'def cut(word, n):\n    return word',
    solution: 'def cut(word, n):\n    return word[:n]',
    given: [{ name: 'try_cuts.py', code: 'import cuts\nprint(cuts.cut("handle", 3))\n', note_md: 'Calls your function and prints what it gives.' }],
    run: 'try_cuts.py',
    check: { output: 'han' },
  });
  for (const k of ['locked', 'variants', 'errors', 'raises', 'mine', 'endless']) delete cell[k];
  return { t, cell };
};

test('a lesson may name the given program Run starts: it validates, runs with real Python and is checked', () => {
  const { t, cell } = lesson();
  assert.deepEqual(validator()('topic', t), []);
  assert.deepEqual(cellIssues(cell), []);
  assert.deepEqual(lessonCellFailures(t), []);
  cell.check.output = 'something else';
  assert.notDeepEqual(lessonCellFailures(t), [], 'the check reads what the given program printed');
});

test('run must name a given file', () => {
  const { cell } = lesson();
  cell.run = 'other.py';
  assert.match(cellIssues(cell).join('\n'), /names a given \.py file/);
});
