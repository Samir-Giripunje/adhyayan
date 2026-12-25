// After every step and every switch of the look, the title of the screen is inside the window and is painted. Where
// words ran past the fold and Code showed the lesson's list in the spare room below a card, the whole words column once
// came out empty (Chromium, with that list in a size container): nothing was misplaced, so only the pixels can tell.
// The long screen is one that did it: screen 12 of the lesson on requirements, among 18 short ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, useApp, openScreen } from './harness.js';

const app = useApp();
const TITLES = ["What users do, and how well it must work", "Ask, and each answer becomes a line", "Two more questions fill the card", "Ask what is out, then say it back", "\"Fast\" names no number: latency and p99", "Ask the question that judges both designs", "Measured inside Jotbox, not at the reader", "99.9%: counted by time, or by requests?", "What if 99.9% were counted by requests?", "Never lost: a target with a start and an end", "The create whose reply never comes back", "Ask how big, and what each answer decides", "Two sites with Jotbox's ratio", "When they say \"you decide\"", "A limit on creates", "The card", "Checking a design against the card", "A fresh product: ask, then write the lines", "The card, and what comes next"];
const WORDS = "The card now says what Jotbox does and how well, but not how much. The same lines fit a site with a hundred readers and one with millions, and those need very different designs. So you ask four sizing questions, and each answer decides something later.\n\n1. **\"How many people use Jotbox each day?\"** \"5 million.\" It gives the rough numbers, so how many machines.\n2. **\"How many new pastes a day?\"** \"1 million.\" It says how fast storage grows.\n3. **\"How many reads for each new paste?\"** \"About 10.\" It says which path to design hardest.\n4. **\"How big is a paste, and is there a limit?\"** \"It averages 10 KB, and over 1 MB is refused.\" It settles the storage per paste, and what to refuse.\n\nThe first three become **N4**, the last becomes **N5**, and F1 is finished: a paste may hold up to 1 MB.\n\nThe third answer deserves a closer look. Ten reads for every new paste means that, of every 11 requests counted (reads plus creates), 10 are reads: about 91%. A day of 1 million creates brings about 10 million reads. So the read path, the route a read takes to its paste, carries almost all the work, and it is the path to design hardest. Notice what the ratio does not say: what to add to that path. The next screen shows why.";
const CARD = {"type": "paper", "form": "card", "title": "The Jotbox card", "lines": [{"head": "What it does"}, {"id": "f1", "label": "F1", "md": "Anyone pastes text (up to 1 MB), picks an expiry (30 days, or \"never\" if signed in) and a visibility (public or unlisted), and gets a short link", "new": true}, {"id": "f2", "label": "F2", "md": "Anyone with the link reads the paste, until it expires"}, {"id": "f3", "label": "F3", "md": "A signed-in user lists their own pastes, newest first"}, {"id": "f4", "label": "F4", "md": "Anyone browses the recent public pastes, newest first"}, {"head": "Out of scope"}, {"id": "not", "label": "Not", "md": "Editing a paste, syntax highlighting, search, deleting a paste"}, {"head": "How well it must work"}, {"id": "n1", "label": "N1", "md": "Reads are available 99.9% of the time", "new": true}, {"id": "n2", "label": "N2", "md": "99 of every 100 reads finish within 200 ms, measured inside Jotbox"}, {"id": "n3", "label": "N3", "md": "A paste, once its create succeeds, is never lost before it expires"}, {"id": "n4", "label": "N4", "md": "5 million daily users; 1 million new pastes a day; about 10 reads per write", "new": true}, {"id": "n5", "label": "N5", "md": "A paste averages 10 KB; the largest is 1 MB", "new": true}]};
const BASE = readJson('atlas/topics/sd-dns/topic.json');
const TOPIC = { ...BASE, format: 'predict-step', parts: undefined, answer: undefined, example: undefined, how: undefined, check: undefined, visual: undefined, deeper: [],
  screens: TITLES.map((title, i) => (i === 11 ? { id: 's-long', title, md: WORDS, blocks: [CARD] } : { id: `s-short-${i + 1}`, title, md: 'A short screen.' })) };

for (const size of [{ width: 1280, height: 800 }, { width: 1440, height: 900 }]) {
  test(`${size.width}x${size.height}: the title is painted after every step and every switch of the look`, async () => {
    const d = await openScreen(app, 'dark', `#/c/system-design/t/${TOPIC.id}/11`, { viewport: size, look: 'code', setup: (c) => c.route(`**/atlas/topics/${TOPIC.id}/topic.json`, (r) => r.fulfill({ json: TOPIC })) });
    const { page } = d;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const blank = [];
    const look = async (l) => { await page.getByTestId(`look-${l}`).click(); await page.waitForFunction((x) => document.documentElement.dataset.look === x && !('turning' in document.documentElement.dataset), l); };
    const painted = async (where) => {
      await page.waitForTimeout(500);
      const box = await page.locator('.d-read h1').boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= size.height, `${where}: the title is in the window`);
      // (an empty patch of that size is a few hundred bytes of PNG; words are thousands)
      if ((await page.screenshot({ clip: box })).length < 900) blank.push(where);
    };
    for (const i of [12, 13, 12]) {
      await page.evaluate((h) => { location.hash = h; }, `#/c/system-design/t/${TOPIC.id}/${i}`);
      await page.waitForFunction((t) => document.querySelector('.d-read h1')?.textContent === t, TITLES[i - 1]);
      await painted(`screen ${i}, code`);
      await look('house');
      await painted(`screen ${i}, to house`);
      await look('code');
      await painted(`screen ${i}, back to code`);
    }
    assert.deepEqual(blank, []);
    assert.deepEqual(d.errors, []);
    await d.close();
  });
}
