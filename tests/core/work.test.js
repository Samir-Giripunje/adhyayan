// A lesson screen worked on in files and a terminal (app/core/work.js): its steps, its lines, its boxes, its next move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workSteps, workLines, terminalsOf, lineRun, tabFor, tabNames, workMove } from '../../app/core/work.js';

const prose = (id, md) => ({ id, block: { type: 'prose', md } });
const code = (id, text, more = {}) => ({ id, block: { type: 'code', lang: 'bash', code: text, ...more } });

test('numbers in bold are steps; a text is cut where the next one begins, and nothing is lost', () => {
  const { lead, steps } = workSteps([
    prose('t', 'First words.\n\n**1. Make the file.** In `dbwork`, make it.'),
    code('b1', 'x = 1', { lang: 'python' }),
    prose('b2', 'About it.\n\n**2. Free the port.** If one still runs, stop it.\n\n**3. Start this one** in `dbwork`.'),
    code('b3', 'python3 serve.py', { send: true }),
    prose('b4', 'It stays.\n\n**4. Open the address it printed** in your browser. `127.0.0.1` is you.'),
  ]);
  assert.deepEqual(lead.map((p) => p.block.md), ['First words.']);
  assert.deepEqual(steps.map((s) => s.title), ['Make the file', 'Free the port', 'Start this one in `dbwork`', 'Open the address it printed in your browser']);
  assert.deepEqual(steps[0].parts.map((p) => p.id), ['t', 'b1', 'b2']);
  assert.deepEqual(steps[2].parts.map((p) => p.block.code || p.block.md), ['python3 serve.py', 'It stays.']);
  assert.equal(steps[3].parts[0].block.md, '`127.0.0.1` is you.');
});

test('a long name keeps its whole sentence below it; one number alone, or a plain list, is no step', () => {
  const long = '**1. Put your imports at the top** of `serve.py`, in place of the import line that is there, and keep the rest of the file as it stands now.\n\n**2. Go.**';
  const { steps } = workSteps([prose('t', long)]);
  assert.equal(steps[0].title, 'Put your imports at the top');
  assert.match(steps[0].parts[0].block.md, /^Put your imports at the top of `serve.py`, in place/);
  for (const md of ['**1. Only one.** x', '1. a list\n2. of two', '**2. Two** x\n\n**3. Three** y', '```\n**1. a**\n\n**2. b**\n```']) assert.deepEqual(workSteps([prose('t', md)]).steps, [], md);
});

const systems = { type: 'systems', variants: [
  { system: 'mac-linux', blocks: [{ type: 'code', lang: 'bash', code: 'cd ~/x\npython3 a.py', send: true }] },
  { system: 'windows-cmd', blocks: [{ type: 'code', lang: 'text', code: 'python a.py' }] },
  { system: 'windows-ps', blocks: [{ type: 'code', lang: 'text', code: 'python a.py' }] }] };
const screen = { terminal: { folder: 'kiosk' }, guess: true };

test('every line knows its terminal; on Windows the box of that system is sent', () => {
  const list = [systems, { type: 'code', lang: 'bash', code: 'python3 shop.py', send: true, terminal: { name: 'shop', folder: 'shop' } }, { type: 'code', lang: 'bash', code: 'python3 a.py', send: true, after_guess: true }, { type: 'code', lang: 'bash', code: 'echo no' }];
  const lines = workLines(screen, list, 'mac');
  assert.deepEqual(lines.map((l) => [l.id, l.to.name, l.late]), [['kiosk:cd ~/x', 'kiosk', false], ['kiosk:python3 a.py', 'kiosk', false], ['shop:python3 shop.py', 'shop', false], ['kiosk:python3 a.py#2', 'kiosk', true]]);
  assert.deepEqual(terminalsOf(screen, lines, 'mac').map((t) => t.name), ['kiosk', 'shop']);
  assert.deepEqual(workLines(screen, [systems], 'windows-cmd').map((l) => [l.text, l.to.shell]), [['python a.py', 'cmd']]);
  assert.equal(workLines(screen, [systems], 'windows-ps')[0].to.shell, undefined);
  assert.deepEqual(workLines({}, [{ type: 'code', send: true, code: 'x' }], 'mac'), []);
});

test('what was entered is found again behind the prompt, also when he typed it himself', () => {
  const lines = workLines(screen, [systems, { type: 'code', code: 'python3 a.py', send: true }], 'mac');
  assert.equal(lineRun(lines, 'kiosk', '(.venv) kiosk $ python3 a.py').id, 'kiosk:python3 a.py');
  assert.equal(lineRun(lines, 'kiosk', 'kiosk $ python3 a.py', { 'kiosk:python3 a.py': true }).id, 'kiosk:python3 a.py#2');
  assert.equal(lineRun(lines, 'shop', 'shop $ python3 a.py'), null);
  assert.equal(lineRun(lines, 'kiosk', 'kiosk $ python3 a.pyx'), null);
  assert.equal(lineRun(lines, 'kiosk', 'What? tea'), null);
});

test('a box that says what a tab holds is found; names are short until two are alike', () => {
  const tabs = [{ key: 'a', folder: 'reports', name: 'tests/test_x.py', code: 'x = 1\n' }, { key: 'b', folder: 'reports', name: 'x.py', code: null }];
  assert.equal(tabFor({ type: 'code', code: 'x = 1' }, tabs).key, 'a');
  assert.equal(tabFor({ type: 'code', code: 'x = 2' }, tabs), null);
  assert.equal(tabFor({ type: 'code', code: '' }, [{ code: '' }]), null);
  assert.deepEqual(tabNames(tabs), ['test_x.py', 'x.py']);
  assert.deepEqual(tabNames([{ folder: 'shop', name: 'a.py' }, { folder: 'kiosk', name: 'a.py' }]), ['shop/a.py', 'kiosk/a.py']);
});

test('one thing after the other: Enter, the next line, the step, the question, what waited for it, Next', () => {
  assert.equal(workMove({ sent: true, line: true }), 'type');
  assert.equal(workMove({ line: true, step: true }), 'run');
  assert.equal(workMove({ step: true, question: 'open' }), 'answer');
  assert.equal(workMove({ question: 'open', late: true }), 'guess');
  assert.equal(workMove({ late: true, after: 'open' }), 'run');
  assert.equal(workMove({ after: 'ready' }), 'answer');
  assert.equal(workMove({ work: true }), 'edit');
  assert.equal(workMove({}), 'next');
});
