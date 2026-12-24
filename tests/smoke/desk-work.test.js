// The lesson screens that are worked on in files and a terminal, in both looks: every state is drawn and can be read,
// the next move is always one, and a line reaches the shell only by the learner's Enter. The files are the page's own
// store under the name of a disk; the shell behind the bridge is a small one that only knows how to answer. Real shells:
// tests/core/terminal.test.js.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const TOPIC = JSON.parse(readFileSync(new URL('../fixtures/desk/work.json', import.meta.url), 'utf8'));

// A folder on the disk and a terminal, as the desktop app has them.
const likeTheApp = ({ shell }) => async (page) => page.evaluate(async (withShell) => {
  const files = await import('./app/files.js');
  files.useStore({ ...files.browserStore(), kind: 'disk', dir: '/home/ravi/Adhyayan/python' });
  if (!withShell) return;
  const on = new Set();
  const tell = (e) => { for (const f of on) f(e); };
  const tabs = [];
  const typed = (window.__typed = []);
  const out = (t, data) => { t.backlog += data; tell({ type: 'data', id: t.id, data }); };
  const prompt = (t) => `${t.folder} $ `;
  const state = (t, running) => { Object.assign(t, { busy: !!running, running: running || null }); tell({ type: 'state', id: t.id, busy: t.busy, running: t.running }); };
  const seen = ({ backlog, line, ...t }) => t;
  const by = (id) => tabs.find((t) => t.id === id);
  const acts = {
    offered: () => true,
    list: () => tabs.map(seen),
    open: ({ name, folder }) => {
      const had = tabs.find((t) => t.name === name && t.folder === folder && !t.ended);
      if (had) return { ...seen(had), reused: true };
      const t = { id: `t${tabs.length + 1}`, name, folder, path: `/home/ravi/Adhyayan/python/${folder}`, shell: 'zsh', busy: false, running: null, ended: false, notice: null, line: '', backlog: '' };
      t.backlog = prompt(t);
      tabs.push(t);
      tell({ type: 'tabs', tabs: tabs.map(seen) });
      return seen(t);
    },
    attach: ({ id }) => ({ backlog: by(id).backlog }),
    insert: ({ id, text }) => { const t = by(id); t.line += text; out(t, text); },
    write: ({ id, data }) => {
      const t = by(id);
      if (data === '\x03') { out(t, `^C\r\n${prompt(t)}`); state(t, null); return; }
      if (!/\r/.test(data)) { t.line += data; out(t, data); return; }
      typed.push(`${t.name}: ${t.line}`);
      const { line } = t;
      t.line = '';
      if (/serve/.test(line)) { out(t, '\r\nListening on port 8791\r\n'); state(t, 'serve.py'); } else if (line === 'exit') { t.ended = true; tell({ type: 'exit', id, code: 0 }); } else out(t, `\r\nsaid ${line.split(' ').length} words\r\n${prompt(t)}`);
    },
    close: ({ id, force }) => {
      const t = by(id);
      if (t.busy && !force) return { closed: false, running: t.running };
      tabs.splice(tabs.indexOf(t), 1);
      tell({ type: 'tabs', tabs: tabs.map(seen) });
      return { closed: true };
    },
    resize: () => {}, detach: () => {}, ack: () => {},
  };
  window.adhyDesktop = { platform: 'darwin', terminal: { call: async (act, a) => ({ ok: await acts[act](a || {}) }), on: (f) => { on.add(f); return () => on.delete(f); } } };
}, shell);

const start = async (look, theme, size, shell = true) => {
  const d = await openDesk({ app, topic: TOPIC, look, theme, size, before: likeTheApp({ shell }) });
  d.both = async (state) => { for (const l of LOOKS) { await d.look(l); await d.check(`${state}, ${l}, ${theme}, ${size.width}`); } };
  d.move = (m) => d.page.waitForFunction((x) => document.querySelector('.d-page')?.dataset.move === x, m)
    .catch(async () => { throw new Error(`the next move is ${await d.page.locator('.d-page').getAttribute('data-move')}, not ${m}`); });
  return d;
};

async function walk(theme, size) {
  const d = await start('house', theme, size);
  const { page } = d;
  const sent = () => page.evaluate(() => window.__typed);
  const enter = async () => { await page.locator('.xterm-helper-textarea').focus(); await page.keyboard.press('Enter'); };
  await d.go(1);
  await d.move('answer');
  await d.both('the first step, no terminal open');
  assert.match(await page.getByTestId('desk-in-tab').first().innerText(), /serve\.py/, 'a box with the text of a tab is one line');
  assert.equal(await page.getByTestId('desk-tab-file').count() + await page.locator('.d-tab').count() > 3, true);
  await page.getByTestId('work-step-done').click();
  await d.move('run');
  await d.both('a line to send');
  await page.getByTestId('desk-send').first().click();
  await page.locator('.xterm-rows').getByText('python3 serve.py').waitFor();
  await d.move('type');
  assert.deepEqual(await sent(), [], 'the line only stands there: Enter is the learner’s');
  await d.both('the line stands in the terminal');
  await enter();
  await page.locator('.d-send-row[data-is="ran"]').waitFor();
  assert.deepEqual(await sent(), ['shop: python3 serve.py']);
  await d.both('the server runs');
  await page.getByTestId('desk-send').first().click();
  await page.getByTestId('shell-busy').waitFor();
  await d.both('it still runs, so nothing is put there');
  await page.getByTestId('shell-close-shop').click();
  await page.getByTestId('shell-ask').waitFor();
  await d.both('closing would stop it');
  await page.getByTestId('shell-ask').getByText('Keep it').click();
  await page.getByTestId('work-step-done').click();
  await page.getByTestId('desk-send').first().click();
  await page.getByTestId('shell-tab-client').waitFor();
  await enter();
  await page.locator('.d-send-row[data-is="ran"]').waitFor();
  await d.both('two terminals, one line of two done');
  // typed by hand it counts too
  await page.locator('.xterm-helper-textarea').focus();
  await page.keyboard.type(TOPIC.screens[0].blocks[4].code.split('\n')[1]);
  await page.keyboard.press('Enter');
  await d.move('answer');
  await page.getByTestId('work-step-done').click();
  await d.move('next');
  await d.both('every step done');
  // what was done is still done after a look elsewhere
  await d.go(2);
  await d.move('guess');
  await d.both('the line waits for the guess');
  assert.equal(await page.getByTestId('desk-send').first().isDisabled(), true);
  await page.locator('.d-option').first().click();
  await page.getByTestId('guess-lock').click();
  await d.move('run');
  await d.both('the guess is made, the line can go');
  await page.getByTestId('shell-tab-shop').click();
  await page.locator('.xterm-helper-textarea').focus();
  await page.keyboard.press('Control+c');
  await page.locator('.d-shell-runs').waitFor({ state: 'detached' });
  await page.getByTestId('desk-send').first().click();
  await d.move('type');
  await enter();
  await d.move('next');
  await d.both('guessed and run');
  await page.locator('.xterm-helper-textarea').focus();
  await page.keyboard.type('exit');
  await page.keyboard.press('Enter');
  await page.getByTestId('shell-ended').waitFor();
  await d.both('the terminal has ended');
  await d.go(1);
  assert.equal(await page.locator('.d-stage[data-is="done"]').count(), 3, 'his steps are kept');
  await d.end();
}

describe('files and a terminal on the desk', { concurrency: true }, () => {
test('both looks draw every state: at 1280 by night', { timeout: 60000 }, () => walk('dark', SIZES[0]));
test('both looks draw every state: at 1440 by day', { timeout: 60000 }, () => walk('light', SIZES[1]));

test('a computer without a terminal in the app: the lines are for his own one, and Run is there', { timeout: 60000 }, async () => {
  const d = await start('code', 'dark', SIZES[0], false);
  const { page } = d;
  await d.go(1);
  assert.equal(await page.getByTestId('desk-shell').count(), 0);
  await page.getByTestId('desk-run').waitFor();
  await page.getByTestId('work-step-done').click();
  await page.getByTestId('own-shell').waitFor();
  assert.equal(await page.getByTestId('desk-send').count(), 0, 'no button that could not do anything');
  await d.both('no terminal in the app');
  await d.go(2);
  await d.both('no terminal, a question');
  await d.end();
});
});
