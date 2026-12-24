// A project's task taken apart for the desk: its words, its steps, its files, and his next move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paragraphs, projectSteps, projectFiles, mdBlocks, projectMove, stepsDone, stepNow, asksWords } from '../../app/core/project-steps.js';

const TASK = `You have built a ticket report. Now build your own.

\`\`\`text
My tally

**Step 9. Not a step.**
\`\`\`

You write it in \`tally.py\`, a file of your own. It is on the right, with \`report.py\` in the tab beside it, to look at.

**Step 1. Three days and a total.**

1. Open \`tally.py\`.
2. Press **Run**.

If your average has a long tail, nothing is broken.

**Step 2. A bigger unit.** A total is easier to picture.

1. Use \`//\`.

**Before you finish.**

1. Change one day.

If you like, *Take your report outside* shows more.`;

test('a fence is one paragraph, whatever stands in it', () => {
  assert.equal(paragraphs(TASK).length, 11);
  assert.match(paragraphs(TASK)[1], /Not a step/);
});

test('the words, the steps with their names, and what is not part of it', () => {
  const p = projectSteps(TASK);
  assert.match(p.lead, /^You have built[\s\S]*to look at\.$/);
  assert.deepEqual(p.steps.map((s) => s.title), ['Three days and a total', 'A bigger unit', 'Before you finish']);
  assert.match(p.steps[0].md, /^1\. Open[\s\S]*nothing is broken\.$/);
  assert.match(p.steps[1].md, /^A total is easier/);
  assert.equal(p.after, 'If you like, *Take your report outside* shows more.');
});

test('a step without a name takes its short first sentence, and a heading over some steps stays with the first', () => {
  const p = projectSteps('Lead.\n\n**The song**\n\n**Step 1.** Write a class `Track`. It has a title.\n\n**How it shows itself**\n\n**Step 2.** Inside a list, a track shows the call that would build it, with the quotes Python itself would choose.');
  assert.deepEqual(p.steps[0], { title: 'Write a class `Track`', md: 'It has a title.' });
  assert.equal(p.steps[1].title, 'Step 2');
  assert.equal(p.steps[1].group, 'How it shows itself');
  assert.match(p.lead, /\*\*The song\*\*/);
});

test('setting up is a step, an explanation is not; the files to copy come after', () => {
  const p = projectSteps('**The lines.** One thing to a line.\n\n**Set up.** Make a folder.\n\n**Step 1. Go.**\n\nDo it.\n\n**Afterwards, in a few sentences:** what is missing?\n\n**`split.py`**\n\n```python\nx = 1\n```');
  assert.match(p.lead, /^\*\*The lines/);
  assert.deepEqual(p.steps.map((s) => s.title), ['Set up', 'Go', 'Afterwards, in a few sentences']);
  assert.equal(p.steps[2].md, 'What is missing?');
  assert.ok(asksWords(p.steps[2]) && !asksWords(p.steps[1]));
  assert.match(p.after, /split\.py/);
});

test('a task without steps is all words', () => {
  assert.deepEqual(projectSteps('Plan a shop.'), { lead: 'Plan a shop.', steps: [], after: '' });
  assert.deepEqual(projectSteps(undefined), { lead: '', steps: [], after: '' });
});

test('the files: named by the unit, or read from the task', () => {
  const f = projectFiles({ prompt_md: TASK });
  assert.deepEqual(f, [{ folder: 'reports', name: 'tally.py', code: null, open: true, look: false }, { folder: 'reports', name: 'report.py', code: null, open: false, look: true }]);
  const s = projectFiles({ prompt_md: 'Make a new folder `trust`. In `week.py` you start.\n\n**`split.py`**\n\n```python\nx = 1\n```' });
  assert.deepEqual(s.map((x) => [x.folder, x.name, x.code, x.open]), [['trust', 'week.py', null, true], ['trust', 'split.py', 'x = 1\n', false]]);
  assert.deepEqual(projectFiles({ prompt_md: 'x', files: [{ path: 'hire/hire.py', open: true }, { path: '../up.py' }, { path: 'reports/report.py', look: true }] }).map((x) => x.name), ['hire.py', 'report.py']);
  assert.deepEqual(projectFiles({ prompt_md: 'Design a parking lot.' }), []);
});

test('words and code in turn, a name over a box goes onto it', () => {
  const b = mdBlocks('Here:\n\n**`tally.py`**\n\n```python\na = 1\n\nb = 2\n```\n\nIt prints:\n\n```text\nMy tally\n```\n\nDone.\n\nReally.');
  assert.deepEqual(b.map((x) => x.type), ['prose', 'code', 'prose', 'code', 'prose']);
  assert.deepEqual(b[1], { type: 'code', lang: 'python', code: 'a = 1\n\nb = 2', name: 'tally.py' });
  assert.equal(b[4].md, 'Done.\n\nReally.');
});

test('the next move: write, run, and say that the step is done', () => {
  assert.equal(projectMove({ empty: true }), 'edit');
  assert.equal(projectMove({}), 'run');
  assert.equal(projectMove({ running: true }), 'run');
  assert.equal(projectMove({ running: true, waiting: true }), 'type');
  assert.equal(projectMove({ how: 'done', ran: true }), 'answer');
  assert.equal(projectMove({ how: 'done', ran: false }), 'edit');
  assert.equal(projectMove({ how: 'done', ran: true, stale: true }), 'run');
  assert.equal(projectMove({ how: 'error' }), 'line');
  assert.equal(projectMove({ how: 'error', all: true }), 'next');
  assert.equal(stepNow(stepsDone([1, 2, 3], { steps: { 0: true } })), 1);
  assert.equal(stepNow(stepsDone([1], { steps: { 0: true } })), null);
});
