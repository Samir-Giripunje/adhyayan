// app/core/demo-base.js: the demos are served in place of a real topic and take only its id and course place from it;
// everything a learner reads is the demo's own, so rewriting the live topic changes no demo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_TEXT, demoBase } from '../../app/core/demo-base.js';
import { demoTopic } from '../../app/core/demo-lesson.js';
import { demoScreens } from '../../app/core/demo-screens.js';
import { picturesTopic } from '../../app/core/demo-pictures.js';
import { flowLesson } from '../content.mjs';

// The live topic rewritten: a screen lesson with new KCs, terms and text (what the pilot did to sd-cache-basics).
const rewritten = () => ({
  ...flowLesson(), exit_ticket: ['sd-cache-basics/exit-1'], version: 4, status: 'drafted', size: 'big', est_min: 38,
  kcs: [{ id: 'kc-new', version: 1, statement: 'Something else.' }], introduces: ['fernly'], glossary: [{ term: 'fernly', md: 'A shop.' }],
  misconceptions: [], anticipated_doubts: [], format: 'design-walkthrough', screens: [{ id: 's-x', title: 'X', md: 'Fernly.' }], recall: [], hook: undefined,
});

test('the demo text is the frozen flow lesson\'s, and only the id and course place come from the base', () => {
  const frozen = flowLesson();
  for (const k of Object.keys(DEMO_TEXT)) assert.deepEqual(DEMO_TEXT[k], frozen[k], k);
  const b = demoBase(rewritten());
  assert.equal(b.id, 'sd-cache-basics');
  assert.equal(b.version, 4);
  assert.deepEqual(b.exit_ticket, ['sd-cache-basics/exit-1']);
  for (const k of ['kcs', 'introduces', 'glossary', 'misconceptions', 'anticipated_doubts', 'size', 'est_min']) assert.deepEqual(b[k], DEMO_TEXT[k], k);
  for (const k of ['format', 'screens', 'recall', 'hook', 'flow', 'title', 'parts']) assert.equal(b[k], undefined, k);
  assert.deepEqual(demoBase(), structuredClone(DEMO_TEXT), 'no base: the demo text alone');
});

test('each demo reads the same on the rewritten live topic as on the frozen one, apart from its place', () => {
  const place = (t) => { const { version, exit_ticket, status, ...rest } = t; return rest; };
  for (const make of [demoTopic, demoScreens, picturesTopic]) {
    assert.deepEqual(place(make(rewritten())), place(make(flowLesson())), make.name);
    assert.doesNotMatch(JSON.stringify(make(rewritten())), /fernly|kc-new/i, make.name);
  }
});
