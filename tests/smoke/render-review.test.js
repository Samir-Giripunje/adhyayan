// App batch 7, item 8: tools/render-lesson.mjs --review shows, in place and labelled, what "show all" hides (an open
// turn's model answer and follow-up, what each fault reveals, pause questions, the skip offer, each turn's answer).
// The lesson is the frozen demo screen lesson with a fault picture and a pause question added, written as
// sd-cache-basics' topic.json in a temp copy of the fixture content; the plain render of the same lesson has no notes.
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmp, childTmpEnv } from '../tmp.js';
import { REPO, CONTENT, flowLesson } from '../content.mjs';
import { demoScreens } from '../../app/core/demo-screens.js';
import { screenParts } from '../../app/core/screens.js';
import { FAULTS, MEM_DEFAULT } from '../../app/core/demo-pictures.js';

const TOPIC = 'sd-cache-basics';
let content, t;
const render = (out, ...more) => execFileSync(process.execPath, [join(REPO, 'tools', 'render-lesson.mjs'), '--content', content, '--course', 'system-design', '--topic', TOPIC, '--out', out, '--slices', '1200', ...more],
  { encoding: 'utf8', env: { ...process.env, ...childTmpEnv() }, timeout: 120000 });

before(() => {
  content = join(tmp('adhy-render-review-'), 'content');
  cpSync(CONTENT, content, { recursive: true });
  t = structuredClone(demoScreens(flowLesson()));
  t.screens[1].blocks = [...(t.screens[1].blocks || []), structuredClone(FAULTS), structuredClone(MEM_DEFAULT)];
  t.parts = screenParts(t);
  writeFileSync(join(content, 'atlas', 'topics', TOPIC, 'topic.json'), JSON.stringify(t, null, 2));
});

describe('render-lesson --review (item 8)', () => {
  test('the review render shows each hidden thing in place, labelled with when the learner sees it; the plain render shows none', { timeout: 240000 }, () => {
    const out = tmp('adhy-render-out-');
    const log = render(out, '--review');
    const m = /review: (\d+) notes, (\d+) in place/.exec(log);
    assert.ok(m, log);
    assert.equal(m[1], m[2], `every note found its place: ${log}`);
    const files = readdirSync(out).filter((f) => !f.startsWith('.')).sort();
    assert.deepEqual(files, [`${TOPIC}-review-1280.png`, `${TOPIC}-review-1440.png`, `${TOPIC}-review-console.txt`, `${TOPIC}-review-text.txt`, 'slices']);
    assert.ok(readdirSync(join(out, 'slices')).every((f) => /^sd-cache-basics-review-\d\d\.jpg$/.test(f)));
    assert.equal(readFileSync(join(out, `${TOPIC}-review-console.txt`), 'utf8'), 'no errors\n');
    const text = readFileSync(join(out, `${TOPIC}-review-text.txt`), 'utf8');
    const at = (s, from = 0) => { const i = text.indexOf(s, from); assert.ok(i >= 0, `the review text has ${JSON.stringify(s)}`); return i; };
    // the open turn: model answer and follow-up, after its prompt and before the next screen
    const open = t.screens.find((s) => s.turn?.form === 'open');
    const next = t.screens[t.screens.indexOf(open) + 1];
    const prompt = at(open.turn.prompt_md.split('\n')[0].slice(0, 40));
    const model = at('REVIEW · MODEL ANSWER (shown after the learner submits)', prompt);
    at(open.turn.spec.model_md.slice(0, 40), model);
    const follow = at('REVIEW · FOLLOW-UP QUESTION (asked only after the learner submits', model);
    at(open.turn.spec.pushback.md.slice(0, 40), follow);
    assert.ok(follow < at(next.title, prompt), 'the model answer and follow-up sit on their own screen');
    // the fault picture: each fault's outcome and explanation after the picture
    const faults = at('REVIEW · WHAT EACH FAULT REVEALS (each shows only after the learner picks that fault, predicts the outcome and plays the exchange)');
    for (const p of FAULTS.spec.faults.points) at(`Outcome: ${p.outcome}. ${p.md.slice(0, 30)}`, faults);
    // a pause question, labelled just before it; a pause note; the skip offer and its quick check
    const pause = at('REVIEW · PAUSE QUESTION (the picture stops before step 5 and asks this when the learner presses Next; a guess, no marks)');
    assert.ok(at(MEM_DEFAULT.pauses[0].turn.prompt_md.replace(/`/g, '').slice(0, 30), pause) - pause < 200, 'the label sits right before the question');
    at('REVIEW · PAUSE NOTE (the picture stops before step 6');
    const skip = at('REVIEW · SKIP OFFER');
    const sk = t.screens.find((s) => s.skip);
    at(`“${sk.skip.label || 'Know this already? Check and skip ahead'}”`, skip);
    at('Passing it offers', skip);
    // every marked turn's answer; feedback on a guess says no marks
    assert.ok((text.match(/REVIEW · ANSWER AND FEEDBACK \(shown after the learner checks\)/g) || []).length >= 5);
    at('REVIEW · ANSWER AND FEEDBACK (shown after the learner locks in a guess or skips; no marks)');

    const plain = tmp('adhy-render-plain-');
    assert.doesNotMatch(render(plain), /review:/);
    assert.deepEqual(readdirSync(plain).filter((f) => !f.startsWith('.')).sort(), [`${TOPIC}-1280.png`, `${TOPIC}-1440.png`, `${TOPIC}-console.txt`, `${TOPIC}-text.txt`, 'slices']);
    const ptext = readFileSync(join(plain, `${TOPIC}-text.txt`), 'utf8');
    assert.doesNotMatch(ptext, /REVIEW ·/);
    assert.ok(!existsSync(join(plain, `${TOPIC}-review-text.txt`)));
    assert.ok(ptext.length < text.length && ptext.includes(open.turn.prompt_md.split('\n')[0].slice(0, 40)));
  });
});
