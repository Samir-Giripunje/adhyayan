// The Library (#/library) end to end in a browser, over a real bridge with a temp content folder (bridge/packs.mjs):
// the screen with no Library source; importing a course file (preview first, then Install); an update's preview (what
// changes) and the update; removing a course and adding it back with the learner's progress showing again; a Library
// source on a local server (cards, Download and install, a checksum that does not match); and "Export this course" in
// Course tools downloading a course file that reads back. No provider is called; the repo's courses are only read.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { ROOT, isolateDesk, assertNoErrors, assertNoJargon, assertLayout, routeDone, WAIT_MS, THEMES } from './harness.js';
import { walkedProgress, EMB } from './state.js';
import { staticServer } from '../../bridge/start.mjs';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createPacks } from '../../bridge/packs.mjs';
import { collectCourse, packBytes, readPack, sha256 } from '../../bridge/pack.mjs';
import { applyImport, ensureRoot, removeCourse } from '../../bridge/install.mjs';
import { validator } from '../../tools/node.mjs';

const TOKEN = 'smoke-library-token-0123456789';
const PD = 'python-decorators';
const v = validator();
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const wj = (p, x) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, `${JSON.stringify(x, null, 2)}\n`); };

// A copy of one repo course in its own folder, to make course files from (and a version 2 with one lesson renamed).
function source(id) {
  const root = mkdtempSync(join(tmpdir(), 'adhy-smoke-src-'));
  ensureRoot(root, ROOT);
  const ix = rj(join(ROOT, 'courses', 'index.json'));
  cpSync(join(ROOT, 'courses', id), join(root, 'courses', id), { recursive: true });
  for (const t of Object.keys(rj(join(ROOT, 'courses', id, 'course.json')).placements)) cpSync(join(ROOT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  const pick = (k) => (Array.isArray(ix[k]) ? (ix[k].includes(id) ? [id] : []) : ix[k]?.[id] ? { [id]: ix[k][id] } : {});
  wj(join(root, 'courses', 'index.json'), { courses: [id], sections: pick('sections'), practice: pick('practice'), forecast: pick('forecast'), migrated: pick('migrated'), findings: pick('findings'), probe_pools: pick('probe_pools') });
  return root;
}
function files() {
  const pd = source(PD);
  const v1 = packBytes(collectCourse(pd, PD));
  const topic = Object.keys(rj(join(pd, 'courses', PD, 'course.json')).placements)[3];
  const tp = join(pd, 'atlas', 'topics', topic, 'topic.json');
  wj(tp, { ...rj(tp), title: `${rj(tp).title}, revised` });
  const cp = join(pd, 'courses', PD, 'course.json');
  wj(cp, { ...rj(cp), version: 2, committed_route: { ...rj(cp).committed_route, version: 2 } });
  const v2 = packBytes(collectCourse(pd, PD));
  const emb = packBytes(collectCourse(source(EMB), EMB));
  return { v1, v2, emb, revised: topic };
}

async function setup() {
  const content = mkdtempSync(join(tmpdir(), 'adhy-smoke-content-'));
  ensureRoot(content, ROOT);
  const f = files();
  applyImport(content, readPack(f.emb, { validate: v }), { code: ROOT });
  const packs = createPacks({ root: content, code: ROOT, allowLocalHttp: true });
  let bridgeUrl = null;
  const app = staticServer({ root: ROOT, content, bridgeInfo: () => null });
  const base = `http://127.0.0.1:${await listen(app, 0)}`;
  const providers = { claude: { detect: async () => ({ connected: false, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const bridge = createBridge({ providers, token: TOKEN, origins: [base], healthTtl: 0, packs, builds: { status: () => ({ state: 'idle' }) } });
  bridgeUrl = `http://127.0.0.1:${await listen(bridge, 0)}`;
  // The Library source: a course list on a local server (http is allowed for loopback in tests only).
  const served = {};
  const remote = createServer((req, res) => { const r = served[req.url]; if (!r) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': r.type || 'application/octet-stream' }); res.end(r.body); });
  const remoteUrl = `http://127.0.0.1:${await listen(remote, 0)}`;
  const browser = await chromium.launch();
  const close = async () => {
    await browser.close();
    for (const s of [app, bridge, remote]) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
  };
  return { content, f, base, bridgeUrl, browser, served, remoteUrl, close };
}

async function open(env, theme, hash, { seed } = {}) {
  const context = await env.browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await isolateDesk(context);
  await context.route('**/tutor-bridge.json', (route) => route.fulfill({ json: { url: env.bridgeUrl, token: TOKEN } }));
  // A fresh content folder has no generation queue yet: the app reads that as "nothing queued".
  await context.route('**/desk/queue.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));
  if (seed) await context.addInitScript((p) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('adhy.progress.v1', p); sessionStorage.setItem('seeded', '1'); } }, seed);
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() === 404) errors.push(`404 ${new URL(r.url()).pathname}`); });
  // A refused course file answers 4xx by design (the page shows why); the browser logs that response as an error.
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (409|422)/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${env.base}/index.html${hash}`);
  await page.locator('.topbar .brand').waitFor();
  return { page, errors, close: () => context.close() };
}

const upload = (page, name, buffer) => page.getByTestId('import-input').setInputFiles({ name, mimeType: 'application/x-adhyayan-course', buffer });
const row = (page, id) => page.locator(`[data-testid="installed-course"][data-course="${id}"]`);

for (const theme of THEMES) {
  describe(`Library (${theme})`, () => {
    let env;
    before(async () => { env = await setup(); });
    after(async () => { await env?.close(); });

    test('no source yet: a plain explanation; import a file (preview, Install); update preview and Update; remove and add back with progress showing again', async () => {
      const { progress } = walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });
      const s = await open(env, theme, '#/you/courses', { seed: JSON.stringify(progress) });
      const { page } = s;
      try {
        const mine = page.locator(`.course-row[data-course="${EMB}"]`);
        await mine.waitFor();
        const before = await mine.locator('.progress-line').innerText();
        assert.match(before, /[1-9]\d* of \d+ topics/, 'progress on the course');

        // Reachable from the You menu.
        await page.getByTestId('you-btn').click();
        await page.getByTestId('you-menu-library').click();
        await routeDone(page);
        await page.getByTestId('library').waitFor();
        await row(page, EMB).waitFor();
        await page.getByTestId('library-no-source').waitFor();
        assert.match(await page.getByTestId('library-no-source').innerText(), /course files.*Settings → Library source/s);
        assert.match(await row(page, EMB).getByTestId('installed-meta').innerText(), /Version 1 · .* · 17 of 17 lessons written · updated .* · from a file/);
        await assertNoJargon(page, 'Library');
        await assertLayout(page, 'Library');

        // Import a file: the preview first, nothing installed until Install.
        await upload(page, `${PD}-v1.adhy`, env.f.v1);
        const preview = page.getByTestId('import-preview');
        await preview.waitFor();
        assert.equal(await preview.getAttribute('data-action'), 'install');
        assert.match(await preview.innerText(), /New course.*Python Decorators.*Version 1 · 25 lessons, 4 written/is);
        assert.equal(await row(page, PD).count(), 0, 'not installed before confirming');
        await assertNoJargon(page, 'import preview');
        await page.getByTestId('confirm-import').click();
        await page.getByTestId('library-note').filter({ hasText: 'is installed' }).waitFor();
        await row(page, PD).waitFor();

        // The update: what changes, then Update.
        await upload(page, `${PD}-v2.adhy`, env.f.v2);
        await preview.waitFor();
        assert.equal(await preview.getAttribute('data-action'), 'update');
        assert.equal(await page.getByTestId('diff-counts').innerText(), '0 added, 1 changed, 0 removed');
        await page.getByTestId('diff-changed').locator('summary').click();
        assert.match(await page.getByTestId('diff-changed').innerText(), /revised/);
        assert.match(await page.getByTestId('update-preview').innerText(), /Your progress, notes and doubts are kept/);
        await assertNoJargon(page, 'update preview');
        await page.getByTestId('confirm-import').click();
        await page.getByTestId('library-note').filter({ hasText: 'is updated to version 2' }).waitFor();
        await row(page, PD).getByTestId('installed-meta').filter({ hasText: 'Version 2' }).waitFor();
        assert.equal(rj(join(env.content, 'courses', PD, 'course.json')).version, 2);
        // The same file again, dropped onto the window from Home: its preview opens in the Library; nothing to do.
        await page.goto(`${env.base}/index.html#/`);
        await page.getByTestId('home-library').waitFor();
        await page.evaluate(async (b64) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const dt = new DataTransfer();
          dt.items.add(new File([bytes], 'python-decorators-v2.adhy', { type: 'application/x-adhyayan-course' }));
          document.body.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
          document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, env.f.v2.toString('base64'));
        await page.waitForURL(/#\/library\/open\/imp-[a-f0-9]{16}$/);
        await page.getByTestId('same-version').waitFor();
        await page.getByTestId('cancel-import').click();
        await page.waitForURL(/#\/library$/);

        // Remove (asks first), then add it back: the progress comes back with it.
        await row(page, EMB).getByTestId('remove-course').click();
        await page.getByTestId('confirm-remove').click();
        await row(page, EMB).waitFor({ state: 'detached' });
        await page.goto(`${env.base}/index.html#/you/courses`);
        await page.getByTestId('you-courses').waitFor();
        assert.equal(await page.locator(`.course-row[data-course="${EMB}"]`).count(), 0, 'gone from My courses');
        await page.goto(`${env.base}/index.html#/library`);
        await page.getByTestId('library').waitFor();
        await upload(page, `${EMB}.adhy`, env.f.emb);
        await preview.waitFor();
        assert.equal(await preview.getAttribute('data-action'), 'install');
        await page.getByTestId('confirm-import').click();
        await row(page, EMB).waitFor();
        await page.goto(`${env.base}/index.html#/you/courses`);
        await page.locator(`.course-row[data-course="${EMB}"]`).waitFor();
        assert.equal(await page.locator(`.course-row[data-course="${EMB}"] .progress-line`).innerText(), before, 'the same progress as before the remove');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });

    test('a Library source: cards, Download and install (preview first), a checksum that does not match is refused; Export this course downloads a course file', async () => {
      const bad = Buffer.from(env.f.v1);
      env.served['/courses/index.json'] = { type: 'application/json', body: JSON.stringify({ format: 'adhy.pack-index/1', packs: [
        { id: 'aws-certified-cloud-practitioner-clf2', title: 'AWS Certified Cloud Practitioner (CLF-C02)', version: 2, size: 100, url: 'aws.adhy', sha256: 'd'.repeat(64), summary: 'Cloud basics for the exam.', lessons: { written: 3, total: 170 }, tags: ['cloud'] },
        { id: PD, title: 'Python Decorators: From @ Syntax to Descriptors', version: 1, size: env.f.v1.length, url: `${env.remoteUrl}/files/pd.adhy`, sha256: sha256(env.f.v1), summary: 'Write and stack decorators.', lessons: { written: 4, total: 25 }, tags: ['python'] },
      ] }) };
      env.served['/courses/aws.adhy'] = { body: bad };
      env.served['/files/pd.adhy'] = { body: env.f.v1 };
      if (existsSync(join(env.content, 'courses', PD))) removeCourse(env.content, PD); // installed by the test before
      const { progress } = walkedProgress({ until: (E) => E.topics['emb-features']?.practicedDay != null });
      const s = await open(env, theme, '#/you/settings', { seed: JSON.stringify(progress) });
      const { page } = s;
      try {
        await page.getByTestId('library-source').waitFor();
        await page.getByTestId('library-source-input').fill(`${env.remoteUrl}/courses/index.json`);
        await page.getByTestId('library-source-save').click();
        await page.getByTestId('library-source-msg').filter({ hasText: 'Saved' }).waitFor();
        await assertNoJargon(page, 'Settings with the Library source');
        await page.goto(`${env.base}/index.html#/library`);
        await page.getByTestId('library').waitFor();
        const cards = page.getByTestId('remote-card');
        await cards.first().waitFor();
        assert.equal(await cards.count(), 2);
        const pdCard = page.locator(`[data-testid="remote-card"][data-course="${PD}"]`);
        assert.match(await pdCard.getByTestId('remote-meta').innerText(), /Version 1 · 25 lessons, 4 written/);
        await assertNoJargon(page, 'Library with a source');
        await assertLayout(page, 'Library with a source');
        // A checksum that does not match: refused before it is opened.
        await page.locator('[data-testid="remote-card"][data-course="aws-certified-cloud-practitioner-clf2"]').getByTestId('remote-get').click();
        await page.getByTestId('library-note').filter({ hasText: 'does not match the checksum' }).waitFor();
        assert.equal(await page.getByTestId('import-preview').count(), 0);
        // The real one: preview, then Install.
        assert.equal(await pdCard.getAttribute('data-status'), 'new');
        await pdCard.getByTestId('remote-get').click();
        await page.getByTestId('import-preview').waitFor();
        assert.equal(await row(page, PD).count(), 0, 'downloaded, not installed yet');
        await page.getByTestId('confirm-import').click();
        await row(page, PD).waitFor();
        await pdCard.and(page.locator('[data-status="installed"]')).waitFor();
        // Check for update: the source has nothing newer than what is installed.
        await row(page, EMB).getByTestId('check-course').click();
        await row(page, EMB).getByTestId('check-current').waitFor();

        // Course tools → Export this course: a course file that reads back.
        await page.goto(`${env.base}/index.html#/c/${EMB}`);
        await page.getByTestId('course-tools').waitFor();
        await page.getByTestId('course-tools').click();
        const download = page.waitForEvent('download');
        await page.getByTestId('tools-export').click();
        const d = await download;
        assert.equal(d.suggestedFilename(), `${EMB}-v1.adhy`);
        const saved = join(mkdtempSync(join(tmpdir(), 'adhy-smoke-dl-')), d.suggestedFilename());
        await d.saveAs(saved);
        const pack = readPack(readFileSync(saved), { validate: v });
        assert.equal(pack.manifest.course, EMB);
        await page.getByTestId('export-done').waitFor();
        await assertNoJargon(page, 'export done');
        assertNoErrors(s.errors);
      } finally { await s.close(); }
    });
  });
}
