import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, symlinkSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { useApp, openScreen, assertNoErrors, assertNoJargon, primaryButtons, assertLayout, animationsDone, ROOT, THEMES } from './harness.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { createChanges } from '../../bridge/change.mjs';
import { fakeEnv } from '../core/desk-fixture.js';
import { CONTENT } from '../content.mjs';
import { tmp } from '../tmp.js';

const SD = 'system-design';
const TOKEN = 'smoke-change-token-0123456789';
// Screenshots go to ADHY_SHOTS, or a folder in the run's temp folder (tests/tmp.js), removed when the run ends.
const SHOTS = process.env.ADHY_SHOTS || tmp('adhy-smoke-shots-');
const app = useApp();
const open = [];
after(() => Promise.all(open.map(async ({ server, changes }) => { await changes.close(); await new Promise((r) => { server.closeAllConnections(); server.close(r); }); })));
const rj = (p) => JSON.parse(readFileSync(p, 'utf8'));
const op = (o) => ({ topic: null, after: null, title: null, date: null, size: null, kind: null, format: null, kcs: [], introduces: [], uses: [], ideas: [], activity: null, anchor: null, scope: [], instruction: null, why: 'You asked for it.', ...o });

function sdRoot() {
  const root = tmp('adhy-smoke-change-');
  symlinkSync(join(ROOT, 'framework'), join(root, 'framework'));
  cpSync(join(CONTENT, 'courses', SD), join(root, 'courses', SD), { recursive: true });
  writeFileSync(join(root, 'courses', 'index.json'), JSON.stringify({ courses: [SD] }));
  for (const t of Object.keys(rj(join(CONTENT, 'courses', SD, 'course.json')).placements)) cpSync(join(CONTENT, 'atlas', 'topics', t), join(root, 'atlas', 'topics', t), { recursive: true });
  return root;
}

async function fakeChanges() {
  const root = sdRoot();
  const course = rj(join(root, 'courses', SD, 'course.json'));
  const route = course.committed_route.topics;
  const skip = route[2];
  const anchor = route.find((id, i) => i > 3 && Object.values(course.placements).filter((p) => p.unit === course.placements[id].unit).length < 8);
  const file = join(root, 'plan.json');
  writeFileSync(file, JSON.stringify({ extract: { bySource: { 'my-notes.txt': { title: 'My notes', publisher: null, year: null, kind: 'set', questions: [] } } }, plan: { reply: 'I’ll skip that lesson, add one on cache stampedes, and set your interview date.', cannot: [], ops: [
    op({ op: 'skip', topic: skip, why: 'You already know it.' }),
    op({ op: 'add', after: anchor, title: 'Cache stampedes and how to stop them', size: 'standard', kcs: ['A cache stampede is many requests missing the cache at once.', 'Request coalescing lets one request refill a key while others wait.'], introduces: ['cache stampede'], uses: [], ideas: ['1', '2', '3', '4', '5', '6'] }),
    op({ op: 'deadline', date: '2026-12-20', why: 'Your interview is on 20 Dec.' }),
  ] } }));
  const changes = createChanges({ root, cli: [process.execPath, join(ROOT, 'tools', 'adhy.mjs')], env: fakeEnv(root, { ADHY_TODAY: '2026-11-18', FAKE_ARCHITECT: file, FAKE_SLOW_MS: '500' }) }); // each fake model call takes 0.5 s: “Reading your request” and “Being built” stay up long enough to read
  const calls = [];
  const spy = { ...changes, start: (b) => { calls.push({ ...b, files: b.files.map((f) => f.name) }); return changes.start(b); } };
  const providers = { claude: { detect: async () => ({ connected: true, models: [] }) }, codex: { detect: async () => ({ connected: false, models: [] }) } };
  const builds = { status: () => null, start: () => ({ error: 409, body: {} }), cancel: () => null, close: async () => {} };
  const server = createBridge({ providers, token: TOKEN, origins: [app.base], healthTtl: 0, changes: spy, builds });
  open.push({ server, changes });
  const url = `http://127.0.0.1:${await listen(server, 0)}`;
  const serveFrom = async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\//, '');
    const f = join(root, path);
    if (existsSync(f)) return route.fulfill({ path: f, contentType: 'application/json', headers: { 'cache-control': 'no-store' } });
    return route.continue();
  };
  const setup = async (context) => {
    await context.route('**/tutor-bridge.json', (r) => r.fulfill({ json: { url, token: TOKEN } }));
    await context.route(`**/courses/${SD}/**`, serveFrom);
    await context.route(/\/atlas\/topics\/sd-[^/]+\//, serveFrom); // this course's topics (sd-…, new ones too); other courses' files go straight to the server
  };
  return { root, calls, setup, skip, anchor };
}

async function startCourse(page) {
  await page.getByTestId('start-course').click();
  await page.getByTestId('path').waitFor();
}

for (const theme of THEMES) {
  test(`S-change (${theme}): Change this course → a plain-words preview → Apply keeps progress, shows Being built, then the path updates`, async () => {
    const f = await fakeChanges();
    const s = await openScreen(app, theme, `#/preview/${SD}`, { setup: f.setup, viewport: { width: 1440, height: 1000 } });
    const { page } = s;
    try {
      await startCourse(page);
      const box = page.getByTestId('change-box');
      await box.scrollIntoViewIfNeeded();
      assert.equal(await box.locator('h2').textContent(), 'Change this course');
      assert.equal(await page.getByTestId('change-input').getAttribute('placeholder'), 'e.g. skip IAM basics, or my exam is on 20 Dec');
      assert.ok(await page.getByTestId('change-attach').isVisible(), 'an attach button sits next to the box');
      assert.deepEqual(await primaryButtons(page), ['Continue'], 'the change control is quiet: Continue stays the one primary action');
      await assertNoJargon(page, 'path with the change box');
      await page.getByTestId('change-input').fill('Skip the IP lesson, go deeper on caching, my interview is on 20 Dec');
      await page.getByTestId('change-files').setInputFiles({ name: 'my-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes I took') });
      assert.match(await box.locator('.change-files').innerText(), /my-notes\.txt/);
      await page.getByTestId('change-send').click();
      await page.getByTestId('change-thinking').waitFor();
      assert.match(await page.getByTestId('change-thinking').innerText(), /Reading your request/);
      assert.equal(f.calls[0].course, SD);
      assert.equal(f.calls[0].provider, 'claude');
      assert.equal(f.calls[0].effort, 'high', 'the Settings effort is sent');
      assert.deepEqual(f.calls[0].files, ['my-notes.txt']);
      const preview = page.getByTestId('change-preview');
      await preview.waitFor({ timeout: 30000 });
      const text = await preview.innerText();
      assert.match(text, /Skips 1 lesson/);
      assert.match(text, /Adds 1 lesson after/);
      assert.match(text, /Cache stampedes and how to stop them/);
      assert.match(text, /20 Dec 2026/);
      assert.match(await page.getByTestId('change-kept').innerText(), /Your progress is kept\./);
      assert.match(await page.getByTestId('change-cannot').innerText(), /“my-notes\.txt”: no new questions/, 'an attachment with nothing to add is reported');
      assert.ok(await page.getByTestId('change-apply').isVisible() && await page.getByTestId('change-cancel').isVisible());
      assert.deepEqual((await primaryButtons(page)).filter((b) => b === 'Apply'), ['Apply']);
      await assertNoJargon(page, 'change preview');
      assert.ok(!existsSync(join(f.root, 'atlas', 'topics', 'sd-cache-stampedes-and-how-to-stop-them')), 'nothing changes before Apply');
      mkdirSync(SHOTS, { recursive: true });
      await animationsDone(page);
      await page.screenshot({ path: join(SHOTS, `16-change-course-${theme}.png`) });
      await page.getByTestId('change-apply').click();
      await page.getByTestId('course-building').waitFor({ timeout: 20000 });
      assert.equal(await page.getByTestId('course-building').innerText(), 'Being built');
      await page.getByTestId('change-done').waitFor({ timeout: 60000 });
      await page.waitForFunction((id) => !document.querySelector(`[data-topic="${id}"]`), f.skip, { timeout: 20000 });
      // the new lesson is not written yet, so it is counted in a quiet line, not shown as a step
      await page.waitForFunction(async (id) => (await import('./app/learner.js')).nextFor('system-design').model.waiting.includes(id), 'sd-cache-stampedes-and-how-to-stop-them', { timeout: 20000 });
      assert.ok(await page.getByTestId('more-line').count() > 0);
      assert.equal(await page.getByTestId('course-building').count(), 0);
      assert.equal(rj(join(f.root, 'courses', SD, 'course.json')).budget.deadline, '2026-12-20');
      const events = await page.evaluate(() => JSON.parse(localStorage.getItem('adhy.progress.v1')).events.filter((e) => e.type === 'adopt').length);
      assert.equal(events, 1, 'the learner’s own record is untouched: still one start');
      await assertNoJargon(page, 'path after the change');
      await assertLayout(page, 'path after the change');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}

test('S-change: Cancel closes the preview and changes nothing; Home shows the course as being built while it updates', async () => {
  const f = await fakeChanges();
  const s = await openScreen(app, 'light', `#/preview/${SD}`, { setup: f.setup });
  const { page } = s;
  try {
    await startCourse(page);
    const before = readFileSync(join(f.root, 'courses', SD, 'course.json'), 'utf8');
    await page.getByTestId('change-input').fill('skip the IP lesson');
    await page.getByTestId('change-send').click();
    await page.getByTestId('change-preview').waitFor({ timeout: 30000 });
    await page.getByTestId('change-cancel').click();
    await page.getByTestId('change-preview').waitFor({ state: 'detached' });
    await page.getByTestId('change-form').waitFor();
    assert.equal(readFileSync(join(f.root, 'courses', SD, 'course.json'), 'utf8'), before);
    await page.waitForFunction(() => true);
    await page.getByTestId('change-input').fill('skip the IP lesson');
    await page.getByTestId('change-send').click();
    await page.getByTestId('change-apply').click({ timeout: 30000 });
    await page.evaluate(() => { location.hash = '#/'; });
    const card = page.getByTestId('continue-card');
    await card.waitFor();
    await card.getByTestId('course-building').waitFor({ timeout: 20000 });
    await assertNoJargon(page, 'Home while the course updates');
    await page.waitForFunction(() => !document.querySelector('[data-testid="continue-card"] [data-testid="course-building"]'), null, { timeout: 60000 });
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-change: with no app running, the box says so and stays disabled', async () => {
  const s = await openScreen(app, 'light', `#/preview/${SD}`);
  const { page } = s;
  try {
    await startCourse(page);
    await page.getByTestId('change-offline').waitFor();
    assert.ok(await page.getByTestId('change-input').isDisabled());
    await assertNoJargon(page, 'change box offline');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});
