// The ring with several points a server, on the lesson desk: one switch for all of a server's points, the shares of the
// ring, a chosen key and its three copies, by pointer and by keyboard, in both looks at both sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp } from './harness.js';
import { openDesk, LOOKS, SIZES } from './desk-open.js';

const app = useApp();
const EIGHT = { A: [32, 146, 168, 178, 244, 250, 326, 332], B: [6, 13, 40, 59, 65, 239, 259, 282], C: [1, 51, 70, 114, 189, 225, 299, 315], D: [18, 46, 83, 107, 128, 198, 214, 291] };
const keys = [4, 36, 62, 92, 118, 150, 175, 205, 232, 262, 296, 340].map((pos, i) => ({ id: `k${i + 1}`, pos }));
const tool = (id, params, tasks = []) => ({ type: 'visual', id, widget: 'hash-ring', title: 'Where the keys go', goal_md: 'Switch a server.', alt: 'A ring of servers and keys.', params, tasks });
const TOPIC = {
  id: 'py-running-python', title: 'Points on a ring', status: 'drafted', size: 'small',
  screens: [
    { id: 's-many', title: 'Eight points', blocks: [tool('v-many', { servers: Object.entries(EIGHT).map(([id, points]) => ({ id, points })), keys, copies: 3 },
      [{ id: 't1', prompt: 'Choose k9.', when: { all: [{ var: 'chosen_key', op: '==', value: 'k9' }] }, aha_md: 'Three servers hold it.' }])] },
    { id: 's-one', title: 'One point', blocks: [tool('v-one', { servers: [{ id: 'A', pos: 61 }, { id: 'B', pos: 111 }, { id: 'C', pos: 241 }, { id: 'D', pos: 0 }], keys })] },
  ],
};

test('points, shares, a chosen key and its copies, in both looks', { timeout: 120000 }, async () => {
  for (const size of SIZES) {
    const d = await openDesk({ app, topic: TOPIC, look: LOOKS[0], theme: 'dark', size });
    const { page } = d;
    const shares = () => page.locator('.hr-row').evaluateAll((all) => Object.fromEntries(all.map((e) => [e.dataset.share, e.querySelector('.hr-pct b').textContent])));
    const points = (id) => page.locator(`.hr-server:not(.is-off)[data-server=${id}]`).count();
    const flip = (id) => page.locator(`[data-testid=hr-toggle][data-id=${id}]`).click();
    await d.go(1);
    assert.deepEqual(await shares(), { A: '26%', B: '22%', C: '26%', D: '27%' });
    assert.equal(await points('C'), 8);
    const ring = await page.locator('.hr-svg').evaluate((e) => Math.min(e.clientWidth, e.clientHeight));
    assert.ok(ring >= 380, `the ring is ${ring}px across at ${size.width}`);
    // by keyboard: focus a key and press Space; three different servers, and the points passed over are crossed out
    await page.locator('[data-key=k9]').focus();
    await page.keyboard.press('Space');
    assert.equal(await page.locator('[data-key=k9]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByTestId('hr-kept').innerText(), 'k9 is kept on B, then A, then D. Passed over 3 points of a server that already had it.');
    assert.equal(await page.locator('.hr-pick').count(), 3);
    assert.equal(await page.locator('.hr-skip').count(), 3);
    await page.getByTestId('desk-aha').filter({ hasText: 'Three servers hold it.' }).waitFor();
    await d.both(`chosen ${size.width}`);
    await flip('C');
    assert.equal(await points('C'), 0);
    assert.deepEqual(await shares(), { A: '32%', B: '35%', C: '0%', D: '33%' });
    assert.equal(await page.locator('.hr-was').count(), 32, 'the ring as it started is drawn round the new one');
    assert.equal(await page.locator('[data-share=C] .hr-pct .muted').innerText(), 'was 26%');
    await d.both(`off ${size.width}`);
    await page.getByRole('button', { name: 'Start again' }).click();
    assert.equal(await page.locator('.hr-pick, .hr-was').count(), 0);
    await d.go(2);
    await flip('C');
    assert.deepEqual(await shares(), { A: '17%', B: '14%', C: '0%', D: '69%' });
    await page.locator('[data-key=k5] .hr-hit').click({ force: true });
    assert.equal(await page.getByTestId('hr-kept').innerText(), 'k5 belongs to D, the first server clockwise.');
    assert.deepEqual(d.errors, []);
    await d.end();
  }
});
