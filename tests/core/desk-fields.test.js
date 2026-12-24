// The lesson fields of the lesson desk (CONTENT-CONTRACT.md): the shapes the schemas take, the rules that keep a screen
// from breaking, the unit file's fields, and the app a course file with them asks for. One that passes, one refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { cellIssues } from '../../app/core/cell.js';
import { deskIssues, deskFields, unitIssues, terminalIssues, screenChecks } from '../../app/core/stock.js';
import { revealIssues, SCREEN_BLOCKS, stepsText } from '../../app/core/screens.js';
import { isWorkScreen } from '../../app/core/work.js';
import { needs050App, needs040App, NEEDS_APP } from '../../bridge/pack.mjs';
import { validator } from '../../tools/node.mjs';

const schema = JSON.parse(readFileSync(new URL('../../topic-schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv2020({ strict: false });
ajv.addSchema(schema);
const def = (n) => ajv.getSchema(`${schema.$id}#/$defs/${n}`);

const cell = (x = {}) => ({ type: 'code_cell', id: 'cc-a', lang: 'python', file: 'report.py', code: 'print(1)', ...x });
const checked = (check, x = {}) => cell({ check, solution: 'print(2)', ...x });
const prompt = (x = {}) => ({ type: 'code_cell', id: 'cc-p', lang: 'python', file: 'prompt.py', code: '', prompt: true, check: { typed: ['450 + 510', 'print('] }, ...x });
const steps = (...items) => ({ type: 'steps', items: items.map((x) => (typeof x === 'string' ? { md: x } : x)) });
const screen = (blocks, x = {}) => ({ id: 's-a', title: 'A', blocks, ...x });
const issues = (s, desk = true) => deskIssues([s], { desk }).join('\n');
const TEST = { id: 'label', name: 'label', code: 'assert True' };

test('the schemas take mine, prompt, endless, notes, typed and steps, and nothing looser', () => {
  const block = def('block_code_cell');
  for (const ok of [cell({ mine: true }), cell({ endless: true }), prompt(), checked({ output: '1', notes: ['one'] })]) assert.ok(block(ok), JSON.stringify(ok));
  for (const bad of [cell({ mine: false }), cell({ endless: 'yes' }), cell({ code: '' }), prompt({ code: 'x' }), prompt({ check: { typed: [] } }), prompt({ check: { typed: ['a\nb'] } }), prompt({ check: { typed: ['  '] } }), checked({ output: '1', notes: ['a\nb'] })]) assert.ok(!block(bad), JSON.stringify(bad));
  const s = def('block_steps');
  assert.ok(s(steps('Press Run.', { md: 'x', when: 'ran' })));
  for (const bad of [{ type: 'steps', items: [] }, steps(''), steps({ md: 'x', when: 'Not An Id' }), steps({ md: 'x', done: true }), { type: 'steps', items: Array.from({ length: 9 }, () => ({ md: 'x' })) }]) assert.ok(!s(bad), JSON.stringify(bad));
  assert.ok(def('block')(steps('x')));
  assert.ok(SCREEN_BLOCKS.includes('steps'));
});

test('a screen takes a steps block and its new cells', async () => {
  const validate = await validator();
  const bad = (blocks) => validate('topic', { screens: [screen(blocks), screen(blocks)] }).filter((e) => e.startsWith('/screens/'));
  assert.deepEqual(bad([cell({ mine: true }), steps('x')]), []);
  assert.ok(bad([{ type: 'steps' }]).length);
});

test('a >>> cell has no program: only what is typed', () => {
  assert.deepEqual(cellIssues(prompt()), []);
  assert.deepEqual(cellIssues(prompt({ check: undefined })), []);
  for (const [x, why] of [[{ code: 'x = 1' }, /code is empty/], [{ mine: true }, /mine does nothing/], [{ solution: 'print(1)' }, /solution does nothing/], [{ check: { output: '1' } }, /remove check\.output/], [{ check: { typed: ['a\nb'] } }, /cannot be typed/], [{ check: { typed: [''] } }, /empty/]]) {
    assert.match(cellIssues(prompt(x)).join('\n'), why, JSON.stringify(x));
  }
  assert.match(cellIssues(checked({ output: '1', typed: ['x'] })).join(), /prompt: true/);
});

test('mine is a file of the learner, never a readonly one', () => {
  assert.deepEqual(cellIssues(cell({ mine: true })), []);
  assert.match(cellIssues(cell({ mine: true, readonly: true })).join(), /cannot be mine/);
  assert.match(cellIssues(cell({ mine: true, file: undefined })).join(), /say which with file/);
});

test('an endless program is not checked', () => {
  assert.deepEqual(cellIssues(cell({ endless: true })), []);
  assert.match(cellIssues(checked({ output: '1' }, { endless: true })).join(), /remove check/);
});

test('notes stand beside expected lines, no more of them than lines', () => {
  assert.deepEqual(cellIssues(checked({ output: 'a\nb', notes: ['x', 'y'] })), []);
  assert.match(cellIssues(checked({ output: 'a', notes: ['x', 'y'] })).join(), /only 1 line/);
  assert.match(cellIssues(checked({ tests: [TEST], notes: ['x'] })).join(), /add check.output/);
});

test('a step waits for a test of that screen, or for a thing that can happen there', () => {
  const run = (...items) => screen([checked({ tests: [TEST] }), steps(...items)]);
  assert.equal(issues(run({ md: 'a', when: 'label' }, { md: 'b', when: 'ran' }, { md: 'c', when: 'mended' }, 'd')), '');
  assert.match(issues(run({ md: 'a', when: 'lable' })), /no test with that id \(its tests: label\)/);
  assert.match(issues(run({ md: 'a', when: 'guessed' })), /no guess/);
  assert.equal(issues(screen([cell(), steps({ md: 'a', when: 'guessed' })], { guess: true, turn: { type: 'turn' } })), '');
  assert.match(issues(screen([steps({ md: 'a', when: 'ran' })])), /no program to run/);
  assert.match(issues(screen([prompt(), steps({ md: 'a', when: 'ran' })])), />>> screen/);
  assert.match(issues(screen([steps({ md: 'a', when: 'ran' })], { terminal: { folder: 'x' } })), /ticks nothing by itself/);
  assert.equal(issues(screen([steps('one', 'two')], { terminal: { folder: 'x' } })), '');
  assert.match(issues(screen([cell(), steps('a'), steps('b')])), /two steps blocks/);
  assert.match(issues(screen([checked({ tests: [{ ...TEST, id: 'ran' }] })])), /rename the test/);
  assert.equal(deskIssues([screen([cell(), steps('x')])], { desk: true }).length, 0);
});

test('one program a screen on the desk', () => {
  assert.equal(issues(screen([cell()])), '');
  assert.match(issues(screen([cell(), cell({ id: 'cc-b' })])), /2 code cells/);
});

test('files, a terminal and send buttons are drawn only where no program or picture stands', () => {
  const send = { type: 'code', lang: 'bash', code: 'ls', send: true };
  assert.equal(issues(screen([send], { terminal: { folder: 'x' } })), '');
  assert.equal(issues(screen([{ ...send, terminal: { folder: 'x' } }])), '');
  assert.ok(isWorkScreen({}, [{ ...send, terminal: { folder: 'x' } }]), 'a block with its own terminal makes the screen one of files and a terminal');
  for (const x of [{ terminal: { folder: 'x' } }, { files: [{ path: 'x/a.py' }] }]) assert.match(issues(screen([cell()], x)), /not drawn/);
  assert.match(issues(screen([send, { type: 'diagram' }], { terminal: { folder: 'x' } })), /not drawn/);
});

test('every computer gets the same boxes to send from, at the same places', () => {
  const box = (code, x = {}) => ({ type: 'code', lang: 'bash', code, ...x });
  const systems = (windows) => ({ type: 'systems', variants: [{ system: 'mac-linux', blocks: [box('a', { send: true }), box('b', { send: true, terminal: { folder: 'y' } })] }, { system: 'windows', blocks: windows }] });
  const s = (windows) => screen([systems(windows)], { terminal: { folder: 'x' } });
  assert.deepEqual(terminalIssues([s([box('a'), box('b')])]), []);
  assert.match(terminalIssues([s([box('a\nb')])]).join(), /no box where the mac-linux ones have send/);
  assert.match(terminalIssues([s([box('a'), box('# b')])]).join(), /comment/);
  assert.match(terminalIssues([screen([systems([box('a'), box('b')])])]).join(), /needs a terminal/);
});

test('the desk’s fields are refused where the unit does not open on the desk', () => {
  const used = [cell({ mine: true }), steps('x')];
  assert.equal(issues(screen(used), true), '');
  assert.equal(issues(screen(used), undefined), '', 'the unit is not known: nothing is said');
  assert.match(issues(screen(used), false), /mine, the steps block|the steps block, mine/);
  assert.equal(issues(screen([cell()]), false), '');
  assert.deepEqual(deskFields(screen([prompt()])).sort(), ['check.typed', 'prompt']);
  assert.match(screenChecks({ format: 'clear-explanation', screens: [screen(used)] }, { desk: false }).find((c) => c.id === 'screens').detail, /lesson desk/);
});

test('a step, and what the program should print on the desk, cannot show the answer to a guess', () => {
  const turn = { type: 'turn', form: 'pick', spec: { options: [{ id: 'a', md: 'It prints the total', correct: true }, { id: 'b', md: 'It prints nothing at all' }] } };
  const s = (blocks) => screen(blocks, { guess: true, turn });
  assert.deepEqual(revealIssues(s([cell()])), []);
  assert.match(revealIssues(s([steps('See: It prints the total.')])).join(), /shows the right choice/);
  const output = s([checked({ output: 'It prints the total' })]);
  assert.deepEqual(revealIssues(output), [], 'the old page shows the expected output only after a run');
  assert.match(revealIssues(output, { desk: true }).join(), /It should print/);
});

test('a step’s words are read by the tutor and counted', () => {
  assert.equal(stepsText(steps('Press Run.')), 'What to do:\n1. Press Run.');
});

test('a unit file: its project’s files and terminal need the desk, and a lesson’s line is plain', () => {
  const unit = (x) => ({ page: 'desk', topics: [{ id: 'a', line: 'Name a `[x]` and **see**.'.replace(' and **see**', '') }], capstone: { files: [{ path: 'x/a.py' }], terminal: { folder: 'x' }, done_md: 'Done.' }, ...x });
  assert.deepEqual(unitIssues(unit()), []);
  assert.equal(unitIssues(unit({ page: undefined })).length, 3);
  for (const line of ['**Bold** move.', 'See [this](x).', 'One.\nTwo.', '# A heading']) assert.equal(unitIssues(unit({ topics: [{ id: 'a', line }] })).length, 1, line);
});

test('a course file with the desk’s fields asks for the app that has the desk', () => {
  assert.equal(NEEDS_APP.desk, '0.5.0');
  const topic = (blocks, x = {}) => ({ screens: [screen(blocks, x)] });
  for (const t of [topic([steps('x')]), topic([cell({ mine: true })]), topic([prompt()]), topic([cell({ endless: true })]), topic([checked({ output: '1', notes: ['a'] })]), topic([{ type: 'code', lang: 'bash', code: 'ls', send: true }]),
    topic([{ type: 'code', lang: 'python', code: 'x', name: 'a.py' }]), topic([], { files: [] }), topic([], { terminal: { folder: 'x' } }), topic(Array.from({ length: 5 }, () => ({ type: 'code' })))]) assert.equal(needs050App('topic', t), true, JSON.stringify(t));
  assert.equal(needs050App('topic', topic([cell(), { type: 'prose', md: 'x' }, checked({ output: '1' })])), false);
  for (const u of [{ page: 'desk' }, { topics: [{ line: 'x' }] }, { capstone: { done_md: 'x' } }, { capstone: { terminal: {} } }]) assert.equal(needs050App('unit', u), true);
  assert.equal(needs050App('unit', { capstone: { title: 'x', answer_md: 'y' }, topics: [{ id: 'a' }] }), false);
  assert.equal(needs040App('unit', { capstone: { title: 'x' } }), true);
});
