// A demo of the lesson features for the learner-first redesign (docs/LESSON-DESIGN.md § 8): code cells (with an
// output check, with tests, run-only, and one that ends in a traceback) and a memory picture that opens at its first
// step and stops twice, once for a guess and once for a marked question. The style guide shows the blocks; the smoke
// tests and the screenshot run serve them as a whole flow lesson (demoTopic). The core tests hold every block to the
// gates the Referee runs, Python included, so the demo stays a correct example to copy. The content follows the
// mutability and aliasing pilot design (screens 3, 8 and 10).
import { flowParts } from './lesson.js';
import { demoBase } from './demo-base.js';

const SCRIPT = 'amounts = [1200, 850, 430, 2150]\noriginal = amounts\namounts.remove(430)\namounts.append(990)\nprint("Before:", original)\nprint("After: ", amounts)';

// Only line 2 can change. The check also runs the script with other figures on line 1, so typing the four numbers
// into line 2 passes the figures shown and fails the others.
export const CELL_FIX = {
  type: 'code_cell', id: 'cc-fix-change-log', lang: 'python', file: 'report.py',
  goal_md: 'Make the **Before** line show the figures as they came in. Change line 2 only.',
  code: SCRIPT,
  locked: [1, 3, 4, 5, 6],
  check: { output: 'Before: [1200, 850, 430, 2150]\nAfter:  [1200, 850, 2150, 990]',
    variants: [{ lines: { 1: 'amounts = [300, 430, 75]' } }, { lines: { 1: 'amounts = [430, 90, 610, 25]' } }] },
  hints: ['Line 2 needs to make a second list.', 'Use `amounts.copy()` on the right of `=`.'],
  solution: SCRIPT.replace('original = amounts', 'original = amounts.copy()'),
  success_md: 'The change log is right now. `amounts[:]` and `list(amounts)` make a new list too.',
};

const LATE = 'def with_late(figures, late):\n    # your code here\n    pass\n\namounts = [1200, 850]\nprint(with_late(amounts, 990))\nprint(amounts)';
export const CELL_TESTS = {
  type: 'code_cell', id: 'cc-with-late', lang: 'python', file: 'report.py',
  goal_md: 'Write `with_late(figures, late)`. It gives back a new list with `late` at the end, and leaves `figures` as it was.',
  code: LATE,
  check: { tests: [
    { id: 'adds', name: 'it gives back the list with late at the end', code: 'amounts = [1200, 850]\nassert with_late(amounts, 990) == [1200, 850, 990]' },
    { id: 'keeps', name: 'it leaves the list it was given as it was', code: 'amounts = [1200, 850]\nwith_late(amounts, 990)\nassert amounts == [1200, 850]', fail_md: 'Your function works, but it also changed `amounts`. Make a new list first, then add to that.' },
  ] },
  hints: ['`figures + [late]` makes a new list.'],
  solution: LATE.replace('    # your code here\n    pass', '    return figures + [late]'),
  success_md: 'That is a function you can reuse in the report.',
};

// From the numbers lesson: the given data is locked, and the check has no output of its own: it compares with what
// the solution prints, on the data shown and on two other weeks (a float answer to 1e-9, and 450 is not 450.0).
const WEEK = 'mon = 450\ntue = 510\nwed = 390\naverage = mon + tue + wed / 3\nprint("Daily average:", average)';
export const CELL_AVERAGE = {
  type: 'code_cell', id: 'cc-fix-average', lang: 'python', file: 'week.py',
  goal_md: 'Change the average line so it adds all three days first, then divides by 3.',
  code: WEEK,
  locked: [1, 2, 3],
  check: { variants: [{ lines: { 1: 'mon = 300', 2: 'tue = 420', 3: 'wed = 480' } }, { lines: { 1: 'mon = 451' } }] },
  hints: ['Which part should happen before the divide?', 'Put `mon + tue + wed` in brackets.'],
  solution: WEEK.replace('mon + tue + wed / 3', '(mon + tue + wed) / 3'),
  success_md: 'That is the right daily average, and it stays right when the minutes change.',
};

export const CELL_RUN = {
  type: 'code_cell', id: 'cc-backup', lang: 'python', readonly: true,
  goal_md: 'Run it. Which line changes the backup?',
  code: 'amounts = [1200, 850]\nbackup = amounts.copy()\namounts.append(990)\nprint(amounts)\nprint(backup)',
};

export const CELL_TRACEBACK = {
  type: 'code_cell', id: 'cc-typo', lang: 'python', readonly: true, file: 'report.py', raises: 'NameError',
  goal_md: 'Run it, then read the **last line** first: it names the problem.',
  code: 'total = 0\nfor amount in [1200, 850, 990]:\n    total = total + amount\nprint("Total:", totl)',
};

export const CELL_TYPE_ERROR = {
  type: 'code_cell', id: 'cc-label', lang: 'python', readonly: true, file: 'report.py', raises: 'TypeError',
  goal_md: 'Python stops inside the function. The carets under the line show where.',
  code: 'def label(count):\n    return "Tickets: " + count\n\nprint(label(12))',
};

const G = 'global';
const L = (label) => ({ id: 'l1', type: 'list', label });
const both = [{ name: 'amounts', ref: 'l1' }, { name: 'original', ref: 'l1' }];
export const PICTURE = {
  type: 'diagram', id: 'dg-one-list', kind: 'memory', title: 'Two names, one list',
  alt: 'amounts points to a list. original = amounts adds a second arrow to the same list, so remove and append change the one list both names show. Both prints show [1200, 850, 2150, 990].',
  start: 1,
  pauses: [
    { before: 2, guess: true, turn: { type: 'turn', id: 'tn-demo-second-list', form: 'pick', prompt_md: 'Line 2 is next: `original = amounts`. What will the picture show after it?',
      spec: { options: [
        { id: 'a', md: 'A second list appears, and `original` points to it.', why_md: 'That is the photocopy idea, and the usual guess.' },
        { id: 'b', md: 'No new list. `original` gets an arrow to the same list.', correct: true, why_md: '`=` never makes a list.' }] },
      explain_md: 'The right side of `=` is the list `amounts` points to, so `original` now points to that same list.' } },
    { before: 3, turn: { type: 'turn', id: 'tn-demo-which-changes', form: 'pick', prompt_md: '`amounts.remove(430)` is next. Which list will change?',
      spec: { options: [
        { id: 'a', md: 'The list both names point to', correct: true, why_md: 'There is only one list, and both arrows reach it.' },
        { id: 'b', md: 'A list that belongs only to `amounts`', why_md: 'There is no such list: line 2 made no copy.' }] },
      explain_md: '`remove` changes that one list, and `original` points to it too.' } },
  ],
  spec: { code: SCRIPT, steps: [
    { line: 1, run: 'amounts = [1200, 850, 430, 2150]', label: 'amounts names a new list', frames: [{ name: G, vars: [{ name: 'amounts', ref: 'l1' }] }], objects: [L('[1200, 850, 430, 2150]')] },
    { line: 2, run: 'original = amounts', label: 'One list, two arrows: no copy', frames: [{ name: G, vars: both }], objects: [L('[1200, 850, 430, 2150]')] },
    { line: 3, run: 'amounts.remove(430)', label: 'The one list changes', frames: [{ name: G, vars: both }], objects: [L('[1200, 850, 2150]')] },
    { line: 4, run: 'amounts.append(990)', label: 'It changes again, for both names', frames: [{ name: G, vars: both }], objects: [L('[1200, 850, 2150, 990]')] },
    { line: 5, run: 'print("Before:", original)', label: 'original shows the changed list', frames: [{ name: G, vars: both }], objects: [L('[1200, 850, 2150, 990]')], output: ['Before: [1200, 850, 2150, 990]'] },
    { line: 6, run: 'print("After: ", amounts)', label: 'So does amounts', frames: [{ name: G, vars: both }], objects: [L('[1200, 850, 2150, 990]')], output: ['Before: [1200, 850, 2150, 990]', 'After:  [1200, 850, 2150, 990]'] },
  ] },
};

const GUESS = { type: 'turn', id: 'tn-demo-guess', form: 'pick', prompt_md: 'What does `print("Before:", original)` show?',
  spec: { options: [
    { id: 'a', md: 'The four figures as they came in', why_md: 'That is what the comment hopes for.' },
    { id: 'b', md: 'The changed figures, with 990', correct: true, why_md: 'Both names reach one list.' }] },
  explain_md: '`original = amounts` made a second name, not a second list.' };

// The demo as a flow lesson, served in place of a real topic: it takes only that topic's id and course place (demoBase);
// the smoke tests use sd-cache-basics.
export function demoTopic(base) {
  const t = {
    ...demoBase(base),
    title: 'Two names, one list',
    hook: { md: 'A report script keeps a copy of the invoice figures before it adjusts them: `original = amounts`. The Before line comes out wrong.', guess: GUESS },
    answer: 'Assignment never copies a list: `original = amounts` gives the one list a second name, so a change through either name shows through both.',
    flow: [
      { id: 's-run-a-backup', kind: 'example', title: 'A real copy keeps the old figures', md: 'Here the backup is made with `copy()`. Run it and compare the two lines.', block: CELL_RUN },
      { id: 's-one-line-at-a-time', kind: 'explain', title: 'Step through the change log', md: 'On the left are the names in the script; on the right, the list they point to. Press **Next step** to run the script one step at a time.', block: PICTURE },
      { id: 's-fix-the-log', kind: 'try', title: 'Fix the change log', md: 'You need a second list. `copy()` makes one.', block: CELL_FIX },
      { id: 's-leave-input-alone', kind: 'try', title: 'A function that leaves its input alone', md: 'Make the new list first, then change only that.', block: CELL_TESTS },
      { id: 's-read-the-error', kind: 'example', title: 'Read an error from the bottom', md: 'A typo stops the script. Python says where, and what it expected.', block: CELL_TRACEBACK },
    ],
    recap: { ask: 'After `b = a` and `b.append(4)`, how many lists exist?', points: ['`=` gives a list a second name; it never copies.', 'A change through one name shows through every name.', '`copy()` makes a second list.'], pitfall: '`original = amounts` keeps nothing safe: make it `amounts.copy()`.' },
    deeper: [],
    visual_fit: { kind: 'memory', why: 'Aliasing is hidden state: the picture shows two arrows on one list.' },
  };
  return { ...t, parts: flowParts(t) };
}
