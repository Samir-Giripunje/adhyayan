// A unit's project that needs a terminal, in both looks: the terminal stands under the files, a command reaches it only
// by the learner's Enter, every file the project gives is on the disk by then, and where the app has no terminal the page
// is what it was, with Run and a word about their own one.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, readJson } from './harness.js';
import { guarded, onTheDesk, SIZES, LOOKS } from './desk-open.js';
import { likeTheApp } from './like-the-app.js';

const app = useApp();
const C = 'embeddings-semantic-search';
const U = 'emb-u3-scale';
const unit = readJson(`courses/${C}/units/${U}.json`);
const LENT = '# Things I have lent\nprint("ladder")\n';
const CAPSTONE = {
  uses: unit.capstone.uses, title: 'Let a tool read it', answer_md: 'One good way.', checklist: ['It still runs.'],
  terminal: { name: 'lent', folder: 'lent' },
  files: [{ path: 'lent/lent.py', code: LENT, open: true }, { path: 'lent/rules.py', code: 'LIMIT = 30\n' }, { path: 'lent/notes.txt', code: 'ladder, 40\n' }],
  prompt_md: `Two tools read your program.\n\n**Set up.** Make an environment.\n\n1. Open the folder.\n2. Then:\n\n\`\`\`bash send mac-linux\npython3 -m venv .venv\nsource .venv/bin/activate\n\`\`\`\n\n\`\`\`bash windows\npy -m venv .venv\n.venv\\Scripts\\activate\n\`\`\`\n\n3. The name in brackets shows that it is on.\n\n**Step 1. Serve it.** In one window:\n\n\`\`\`bash send\npython3 serve.py\n\`\`\`\n\nand in a second one:\n\n\`\`\`bash send "lent 2"\npython3 lent.py\n\`\`\`\n\n**Step 2. Change it.** Add a line of your own.`,
};

async function open(look, theme, size, shell, { capstone = CAPSTONE, before } = {}) {
  const setup = (context) => context.route(new RegExp(`/courses/${C}/units/${U}\\.json$`), (r) => r.fulfill({ json: { ...unit, capstone } }));
  const d = guarded(await openScreen(app, theme, '?dev=1#/dev/run', { viewport: size, setup }));
  const { page } = d;
  page.setDefaultTimeout(12000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async (id) => (await import('./app/store.js')).setSetting('look', id), look);
  await onTheDesk(page, C, U);
  await before?.(page);
  await likeTheApp({ shell })(page);
  await page.evaluate((h) => { location.hash = h; }, `#/c/${C}/u/${U}/project`);
  await page.locator('.d-page[data-ready]').waitFor();
  d.all = async (state) => { for (const l of LOOKS) { await d.look(l); await d.check(`${state}, ${l}, ${theme}, ${size.width}`); } };
  d.move = (m) => page.waitForFunction((x) => document.querySelector('.d-page')?.dataset.move === x, m)
    .catch(async () => { throw new Error(`the next move is ${await page.locator('.d-page').getAttribute('data-move')}, not ${m}`); });
  return d;
}

async function walk(theme, size) {
  const d = await open('house', theme, size, true);
  const { page } = d;
  const sent = () => page.evaluate(() => window.__typed);
  const enter = async () => { await page.locator('.xterm-helper-textarea').focus(); await page.keyboard.press('Enter'); };
  const line = async (text) => { await page.locator('.d-send-row', { hasText: text }).getByTestId('desk-send').click(); await d.move('type'); };
  await d.move('run');
  assert.equal(await page.getByTestId('desk-run').count(), 0, 'programs run in the terminal here');
  assert.equal(await page.getByText('py -m venv .venv').count(), 0, 'only the box for this computer');
  await d.all('the project, no terminal open');
  await page.getByTestId('shell-open').click();
  await page.locator('.xterm-rows').getByText('lent $').waitFor();
  const files = await page.evaluate(async () => { const f = await import('./app/files.js'); return Promise.all(['lent.py', 'rules.py', 'notes.txt'].map((n) => f.readFile(n, { folder: 'lent' }).then((x) => x.text))); });
  assert.deepEqual(files, [LENT, 'LIMIT = 30\n', 'ladder, 40\n'], 'every given file is there, also from the tabs nobody opened');
  await line('python3 -m venv .venv');
  assert.deepEqual(await sent(), []);
  await d.all('a command stands in the terminal');
  await enter();
  await d.move('run');
  await line('source .venv/bin/activate');
  await enter();
  await d.move('answer');
  assert.deepEqual(await sent(), ['lent: python3 -m venv .venv', 'lent: source .venv/bin/activate']);
  assert.equal(await page.locator('.d-stage-body .md ol').nth(1).evaluate((ol) => ol.style.getPropertyValue('--from').trim()), '2', 'the list goes on with 3 after the box');
  await page.getByTestId('project-step-done').click();
  await d.move('run');
  await line('python3 serve.py');
  await enter();
  await d.move('run');
  await d.all('one runs, the next is for a second terminal');
  await line('python3 lent.py');
  await page.getByTestId('shell-tab-lent 2').waitFor();
  await enter();
  await d.move('answer');
  await page.getByTestId('project-step-done').click();
  await d.move('edit');
  await d.all('a step without a command');
  await page.getByTestId('project-step-done').click();
  await d.move('next');
  await d.all('every step done');
  // what was run is still known after a look elsewhere
  await page.evaluate(() => { location.hash = '#/dev/run'; });
  await page.locator('.d-page').waitFor({ state: 'detached' });
  await page.evaluate((h) => { location.hash = h; }, `#/c/${C}/u/${U}/project`);
  await page.getByTestId('project-step-1').locator('button').first().click();
  assert.equal(await page.locator('.d-send-row[data-is="ran"]').count(), 2);
  await d.end();
}

describe('a project with a terminal', { concurrency: true }, () => {
  test('both looks draw every state: at 1280 by night', { timeout: 120000 }, () => walk('dark', SIZES[0]));
  test('both looks draw every state: at 1440 by day', { timeout: 120000 }, () => walk('light', SIZES[1]));
  test('a computer without a terminal in the app: Run is there, and the commands are for their own one', { timeout: 60000 }, async () => {
    const d = await open('code', 'dark', SIZES[0], false);
    const { page } = d;
    await page.getByTestId('desk-run').waitFor();
    assert.equal(await page.getByTestId('desk-shell').count(), 0);
    assert.equal(await page.getByTestId('desk-send').count(), 0);
    assert.match(await page.getByTestId('own-shell').innerText(), /in the folder lent/);
    assert.equal(await page.locator('.d-system').count(), 2, 'they choose their computer');
    await d.all('no terminal in the app');
    await d.end();
  });
  test('more files than the row has room for: the rest wait behind one key, >>> and the one in front always stand', { timeout: 60000 }, async () => {
    const more = ['availability_report', 'check_every_address', 'reading_the_settings', 'waiting_and_trying', 'words_for_people'].map((n) => ({ path: `lent/${n}.py`, code: `NAME = "${n}"\n` }));
    const d = await open('house', 'dark', SIZES[0], false, { capstone: { ...CAPSTONE, files: [...CAPSTONE.files, ...more] } });
    const { page } = d;
    const key = page.getByTestId('desk-tabs-more');
    for (const look of LOOKS) {
      await d.look(look);
      await key.waitFor();
      assert.match(await key.innerText(), /^\d more/);
      const row = await page.locator('.d-tabs').first().evaluate((el) => ({ cut: el.scrollWidth - el.clientWidth, right: el.getBoundingClientRect().right, last: Math.max(...[...el.querySelectorAll('.d-tab')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().right)) }));
      assert.ok(row.cut <= 1 && row.last <= row.right + 1, `${look}: nothing is cut (${JSON.stringify(row)})`);
      assert.equal(await page.locator('.d-tabs .d-tab', { hasText: '>>>' }).isVisible(), true);
      await key.click();
      await page.getByTestId('desk-tabs-menu').waitFor();
      await d.check(`the files behind the key, ${look}`);
      const last = page.getByTestId('desk-tabs-menu').getByRole('button').last();
      const name = (await last.innerText()).split('\n')[0];
      await last.click();
      await page.getByTestId('desk-tabs-menu').waitFor({ state: 'detached' });
      assert.match(await page.locator('.d-tabs .d-tab[aria-selected="true"]').innerText(), new RegExp(name.replace('.', '\\.')), 'the one he took stands in the row now');
      await d.check(`one of them in front, ${look}`);
    }
    await d.end();
  });
  test('a file of an earlier project has its tab only where the learner has it, and nothing is made', { timeout: 60000 }, async () => {
    const capstone = { ...CAPSTONE, terminal: undefined, prompt_md: 'Write it in `lent.py`. Read your `log.py`, if you have it.', files: [{ path: 'lent/lent.py', open: true }, { path: 'dbwork/log.py', look: 'if-there', from: 'your log from unit 8' }] };
    const tab = 'desk-tab-dbwork/log.py';
    const kept = (page) => page.evaluate(async () => (await import('./app/files.js')).readFile('log.py', { folder: 'dbwork' }));
    const without = await open('house', 'dark', SIZES[1], false, { capstone });
    await without.page.getByTestId('desk-tab-lent/lent.py').waitFor();
    for (const look of LOOKS) {
      await without.look(look);
      assert.equal(await without.page.getByTestId(tab).count(), 0);
      assert.doesNotMatch(await without.page.locator('.d-desk').innerText(), /log\.py|nothing here/);
    }
    assert.equal(await kept(without.page), null, 'nothing was made');
    await without.end();
    const having = await open('house', 'dark', SIZES[1], false, { capstone, before: (page) => page.evaluate(async () => (await import('./app/files.js')).saveFile('log.py', 'minutes = [450, 510]\n', { folder: 'dbwork' })) });
    for (const look of LOOKS) {
      await having.look(look);
      await having.page.getByTestId(tab).click();
      await having.page.getByText('This is your log from unit 8, as it is now.').waitFor();
      assert.match(await having.page.locator('.d-desk').innerText(), /minutes = \[450, 510\]/);
      if (process.env.SHOTS) await having.page.screenshot({ path: `${process.env.SHOTS}/if-there-${look}.png` });
      await having.page.getByTestId('desk-tab-lent/lent.py').click();
    }
    // the file to look at follows what is on the disk
    await having.page.getByTestId(tab).click();
    await having.page.evaluate(async () => { const f = await import('./app/files.js'); const had = await f.readFile('log.py', { folder: 'dbwork' }); await f.saveFile('log.py', 'minutes = [1]\n', { folder: 'dbwork', base: had.hash }); });
    await having.page.getByText('minutes = [1]').waitFor({ timeout: 6000 });
    await having.end();
  });
  test('a file that changed before its tab was first opened shows as it is now, and typing keeps it', { timeout: 60000 }, async () => {
    const capstone = { ...CAPSTONE, terminal: undefined, prompt_md: 'Write it in `lent.py`.', files: [{ path: 'lent/lent.py', open: true }, { path: 'lent/notes.txt', code: 'old\n' }, { path: 'lent/new.txt' }] };
    const write = (page, name, text) => page.evaluate(async ([n, t]) => { const f = await import('./app/files.js'); const had = await f.readFile(n, { folder: 'lent' }); return f.saveFile(n, t, { folder: 'lent', base: had?.hash ?? null }); }, [name, text]);
    const read = (page, name) => page.evaluate(async (n) => (await (await import('./app/files.js')).readFile(n, { folder: 'lent' }))?.text, name);
    const d = await open('house', 'dark', SIZES[1], false, { capstone, before: (page) => write(page, 'notes.txt', 'old\n') });
    const { page } = d;
    await page.getByTestId('desk-tab-lent/lent.py').waitFor();
    // what a program, or another window, writes while the tabs have never been opened
    await write(page, 'notes.txt', 'old\nfrom the program\n');
    await write(page, 'new.txt', 'made by the program\n');
    const value = () => page.evaluate(() => [...document.querySelectorAll('.CodeMirror')].find((e) => e.offsetParent).CodeMirror.getValue());
    for (const [name, want] of [['notes.txt', 'old\nfrom the program\n'], ['new.txt', 'made by the program\n']]) {
      await page.getByTestId(`desk-tab-lent/${name}`).click();
      await page.waitForFunction((w) => [...document.querySelectorAll('.CodeMirror')].find((e) => e.offsetParent)?.CodeMirror.getValue() === w, want, { timeout: 3000 });
      await page.locator('.CodeMirror:visible').click();
      await page.keyboard.press('Meta+ArrowDown');
      await page.keyboard.type('x');
      await page.waitForTimeout(900);
      assert.equal(await read(page, name), `${want}x`);
    }
    // changed under an open tab: the tab follows
    await write(page, 'new.txt', 'again\n');
    await page.getByTestId('desk-tab-lent/notes.txt').click();
    await page.getByTestId('desk-tab-lent/new.txt').click();
    await page.waitForFunction(() => [...document.querySelectorAll('.CodeMirror')].find((e) => e.offsetParent)?.CodeMirror.getValue() === 'again\n', null, { timeout: 2000 });
    assert.equal(await value(), 'again\n');
    // what a run, or the terminal, wrote in another file is not the learner changing their program
    await page.getByTestId('desk-tab-lent/lent.py').click();
    await page.locator('.CodeMirror:visible').click();
    await page.keyboard.type('print(1)');
    await page.keyboard.press('Meta+Enter');
    await page.waitForFunction(() => document.querySelector('.d-page').dataset.end === 'done');
    await write(page, 'notes.txt', 'written by the run\n');
    await page.getByTestId('desk-tab-lent/notes.txt').click();
    await page.waitForFunction(() => [...document.querySelectorAll('.CodeMirror')].find((e) => e.offsetParent)?.CodeMirror.getValue() === 'written by the run\n', null, { timeout: 2000 });
    await page.getByTestId('desk-tab-lent/lent.py').click();
    assert.equal(await page.getByText('You have changed').count(), 0);
    // typed in while something else writes it: nothing is written over, and they choose
    await page.getByTestId('desk-tab-lent/notes.txt').click();
    // (typed and written in one go, so that the page's own save cannot come between them)
    await page.evaluate(async () => {
      const cm = [...document.querySelectorAll('.CodeMirror')].find((e) => e.offsetParent).CodeMirror;
      const f = await import('./app/files.js');
      const had = await f.readFile('notes.txt', { folder: 'lent' });
      cm.replaceRange('mine', { line: 0, ch: 0 }, undefined, '+input');
      await f.saveFile('notes.txt', 'theirs\n', { folder: 'lent', base: had.hash });
    });
    await page.getByTestId('desk-take-theirs').waitFor();
    assert.equal(await read(page, 'notes.txt'), 'theirs\n');
    await page.getByTestId('desk-take-theirs').click();
    await page.waitForFunction(() => [...document.querySelectorAll('.CodeMirror')].find((e) => e.offsetParent)?.CodeMirror.getValue() === 'theirs\n');
    await d.end();
  });
  test('a file deleted under its tab is not made again by the app, and a second window never writes over the first', { timeout: 60000 }, async () => {
    const capstone = { ...CAPSTONE, terminal: undefined, prompt_md: 'Write it in `lent.py`.', files: [{ path: 'lent/lent.py', open: true }, { path: 'lent/notes.txt', code: 'old\n' }] };
    const read = (page) => page.evaluate(async () => (await (await import('./app/files.js')).readFile('notes.txt', { folder: 'lent' }))?.text ?? null);
    const d = await open('house', 'dark', SIZES[1], false, { capstone, before: (page) => page.evaluate(async () => (await import('./app/files.js')).saveFile('notes.txt', 'old\n', { folder: 'lent' })) });
    const { page } = d;
    const shown = (p, want) => p.waitForFunction((w) => [...document.querySelectorAll('.CodeMirror')].find((e) => e.offsetParent)?.CodeMirror.getValue() === w, want, { timeout: 6000 });
    const type = async (p, text) => { await p.locator('.CodeMirror:visible').click(); await p.keyboard.press('Meta+ArrowDown'); await p.keyboard.type(text); };
    await page.getByTestId('desk-tab-lent/notes.txt').click();
    await shown(page, 'old\n');
    // a second window on the same project types; the first one takes its text, then both type
    const other = await page.context().newPage();
    await other.goto(`${app.base}/index.html?dev=1#/dev/run`);
    await other.locator('.topbar .brand').waitFor({ state: 'attached' });
    await onTheDesk(other, C, U);
    await likeTheApp({ shell: false })(other);
    await other.evaluate((h) => { location.hash = h; }, `#/c/${C}/u/${U}/project`);
    await other.locator('.d-page[data-ready]').waitFor();
    await other.getByTestId('desk-tab-lent/notes.txt').click();
    await type(other, 'two\n');
    await other.waitForTimeout(900);
    await page.bringToFront();
    await shown(page, 'old\ntwo\n');
    await type(page, 'one\n');
    await page.waitForTimeout(900);
    await other.bringToFront();
    await shown(other, 'old\ntwo\none\n');
    assert.equal(await read(other), 'old\ntwo\none\n');
    await other.close();
    await page.bringToFront();
    // deleted (os.remove, or their terminal): the tab says so, and nothing comes back unasked
    await page.evaluate(() => {
      for (const k of Object.keys(localStorage)) {
        const s = JSON.parse(localStorage.getItem(k) || 'null');
        const file = s?.files && Object.keys(s.files).find((x) => x.endsWith('notes.txt'));
        if (file) { delete s.files[file]; localStorage.setItem(k, JSON.stringify(s)); }
      }
    });
    await page.getByTestId('desk-tab-lent/lent.py').click();
    await page.getByTestId('desk-tab-lent/notes.txt').click();
    await page.getByText('no longer in its folder').waitFor({ timeout: 6000 });
    await page.getByTestId('desk-tab-lent/lent.py').click();
    await page.waitForTimeout(900);
    assert.equal(await read(page), null);
    await d.end();
  });
});
