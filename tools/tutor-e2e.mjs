import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { start } from '../bridge/start.mjs';
import { defaultProviders } from '../bridge/server.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const only = arg('--providers', 'claude,codex').split(',');
const out = arg('--write', null);
const LESSON = '#/c/system-design/t/sd-dns';
const QUESTION = 'Why does the resolver start at a root server if the root does not know the IP? Wouldn’t it be faster to ask the .com server directly?';
const FOLLOWUP = 'Then how does the resolver know where the root servers are in the first place?';

const record = [];
const real = await defaultProviders();
const providers = Object.fromEntries(Object.entries(real).map(([id, p]) => [id, {
  ...p,
  async run(a) {
    const kind = a.schema ? 'patch' : a.resume ? 'followup' : 'doubt';
    const t0 = Date.now();
    try {
      const r = await p.run(a);
      record.push({ provider: id, kind, ok: true, model: r.model, latency_ms: r.latency_ms, ttft_ms: r.ttft_ms ?? null, usage: r.usage, session: r.session, text: r.text, structured: r.structured });
      return r;
    } catch (e) {
      record.push({ provider: id, kind, ok: false, error: `${e.code}: ${e.message}`, latency_ms: Date.now() - t0 });
      throw e;
    }
  },
}]));

const s = await start({ appPort: +arg('--port', 8751), bridgePort: +arg('--bridge-port', 8775), providers, log: (l) => console.log(l) });
console.log(`app ${s.url} · bridge ${s.bridgeUrl}`);
const health = await s.bridge.health(true);
const browser = await chromium.launch();
const result = { when: new Date().toISOString(), lesson: LESSON, question: QUESTION, followup: FOLLOWUP, health: Object.fromEntries(Object.entries(health.providers).map(([k, v]) => [k, { connected: v.connected, version: v.version, login: v.login, defaultModel: v.defaultModel, defaultEffort: v.defaultEffort }])), runs: {} };
try {
  for (const id of only) {
    if (!health.providers[id]?.connected) { result.runs[id] = { skipped: `not connected: ${health.providers[id]?.reason}` }; continue; }
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    await context.route('**/desk/queue.json', async (route) => { const r = await route.fetch(); const q = await r.json(); await route.fulfill({ response: r, json: { ...q, worker: { ...(q.worker || {}), state: 'off', bridge: null, heartbeat: 0 } } }); });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${s.url}index.html${LESSON}`);
    await page.locator('[data-beat="b-resolution"]').waitFor({ timeout: 30000 });
    if (id === 'codex') {
      await page.getByRole('button', { name: 'settings' }).click();
      await page.getByTestId('tutor-provider-codex').click();
      await page.getByTestId('tutor-settings').getByTestId('tutor-chip').filter({ hasText: 'Tutor: Codex' }).waitFor();
      await page.keyboard.press('Escape');
      if (await page.getByRole('dialog', { name: 'Settings' }).count()) await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'close' }).click();
    }
    await page.locator('[data-beat="b-resolution"] [data-block-index="2"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Raise a doubt' }).click();
    const panel = page.locator('aside.tutor');
    const chip = await panel.getByTestId('tutor-chip').filter({ hasText: 'live' }).innerText({ timeout: 30000 });
    await panel.locator('.composer textarea').fill(QUESTION);
    const t0 = Date.now();
    await panel.locator('.composer textarea').press('Enter');
    let firstPaint = null;
    try { await panel.locator('[data-testid="streaming"] .caret').waitFor({ timeout: 180000 }); firstPaint = Date.now() - t0; } catch { /* no visible stream */ }
    await panel.getByTestId('live-tag').first().waitFor({ timeout: 240000 });
    const answerUi = Date.now() - t0;
    await panel.getByRole('button', { name: 'Follow up' }).click();
    await panel.getByTestId('followup-input').fill(FOLLOWUP);
    await panel.getByTestId('followup-input').press('Enter');
    await panel.getByTestId('live-tag').nth(1).waitFor({ timeout: 240000 });
    await panel.getByRole('button', { name: 'Patch the lesson here' }).click();
    const outcome = await Promise.race([
      page.locator('.lesson-main [data-bridge]').first().waitFor({ timeout: 300000 }).then(() => 'inserted'),
      panel.locator('.pi-line.bad').first().waitFor({ timeout: 300000 }).then(() => 'rejected'),
    ]);
    const bridge = outcome === 'inserted' ? await page.locator('.lesson-main [data-bridge]').first().innerText() : await panel.locator('.pi-log').innerText();
    const shot = `${arg('--shots', '')}`;
    if (shot) await page.screenshot({ path: `${shot}/tutor-${id}.png`, fullPage: false });
    result.runs[id] = { chip, ui_first_text_ms: firstPaint, ui_answer_ms: answerUi, patch: outcome, bridge_text: bridge.slice(0, 1200), page_errors: errors };
    await context.close();
  }
} finally {
  await browser.close();
  await s.stop();
}
result.calls = record.map((r) => ({ ...r, text: r.text ? r.text : undefined }));
const json = JSON.stringify(result, null, 1);
if (out) writeFileSync(out, json);
console.log(json);
process.exit(0);
