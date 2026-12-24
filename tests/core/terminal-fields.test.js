// The lesson fields for a terminal (screen `terminal`, block `send` and `terminal`): the schema's shape and the
// validator's words (app/core/stock.js terminalIssues).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { terminalIssues, fileIssues, projectIssues } from '../../app/core/stock.js';
import { lessonPath, screenFolders } from '../../app/core/files.js';
import { needs040App } from '../../bridge/pack.mjs';
import { validator } from '../../tools/node.mjs';

const schema = JSON.parse(readFileSync(new URL('../../topic-schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv2020({ strict: false });
ajv.addSchema(schema);
const block = ajv.getSchema(`${schema.$id}#/$defs/block_code`);
const tab = ajv.getSchema(`${schema.$id}#/$defs/terminal_tab`);
const code = (x = {}) => ({ type: 'code', lang: 'bash', code: 'python3 serve.py', send: true, ...x });
const screen = (x = {}) => ({ id: 's-serve', terminal: { name: 'dbwork', folder: 'dbwork' }, blocks: [code()], ...x });

test('a tab is a folder of plain names, a name and a shell', () => {
  for (const ok of [{ folder: 'dbwork' }, { folder: 'reports/tests', name: 'kiosk 2' }, { folder: 'a.b/c_d/e-f', shell: 'cmd' }]) assert.ok(tab(ok), JSON.stringify(ok));
  for (const bad of [{}, { name: 'x' }, { folder: '' }, { folder: '../x' }, { folder: '/etc' }, { folder: 'a/b/c/d' }, { folder: '.ssh' }, { folder: 'a ' }, { folder: 'a;b' }, { folder: 'a', name: 'x/y' }, { folder: 'a', shell: 'bash' }, { folder: 'a', command: 'ls' }]) assert.ok(!tab(bad), JSON.stringify(bad));
});

test('send is for bash, and is true or absent', () => {
  assert.ok(block(code()));
  assert.ok(block(code({ terminal: { folder: 'x' } })));
  assert.ok(!block(code({ lang: 'python' })));
  assert.ok(!block(code({ send: false })));
  assert.ok(block({ type: 'code', lang: 'python', code: 'x = 1' }));
});

test('lines that would give the guess away wait for it: only where there are lines to send, and a guess', () => {
  assert.ok(block(code({ after_guess: true })));
  assert.ok(!block(code({ after_guess: false })));
  const inside = (x) => ({ type: 'systems', variants: [{ system: 'mac-linux', blocks: [code(x)] }] });
  assert.deepEqual(terminalIssues([screen({ guess: true, blocks: [code({ after_guess: true }), inside({ after_guess: true })] })]), []);
  assert.match(terminalIssues([screen({ blocks: [inside({ after_guess: true })] })]).join(), /this screen has none/);
  assert.match(terminalIssues([screen({ guess: true, blocks: [code({ after_guess: true, send: undefined })] })]).join(), /needs send: true/);
});

test('the screen takes a terminal', async () => {
  const validate = await validator();
  const errors = validate('topic', { screens: [screen(), screen({ terminal: { folder: '..' } })] }).filter((e) => e.startsWith('/screens/') && e.includes('terminal'));
  assert.ok(errors.length && errors.every((e) => e.startsWith('/screens/1/')), errors.join('\n'));
});

test('every line of a send block can be sent as it stands', () => {
  assert.deepEqual(terminalIssues([screen(), screen({ blocks: [code({ code: 'python3 -m venv .venv\n\nsource .venv/bin/activate\n' })] })]), []);
  for (const [line, why] of [['# start it', /comment/], ['ls\tx', /presses a key/], ['ls\rrm x', /presses a key/], ['ls \\\n-l', /next line/], ['x'.repeat(501), /500/], ['\n', /no line/]]) {
    assert.match(terminalIssues([screen({ blocks: [code({ code: line })] })]).join('\n'), why, line);
  }
});

test('send has a tab, a block terminal means send, one name one folder', () => {
  assert.match(terminalIssues([screen({ terminal: undefined })]).join(), /needs a terminal/);
  assert.deepEqual(terminalIssues([screen({ terminal: undefined, blocks: [code({ terminal: { folder: 'x' } })] })]), []);
  assert.match(terminalIssues([screen({ blocks: [code({ send: undefined, terminal: { folder: 'x' } })] })]).join(), /needs send: true/);
  assert.match(terminalIssues([screen({ blocks: [code({ lang: 'python' })] })]).join(), /bash/);
  assert.match(terminalIssues([screen(), screen({ terminal: { name: 'dbwork', folder: 'other' } })]).join(), /one name, one folder/);
});

test('a course with these fields says which app reads it', () => {
  assert.equal(needs040App('topic', { screens: [{ terminal: { folder: 'x' }, blocks: [] }] }), true);
  assert.equal(needs040App('topic', { screens: [{ blocks: [code()] }] }), true);
});

test('a screen’s files: plain paths below the learner’s folder, each once', () => {
  const screen = (files, more = {}) => [{ id: 's-a', title: 'A', files, ...more }];
  assert.deepEqual(fileIssues(screen([{ path: 'dbwork/serve.py', code: '', open: true }, { path: 'dbwork/tests/test_x.py' }, { path: 'reports/pyproject.toml' }, { path: 'shop/.gitignore' }])), []);
  for (const path of ['serve.py', '../x/y.py', '/etc/hosts', 'dbwork/.venv/x.py', 'shop/.env', '~/a.py', 'versions/a.py', 'dbwork/a.db', 'dbwork/']) assert.equal(fileIssues(screen([{ path }])).length, 1, path);
  assert.equal(fileIssues(screen([{ path: 'a/b.py' }, { path: 'A/B.py' }])).length, 1);
  assert.equal(fileIssues(screen([{ path: 'a/b.py', open: true }, { path: 'a/c.py', open: true }])).length, 1);
  assert.deepEqual(lessonPath('reports/src/ticketkit/__init__.py'), { folder: 'reports', name: 'src/ticketkit/__init__.py' });
  assert.deepEqual(lessonPath('shop/api/app.py', screenFolders({ terminal: { folder: 'shop/api' } })), { folder: 'shop/api', name: 'app.py' });
});

// ── a unit's project ──
const project = (md, x = {}) => ({ prompt_md: md, terminal: { name: 'lent', folder: 'lent' }, ...x });
const MAC = '```bash send mac-linux\npython3 -m venv .venv\n```';
const WIN = '```bash windows\npy -m venv .venv\n```';

test('a project takes a terminal, and the pack with it asks for the new app', async () => {
  const unit = JSON.parse(readFileSync(new URL('../schemas/unit.valid.json', import.meta.url), 'utf8'));
  const validate = await validator();
  assert.deepEqual(validate('unit', { ...unit, capstone: { ...project('Do it.'), uses: [] } }).filter((e) => /terminal/.test(e)), []);
  assert.ok(validate('unit', { ...unit, capstone: { ...project('Do it.'), uses: [], terminal: { folder: '../x' } } }).some((e) => /terminal/.test(e)));
  assert.equal(needs040App('unit', { capstone: project('x') }), true);
});

test('the commands of a project: what can be sent, where to, and one box for every computer', () => {
  assert.deepEqual(projectIssues(project(`Set it up:\n\n${MAC}\n\n${WIN}\n\nThen:\n\n\`\`\`bash send "lent 2"\npython -m mypy lent.py\n\`\`\``)), []);
  assert.deepEqual(projectIssues(project('Only words.', { terminal: undefined })), []);
  assert.deepEqual(projectIssues(undefined), []);
  assert.match(projectIssues(project(MAC, { terminal: undefined })).join(), /needs a terminal on the project/);
  assert.match(projectIssues(project(MAC)).join(), /another computer/);
  assert.match(projectIssues(project(`${WIN}\n\n${MAC}`)).join(), /the first of the boxes/);
  assert.match(projectIssues(project('```bash send\n# start it\n```')).join(), /comment/);
  assert.match(projectIssues(project('1. Run it:\n\n   ```bash send\n   ls\n   ```')).join(), /margin/);
  assert.match(projectIssues(project('x', { files: [{ path: '../up.py' }] })).join(), /not a file the app can open/);
});
