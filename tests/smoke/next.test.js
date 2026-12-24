import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, assertNoErrors, assertNoJargon, assertLayout, isolateDesk, readJson, watchRequests, WAIT_MS, THEMES } from './harness.js';
import { fakeBridge, closeBridges } from './fake-bridge.js';
import { finishLesson as toTheEnd } from './desk-open.js';
import { dayIndex, nextStudyDay, weekdaySet } from '../../app/core/cal.js';

const C = 'python-decorators';
const course = readJson(`courses/${C}/course.json`);
const UNITS = course.stages.flatMap((s) => s.units);
const ROUTE = new Set(course.committed_route.topics);
const ORDER = Object.entries(course.placements).filter(([t]) => ROUTE.has(t)).sort((a, b) => UNITS.indexOf(a[1].unit) - UNITS.indexOf(b[1].unit) || a[1].order - b[1].order).map(([t]) => t);
const written = (t) => readJson(`atlas/topics/${t}/topic.json`).status !== 'stub';
const STUB = ORDER.find((t) => !written(t));
const BEFORE = STUB ? ORDER.slice(0, ORDER.indexOf(STUB)) : [];
// A gap does not stop the learner: the app goes on to the next written lesson. So for Next to reach the gap itself,
// nothing after it may be written either.
const AFTER = new Set(STUB ? ORDER.slice(ORDER.indexOf(STUB) + 1) : []);
const skip = !STUB || !BEFORE.length;
const HASH = `#/next/${C}`;
// Only this course's files go through the routes below; the page's other ~600 requests go straight to the server.
const inCourse = (file) => new RegExp(`/atlas/topics/(${Object.keys(course.placements).join('|')})/${file}$`);
const topicOf = (route) => route.request().url().split('/').at(-2);

const app = useApp();
const open = [];
after(() => closeBridges(open));

// This course on one of its study days, with its lessons written and no practice problems for them yet: the state that hung.
async function openCourse(theme, setup) {
  const today = dayIndex(Date.now());
  const offset = nextStudyDay(today, weekdaySet(course.budget.days), { strict: false }) - today;
  const progress = { format: 'adhy.progress/1', device: 'smoke', seq: 0, created: Date.now(), events: [], cards: {}, notes: {}, drafts: {},
    settings: { theme: 'system', plain: false, clock_offset_days: offset, worker: 'on', weekly_target: 4, tutor: 'claude-code', reduced_motion: false, course: C, budgets: {} } };
  const context = await app.browser.newContext({ colorScheme: theme, viewport: { width: 1280, height: 900 } });
  await isolateDesk(context);
  await context.route(inCourse('items\\.json'), (route) => route.fulfill({ json: [] }));
  // The file as the server has it (read here rather than fetched again through the route), without its quick check.
  await context.route(inCourse('topic\\.json'), (route) => {
    const id = topicOf(route);
    const file = readJson(`atlas/topics/${id}/topic.json`);
    const t = AFTER.has(id) ? { ...file, status: 'stub' } : file;
    return route.fulfill({ json: t.status === 'stub' ? t : { ...t, exit_ticket: [] } }).catch(() => {}); // (the page may have closed meanwhile)
  });
  if (setup) await setup(context);
  await context.addInitScript((p) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('adhy.progress.v1', p); sessionStorage.setItem('seeded', '1'); }
    window.__hops = 0;
    window.__hopAt = 0;
    window.addEventListener('hashchange', () => { window.__hops += 1; window.__hopAt = performance.now(); });
  }, JSON.stringify(progress));
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(`${app.base}/index.html#/preview/${C}`);
  await page.getByTestId('start-course').click();
  await page.getByTestId('path').waitFor();
  return { page, errors, close: () => context.close() };
}

const hash = (page) => page.evaluate(() => location.hash);
const nextOf = (page) => page.evaluate(async (c) => { const n = (await import('./app/learner.js')).nextFor(c); return { kind: n.item?.kind || null, plan: n.plan.items.map((x) => x.kind), unwritten: n.unwritten, upcoming: n.upcoming }; }, C);

// The page has stopped moving. First it gets there: nothing is loading and the address has been still for 150 ms (if it
// never is, the check below reports the loop). Then the address must not change for QUIET ms. The loop this guards
// against bounced between Next and practice on every render, many times in that window; real time is the point here,
// so this is the one fixed wait left in the file, and it is as short as still catches a bounce with room to spare.
const QUIET = 500;
async function settled(page, where) {
  await page.waitForFunction(() => performance.now() - window.__hopAt > 150 && !document.querySelector('[data-testid="page-loading"]'), null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { window.__hops = 0; });
  const at = await hash(page);
  await page.waitForTimeout(QUIET);
  assert.equal(await page.evaluate(() => window.__hops), 0, `${where}: the page is going round in circles`);
  assert.equal(await hash(page), at, `${where}: the address keeps changing`);
  return at;
}

const onLesson = (page, t) => page.locator(`.d-page[data-topic="${t}"]`);
// To the end of the lesson, and from its lamp on to the next step.
async function finishLesson(page, t) {
  await toTheEnd(page, C, t);
  await page.getByTestId('finished').getByTestId('continue').click();
}

// Reads every written lesson before the first unwritten one, the way a learner does, and ends on the prompt. A hands-on
// "Try it" task that Next offers after a lesson is skipped for now (it has its own tests in tryit.test.js).
async function toPrompt(page, seen = []) {
  await page.getByTestId('continue').first().click();
  for (const t of BEFORE) {
    await finishLesson(page, t);
    const next = BEFORE[BEFORE.indexOf(t) + 1];
    for (;;) {
      await page.locator(`[data-testid="hands-on"], [data-testid="next-prompt"], [data-testid="activity-page"], [data-testid="project"]${next ? `, .d-page[data-topic="${next}"]` : ''}`).first().waitFor();
      // the unit's project comes after its lessons: left for later, Next goes on
      if (await page.getByTestId('project').count()) { await page.getByTestId('project-later').click(); await page.getByTestId('project').waitFor({ state: 'detached' }); continue; }
      if (!(await page.getByTestId('activity-page').count())) break;
      seen.push(await page.getByTestId('activity-page').getAttribute('data-section'));
      await page.getByTestId('tryit-skip').click();
      await page.getByTestId('path').waitFor();
      await page.evaluate((h) => { location.hash = h; }, HASH);
      // (Next opens the next step, or its prompt over the course: the wait at the top of the loop is for either. This
      // used to wait for the course to go away, which it does not under the prompt, and burned a 20 s timeout.)
    }
    if (await page.getByTestId('hands-on').count()) {
      // every task left for later: the page says so, and Next goes on
      for (let k = 0; k < 20 && !(await page.getByTestId('result-next').count()); k++) { await page.getByTestId('runner-next').click(); await page.waitForTimeout(100); }
      await page.getByTestId('result-next').click();
    }
  }
  await page.getByTestId('next-prompt').waitFor();
  return page.getByTestId('next-prompt');
}

test('S-next: after a lesson with no practice problems, Next moves on; it used to bounce between Next and practice forever', { skip }, async () => {
  const s = await openCourse('light');
  const { page } = s;
  try {
    assert.ok((await nextOf(page)).plan.includes('set'), 'today’s plan owes practice on the lesson');
    await page.getByTestId('continue').first().click();
    await finishLesson(page, BEFORE[0]);
    await page.getByTestId('finished').waitFor({ state: 'detached' });
    const at = await settled(page, 'after the lesson');
    assert.notEqual(at, HASH, 'Next opened something');
    assert.ok(!at.startsWith('#/practice/'), `practice with nothing in it is not the next step (${at})`);
    assert.notEqual((await nextOf(page)).kind, 'set');
    // (the waiting lines became skeletons in the kit pass: a page still loading carries data-testid="page-loading")
    assert.equal(await page.getByText('One moment…').count() + await page.getByText('Getting your practice ready…').count() + await page.getByTestId('page-loading').count(), 0, 'a real screen, not a waiting line');

    await page.evaluate((c) => { location.hash = `#/practice/start/${c}`; }, C);
    await page.getByTestId('no-practice').waitFor();
    assert.equal(await settled(page, 'practice with no problems'), `#/practice/start/${C}`, 'it says so and stays put');
    assert.equal(await page.locator('h1').innerText(), 'Nothing to practise here yet');
    await assertNoJargon(page, 'No practice problems');
    await page.evaluate((c) => { location.hash = `#/practice/topic/${c}/nope`; }, C);
    await page.waitForFunction((c) => location.hash === `#/practice/topic/${c}/nope`, C);
    await page.getByTestId('no-practice').waitFor();
    await page.getByTestId('no-practice-back').click();
    await page.getByTestId('path').waitFor();

    await page.evaluate((h) => { location.hash = h; }, HASH);
    await page.getByTestId('path').waitFor({ state: 'detached' });
    assert.notEqual(await settled(page, 'Next from the course'), HASH);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-next: Next never opens the screen that sent the learner there; it shows the course instead', { skip }, async () => {
  const s = await openCourse('light');
  const { page } = s;
  try {
    const first = await page.getByTestId('continue').first().getAttribute('href');
    await page.getByTestId('continue').first().click();
    await onLesson(page, BEFORE[0]).waitFor();
    await page.waitForFunction((h) => location.hash === `${h}/1`, first);
    await page.evaluate((h) => { location.hash = h; }, HASH);
    await page.getByTestId('path').waitFor();
    assert.equal(await settled(page, 'Next from the step it would open'), `#/c/${C}`);
    assert.equal(await page.locator('.modal').count(), 0);
    await page.evaluate(() => { location.hash = '#/next/no-such-course'; });
    await page.waitForFunction(() => location.hash === '#/');
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-next: without the app running, the prompt says how to start it, and Back to the course closes it', { skip }, async () => {
  const s = await openCourse('light');
  const { page } = s;
  try {
    const prompt = await toPrompt(page);
    assert.equal(await settled(page, 'the prompt'), HASH, 'Next stays on the prompt: nothing to redirect to');
    const n = await nextOf(page);
    assert.deepEqual([n.kind, n.unwritten, n.upcoming], [null, true, STUB], 'nothing left to do but the unwritten lesson');
    await prompt.getByTestId('prompt-generate').click();
    await prompt.getByTestId('gen-offline').waitFor();
    assert.equal(await prompt.getByTestId('gen-offline').innerText(), 'Start the Adhyayan app on your computer to write new lessons.');
    await prompt.getByTestId('prompt-back').click();
    await page.waitForFunction((c) => location.hash === `#/c/${c}`, C);
    await page.getByTestId('path').waitFor();
    assert.equal(await page.locator('.modal').count(), 0);
    assert.equal(await page.getByTestId('path-next').getByTestId('next-line').innerText(), 'Your next lesson isn’t written yet.');

    await page.goto(`${app.base}/index.html#/`);
    await page.getByTestId('continue-card').waitFor();
    assert.equal(await page.getByTestId('continue-card').getByTestId('next-line').innerText(), 'Your next lesson isn’t written yet.');
    assert.match(await page.getByTestId('continue-card').getByTestId('continue').innerText(), /^Continue/);
    await page.getByTestId('continue-card').getByTestId('continue').click();
    await page.getByTestId('next-prompt').waitFor();
    assert.equal(await settled(page, 'Home → Continue'), HASH, 'Continue on Home opens the same prompt');
    await page.keyboard.press('Escape');
    await page.waitForFunction((c) => location.hash === `#/c/${c}`, C);
    assert.equal(await page.locator('.modal').count(), 0);

    await page.evaluate(({ c, t }) => { location.hash = `#/c/${c}/t/${t}`; }, { c: C, t: STUB });
    const stub = page.getByTestId('lesson-not-ready');
    await stub.waitFor();
    assert.equal(await stub.getByTestId('result-next').count(), 0, 'an unwritten lesson does not point back at Next');
    await stub.getByTestId('generate').click();
    await stub.getByTestId('gen-offline').waitFor();
    await assertNoJargon(page, 'Unwritten lesson · offline Generate');
    await stub.getByTestId('not-ready-back').click();
    await page.getByTestId('room').waitFor();
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

for (const theme of THEMES) {
  test(`S-next (${theme}): when the next lesson isn’t written, Next shows a prompt; Generate writes it and opens the lesson`, { skip }, async () => {
    const f = await fakeBridge(app, open, C, { from: BEFORE[0], gate: true });
    const s = await openCourse(theme, f.setup);
    const { page } = s;
    try {
      const seen = [];
      const prompt = await toPrompt(page, seen);
      assert.deepEqual(seen, [`${C}-tryit-pd-closures`], 'Next offered the hands-on task right after its lesson, before the next one; skipped, it left Next');
      assert.equal(await hash(page), HASH);
      assert.equal(await prompt.getAttribute('data-topic'), STUB);
      await page.locator('[data-testid="next-prompt"][data-state="none"]').waitFor();
      assert.equal(await page.locator('.modal[role="dialog"]').count(), 1, 'a popup');
      assert.equal(await page.getByTestId('path').count(), 1, 'over the course');
      assert.equal(await page.locator('.modal-head h3').innerText(), 'Next lesson');
      assert.match(await prompt.locator('.np-topic').innerText(), /^Lesson · /);
      assert.equal(await prompt.getByTestId('prompt-line').innerText(), 'Your next lesson isn’t written yet.');
      assert.equal(await prompt.getByTestId('prompt-generate').innerText(), 'Generate');
      assert.equal(await prompt.getByTestId('prompt-back').innerText(), 'Back to the course');
      await assertNoJargon(page, 'Next · lesson not written');
      await assertLayout(page, 'Next · lesson not written');
      await prompt.getByTestId('prompt-generate').click();
      await prompt.getByTestId('prompt-line').filter({ hasText: /^Your next lesson is (queued to be written|being written)\.$/ }).waitFor();
      assert.equal(await prompt.getByTestId('prompt-generate').count(), 0, 'nothing more to ask for while it is written');
      assert.equal(await hash(page), HASH, 'it waits here');
      await page.locator('[data-testid="next-prompt"][data-state="writing"] .build-dot').waitFor();
      await prompt.getByTestId('prompt-line').filter({ hasText: /^Your next lesson is being written\.$/ }).waitFor();
      await assertNoJargon(page, 'Next · lesson being written');
      f.release();
      await onLesson(page, STUB).waitFor({ timeout: 30000 });
      await page.waitForFunction((h) => location.hash === h, `#/c/${C}/t/${STUB}/1`); // once written, the lesson opens
      assert.equal(await page.locator('.modal').count(), 0);
      assert.deepEqual(f.calls.map((c) => [c.course, c.topics]), [[C, [STUB]]]);
      await settled(page, 'the new lesson');
      assertNoErrors(s.errors);
    } finally { await s.close(); }
  });
}

test('S-next: a lesson that couldn’t be written says so in the prompt; Try again writes it and opens it', { skip }, async () => {
  const f = await fakeBridge(app, open, C, { mode: 'lesson-fail-once', from: BEFORE[0], gate: true });
  const s = await openCourse('light', f.setup);
  const { page } = s;
  const idle = watchRequests(page, app.base);
  try {
    const prompt = await toPrompt(page);
    await prompt.getByTestId('prompt-generate').click();
    await page.locator('[data-testid="next-prompt"][data-state="failed"]').waitFor();
    assert.equal(await prompt.getByTestId('prompt-line').innerText(), 'Your next lesson couldn’t be written.');
    assert.equal(await prompt.getByTestId('prompt-generate').innerText(), 'Try again');
    assert.equal(await hash(page), HASH, 'a failure does not send the learner anywhere');
    await assertNoJargon(page, 'Next · lesson failed');
    await prompt.getByTestId('prompt-generate').click();
    await page.locator('[data-testid="next-prompt"][data-state="writing"]').waitFor();
    await idle();
    f.release();
    await onLesson(page, STUB).waitFor({ timeout: 30000 });
    assert.equal(f.calls.at(-1).retry, true);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});

test('S-next: an unwritten lesson opened directly offers Generate and becomes the lesson once it is written', { skip }, async () => {
  const f = await fakeBridge(app, open, C, { from: BEFORE[0], gate: true });
  const s = await openCourse('light', f.setup);
  const { page } = s;
  try {
    await page.evaluate(({ c, t }) => { location.hash = `#/c/${c}/t/${t}`; }, { c: C, t: STUB });
    const stub = page.getByTestId('lesson-not-ready');
    await stub.waitFor();
    assert.match(await stub.innerText(), /This lesson isn’t written yet\. Once it is written, it opens right here\./);
    await stub.getByTestId('generate').click();
    await stub.locator('[data-testid="lesson-state"][data-state="writing"]').waitFor();
    await assertNoJargon(page, 'Unwritten lesson · being written');
    f.release();
    await onLesson(page, STUB).waitFor({ timeout: 30000 });
    await page.waitForFunction((h) => location.hash === h, `#/c/${C}/t/${STUB}/1`); // the same page, now the lesson
    assert.deepEqual(f.calls.map((c) => c.topics), [[STUB]]);
    assertNoErrors(s.errors);
  } finally { await s.close(); }
});


test('a slice of a long lesson opens the lesson, not its quick check, even with part of it read', async () => {
  const context = await app.browser.newContext();
  await isolateDesk(context);
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  await page.goto(`${app.base}/index.html`);
  const hrefs = await page.evaluate(async () => {
    const { hrefFor } = await import('./app/learner.js');
    const E = { topics: { t: { beats: new Set(['b1']) } } };
    const item = { kind: 'learn', topic: 't', beats: [] };
    return [hrefFor({ ...item, partial: { beat: 'b2', min: 10 } }, {}, E, 'c'), hrefFor(item, {}, E, 'c')];
  });
  assert.deepEqual(hrefs, ['#/c/c/t/t', '#/check/c/t']);
  await context.close();
});
