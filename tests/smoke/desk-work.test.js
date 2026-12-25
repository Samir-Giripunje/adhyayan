// The lesson screens that are worked on in files and a terminal, in both looks: every state is drawn and can be read,
// the next move is always one, and a line reaches the shell only by the learner's Enter.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';
import { likeTheApp } from './like-the-app.js';

const app = useApp();
const TOPIC = JSON.parse(readFileSync(new URL('../fixtures/desk/work.json', import.meta.url), 'utf8'));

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
  await d.move('type');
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
test('both looks draw every state: at 1280 by night', { timeout: 120000 }, () => walk('dark', SIZES[0]));
test('both looks draw every state: at 1440 by day', { timeout: 120000 }, () => walk('light', SIZES[1]));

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
