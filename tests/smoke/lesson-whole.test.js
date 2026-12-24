// A whole lesson on the lesson page as a learner walks it, wrong answers first: the warm-up, a guess and its answer, a
// second question that opens after the first, typed numbers, "know this already?", a program checked on other data, the
// end of a part and coming back to the next one, his own computer's tab, a few sentences of his own, his earlier
// answers, a picture that stops on the way, what to keep; and all of it back after a reload. Then every small thing a
// lesson can hold, and Diya reading an answer (a pretended provider: no AI is asked). The lesson: core/demo-screens.js.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen } from './harness.js';
import { guarded, SIZES } from './desk-open.js';
import { createBridge, listen } from '../../bridge/server.mjs';
import { demoScreens } from '../../app/core/demo-screens.js';
import { QUEUE } from '../../app/core/demo-pictures.js';
import { screenParts } from '../../app/core/screens.js';
import { flowLesson } from '../content.mjs';

const app = useApp();
const servers = [];
after(() => Promise.all(servers.map((s) => new Promise((r) => { s.closeAllConnections(); s.close(r); }))));
const ROUTE = '#/c/system-design/t/sd-cache-basics';
const lesson = (fn = () => {}) => { const t = structuredClone(demoScreens(flowLesson())); fn(t, (id) => t.screens.find((x) => x.id === id)); return { ...t, parts: screenParts(t) }; };
const serve = (t) => (context) => context.route('**/atlas/topics/sd-cache-basics/topic.json', (r) => r.fulfill({ json: t }));

async function open({ topic, look = 'house', theme = 'light', size = SIZES[0], at = '', setup = async () => {} }) {
  const d = guarded(await openScreen(app, theme, `${ROUTE}${at}`, { viewport: size, look, setup: async (c) => { await serve(topic)(c); await setup(c); } }));
  const { page } = d;
  page.setDefaultTimeout(12000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  d.title = (t) => page.waitForFunction((x) => document.querySelector('.d-page[data-ready] .d-read h1')?.textContent === x, t);
  d.next = async (t) => { await page.getByTestId('desk-next').click(); await d.title(t); };
  d.goto = async (n, t) => { await page.evaluate((h) => { location.hash = h; }, `${ROUTE}/${n}`); await d.title(t || topic.screens[n - 1].title); };
  d.turn = (id) => page.locator(`[data-turn="${id}"]`);
  d.pick = async (id, option) => { await d.turn(id).locator(`[data-option="${option}"]`).click(); await d.turn(id).getByTestId('turn-check').click(); };
  d.type = async (id, value) => { await d.turn(id).getByTestId('typed-number').fill(value); await d.turn(id).getByTestId('turn-check').click(); };
  d.state = (id) => d.turn(id).getAttribute('data-state');
  await page.locator('.d-page[data-ready]').waitFor();
  return d;
}

const walk = (look, theme, size) => async () => {
  const topic = lesson((t, s) => { s('s-ttl-by-system').hide_record = true; });
  const d = await open({ topic, look, theme, size });
  const { page } = d;
  const said = () => page.locator('.d-page').innerText();

  // the warm-up: never marked; one guessed, one left out
  await d.title('From earlier lessons');
  assert.equal(await page.getByTestId('desk-guess').count(), 2);
  await d.turn('tn-recall-fastest').locator('[data-option="b"]').click();
  await d.turn('tn-recall-fastest').getByTestId('guess-lock').click();
  assert.match(await d.turn('tn-recall-fastest').innerText(), /You guessed[\s\S]*The answer/i);
  assert.doesNotMatch(await d.turn('tn-recall-fastest').innerText(), /wrong|not this one/i);
  await d.turn('tn-recall-per-second').getByTestId('guess-skip').click();
  await d.both('the warm-up');

  // a guess, then its answer
  await d.next('Why the second visit is fast');
  assert.equal(await page.getByTestId('desk-after').count(), 0, 'the answer waits for the guess');
  await d.turn('tn-guess-first').locator('[data-option="a"]').click();
  await d.turn('tn-guess-first').getByTestId('guess-lock').click();
  assert.match(await page.getByTestId('desk-after').innerText(), /Only the first reader waits/);

  // a wrong choice says why, once; the second question opens under the first
  await d.next('What a hit and a miss cost');
  assert.equal(await d.turn('tn-four-reads').count(), 0, 'the second question waits for the first');
  await d.pick('tn-which-costs', 'a');
  assert.equal((await d.turn('tn-which-costs').innerText()).split('The cache was checked first, and that took 1 ms too.').length, 2, 'the reason, once');
  await d.both('a wrong choice');
  await d.turn('tn-which-costs').getByTestId('turn-again').click();
  await d.pick('tn-which-costs', 'b');
  await d.turn('tn-four-reads').waitFor();
  assert.equal(await page.locator('.d-after').count(), 0);
  await d.type('tn-four-reads', '23');
  assert.match(await d.turn('tn-four-reads').innerText(), /The miss pays for the cache check too/);
  assert.doesNotMatch(await d.turn('tn-four-reads').innerText(), /3 \+ 21 = 24/, 'a wrong try does not print the answer');
  await d.turn('tn-four-reads').getByTestId('turn-again').click();
  await d.type('tn-four-reads', '24 ms');
  assert.equal(await d.state('tn-four-reads'), 'right');
  assert.match(await page.locator('.d-after').innerText(), /The one miss takes 21 of the 24 ms/);

  // a number that cannot be read says so; a known slip brings its reason; Back goes one screen back
  await d.next('Hit ratio: hits out of all reads');
  const typed = d.turn('tn-ratio-typed').getByTestId('typed-number');
  await typed.fill('1,5');
  assert.match(await d.turn('tn-ratio-typed').innerText(), /does not read as one number/);
  assert.equal(await d.turn('tn-ratio-typed').getByTestId('turn-check').isDisabled(), true);
  await typed.fill('25');
  await typed.press('Enter');
  assert.match(await d.turn('tn-ratio-typed').innerText(), /Not quite: 25% is too low\.\s+That is the share of misses\./);
  await page.getByTestId('desk-back').click();
  await d.title('What a hit and a miss cost');
  await d.next('Hit ratio: hits out of all reads');

  // know this already? wrong, wrong again (then the page says: read on), and right: a way on to where the new part begins
  assert.equal(await d.turn('tn-skip-ratio').count(), 0, 'one quiet line until it is wanted');
  await page.getByTestId('desk-skip').click();
  await d.type('tn-skip-ratio', '90');
  assert.equal(await page.getByTestId('desk-skip-on').count(), 0);
  await d.turn('tn-skip-ratio').getByTestId('turn-again').click();
  await d.type('tn-skip-ratio', '70');
  assert.match(await page.getByTestId('desk-skip-check').innerText(), /Then read on here/);
  await d.turn('tn-skip-ratio').getByTestId('turn-again').click();
  await d.type('tn-skip-ratio', '80');
  await d.both('he knows it already');
  await page.reload();
  await d.title('Hit ratio: hits out of all reads');
  assert.equal(await d.state('tn-skip-ratio'), 'right', 'kept');
  await page.getByTestId('desk-skip-on').click();
  await d.title('Count hits in code');

  // the screens in between can still be done
  await d.goto(5);
  await d.type('tn-db-load', '2k');
  assert.equal(await d.state('tn-db-load'), 'right', '2k reads as 2,000');

  // the end of a part: its question first, then its points; he stops, and comes back to the next one
  await d.goto(6);
  await page.locator('.CodeMirror').waitFor();
  await d.next('That was part 1');
  assert.match(await said(), /A read misses\. What does the database see\?/);
  assert.doesNotMatch(await said(), /Leaving out the 1 ms check/i, 'the points wait');
  await page.getByTestId('keep-show').click();
  assert.match(await said(), /The database sees only the misses\.[\s\S]*Leaving out the 1 ms check/i);
  await d.both('the end of a part');
  await page.getByTestId('desk-stop-here').click();
  await page.waitForFunction(() => /#\/c\/system-design(\/u\/[^/]+)?$/.test(location.hash));
  await page.evaluate((h) => { location.hash = h; }, ROUTE);
  await d.title('That was part 1');
  await d.next('Entries live for a set time');
  await page.reload();
  await d.title('Entries live for a set time');

  // "Last time": what it was about, and, once this screen's own question is answered, what he worked out
  const last = page.getByTestId('last-time');
  assert.equal(await last.getAttribute('open'), null, 'folded, so the screen\'s own words come first');
  await last.locator('summary').click();
  assert.match(await last.innerText(), /Last time[\s\S]*A hit costs 1 ms/);
  assert.match(await page.getByTestId('last-time-held').innerText(), /once you have answered the question below/);
  assert.equal(await last.getByTestId('carried').count(), 0);
  // his own computer first; another one is remembered
  assert.equal(await page.getByRole('tab', { selected: true }).innerText().then((x) => /mac/i.test(x)), true);
  await page.getByRole('tab', { name: /PowerShell/ }).click();
  assert.match(await page.getByRole('tabpanel').innerText(), /\$env:CACHE_TTL = "60"/);
  assert.equal(await page.evaluate(async () => (await import('./app/store.js')).getState().settings.system), 'windows-ps');
  await d.pick('tn-ttl-effect', 'a');
  assert.match(await last.getByTestId('carried').innerText(), /Database load at a 90% hit ratio\s+2k reads\/s/);
  await d.both('last time');

  // a few sentences of his own: the question that comes back, then a good answer beside his
  await d.next('Your plan for the product page');
  const plan = d.turn('tn-cache-plan');
  await plan.getByTestId('open-text').fill('Cache the product record by id for 60 seconds. Delete the key when the price changes.');
  await plan.getByTestId('open-submit').click();
  assert.match(await plan.innerText(), /A shopper sees the old price at checkout/);
  assert.doesNotMatch(await plan.innerText(), /One good answer/i, 'the good answer waits for the second one');
  await d.both('what is asked back');
  await plan.getByTestId('open-again').fill('Checkout reads the price from the database.');
  await plan.getByTestId('open-again-submit').click();
  assert.equal(await plan.getByTestId('open-tick').count(), 4);
  await plan.getByTestId('open-tick').nth(0).check();
  await plan.getByTestId('open-tick').nth(2).check();
  assert.match(await plan.innerText(), /2 of 4\./);
  assert.match(await plan.innerText(), /Cache the product record by id for 60 seconds[\s\S]*Checkout must read the price from the database/);
  assert.equal(await plan.getByTestId('open-ask-tutor').count(), 0, 'no tutor is running');

  await d.next('Check the plan against the load');
  assert.match(await page.getByTestId('carried').innerText(), /Database load at a 90% hit ratio\s+2k reads\/s\s+Your cache plan\s+Cache the product record by id for 60 seconds\.[\s\S]*Checkout reads the price from the database\./);
  await d.both('his own answers again');
  await page.reload();
  await d.title('Check the plan against the load');
  await d.goto(8);
  assert.equal(await d.state('tn-cache-plan'), 'review');
  assert.match(await d.turn('tn-cache-plan').innerText(), /2 of 4\./, 'his ticks are kept');
  await d.goto(9);
  await d.pick('tn-price-change', 'a');
  assert.match(await page.getByTestId('desk-after').innerText(), /Deleting one key costs one miss/);

  // a picture that stops once with a word on the way
  await d.next('The whole idea in one line');
  const step = page.getByTestId('desk-step');
  for (let i = 0; i < 5; i++) await step.click();
  assert.match(await said(), /The copy is kept now\./);
  await d.both('the picture stops for a word');
  for (let i = 0; i < 4 && await step.isEnabled(); i++) await step.click();
  assert.match(await page.getByTestId('desk-picture').innerText(), /hit, 1 ms/);
  await d.next('What to keep');
  await page.getByTestId('keep-show').click();
  assert.match(await said(), /The database sees only the misses/);
  await d.both('what to keep');
  await d.end();
};

// Every small thing a lesson can hold, one screen each.
const PLOT = { type: 'visual', id: 'v-failover', widget: 'plot', title: 'How long the dead address lives', goal_md: 'Move the two sliders.', alt: 'A line that is flat, then falls to zero.',
  params: { x: { label: 'Seconds after the failure', min: 0, max: 700 }, y: { min: 0, max: 100 }, sliders: [{ name: 'ttl', label: 'TTL (seconds)', min: 60, max: 600, step: 60, value: 300 }, { name: 'detect', label: 'Seconds until DNS stops', min: 10, max: 60, step: 10, value: 30 }],
    curves: [{ label: 'Still holding it (%)', expr: 'min(100, max(0, 100*(detect+ttl-x)/ttl))' }, { label: 'A flat line', expr: '40' }], points: [{ curve: 'A flat line', x: 'end', label: 'at the end' }],
    markers: [{ x: 330, label: '330 s worst case' }, { y: 50, label: 'half the caches' }] }, tasks: [{ id: 't1', prompt: 'Set detect to 10.', when: { all: [{ var: 'detect', op: '==', value: 10 }] } }] };
const STRAY = 'total = 0\n total = total + 450\nprint(total)';
const SO_FAR = 'tickets = [12, 45, 30, 8]\ntotal = 0\nfor t in tickets:\n    total = total + t\nprint("Total minutes:", total)\naverage = total / len(tickets)\nprint("Average:", average)';
const TWO = ['a = [1, 2]\nb = a\nprint("after the append, amounts is", a, "and backup is", b)', 'a = [1, 2]\nb = a[:]\nprint("after the append, amounts is", a, "and backup is", b)'];
const HTTP = { text: '{{1}} /orders HTTP/1.1\nHost: {{2}}', blanks: [{ id: '1', answer: 'POST' }, { id: '2', answer: 'www.stubwhistle.example' }] };
const code = (c, more) => ({ type: 'code', lang: 'python', code: c, ...more });
const SMALL = lesson((t, s) => {
  Object.assign(s('s-the-slow-page'), { md: 'Compare `a   b` with `a b`.', blocks: [{ type: 'prose', md: 'This request is **the one** that was slow.' }, code(SO_FAR, { collapsed: true, summary: 'report.py so far', caption_md: 'Your file from the last lesson.' }), structuredClone(s('s-what-reaches-the-db').blocks[0])] });
  s('s-the-slow-page').blocks[2].id = 'dg-first';
  Object.assign(s('s-hit-or-miss'), { blocks: TWO.map((c, i) => code(c, { caption_md: i ? 'A copy' : 'Two names, one list' })) });
  Object.assign(s('s-hit-ratio'), { blocks: [code(STRAY, { show_whitespace: [2] })], skip: undefined, turn: { type: 'turn', id: 'tn-http-code', form: 'fill', prompt_md: 'Fill both gaps.', spec: { ...HTTP, code: true } } });
  s('s-ratio-words').turn.spec = HTTP;
  s('s-ratio-words').blocks = [{ type: 'callout', kind: 'production', title: 'Watch `hit_ratio` on a *dashboard*', md: 'A drop is a sign.' }];
  const db = s('s-what-reaches-the-db');
  db.blocks[0].spec.annotations = [{ series: 'Average read time', x: 90, label: 'at 90%' }, { series: 'Average read time', x: 'end' }];
  s('s-count-in-code').blocks[0].show_whitespace = true;
  Object.assign(s('s-check-plan'), { blocks: [PLOT] });
  const q = structuredClone(QUEUE); q.id = 'v-queue-origin'; q.params.origin = 'peak_end'; delete q.params.x_label;
  Object.assign(s('s-wrap'), { blocks: [q] });
  Object.assign(s('s-write-plan'), { turn: { type: 'turn', id: 'tn-order', form: 'order', prompt_md: 'What happens first?', spec: { items: ['The app asks the cache', 'The cache has no copy', 'The app asks the database', 'The app keeps a copy'].map((md, i) => ({ id: `i${i}`, md })), answer: ['i0', 'i1', 'i2', 'i3'] } } });
});

const small = (theme, size) => async () => {
  const d = await open({ topic: SMALL, theme, size, at: '/1' });
  const { page } = d;
  // code among words: its spaces; a long program folded, and open again after a reload
  const width = (t) => page.locator('.d-read p code').filter({ hasText: t }).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; });
  const one = await width(/^a b$/);
  assert.ok(Math.abs(await width(/^a {3}b$/) - one - (2 * one) / 3) < 1.5, 'three spaces are three');
  const fold = page.locator('.d-code').first();
  assert.match(await fold.innerText(), /report\.py so far[\s\S]*7 lines/);
  assert.doesNotMatch(await fold.innerText(), /average/);
  await d.both('a program folded');
  await fold.getByRole('button', { name: /report\.py so far/ }).click();
  assert.match(await fold.innerText(), /average = total/);
  await page.reload();
  await d.title('Why the second visit is fast');
  assert.match(await fold.innerText(), /average = total/, 'still open after a reload');
  await page.getByTestId('desk-fold').click();
  assert.doesNotMatch(await fold.innerText(), /average/, 'and folded again');
  assert.match(await page.locator('.d-page').innerText(), /This request is the one that was slow\./);

  await d.goto(2);
  const shown = await page.locator('.d-code').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.d-code-line, .d-line, pre')].map((x) => x.textContent).join('\n')));
  assert.equal(shown.length, 2, 'two programs');
  assert.equal((await page.locator('.d-page').innerText()).split('b = a[:]').length, 2, 'each stands there once');
  await d.both('two programs to compare');

  // spaces that matter are drawn; a gap in a program and in a sentence keeps its line breaks
  await d.goto(3);
  const lead = page.locator('.d-page .ws-lead');
  assert.equal(await lead.count(), 1, 'only the line the author names');
  assert.match(await lead.evaluate((el) => getComputedStyle(el).backgroundImage), /radial-gradient/);
  await d.both('spaces that matter, and gaps in a program');
  for (const [n, id] of [[3, 'tn-http-code'], [4, 'tn-ratio-fill']]) {
    await d.goto(n);
    const [a, b] = await d.turn(id).locator('input.d-blank').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
    assert.ok(b.t >= a.b - 1 && b.l < a.r, `${id}: the second line starts at the left again`);
  }
  assert.equal(await page.locator('.d-callout h3 code').innerText(), 'hit_ratio');
  assert.equal(await page.locator('.d-callout h3 em').innerText(), 'dashboard');

  await d.goto(5);
  const texts = (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(await texts('.dg-ann .dg-atext'), ['at 90%: 3 ms', '1 ms'], 'named points carry their value');
  await d.goto(6);
  await page.locator('.CodeMirror .cm-ws-lead').first().waitFor();

  // an order: by its keys, and by dragging
  await d.goto(8);
  const order = () => texts('[data-turn="tn-order"] .d-item-words');
  const start = await order();
  await d.turn('tn-order').locator('[data-way="down"]').first().click();
  const moved = await order();
  assert.deepEqual(moved, [start[1], start[0], start[2], start[3]]);
  await d.turn('tn-order').locator('.d-item').nth(3).dragTo(d.turn('tn-order').locator('.d-item').nth(0));
  assert.deepEqual(await order(), [moved[3], moved[0], moved[1], moved[2]]);
  await d.both('an order');

  // lines of a plot: each in its own colour, its marks where the author put them, its named points along with the sliders
  await d.goto(9);
  const lines = await page.locator('.d-graph g.d-curve[data-series] > path:not([data-was])').evaluateAll((els) => els.map((e) => getComputedStyle(e).stroke));
  assert.ok(lines.length === 2 && lines[0] !== lines[1] && !lines.includes('none'), `two lines, two colours: ${lines}`);
  assert.deepEqual(await texts('.d-graph-mark text'), ['330 s worst case', 'half the caches']);
  const mark = () => page.locator('.d-graph-mark path').first().getAttribute('d');
  const stood = await mark();
  assert.deepEqual(await texts('.d-graph-point text'), ['at the end: 40']);
  await page.getByTestId('desk-handle').nth(1).fill('10');
  assert.equal(await mark(), stood, 'a mark stays where the author put it');
  await d.both('a plot with marks');

  // a queue whose time counts from the end of the rush: the marks and the figures say the same
  await d.goto(10);
  const read = (id) => page.locator(`[data-readout="${id}"] dd`).innerText();
  assert.deepEqual([await read('wait'), await read('clear')], ['390 s', '780 s']);
  assert.match(await page.locator('[data-mark="last"] text').textContent(), /390 s$/);
  assert.match(await page.locator('[data-mark="clear"] text').textContent(), /780 s$/);
  await d.both('a queue');
  await d.end();
};

describe('a whole lesson on the lesson page', () => {
  test('from the warm-up to what to keep: House by day, 1280', { timeout: 120000 }, walk('house', 'light', SIZES[0]));
  test('from the warm-up to what to keep: Code by night, 1440', { timeout: 120000 }, walk('code', 'dark', SIZES[1]));
  test('every small thing a lesson can hold: by night, 1280', { timeout: 120000 }, small('dark', SIZES[0]));
  test('every small thing a lesson can hold: by day, 1440', { timeout: 120000 }, small('light', SIZES[1]));

  test('Diya reads a written answer: a word on every point, and one question back; kept, and gone when he writes it again', { timeout: 60000 }, async () => {
    const calls = [];
    const TOKEN = 'smoke-screens-token-0123456789';
    const provider = {
      detect: async () => ({ connected: true, models: [{ id: 'm1', label: 'Model One', efforts: ['low', 'high'] }], defaultModel: 'm1' }),
      run: async (args) => {
        calls.push(args);
        const answer = /<<<ANSWER\n([\s\S]*)\nANSWER>>>/.exec(args.prompt)[1];
        return { text: '', model: 'm1', latency_ms: 3, usage: { input: 1, cache_read: 0, cache_write: 0, output: 1 }, structured: {
          criteria: [{ id: 'what', verdict: 'pass', quote: answer.split('.')[0] }, { id: 'ttl', verdict: 'revise', quote: '' }, { id: 'change', verdict: 'uncertain', quote: '' }, { id: 'miss', verdict: 'revise', quote: '' }],
          feedback: 'Say how long an entry lives, and why.', followup: 'What happens to the database when the cache restarts empty?' } };
      },
    };
    const d = await open({ topic: lesson(), theme: 'dark', at: '/8', setup: async (context) => {
      const server = createBridge({ providers: { claude: provider, codex: { detect: async () => ({ connected: false, models: [] }) } }, token: TOKEN, origins: [app.base], healthTtl: 0 });
      servers.push(server);
      const url = `http://127.0.0.1:${await listen(server, 0)}`;
      await context.route('**/tutor-bridge.json', (r) => r.fulfill({ json: { url, token: TOKEN } }));
    } });
    const { page } = d;
    const plan = d.turn('tn-cache-plan');
    await plan.getByTestId('open-text').fill('Cache the product record by id. Expire it after a while.');
    await plan.getByTestId('open-submit').click();
    await plan.getByTestId('open-again').fill('Checkout reads the database.');
    await plan.getByTestId('open-again-submit').click();
    await plan.getByTestId('open-ask-tutor').click();
    const says = plan.getByTestId('open-tutor');
    await says.waitFor();
    assert.deepEqual(await says.locator('li b').allInnerTexts(), ['it does', 'not yet', 'hard to say', 'not yet']);
    assert.match(await says.innerText(), /Say how long an entry lives, and why\.[\s\S]*What happens to the database when the cache restarts empty\?/);
    await d.both('what Diya says');
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].schema.required, ['criteria', 'feedback', 'followup']);
    assert.match(calls[0].prompt, /## Rubric\n- what: Names what is cached/);
    assert.match(calls[0].prompt, /Follow-up question: A shopper sees the old price at checkout[\s\S]*My answer: Checkout reads the database\./);
    await page.reload();
    await says.waitFor();
    await plan.getByTestId('open-rewrite').click();
    assert.equal(await d.state('tn-cache-plan'), 'idle');
    assert.equal(await plan.getByTestId('open-text').inputValue(), 'Cache the product record by id. Expire it after a while.');
    await d.end();
  });
});
