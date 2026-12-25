// A project's task taken apart for the desk: its words, its steps, its files, and his next move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workLines } from '../../app/core/work.js';
import { projectIssues } from '../../app/core/stock.js';
import { validator } from '../../tools/node.mjs';
import { paragraphs, projectSteps, projectFiles, mdBlocks, projectMove, stepsDone, stepNow, asksWords, partsOf, isWordProject, firstPartName, wordSteps } from '../../app/core/project-steps.js';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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

test('a file he may not have says so: look "if-there", with where it comes from', async () => {
  const validate = await validator();
  const [f] = projectFiles({ prompt_md: 'x', files: [{ path: 'dbwork/log.py', look: 'if-there', from: 'your log from unit 8' }] });
  assert.deepEqual([f.look, f.from], ['if-there', 'your log from unit 8']);
  assert.deepEqual(projectIssues({ prompt_md: 'x', files: [{ path: 'dbwork/log.py', look: 'if-there', from: 'your log from unit 8' }] }), []);
  assert.equal(projectIssues({ prompt_md: 'x', files: [{ path: 'dbwork/log.py', look: 'if-there', code: 'x' }, { path: 'a/b.py', from: 'y' }] }).length, 2);
  const unit = (look) => ({ schema: 'adhy.unit/1', id: 'u1', title: 'U', status: 'stub', topics: [{ id: 'a', tier: 'must', order: 1 }], capstone: { prompt_md: 'x', uses: [], files: [{ path: 'dbwork/log.py', look }] } });
  assert.deepEqual(validate('unit', unit('if-there')), []);
  assert.ok(validate('unit', unit('maybe')).length);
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

test('commands for the terminal: the words after ``` say so, and one box for each computer is one choice', () => {
  const at = { name: 'dbwork', folder: 'dbwork' };
  const md = 'Go:\n```bash send\npython3 serve.py\n```\nand in a second one:\n\n```bash send "dbwork 2"\npython3 add.py\n```\n\n```bash send mac-linux\nsource .venv/bin/activate\n```\n\n```bash windows-cmd\nactivate.bat\n```\n\n```bash windows-ps\nActivate.ps1\n```\n\n```bash notes.sh\nls\n```';
  const b = mdBlocks(md, at);
  assert.deepEqual(b.map((x) => x.type), ['prose', 'code', 'prose', 'code', 'systems', 'code']);
  assert.deepEqual(b[1], { type: 'code', lang: 'bash', code: 'python3 serve.py', send: true });
  assert.deepEqual(b[3].terminal, { name: 'dbwork 2', folder: 'dbwork' });
  assert.deepEqual(b[4].variants.map((v) => [v.system, !!v.blocks[0].send]), [['mac-linux', true], ['windows-cmd', false], ['windows-ps', false]]);
  assert.equal(b[5].name, 'notes.sh');
  assert.ok(!mdBlocks(md).some((x) => x.send), 'without a terminal on the project they are boxes to read');
  assert.deepEqual(workLines({ terminal: at }, b, 'windows-cmd').map((l) => `${l.to.name}: ${l.text}`), ['dbwork: python3 serve.py', 'dbwork 2: python3 add.py', 'dbwork: activate.bat']);
});

test('the next move where the project runs in a terminal', () => {
  const t = (f) => projectMove({ shell: true, ...f });
  assert.equal(t({ sent: true, line: true }), 'type');
  assert.equal(t({ line: true, empty: true }), 'run');
  assert.equal(t({ empty: true, ran: true }), 'edit');
  assert.equal(t({}), 'edit');
  assert.equal(t({ ran: true }), 'answer');
  assert.equal(t({ all: true }), 'next');
});

test('a file is in the folder of the project’s terminal', () => {
  const f = projectFiles({ prompt_md: 'x', terminal: { folder: 'reports/kit' }, files: [{ path: 'reports/kit/src/a.py' }, { path: 'dbwork/b.py' }] });
  assert.deepEqual(f.map((x) => [x.folder, x.name]), [['reports/kit', 'src/a.py'], ['dbwork', 'b.py']]);
});

test('a task written as one numbered list has a step for each line of it', () => {
  const { lead, steps } = projectSteps('Build a kit.\n\n1. **Announce.** Print the name first.\n   Then call it.\n2. Count the calls. Keep the number.\n3. Put both on one function.\n\nThat is all.');
  assert.equal(lead, 'Build a kit.');
  assert.deepEqual(steps.map((s) => s.title), ['Announce', 'Count the calls', 'Put both on one function']);
  assert.match(steps[0].md, /Print the name first\.\n\s*Then call it\./);
  assert.equal(projectSteps('Two things:\n\n1. One.\n2. Two.').steps.length, 0, 'two lines are a list, not steps');
});

test('a project of words: no file, no terminal; its bold run-ins are its parts', () => {
  const md = 'A shop grows.\n\n**What you have**\n\n- one server\n\n**Part 1. Draw it.** Every box.\n\nAnd every arrow.\n\n---';
  assert.deepEqual(partsOf(md), [{ head: null, md: 'A shop grows.' }, { head: 'What you have', md: '- one server' }, { head: 'Part 1. Draw it', md: 'Every box.\n\nAnd every arrow.' }]);
  assert.equal(isWordProject({ prompt_md: md }, false), true);
  assert.equal(isWordProject({ prompt_md: md }, true), false, 'in a course of programs there is a file to write in');
  assert.equal(isWordProject({ prompt_md: md, terminal: { folder: 'x' } }, false), false);
});

test('a flowchart written as text stands as the picture it means; one that cannot be read stays as it is', () => {
  const [p] = mdBlocks('```mermaid\nflowchart TD\n  A["Reader"] -->|1. ask| B["Cache"]\n  A --> C[Database]\n```');
  assert.deepEqual([p.type, p.kind, p.spec.direction, p.spec.nodes.map((n) => n.label)], ['diagram', 'flow', 'TB', ['Reader', 'Cache', 'Database']]);
  assert.deepEqual(p.spec.edges, [{ from: 'A', to: 'B', label: '1. ask' }, { from: 'A', to: 'C' }]);
  assert.equal(p.alt, 'Reader → Cache: 1. ask. Reader → Database');
  const [said] = mdBlocks('```mermaid\nsequenceDiagram\n A->>B: hi\n```');
  assert.deepEqual([said.type, said.md], ['prose', 'The diagram, in words:\n\n- A → B: hi']);
  assert.deepEqual(mdBlocks('```mermaid\nflowchart LR\n  A <--> B\n```')[0].spec.edges, [{ from: 'A', to: 'B', dir: 'both' }]);
});

test('the answer page starts with the part name the task itself uses, or with none', () => {
  assert.equal(firstPartName(partsOf('Words.\n\n**Step 1. Draw it.** Do.\n\n**Step 2. Count.**')), 'Step 1');
  assert.equal(firstPartName(partsOf('**Part 1: the path** Do.')), 'Part 1');
  assert.equal(firstPartName(partsOf('**Your numbers** 400 a second.\n\n1. Draw it.')), null);
});

test('a project of words is cut where its task and its good answer have the same headings', () => {
  const prompt_md = '**Shop**\n\nThe scene.\n\n**What you know**\n\n- one server\n\n**Step 1. Draw it.** Every box.\n\n**Step 2. Monday: the count**\n\n1. Count.\n\n**If you have time** one more.';
  const answer_md = 'One good way.\n\n**Step 1: the drawing**\n\nBoxes.\n\n**Step 2. The count, said back.** Four.';
  const w = wordSteps({ prompt_md, answer_md });
  assert.equal(w.lead, 'The scene.\n\n**What you know**\n\n- one server');
  assert.deepEqual(w.steps.map((s) => [s.n, s.title, s.md]), [[1, 'Draw it', 'Every box.'], [2, 'Monday: the count', '1. Count.']]);
  assert.deepEqual(w.steps.map((s) => s.answer), ['Boxes.', '**Step 2. The count, said back.** Four.'], 'a line that only names the step goes; one with words stays');
  assert.equal(w.after, '**If you have time** one more.');
  assert.equal(w.answerLead, 'One good way.', 'the words before the first answer are for the end, never for one step');
  assert.deepEqual(wordSteps({ prompt_md: prompt_md.replace(/Step/g, 'Part'), answer_md: answer_md.replace(/Step/g, 'Part') }).steps.length, 2);
  assert.deepEqual(wordSteps({ prompt_md, answer_md: 'One good way.\n\n**Steps 1 and 2.** Both.' }), { missing: [1, 2], steps: null });
  assert.deepEqual(wordSteps({ prompt_md, answer_md: '**Step 2.** Four.' }), { missing: [1], steps: null });
  assert.equal(wordSteps({ prompt_md }), null, 'no answer: the one page, as before');
  assert.equal(wordSteps({ prompt_md: 'Plan it.\n\n1. One.\n2. Two.', answer_md: 'So.' }), null);
});

// Every project of words in the course folder beside the app, where there is one: nothing of its text is lost in the cut.
const UNITS = fileURLToPath(new URL('../../../house-content/courses/system-design/units/', import.meta.url));
test('every real project of words is cut without losing a step or a line', { skip: !existsSync(UNITS) }, () => {
  const flat = (s) => String(s).replace(/\s+/g, '');
  let cut = 0;
  for (const file of readdirSync(UNITS).filter((f) => f.endsWith('.json') && !f.endsWith('.lab.json'))) {
    const { capstone } = JSON.parse(readFileSync(UNITS + file, 'utf8'));
    if (!capstone) continue;
    const w = wordSteps(capstone);
    if (!w?.steps) continue;
    cut += 1;
    const numbers = [...capstone.prompt_md.matchAll(/^\*\*(?:Step|Part) (\d+)\b/gm)].map((m) => Number(m[1]));
    assert.deepEqual(w.steps.map((s) => s.n), numbers, file);
    for (const s of w.steps) assert.ok(s.title && s.md && s.answer, `${file} step ${s.n}`);
    // each paragraph of the task and of the answer stands somewhere on the page
    for (const [from, to] of [[capstone.prompt_md, [w.lead, w.after, ...w.steps.flatMap((s) => [s.title, s.md])]], [capstone.answer_md, [w.answerLead, w.answerAfter, ...w.steps.map((s) => s.answer)]]]) {
      const page = flat(to.join(' '));
      for (const p of paragraphs(from).slice(1)) if (!/^\*\*(Step|Part) \d/.test(p) && p !== '---') assert.ok(page.includes(flat(p)), `${file}: ${p.slice(0, 60)}`);
    }
  }
  assert.ok(cut >= 15, `${cut} projects go step by step`);
});
