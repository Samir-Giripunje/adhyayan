// The practice page's own decisions: what stands as the heading, which program goes to the desk, what his next move is.
import { unopened, noteFor, gradeItem, answerRows } from '../../app/core/items.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileNamed, taskFile, forFile, taskTitle, asHeading, besideOf, taskMove, questionMove, solutionParts, sameProgram, askedIn, answerRow, taskWords, headingOf, saysNothing, taskBody, rowTitles } from '../../app/core/task.js';
import { unmark } from '../../app/core/util.js';
import { stripMd } from '../../app/core/step.js';

test('a task without a file of its own runs as practice.py, and a check that reads the program looks there', () => {
  assert.equal(taskFile({}), 'practice.py');
  assert.equal(taskFile({ file: 'bill.py' }), 'bill.py');
  assert.equal(forFile({ id: 'a', code: "import linecache\n_src = ''.join(linecache.getlines('<your code>'))" }).code, "import linecache\n_src = ''.join(linecache.getlines(__file__))");
});

test('a heading: the author\'s own, else what he is to do; a short question is its own', () => {
  assert.equal(taskTitle({ title: 'Seconds on a clock', kind: 'code' }), 'Seconds on a clock');
  assert.equal(taskTitle({ kind: 'code', file: 'bill.py', code: '' }), 'Write bill.py');
  assert.equal(taskTitle({ kind: 'debug', file: 'bill.py', code: 'x = 1' }), 'Mend bill.py');
  assert.equal(taskTitle({ kind: 'code', code: 'x = 1' }), 'Finish the script');
  assert.equal(asHeading('What does the script print?'), 'What does the script print?');
  assert.equal(asHeading('Read it.\n\n```python\nx = 1\n```'), null);
  assert.equal(asHeading('x'.repeat(200)), null);
});

test('the one whole program of a question goes to the desk; several, or a piece of one, stay among the words', () => {
  const one = besideOf({ kind: 'single', prompt_md: 'What happens here:\n\n```python\nrent = 900\nprint(Rent)\n\n```\n\nThink first.' });
  assert.equal(one.code, 'rent = 900\nprint(Rent)');
  assert.match(one.md, /^What happens here, on the right\.\s+Think first\.$/);
  assert.equal(besideOf({ kind: 'single', prompt_md: 'A:\n\n```python\na = 1\n```\n\nB:\n\n```python\nb = 1\n```' }).code, null);
  assert.equal(besideOf({ kind: 'single', prompt_md: 'In the loop:\n\n```python\n    total += 1\n```' }).code, null);
  assert.equal(besideOf({ kind: 'single', prompt_md: 'At the prompt:\n\n```python\n>>> 7 // 2\n```' }).code, null);
});

test('his next move: write, run, look, go on', () => {
  assert.equal(taskMove({ changed: false }), 'edit');
  assert.equal(taskMove({ changed: true }), 'run');
  assert.equal(taskMove({ changed: true, running: true }), 'run');
  assert.equal(taskMove({ changed: true, running: true, waiting: true }), 'type');
  assert.equal(taskMove({ changed: true, how: 'done', checking: true }), 'wait');
  assert.equal(taskMove({ changed: true, how: 'done' }), 'edit');
  assert.equal(taskMove({ changed: true, how: 'done', stale: true }), 'run');
  assert.equal(taskMove({ changed: true, how: 'error' }), 'line');
  assert.equal(taskMove({ changed: true, how: 'done', right: true }), 'next');
  assert.deepEqual([{}, { ready: true }, { ready: true, answered: true }].map(questionMove), ['guess', 'answer', 'next']);
});

test('our way of writing it stands beside his only when it is another one', () => {
  const item = { solution_md: 'Whole hours first:\n\n```python\nhours = minutes // 60\nprint(hours)\n```\n\nThe rest is `%`.' };
  const { code, says } = solutionParts(item);
  assert.equal(code, 'hours = minutes // 60\nprint(hours)');
  assert.equal(says, 'Whole hours first.\n\nThe rest is `%`.');
  assert.ok(sameProgram(code, 'hours=minutes//60   # whole\n\nprint( hours )'));
  assert.ok(!sameProgram(code, 'print(minutes // 60)'));
});

test('"Right." is said once', () => {
  assert.equal(unopened('Right. The name is `rent`.'), 'The name is `rent`.');
  assert.equal(unopened('**Yes.** It is.'), 'It is.');
  assert.equal(unopened('Right-hand sides come first.'), 'Right-hand sides come first.');
});

test('the list at the end names what was asked, in one line', () => {
  assert.equal(askedIn({ prompt_md: 'The printer is set to 8 copies. Which line asks whether `copies` is 5?' }), 'Which line asks whether `copies` is 5?');
  assert.equal(askedIn({ prompt_md: 'Fill every `?` with a value:\n\n```python\nx = 1\n```' }), 'Fill every `?` with a value.');
  assert.equal(askedIn({ kind: 'order', prompt_md: 'Tarragon is a recipe site. Put these costs in order. Type no units.' }), 'Put these costs in order.');
  assert.equal(askedIn({ prompt_md: 'One of the lines is slower. Why?' }), 'One of the lines is slower. Why?');
  assert.equal(askedIn({ title: 'Seconds on a clock', prompt_md: 'x?' }), 'Seconds on a clock');
  assert.deepEqual([answerRow({ id: 'a', prompt_md: 'Why?' }, { correct: true }).is, answerRow({ id: 'a', prompt_md: 'Why?' }, { correct: false }).is, answerRow({ id: 'a', kind: 'code', prompt_md: 'Do.' }, null).say], ['ok', 'ne', 'Left for later. It comes back in a later practice.']);
});

test('a title keeps every sign of its code; only the marks go', () => {
  assert.equal(taskWords({ prompt_md: 'What does `print(10 - 2 * 3)` show?' }), 'What does print(10 - 2 * 3) show?');
  assert.equal(taskWords({ prompt_md: 'Is `a > b` **true** when `# note` stands there?' }), 'Is a > b true when # note stands there?');
  assert.equal(askedIn({ prompt_md: 'What is **shown** by `2 ** 3`?' }), 'What is shown by `2 ** 3`?');
  assert.equal(unmark('10 - 2 * 3 * 4, `my_name_is`, _so_ **and *so* on**, snake_case_name'), '10 - 2 * 3 * 4, my_name_is, so and so on, snake_case_name');
  assert.equal(unmark('`` a `b` c `` and $x + 1$, for $5 and $6'), 'a `b` c and x + 1, for $5 and $6');
  assert.equal(stripMd('`a * b * c` is *one* sum. [Here](x)'), 'a * b * c is one sum. Here');
});

test('a right option\'s "Right." is left out for a learner who did not pick it, and only a whole opening', () => {
  assert.equal(noteFor('Right. The cache is read first.', false), 'The cache is read first.');
  assert.equal(noteFor('Right. The cache is read first.', true), 'Right. The cache is read first.');
  assert.equal(unopened('Yes: `int` reads the text.'), '`int` reads the text.');
  assert.equal(unopened('Right, it stops.'), 'It stops.');
  assert.equal(unopened('Correct! with `key`, it sorts.'), 'With `key`, it sorts.');
  assert.equal(unopened('**Exactly.** **Two** names.'), '**Two** names.');
  assert.equal(unopened('Right.'), '');
  for (const kept of ['Yes, but only once.', 'Yes, and it looks absurd.', 'Right signs, wrong order.', 'Yes it does.', '**Right. All of it.** More.', 'Yes.py is a file.']) assert.equal(unopened(kept), kept);
});

test('when the page says "Right." itself, the note of the chosen option does not say it again', () => {
  assert.equal(noteFor('Right. Line 8 reads it twice.', true, true), 'Line 8 reads it twice.');
  assert.equal(noteFor('Right. Line 8 reads it twice.', true, false), 'Right. Line 8 reads it twice.');
  assert.equal(noteFor('Right. Line 8 reads it twice.', false, false), 'Line 8 reads it twice.');
});

test('a printed answer of several lines counts typed on several lines or with spaces, an error line too', () => {
  const item = { kind: 'predict_output', answer: { value: 'True\nFalse' } };
  for (const typed of ['True\nFalse', 'True False', ' True\r\nFalse\n']) assert.equal(gradeItem(item, typed).correct, true, typed);
  assert.equal(gradeItem(item, 'TrueFalse').correct, false);
  const err = { kind: 'predict_output', answer: { value: "start\nNameError: name 'total' is not defined" } };
  for (const typed of ["start\nNameError: name 'total' is not defined", "start NameError: name 'total' is not defined"]) assert.equal(gradeItem(err, typed).correct, true, typed);
  const call = { kind: 'predict_output', answer: { value: '2\nTypeError: f() takes 1 argument' } };
  for (const typed of ['2\nTypeError: f() takes 1 argument', '2 TypeError: f() takes 1 argument']) assert.equal(gradeItem(call, typed).correct, true, typed);
});

test('the box for a printed answer starts at three lines whatever the answer, and grows with the typing', () => {
  assert.equal(answerRows(undefined), 3);
  assert.equal(answerRows('a\nb'), 3);
  assert.equal(answerRows('a\nb\nc\nd'), 5);
  assert.equal(answerRows('x\n'.repeat(40)), 14);
});

test('the question a short text ends in is its heading; one that leans on the text before it is not made one', () => {
  const md = 'A shop keeps its prices in a file beside the program.\n\n```python\nopen("p.txt")\n```\n\nWhich line finds the file from every folder?';
  assert.equal(headingOf(md).head, 'Which line finds the file from every folder?');
  assert.ok(headingOf(md).rest.endsWith('```'));
  assert.deepEqual(headingOf('What does the script print?'), { head: 'What does the script print?', rest: '' });
  for (const leans of ['Why is only the one made by `over` right?', 'Which limit does the load reach first now?', 'Is the step finished?', 'What does it print?', 'How can each bucket be right without one?']) {
    assert.equal(headingOf(`A long story about a shop, its queue and the people who wait there all day, told at some length so it is not a short prompt at all.\n\n${leans}`).head, null, leans);
  }
  assert.ok(saysNothing({ kind: 'single' }));
  assert.ok(!saysNothing({ kind: 'single', title: 'Two tills' }));
});

test('a question may stand before the program or before what it printed, and is still the heading', () => {
  const made = headingOf('A shop keeps a list of the orders it has seen, one line each, and reads it at night. Which line is wrong?\n\n```text\nTraceback\n```');
  assert.equal(made.head, 'Which line is wrong?');
  assert.ok(!made.rest.includes('Which line') && made.rest.includes('Traceback'));
});

test('a task is headed by its job: the sentence that asks, whole; else the name of what is to be made', () => {
  const make = { kind: 'code', prompt_md: 'Write `averager()`. It gives back a function.' };
  assert.equal(taskTitle(make), 'Write `averager()`');
  assert.equal(taskBody(make), 'It gives back a function.');
  // a story first, the job last
  assert.equal(taskTitle({ kind: 'code', prompt_md: 'A shop keeps one price per line. Read them all, then decide. Write `cheapest(prices)`: the lowest of them, or `None`.' }), 'Write `cheapest(prices)`');
  // nothing that can stand alone: the function of the starter, then the file
  const mend = { kind: 'debug', file: 'till.py', prompt_md: 'It comes out too big. Find out why and mend it.', code: 'def total(rows):\n    return 1\n', tests: { visible: [{ code: 'assert total([]) == 0' }] } };
  assert.equal(taskTitle(mend), 'Mend `total()`');
  assert.equal(taskTitle({ kind: 'debug', file: 'till.py', prompt_md: 'It comes out too big.', code: 'print(1)' }), 'Mend till.py');
  const long = { kind: 'code', file: 'practice.py', prompt_md: `Lines such as these hold a title and an episode code, ${'and more, '.repeat(20)}and it goes on.`, code: 'x = 1' };
  assert.ok(!taskTitle(long).includes('…'));
  assert.ok(!askedIn({ prompt_md: `Which of the words that ${'go on and on '.repeat(12)}is the last one here?` }, 64).includes('…'));
});

test('two tasks of one list headed alike are told apart by the sentence each opens with', () => {
  const task = (opening) => ({ kind: 'code', prompt_md: `${opening} Write a \`while\` loop.`, code: '' });
  const rows = rowTitles([task('A trolley takes sacks.'), task('A trip uses litres.')]);
  assert.equal(new Set(rows).size, 2);
});

test('a question the words begin with is the heading, and so is "What does this print?" over a program beside them', () => {
  const file = '`test_bikes.py`, on the right. The shop keeps its four checks of the price of a bicycle and of late returns in it, one under another.';
  assert.deepEqual(headingOf(`How many tests does pytest collect from this file?\n\n${file}`), { head: 'How many tests does pytest collect from this file?', rest: file });
  assert.equal(headingOf(`Which one?\n\n${file}`).head, null);
  const code = 'Read it.\n\n```python a.py\ndef f():\n    pass\n\n\nprint(1)\n```';
  const got = headingOf(`The shop runs this.\n\nWhat does it print? Type it as Python prints it.\n\n${code}`);
  assert.equal(got.head, 'What does it print?');
  assert.equal(got.rest, `The shop runs this.\n\nType it as Python prints it.\n\n${code}`); // the two blank lines of the program stay
  const later = `${file} What does this print? Type it as Python prints it.`;
  assert.equal(headingOf(later, { beside: true }).head, 'What does this print?');
  assert.equal(headingOf(later).head, null);
});

test('the tab carries the name the words give the program', () => {
  assert.equal(fileNamed({ prompt_md: 'How many?\n\n`test_bikes.py`:\n\n```python\ndef test_a():\n    pass\n```' }), 'test_bikes.py');
  assert.equal(fileNamed({ prompt_md: 'The code is saved as `note.py`, and the line below is typed.' }), 'note.py');
  assert.equal(fileNamed({ prompt_md: '`plan.py` imports `calendar`.\n\n```python\nimport calendar\n```' }), null);
  assert.equal(fileNamed({ prompt_md: '`jars.py`:\n\n```python\nx\n```', given: [{ name: 'jars.py' }] }), null);
});

// ── natural sentences are headings (small-0-6c) ──
const AFTER = (q, before = 'A shop sells tickets to a concert, and the queue at its door is long.') => headingOf(`${before} Each sale takes one call to the server, and every call is counted at the gate.\n\n${q}`);

test('ordinary words do not take a question’s heading away', () => {
  for (const q of [
    'How long until the first byte arrives?',
    'How many requests a second is that at the peak?',
    'At most how many calls pass, counting one at the first instant and one at the last?',
    'What does the node that holds the key do?',
    'Which design stops a second charge, so that a retry is safe?',
    'How long does each write now take?',
    'Which change fixes the program so that it prints `5`?',
    'If the next calls all arrive at the same instant, how many pass?',
    'Which shard key keeps both routing and load simple?',
  ]) assert.equal(AFTER(q).head, q, q);
});

test('a question that points back stays under the words it points at', () => {
  for (const q of [
    'What does it print?', 'Which of these two is faster?', 'Which line does that?', 'What would you change at that count?',
    'What does the second place cost?', 'Under the second plan, which statement is true?', 'What do you tell her?',
    'What does a second sale cost the two shops?', 'What else has to change?', 'What is true now?', 'What do you say, in two or three sentences?',
  ]) assert.equal(AFTER(q).head, null, q);
});

test('a question after a sentence that ends in a quotation is found', () => {
  for (const end of ['"…it is fair."', '“it is fair.”', '**“it is fair.”**']) {
    const q = 'Which figure would you ask for first?';
    assert.equal(AFTER(q, `The team writes: ${end}`).head, q, end);
    assert.equal(headingOf(`A long story about a shop and its queue, told at some length so that it is not a short prompt. The team writes: ${end} ${q}`).head, q, end);
  }
});
