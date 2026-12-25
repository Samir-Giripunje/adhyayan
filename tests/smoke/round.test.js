// A practice interview with a clock, in the app: cards at their minutes, the learner's steps, pause, a reload, a closed
// lid, the review and the reading way. The browser's clock is a pretended one: nobody waits 45 minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useApp } from './harness.js';
import { tmp } from '../tmp.js';
import { openDesk, LOOKS } from './desk-open.js';

const app = useApp();
const TOPIC = JSON.parse(readFileSync(new URL('../fixtures/desk/round-topic.json', import.meta.url), 'utf8'));

async function open(look = 'house') {
  const got = await openDesk({ app, topic: TOPIC, look, theme: 'light' });
  await got.page.clock.install();
  await got.go(1);
  return got;
}
const room = (page) => page.getByTestId('round-room');
const cardAt = (page) => page.getByTestId('round-card').getAttribute('data-at');
const clock = (page) => page.getByTestId('round-clock').innerText();
const minutes = (page, m) => page.clock.runFor(m * 60000);
const minuteOfClock = async (page) => +(await clock(page)).split(':')[0];

test('a round: cards at their minutes, the steps, a step back, the first box, a pause', async () => {
  const got = await open();
  const { page } = got;
  await page.getByTestId('round-start').click();
  await room(page).waitFor();
  assert.equal(await cardAt(page), '0');
  assert.equal(await page.getByTestId('round-chip').count(), 0, 'nothing says how many cards there are');
  await minutes(page, 3.9);
  assert.equal(await cardAt(page), '0');
  await page.keyboard.press(' ');
  await minutes(page, 0.2);
  assert.equal(await cardAt(page), '4');
  assert.equal(await room(page).getAttribute('data-fresh'), '');
  assert.equal(await page.getByTestId('round-chip').count(), 2, 'the earlier card stays within reach');
  await page.getByTestId('round-chip').first().click();
  assert.equal(await cardAt(page), '0');
  await page.getByTestId('round-chip').last().click();
  assert.equal(await room(page).locator('.rd-tables table').count(), 2, 'the card holds its tables');

  await page.getByTestId('round-next').click();
  await page.getByTestId('round-back').click();
  await page.keyboard.press(' ');
  await page.keyboard.press('b');
  assert.match(await page.getByTestId('round-boxed').innerText(), /minute 4/);
  assert.equal(await page.locator('.rd-stepline li[data-is="here"]').innerText(), 'Calls and records');

  await page.keyboard.press('p');
  const stopped = await clock(page);
  await minutes(page, 10);
  assert.equal(await clock(page), stopped);
  assert.match(await page.getByTestId('round-paused').innerText(), /minute 4/);
  await page.keyboard.press(' ');
  assert.equal(await room(page).getAttribute('data-is'), 'running');

  await page.getByTestId('round-hide-clock').click();
  assert.equal(await page.getByTestId('round-clock').count(), 0);
  await page.getByTestId('round-hide-clock').click();
  await got.end();
});

test('a reload, and a lid that was closed: the round comes back paused, at the minute where it stopped', async () => {
  const got = await open('code');
  const { page } = got;
  await page.getByTestId('round-start').click();
  await minutes(page, 7.5);
  await page.reload();
  await page.waitForSelector('.app-body');
  // the test lesson is put on the desk again: a real lesson is simply there
  await page.evaluate(async ([topic, id]) => {
    const store = await import('./app/store.js');
    const { courses } = store.getContent();
    const id0 = courses.ids[0];
    const c = courses.courses[id0];
    const [first, place] = Object.entries(c.course.placements)[0];
    store.replaceCourses({ ...courses, courses: { ...courses.courses, [id0]: { ...c, course: { ...c.course, placements: { ...c.course.placements, [id]: place } } } }, atlas: { ...courses.atlas, topics: { ...courses.atlas.topics, [id]: { ...courses.atlas.topics[first], sections: undefined, parts: undefined, recall: [], ...topic } } } });
  }, [TOPIC, 'py-running-python']);
  await got.go(1);
  await page.clock.runFor(1000);
  assert.match(await page.getByTestId('round').innerText(), /kept, paused at minute 7/);
  await page.getByTestId('round-go-on').click();
  assert.equal(await minuteOfClock(page), 7);
  assert.equal(await cardAt(page), '4');

  await page.clock.runFor(1000);
  await page.clock.fastForward('30:00'); // the lid closed: every timer fires once, half an hour later
  await page.clock.runFor(1000);
  assert.equal(await room(page).getAttribute('data-is'), 'paused');
  assert.equal(await minuteOfClock(page), 7, 'the half hour asleep is not counted');
  assert.equal(await cardAt(page), '4');
  await page.getByTestId('round-pause').click();
  await minutes(page, 13);
  assert.equal(await cardAt(page), '20');
  await page.keyboard.press('f');
  assert.equal(await cardAt(page), '4', 'the facts are one key away for the whole round');
  await page.getByTestId('round-facts-key').click();
  assert.equal(await cardAt(page), '20', 'and the same key goes back');

  // the small way out asks first, and keeps the round
  await page.keyboard.press('Escape');
  await page.getByTestId('round-stay').click();
  await page.getByTestId('round-leave').click();
  await page.getByTestId('round-keep').click();
  assert.equal(await room(page).count(), 0);
  assert.match(await page.getByTestId('round').innerText(), /paused at minute 20/);
  await got.end();
});

test('stopping early, the whole 45 minutes, and the review of both', async () => {
  const got = await open();
  const { page } = got;
  await got.go(2);
  assert.match(await page.getByTestId('round-none').innerText(), /haven't run this round/);
  assert.equal(await page.getByTestId('round-bar').count(), 1, 'the plan alone');
  await got.go(3);
  assert.equal(await page.getByTestId('round-bar').count(), 4, 'the plan and three others');
  assert.equal(await page.getByTestId('round-facts').count(), 0);

  await got.go(1);
  await page.getByTestId('round-start').click();
  await minutes(page, 4);
  await page.keyboard.press(' ');
  await minutes(page, 9);
  await page.keyboard.press(' ');
  await minutes(page, 18);
  await page.getByTestId('round-leave').click();
  await page.getByTestId('round-stop').click();
  assert.match(await page.getByTestId('round-over').innerText(), /That was 31 minutes/);
  assert.equal(await page.getByTestId('round-clock').count(), 0, 'the clock stops being shown');
  assert.equal(await cardAt(page), '29');
  await page.getByTestId('round-close').click();
  assert.match(await page.getByTestId('round-runs').innerText(), /31 minutes/);

  await got.go(2);
  assert.doesNotMatch(await page.getByTestId('round-review').innerText(), /Dov|Lotte|Noor/, 'nobody else on the first review');
  const facts = await page.getByTestId('round-facts').innerText();
  assert.doesNotMatch(facts, /first box/i, 'no mark: it is left out');
  assert.match(facts, /At minute 12 you were in Numbers/);
  assert.match(facts, /spoke at minute 20: you were in Calls and records/);
  assert.match(await page.getByTestId('round-table').textContent(), /Numbers\s*59/);
  assert.equal(await page.getByTestId('round-table').isVisible(), false, 'the table waits behind In words');
  await page.getByTestId('round-words').locator('summary').click();
  assert.equal(await page.getByTestId('round-table').isVisible(), true);
  await got.go(3);
  assert.match(await page.getByTestId('round-table').textContent(), /Numbers\s*592125/);
  assert.equal(await page.getByTestId('round-asked').count(), 0, 'the second review of the same round does not ask again');

  await got.go(1);
  await page.getByTestId('round-start').click();
  await page.clock.runFor(500);
  await page.keyboard.press('b');
  await minutes(page, 46);
  assert.match(await page.getByTestId('round-over').innerText(), /That was 45 minutes/);
  assert.equal(await cardAt(page), '36', 'the last card stands');
  await page.getByTestId('round-close').click();
  await got.go(2);
  assert.equal(await page.getByTestId('round-bar').count(), 3, 'the second round stands beside the first');
  assert.match(await page.getByTestId('round-facts').innerText(), /Your first box\s*minute 0/);
  assert.match(await page.getByTestId('round-earlier').innerText(), /31 min/);
  await got.end();
});

test('read it as a conversation: every card, no clock; a round afterwards is not fresh', async () => {
  const got = await open();
  const { page } = got;
  await page.getByTestId('round-read').click();
  const text = await page.getByTestId('round-reading').innerText();
  for (const m of [0, 4, 20, 29, 36]) assert.match(text, new RegExp(`minute ${m}\\b`, 'i'));
  assert.equal(await room(page).count(), 0);
  await page.getByTestId('round-unread').click();
  assert.match(await page.getByTestId('round-not-fresh').innerText(), /won't be fresh/);
  await page.getByTestId('round-start').click();
  await room(page).waitFor();
  await got.end();
});

test('a drawer of short rounds: no steps, no next step, only the cards', async () => {
  const short = (id, title) => ({ type: 'round', id, title, minutes: 15, cards: [0, 2, 3, 5, 7, 9, 11, 13].map((at) => ({ at, md: `At ${at}.` })) });
  const drawer = { ...TOPIC, screens: [{ id: 's-drawer', title: 'A drawer', blocks: [short('rd-a', 'A rate limiter'), short('rd-b', 'A url shortener')] },
    { id: 's-after', title: 'Afterwards', blocks: [{ type: 'round-review', id: 'rr-a', of: 'rd-a' }] }] };
  const got = await openDesk({ app, topic: drawer, look: 'house', theme: 'light' });
  const { page } = got;
  await page.clock.install();
  await got.go(1);
  assert.equal(await page.getByTestId('round').count(), 2);
  assert.equal(await page.getByTestId('round-steps').count(), 0);
  await page.getByTestId('round-start').nth(1).click();
  await minutes(page, 3.1);
  assert.equal(await cardAt(page), '3');
  assert.equal(await page.getByTestId('round-next').count(), 0);
  assert.equal(await page.getByTestId('round-back').count(), 0);
  assert.equal(await page.getByTestId('round-steps').count(), 0);
  await page.keyboard.press('p');
  await minutes(page, 2);
  await page.getByTestId('round-next').click(); // paused: the large button says go on
  await minutes(page, 13);
  assert.match(await page.getByTestId('round-over').innerText(), /That was 15 minutes/);
  await page.getByTestId('round-close').click();
  await got.go(2);
  assert.match(await page.getByTestId('round-none').innerText(), /haven't run/, 'the other round of the drawer is not this one');
  assert.equal(await page.getByTestId('round-bar').count(), 0);
  await got.end();
});

const LETTERS = { type: 'round', id: 'rd-chairs', title: 'Forty chairs', minutes: 20, from: 'Dr Moll', cards: [{ at: 0, md: 'Can the phones call them back?' }, { at: 6, from: 'Kaya', md: 'Number 23 does not come.' }] };
const DRAWER = { ...TOPIC, screens: [{ id: 's-chairs', title: 'Forty chairs', md: ['Hello,', 'We have forty chairs in the waiting room, and often fifty people. All day long they come to the desk and ask: how long still?', 'I would like to send them out for a coffee, and have their phones call them back. I do not need anything clever. I need chairs.', 'Dr Beatriz Moll, Quayhouse Clinic'].join('\n\n'),
  turn: { type: 'turn', id: 'tn-chairs', form: 'open', prompt_md: 'It is five past ten. Somebody comes in and has 23 people before them. Write the text message that they get. Word for word.', spec: { lines: 8, rubric: [{ id: 'r1', md: 'It says when.' }], model_md: 'You will be seen at about eleven.' } }, blocks: [LETTERS] },
  { id: 's-after', title: 'Afterwards', blocks: [{ type: 'round-review', id: 'rr-chairs', of: 'rd-chairs' }] }] };

test('a letter, a round and an answer to write: the letter left, the answer right and in sight, the round one line over it', async () => {
  for (const look of LOOKS) {
    const got = await openDesk({ app, topic: DRAWER, look, theme: 'light', size: { width: 1280, height: 800 } });
    const { page } = got;
    await page.clock.install();
    await got.go(1);
    assert.match(await page.locator('.d-read').innerText(), /forty chairs/);
    const asks = page.getByTestId('desk-asks');
    const box = await asks.locator('textarea').boundingBox();
    assert.ok(box.y + box.height <= 800, `${look}: the answer box ends at ${box.y + box.height}px`);
    assert.ok(box.x > 500, `${look}: the answer is on the right`);
    const line = await asks.getByTestId('round').boundingBox();
    assert.ok(line.y < box.y && line.height < 120, `${look}: the round is ${line.height}px tall`);
    await got.check(`letter, ${look}`);
    await page.screenshot({ path: `${process.env.SHOTS || tmp('adhy-round-')}/letter-${look}.png` });
    await page.getByTestId('round-read').click();
    assert.match(await page.getByTestId('round-reading').innerText(), /minute 0, dr moll[\s\S]*minute 6, kaya/i);
    await page.getByTestId('round-unread').click();
    await page.getByTestId('round-start').click();
    assert.match(await page.locator('.rd-when').last().innerText(), /^dr moll$/i);
    await minutes(page, 6.1);
    assert.match(await page.getByTestId('round-card').locator('.rd-when').innerText(), /^kaya$/i);
    await page.getByTestId('round-chip').first().click();
    assert.match(await page.getByTestId('round-card').locator('.rd-when').innerText(), /^dr moll, at minute 0$/i);
    await minutes(page, 15);
    await page.getByTestId('round-close').click();
    await got.go(2);
    assert.match(await page.getByTestId('round-cards').innerText(), /Kaya spoke at minute 6/);
    await got.end();
  }
});

test('a pause that moved a card: the review says where it is in a recording', async () => {
  const got = await open();
  const { page } = got;
  await page.getByTestId('round-start').click();
  await minutes(page, 10);
  await page.keyboard.press('p');
  await minutes(page, 6);
  await page.keyboard.press(' ');
  await minutes(page, 36);
  await page.getByTestId('round-close').click();
  await got.go(2);
  assert.match(await page.getByTestId('round-cards').innerText(), /minute 20: you were in Questions\. In a recording left running it is at 26:00/);
  assert.match(await page.getByTestId('round-pauses').innerText(), /minute 10/);
  await got.end();
});

test('the card with the facts fits a laptop window in either look', async () => {
  for (const look of ['house', 'code']) {
    const got = await openDesk({ app, topic: TOPIC, look, theme: 'light', size: { width: 1280, height: 800 } });
    const { page } = got;
    await page.clock.install();
    await got.go(1);
    await page.getByTestId('round-start').click();
    await minutes(page, 4.1);
    const over = await page.locator('.rd-middle').evaluate((el) => el.scrollHeight - el.clientHeight);
    assert.ok(over <= 0, `${look}: the card runs ${over}px past the window`);
    await got.end();
  }
});

test('both blocks are drawn in either look', async () => {
  const got = await open();
  for (const n of [1, 2, 3]) { await got.go(n); await got.both(`screen ${n}`); }
  await got.go(1);
  await got.look(LOOKS[0]);
  await got.end();
});
