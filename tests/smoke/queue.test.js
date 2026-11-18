import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { useApp, openScreen, assertNoErrors, readJson, THEMES, ROOT } from './harness.js';
import { makeRoot, fakeEnv, COURSE } from '../core/desk-fixture.js';

const app = useApp();
const QUEUE = readJson('desk/queue.json');
let bridge = null;

before(async () => {
  const root = makeRoot({ stubTopics: [], stubUnit: false });
  mkdirSync(join(root, 'desk'), { recursive: true });
  writeFileSync(join(root, 'desk', 'signal.json'), JSON.stringify({ [COURSE]: { adopted: true, level: 'some' } }));
  const child = spawn('node', ['--input-type=module', '-e', `const { bridge } = await import(${JSON.stringify(join(ROOT, 'tools', 'worker.mjs'))}); const s = await bridge({ port: 0, course: ${JSON.stringify(COURSE)} }); console.log('PORT ' + s.address().port);`], { env: fakeEnv(root), stdio: ['ignore', 'pipe', 'pipe'] });
  const port = await new Promise((res, rej) => { child.stdout.on('data', (d) => { const m = /PORT (\d+)/.exec(String(d)); if (m) res(+m[1]); }); child.on('exit', () => rej(new Error('bridge exited'))); });
  bridge = { child, root, url: `http://127.0.0.1:${port}` };
});
after(() => bridge?.child.kill());

const liveQueue = () => ({ ...QUEUE, worker: { ...QUEUE.worker, state: 'on', want: 'on', cli: 'claude', heartbeat: Date.now(), running: 2, bridge: bridge.url, status: undefined } });

for (const theme of THEMES) {
  describe(`generation queue · ${theme}`, () => {
    test('the header chip and #/queue show the committed queue: states, jobs per role, tokens, gaps', async () => {
      const s = await openScreen(app, theme, '#/queue');
      try {
        await s.page.getByTestId('queue-page').waitFor();
        assert.ok(await s.page.getByTestId('queue-chip').isVisible());
        const sum = await s.page.getByTestId('queue-summary').innerText();
        assert.match(sum, new RegExp(`${QUEUE.summary.accepted}\\s+ready`));
        assert.match(sum, /tokens in \/ out/);
        assert.ok(await s.page.locator('.queue-table tr').count() > 10);
        assert.match(await s.page.getByTestId('worker-status').innerText(), /Background stocking|No agent/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('a running worker: the chip says on · n running; one tap off reaches the worker over the bridge', async () => {
      const s = await openScreen(app, theme, '#/');
      try {
        await s.page.route('**/desk/queue.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(liveQueue()) }));
        await s.page.reload();
        await s.page.getByTestId('queue-chip').waitFor();
        assert.match(await s.page.getByTestId('queue-chip').innerText(), /Stocking · on · 2 running/);
        await s.page.goto(`${app.base}/index.html#/queue`);
        await s.page.getByTestId('worker-toggle').locator('.switch').click();
        await s.page.getByTestId('worker-toggle-msg').waitFor();
        assert.match(await s.page.getByTestId('worker-toggle-msg').innerText(), /Sent to the running worker: background stocking off/);
        assert.equal(JSON.parse(readFileSync(join(bridge.root, 'desk', 'worker.json'), 'utf8')).want, 'off');
        await s.page.waitForFunction(() => (JSON.parse(localStorage.getItem('adhy.progress.v1') || '{"events":[]}').events || []).some((e) => e.type === 'worker.state' && e.state === 'off'));
        await s.page.getByTestId('worker-toggle').locator('.switch').click();
        await s.page.waitForFunction(() => /background stocking on/.test(document.querySelector('[data-testid="worker-toggle-msg"]')?.textContent || ''));
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('no worker running: Settings shows the toggle and the command; the state is labelled honestly', async () => {
      const s = await openScreen(app, theme, '#/');
      try {
        await s.page.getByRole('button', { name: 'settings' }).click();
        await s.page.getByTestId('settings-worker').waitFor();
        assert.match(await s.page.getByTestId('settings-worker').innerText(), /Background stocking/);
        await s.page.getByTestId('settings-worker').locator('.switch').click();
        assert.match(await s.page.getByTestId('worker-toggle-msg').innerText(), /No worker is running\. The next one starts (on|off): node tools\/adhy\.mjs worker \1/);
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
