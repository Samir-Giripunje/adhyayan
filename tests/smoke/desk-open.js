// Opens a small lesson on the desk of the test app, for the smoke tests of the desk (desk.test.js, desk-work.test.js).
import assert from 'node:assert/strict';
import { openScreen } from './harness.js';
import { guard } from './desk-guard.js';

export const LOOKS = ['house', 'code'];
// Parts that only hold others, or only mark a place: nothing to draw.
export const PLAIN = ['d-page', 'd-run', 'd-ground', 'd-surface', 'd-where-name', 'd-back', 'd-option', 'd-onward', 'd-rows', 'd-long', 'd-block', 'd-niche-edge', 'd-niche-face', 'd-beside', 'd-spot', 'd-editor', 'd-loop', 'd-prose', 'd-small', 'd-scene', 'd-count', 'd-sun', 'd-soft', 'd-guide', 'd-text', 'd-program', 'd-result', 'd-command', 'd-loop-tip', 'd-loop-arc', 'd-loop-down', 'd-seam',
  'd-way-place', 'd-options', 'd-reply', 'd-step', 'd-step-back', 'd-slip-word', 'd-hand', 'd-code-name', 'd-folder-place', 'd-stage-title', 'd-stage-body', 'd-shell-tab', 'd-sends', 'd-shell-notes', 'd-systems', 'd-system-says', 'd-piece', 'd-way-over', 'd-lead-shut',
  'd-asked', 'd-answered-says', 'd-visit', 'd-small-drawing', 'd-sort', 'd-faults', 'd-fault', 'd-item-words', 'd-grid', 'd-one-answer', 'd-typed', 'd-says', 'd-scene-rest', 'd-pause', 'd-mem-part', 'd-rest-here', 'd-pages', 'd-good-in', 'd-sheet-said', 'd-sheet-words', 'd-sheet-signing']; // a word Python does not know gets the plain colour: a name has it already

export const SIZES = [{ width: 1280, height: 720 }, { width: 1440, height: 900 }];

// topic: the lesson · before(page): what else this computer should have, before a screen is opened
export async function openDesk({ app, topic: TOPIC, look, theme, size = SIZES[0], motion = 'reduce', before }) {
  const got = await openScreen(app, theme, '?dev=1#/dev/run', { viewport: size });
  const { page } = got;
  page.setDefaultTimeout(12000);
  await page.emulateMedia({ reducedMotion: motion });
  await page.evaluate(async ([topic, id]) => {
    const store = await import('./app/store.js');
    const { courses } = store.getContent();
    // the small lesson stands in the first course of the test content, in the place of that course's first lesson
    const id0 = courses.ids[0];
    const c = courses.courses[id0];
    const [first, place] = Object.entries(c.course.placements)[0];
    const own = { ...c, course: { ...c.course, placements: { ...c.course.placements, 'py-running-python': place } } };
    store.replaceCourses({ ...courses, courses: { ...courses.courses, [id0]: own }, atlas: { ...courses.atlas, topics: { ...courses.atlas.topics, 'py-running-python': { ...courses.atlas.topics[first], sections: undefined, parts: undefined, recall: [], ...topic } } } });
    store.setSetting('look', id);
  }, [TOPIC, look]);
  await before?.(page);
  // to a screen of the small lesson, with one of the programs of app/views/desk/trials.js in it
  got.go = async (at, trial = '') => {
    await page.evaluate((h) => { location.hash = h; }, `#/dev/desk/${at}/${trial}`);
    await page.waitForFunction((t) => document.querySelector('.d-read h1')?.textContent === t, TOPIC.screens[at - 1].title, { timeout: 6000 })
      .catch(() => { throw new Error(`screen ${at} does not open: ${got.errors.join(' | ') || 'no fault said'}`); });
    await page.waitForFunction((cell) => document.querySelector('.d-page[data-ready]') && (!cell || document.querySelector('.d-page .CodeMirror')), (TOPIC.screens[at - 1].blocks || []).some((b) => b.type === 'code_cell'));
  };
  got.run = async (end = 'error') => {
    await page.keyboard.press('Meta+Enter');
    await page.waitForFunction((e) => document.querySelector('.d-page').dataset.end === e, end);
    await page.waitForTimeout(60);
  };
  return guarded(got);
}

// A page of the desk with the guard at hand: look(id) turns it, check(where) looks at it, both(where) in either look,
// end() says everything that was found on the way in one go.
export function guarded(got) {
  const { page } = got;
  got.look = async (id) => {
    await page.getByTestId(`look-${id}`).click();
    await page.waitForFunction((l) => document.documentElement.dataset.look === l && !('turning' in document.documentElement.dataset), id);
    await page.waitForTimeout(60);
  };
  got.check = async (where) => {
    const found = await page.evaluate(guard, { plain: PLAIN });
    got.wrong.push(...found.map((x) => `${where}: ${x}`));
  };
  got.both = async (where) => { for (const l of LOOKS) { await got.look(l); await got.check(`${where}, ${l}`); } };
  got.wrong = [];
  got.end = async () => {
    assert.deepEqual(got.wrong, [], `\n  ${got.wrong.join('\n  ')}`);
    assert.deepEqual(got.errors, []);
    await got.close();
  };
  return got;
}

// Puts the unit of the test content on the desk, as a unit file that says "page": "desk" does.
export const onTheDesk = (page, courseId, unitId) => page.evaluate(async ([c, u]) => {
  const store = await import('./app/store.js');
  const { courses } = store.getContent();
  const course = courses.courses[c];
  store.replaceCourses({ ...courses, courses: { ...courses.courses, [c]: { ...course, units: { ...course.units, [u]: { ...course.units[u], page: 'desk' } } } } });
}, [courseId, unitId]);

// From wherever he is in a lesson to its end, and out of it: the page that says it is done.
export async function finishLesson(page, courseId, topicId) {
  await page.waitForFunction((x) => { const p = document.querySelector(`.d-page[data-topic="${x}"][data-ready]`); return p && location.hash.endsWith(`/${p.dataset.stop}`); }, topicId);
  await page.evaluate((h) => { location.hash = h; }, `#/c/${courseId}/t/${topicId}/end`);
  await page.locator('.d-page[data-stop="end"][data-ready]').waitFor();
  await page.getByTestId('desk-next').click();
  await page.getByTestId('finished').waitFor();
}
