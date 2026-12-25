// A project of words whose task and good answer are cut at the same headings is done step by step, in both looks: his
// page for each step, this step's good answer only, the way over the words, the place where he stopped, the whole of it
// at the end, and what he wrote on the one long page of before is still there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen, readJson, THEMES } from './harness.js';
import { guarded, SIZES } from './desk-open.js';

const C = 'embeddings-semantic-search';
const U = 'emb-u3-scale';
const unit = readJson(`courses/${C}/units/${U}.json`);
const CAPSTONE = {
  uses: unit.capstone.uses, title: 'Plan the search', checklist: ['You said how many vectors there are.'],
  prompt_md: 'A shop wants search. It has 10,000 things.\n\n**What you know**\n\n- one server\n\n**Step 1. Count the vectors**\n\n' + 'The shop tells you a little more about itself. '.repeat(3).concat('\n\n').repeat(9) + '1. How many are there?\n\n**Step 2. Size the index**\n\n1. How many bytes?\n\n**Step 3. Tell the owner**\n\n1. In two sentences.',
  answer_md: 'One good way.\n\n**Step 1. Count the vectors**\n\n1. Ten thousand, one each.\n\n**Step 2. Size the index**\n\nAbout 30 MB.\n\n```mermaid\nflowchart TD\n  A["Query"] --> B["Index"]\n```\n\n**Step 3. Tell the owner**\n\nIt fits.',
};
const setup = (context) => context.route(new RegExp(`/courses/${C}/units/${U}\\.json$`), (r) => r.fulfill({ json: { ...unit, capstone: CAPSTONE } }));
const app = useApp();
const MINE = `Ten thousand vectors, one for each thing.\n${'Then the sizes. '.repeat(6)}`;

for (const theme of THEMES) {
  test(`project step by step (${theme}): write, compare one step, go on, leave, come back, finish`, { timeout: 90000 }, async () => {
    const d = guarded(await openScreen(app, theme, `#/c/${C}/u/${U}/project`, { setup, viewport: SIZES[theme === 'dark' ? 0 : 1] }));
    const { page } = d;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const good = page.getByTestId('project-compare-open');
    const mine = page.getByTestId('project-answer');
    const at = (n) => page.waitForFunction((x) => document.querySelector('.d-page')?.dataset.at === x, String(n));
    await at('know');
    assert.match(await page.locator('.d-read').innerText(), /10,000 things[\s\S]*one server/);
    assert.equal(await page.locator('.d-read').innerText().then((t) => /How many are there/.test(t)), false, 'no step before it is begun');
    await d.both('what he knows');
    await page.getByTestId('project-begin').click();
    await at(1);
    assert.equal(await page.getByTestId('project-compare').isDisabled(), true, 'nothing written yet');
    // the scene is long: the questions are one press away, and stay where he brought them
    const asked = () => page.evaluate(() => { const box = document.querySelector('.d-read'); const q = box.querySelector('[data-step-text] ol').getBoundingClientRect(); const r = box.getBoundingClientRect(); return q.top >= r.top && q.bottom <= r.bottom; });
    const scrolled = () => page.locator('.d-read').evaluate((e) => e.scrollTop);
    assert.equal(await asked(), false);
    await page.getByTestId('project-asks').click();
    await page.getByTestId('project-asks').waitFor({ state: 'detached' });
    assert.equal(await asked(), true);
    const y = await scrolled();
    await page.getByTestId('project-way-know').click();
    await page.getByTestId('project-begin').click();
    await at(1);
    assert.equal(await scrolled(), y, 'kept over a look back');
    await page.locator('.d-read').evaluate((e) => { e.scrollTop = 0; });
    await mine.fill(MINE);
    await d.both('a step written');
    await page.getByTestId('project-compare').click();
    await good.waitFor();
    assert.match(await good.innerText(), /Ten thousand, one each/);
    assert.doesNotMatch(await good.innerText(), /30 MB|It fits/, 'only this step');
    assert.equal(await mine.inputValue(), MINE, 'his own stays');
    await page.getByTestId('project-asks').waitFor({ state: 'detached' });
    assert.equal(await asked(), true, 'comparing brings the questions beside the answer');
    assert.equal(await good.locator('.md ol').evaluate((e) => getComputedStyle(e).listStyleType), 'decimal', 'the answers are numbered, as the questions are');
    assert.match(await page.locator('.d-read').innerText(), /How many are there/, 'the questions stay in view');
    await d.both('a step compared');
    await page.getByTestId('project-next-step').click();
    await at(2);
    assert.equal(await good.count(), 0);
    await mine.fill('About 30 MB?');
    await page.getByTestId('project-skip').click(); // on, without comparing
    await at(3);
    await page.getByTestId('project-way-know').click();
    await at('know');
    await d.both('a look back at what he knows');
    await page.getByTestId('project-begin').click();
    await at(3);
    await page.waitForTimeout(600);
    await page.reload();
    await at(3);
    assert.equal(await page.getByTestId('project-way-1').getAttribute('data-compared'), '');
    assert.equal(await page.getByTestId('project-way-2').getAttribute('data-written'), '');
    await page.getByTestId('project-way-2').click();
    assert.equal(await mine.inputValue(), 'About 30 MB?');
    await page.getByTestId('project-compare').click();
    await good.locator('svg').first().waitFor();
    await d.both('a drawing beside his words');
    await page.getByTestId('project-fold').click();
    assert.equal(await good.count(), 0);
    await page.getByTestId('project-unfold').click();
    await page.getByTestId('project-way-end').click();
    await at('end');
    const whole = await page.getByTestId('project-whole').innerText();
    assert.match(whole, /one for each thing[\s\S]*About 30 MB\?[\s\S]*Nothing written yet/);
    await page.getByTestId('project-compare-3').click();
    assert.match(await page.getByTestId('project-whole').innerText(), /It fits\./);
    await page.getByTestId('project-checklist').locator('input').first().check();
    await d.both('the whole of it');
    await page.getByTestId('project-finish').click();
    await page.getByTestId('project-done').waitFor();
    await d.both('finished');
    await page.reload();
    await at('end');
    await page.getByTestId('project-room').waitFor();
    await d.end();
  });

  test(`project step by step (${theme}): what was written on the one long page is not lost`, async () => {
    const d = guarded(await openScreen(app, theme, `#/c/${C}/u/${U}/project`, { setup, viewport: SIZES[0] }));
    const { page } = d;
    await page.evaluate(async ([c, u]) => (await import('./app/store.js')).setDraft(`project:${c}:${u}`, { text: 'All my old thoughts.', open: true, checks: { 0: true } }), [C, U]);
    await page.waitForTimeout(600);
    await page.reload();
    await page.getByTestId('project-earlier-link').click();
    assert.equal(await page.getByTestId('project-old-text').inputValue(), 'All my old thoughts.');
    await d.both('the earlier page');
    await page.getByTestId('project-way-end').click();
    assert.match(await page.getByTestId('project-old').innerText(), /All my old thoughts\./);
    await d.end();
  });
}
