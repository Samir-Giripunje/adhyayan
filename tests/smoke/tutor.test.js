import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, assertNoErrors, routeDone, THEMES } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { TutorError } from '../../bridge/env.mjs';

const TOKEN = 'smoke-token-0123456789abcdef';
const LESSON = '#/c/system-design/t/sd-dns';
const ANSWER = ['The **root server** never stores `www.stubwhistle.example`. ', 'It only *refers* the resolver to the `.example` servers.\n\n', '```mermaid\nflowchart TD\n  L["Laptop"] --> R["Resolver"]\n  R --> T["TLD server"]\n```\n\n', 'Want to go one level deeper?'];

function fakes() {
  const claude = {
    calls: [], quota: false,
    async detect() { return { connected: true, version: '2.1.325', login: 'Claude Max (claude.ai login)', models: [{ id: 'opus', resolved: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'] }, { id: 'sonnet', resolved: 'claude-sonnet-5-5', label: 'Sonnet 5.5', efforts: ['low', 'medium'] }, { id: 'haiku', resolved: 'claude-haiku-4-5', label: 'Haiku 4.5', efforts: [] }], defaultModel: 'opus' }; },
    async run(a) {
      claude.calls.push(a);
      if (claude.quota) throw new TutorError('quota', 'Claude usage limit reached', { resetsAt: Date.now() + 2 * 3600e3 });
      if (a.schema) {
        const kc = a.schema.properties.check.properties.kcs.items.enum[0];
        return { structured: { kind: 'zoom-in', title: 'Referral, not an answer', md: ['The root hands back a **referral**: who to ask next.'], check: { prompt_md: 'What does a root server return?', options: [{ id: 'a', md: 'The final IP', correct: false, why_md: 'Only the authoritative server has it.' }, { id: 'b', md: 'A referral to the TLD servers', correct: true, why_md: 'Root servers delegate.' }], kcs: [kc], difficulty: 1 } }, model: 'claude-opus-5-5', usage: { input: 900, cache_read: 0, cache_write: 0, output: 300 }, latency_ms: 40 };
      }
      for (const part of ANSWER) { a.onDelta(part); await new Promise((r) => setTimeout(r, 30)); }
      return { text: ANSWER.join(''), session: 'sess-smoke-0001', model: 'claude-opus-5-5', usage: { input: 1200, cache_read: 3000, cache_write: 0, output: 180 }, latency_ms: 150, ttft_ms: 20 };
    },
  };
  const codex = {
    calls: [], connected: false,
    async detect() { return codex.connected ? { connected: true, version: '0.170.0', login: 'ChatGPT login', models: [{ id: 'gpt-6.1-sol', label: 'GPT-6.1-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] }, { id: 'gpt-6-luna', label: 'GPT-6-Luna', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }], defaultModel: 'gpt-6.1-sol' } : { connected: false, reason: 'not logged in', login: 'not logged in', models: [] }; },
    async run(a) { codex.calls.push(a); a.onDelta('Codex here.'); return { text: 'Codex here.', session: 'th-smoke-0001', model: 'gpt-6.1-sol', usage: { input: 10, cache_read: 0, output: 5 }, latency_ms: 10 }; },
  };
  return { claude, codex };
}

const app = useApp();
const servers = [];
after(() => Promise.all(servers.map((b) => new Promise((r) => { b.closeAllConnections(); b.close(r); }))));

async function fakeBridge() {
  const f = fakes();
  const b = createBridge({ providers: f, token: TOKEN, origins: [app.base], healthTtl: 0 });
  servers.push(b);
  const port = await listen(b, 0);
  return { ...f, url: `http://127.0.0.1:${port}` };
}

const withBridge = (url) => (context) => context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url, token: TOKEN } }));

for (const theme of THEMES) {
  test(`S-tutor (${theme}): offline, the chip says so and the doubt window answers with the labelled mock`, async () => {
    const s = await openScreen(app, theme, LESSON);
    try {
      await s.page.getByRole('button', { name: 'Ask a question' }).click();
      const panel = s.page.locator('aside.tutor');
      await panel.getByTestId('tutor-chip').filter({ hasText: 'Tutor: Claude · not running' }).waitFor();
      await panel.getByTestId('tutor-note').waitFor();
      await panel.locator('.suggest .chip').first().click();
      assert.match(await panel.locator('.mock-tag').first().innerText(), /^Offline example answer/);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test(`S-tutor (${theme}): a live doubt streams with its context, follows up on the same session, patches a valid bridge; Settings picks provider and model; quota never switches by itself`, async () => {
    const fb = await fakeBridge();
    const s = await openScreen(app, theme, LESSON, { setup: withBridge(fb.url) });
    const page = s.page;
    try {
      await page.locator('[data-beat="b-lesson"]').first().waitFor();
      await page.getByRole('button', { name: 'Ask a question' }).click();
      const panel = page.locator('aside.tutor');
      await panel.getByTestId('tutor-chip').filter({ hasText: 'Tutor: Claude · Opus 5.5 · live' }).waitFor();
      assert.equal(await panel.getByTestId('tutor-note').count(), 0);
      await panel.locator('.composer textarea').fill('Why does the root server not know the IP?');
      await panel.locator('.composer textarea').press('Enter');
      await panel.getByTestId('live-tag').first().waitFor();
      assert.match(await panel.getByTestId('live-tag').first().innerText(), /Claude · claude-opus-5-5 · 0\.\d s · 4\.4k tokens/);
      assert.equal(await panel.locator('svg[aria-label="Diagram from the tutor"]').count(), 1, 'the Mermaid flowchart renders as an SVG');
      assert.match(await panel.locator('.msg.ai .md strong').first().innerText(), /root server/);
      const ask = fb.claude.calls[0];
      assert.match(ask.prompt, /Course: System Design for Interviews/);
      assert.match(ask.prompt, /Topic: DNS: how a name becomes an address/);
      assert.match(ask.prompt, /Why does the root server not know the IP\?/);
      assert.equal(ask.resume, null);
      assert.equal(ask.effort, 'high', 'with nothing saved the tutor runs at high, never a "default" effort');

      await panel.getByRole('button', { name: 'Follow up' }).click();
      await panel.getByTestId('followup-input').fill('So who does know it?');
      await panel.getByTestId('followup-input').press('Enter');
      await panel.getByTestId('live-tag').nth(1).waitFor();
      assert.equal(fb.claude.calls[1].resume, 'sess-smoke-0001', 'the follow-up resumes the same session');
      assert.equal(fb.claude.calls[1].effort, 'high');
      assert.match(fb.claude.calls[1].prompt, /So who does know it\?$/);

      await panel.getByRole('button', { name: 'Add this explanation to my lesson' }).click();
      const bridge = page.locator('.lesson-col [data-bridge]');
      await bridge.waitFor();
      assert.match(await bridge.getAttribute('data-bridge'), /^br-1-referral-not-an-answer$/);
      assert.match(await bridge.innerText(), /written by Claude claude-opus-5-5/);
      assert.equal(fb.claude.calls[2].schema.type, 'object');
      assert.equal(fb.claude.calls[2].effort, 'high', 'the patch runs at the same effort');

      await page.keyboard.press('Escape');
      await page.goto(`${app.base}/index.html#/you/settings`);
      await routeDone(page);
      const ts = page.getByTestId('tutor-settings');
      await ts.getByTestId('tutor-chip').filter({ hasText: 'live' }).waitFor();
      assert.equal(await ts.getByTestId('tutor-provider-claude').getAttribute('aria-checked'), 'true');
      assert.equal(await ts.getByTestId('tutor-provider-codex').isDisabled(), true, 'an unconnected provider is greyed out');
      assert.match(await ts.getByTestId('tutor-provider-codex').innerText(), /Codex not connected — run codex login/);
      assert.deepEqual(await ts.getByTestId('tutor-model').locator('option').allInnerTexts(), ['Default · Opus 5.5', 'Opus 5.5', 'Sonnet 5.5', 'Haiku 4.5']);
      const effort = ts.getByTestId('tutor-effort');
      assert.deepEqual(await effort.locator('button').allInnerTexts(), ['Low', 'High'], 'only the levels this model supports, and no "default"');
      assert.deepEqual(await effort.locator('[aria-checked="true"]').allInnerTexts(), ['High']);
      await ts.getByTestId('tutor-model').selectOption('haiku');
      await ts.getByTestId('tutor-chip').filter({ hasText: 'Tutor: Claude · Haiku 4.5 · live' }).waitFor();
      assert.equal(await ts.getByTestId('tutor-effort').count(), 0, 'a model without effort levels shows none');
      await ts.getByTestId('tutor-model').selectOption('sonnet');
      await ts.getByTestId('tutor-chip').filter({ hasText: 'Tutor: Claude · Sonnet 5.5 · live' }).waitFor();
      await effort.locator('button').first().waitFor(); // the effort picker is back (it went away for Haiku)
      assert.deepEqual(await effort.locator('button').allInnerTexts(), ['Low', 'Medium'], 'levels the model lacks are hidden');
      assert.deepEqual(await effort.locator('[aria-checked="true"]').allInnerTexts(), ['Medium'], 'high is not offered here, so the nearest level below is used');
      await effort.getByRole('radio', { name: 'Low' }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('adhy.progress.v1') || '{}').settings?.tutor_efforts?.claude === 'low');
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).settings);
      assert.deepEqual([saved.tutor, saved.tutor_models, saved.tutor_efforts], ['claude-code', { claude: 'sonnet' }, { claude: 'low', codex: 'high' }]);
      await page.goto(`${app.base}/index.html${LESSON}`);
      await routeDone(page);
      await page.getByTestId('lesson').waitFor();

      fb.claude.quota = true;
      fb.codex.connected = true;
      await page.getByRole('button', { name: 'Ask a question' }).click();
      await panel.locator('.composer textarea').fill('What is a TTL?');
      await panel.locator('.composer textarea').press('Enter');
      await panel.getByTestId('tutor-switch').waitFor();
      assert.equal(fb.claude.calls.at(-1).model, 'sonnet');
      assert.equal(fb.claude.calls.at(-1).effort, 'low');
      assert.match(await panel.locator('.mock-tag').last().innerText(), /Offline example answer · the live tutor failed \(usage limit reached, resets/i);
      assert.match(await panel.getByTestId('tutor-chip').innerText(), /Tutor: Claude · Sonnet 5\.5 · limit reached, resets/);
      assert.equal(fb.codex.calls.length, 0, 'Codex is not used until the learner switches');
      await panel.getByTestId('tutor-switch').click();
      await panel.getByTestId('tutor-chip').filter({ hasText: 'Tutor: Codex · GPT-6.1-Sol · live' }).waitFor();
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });

  test(`S-tutor (${theme}): settings saved with the old "default" effort open as High, and Codex lists its own levels`, async () => {
    const fb = await fakeBridge();
    fb.codex.connected = true;
    const old = (context) => context.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('adhy.progress.v1', JSON.stringify({ format: 'adhy.progress/1', device: 'dev-old', seq: 0, created: 1, events: [], cards: {}, notes: {}, drafts: {}, settings: { theme: 'system', tutor: 'codex', tutor_models: {}, tutor_efforts: { claude: null, codex: 'default' } } }));
    });
    const s = await openScreen(app, theme, '#/you/settings', { setup: async (context) => { await withBridge(fb.url)(context); await old(context); } });
    try {
      const ts = s.page.getByTestId('tutor-settings');
      await ts.getByTestId('tutor-chip').filter({ hasText: 'Tutor: Codex · GPT-6.1-Sol · live' }).waitFor();
      const effort = ts.getByTestId('tutor-effort');
      assert.deepEqual(await effort.locator('button').allInnerTexts(), ['Low', 'Medium', 'High', 'Extra high', 'Max', 'Ultra']);
      assert.deepEqual(await effort.locator('[aria-checked="true"]').allInnerTexts(), ['High']);
      await ts.getByTestId('tutor-provider-claude').click();
      await ts.getByTestId('tutor-chip').filter({ hasText: 'Tutor: Claude · Opus 5.5 · live' }).waitFor();
      assert.deepEqual(await ts.getByTestId('tutor-effort').locator('[aria-checked="true"]').allInnerTexts(), ['High']);
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}

