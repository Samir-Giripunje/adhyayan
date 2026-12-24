// tools/render-lesson.mjs: one lesson as pictures, screen by screen, and with --review also what it shows only once the
// learner acts. The lesson is the frozen demo screen lesson with a fault picture and a pause question added, written as
// sd-cache-basics' topic.json in a temp copy of the fixture content.
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmp, childTmpEnv } from '../tmp.js';
import { REPO, CONTENT, flowLesson } from '../content.mjs';
import { demoScreens } from '../../app/core/demo-screens.js';
import { screenParts } from '../../app/core/screens.js';
import { FAULTS, MEM_DEFAULT } from '../../app/core/demo-pictures.js';

const TOPIC = 'sd-cache-basics';
let content, t;
const render = (out, ...more) => execFileSync(process.execPath, [join(REPO, 'tools', 'render-lesson.mjs'), '--content', content, '--course', 'system-design', '--topic', TOPIC, '--out', out, ...more],
  { encoding: 'utf8', env: { ...process.env, ...childTmpEnv() }, timeout: 120000 });

before(() => {
  content = join(tmp('adhy-render-review-'), 'content');
  cpSync(CONTENT, content, { recursive: true });
  t = structuredClone(demoScreens(flowLesson()));
  t.screens[1].blocks = [...(t.screens[1].blocks || []), structuredClone(FAULTS), structuredClone(MEM_DEFAULT)];
  t.parts = screenParts(t);
  writeFileSync(join(content, 'atlas', 'topics', TOPIC, 'topic.json'), JSON.stringify(t, null, 2));
});

describe('render-lesson', () => {
  test('every screen in the order of the lesson, as it opens and after the answer; --review adds what only shows later, behind its screen', { timeout: 240000 }, () => {
    const out = tmp('adhy-render-out-');
    const log = render(out, '--review');
    const count = Number(/\((\d+) page errors, (\d+) slices\)/.exec(log)[2]);
    assert.match(log, /review: \d\d+ notes/);
    const files = readdirSync(out).filter((f) => !f.startsWith('.')).sort();
    assert.deepEqual(files, [`${TOPIC}-review-1280.png`, `${TOPIC}-review-1440.png`, `${TOPIC}-review-console.txt`, `${TOPIC}-review-text.txt`, 'slices']);
    assert.equal(readFileSync(join(out, `${TOPIC}-review-console.txt`), 'utf8'), 'no errors\n');
    assert.deepEqual(readdirSync(join(out, 'slices')).sort(), Array.from({ length: count }, (_, i) => `${TOPIC}-review-${String(i + 1).padStart(2, '0')}.jpg`));

    const text = readFileSync(join(out, `${TOPIC}-review-text.txt`), 'utf8');
    const heads = [...text.matchAll(/^━━ \d\d · (.+)$/gm)].map((m) => m[1]);
    assert.equal(heads.length, count);
    assert.deepEqual(heads.filter((h) => !/ \((afterwards|what only shows later)\)$/.test(h)).filter((h) => t.screens.some((s) => s.title === h)), t.screens.map((s) => s.title), 'each screen, in its order');
    const part = (title, kind) => text.split(/^━━ \d\d · /m).find((x) => x.startsWith(`${title}${kind ? ` (${kind})` : ''}\n`)) || '';
    const has = (where, what) => assert.ok(where.includes(what), `${JSON.stringify(what)} in ${where.slice(0, 60)}`);

    // sentences of his own: the model answer only afterwards
    const open = t.screens.find((s) => s.turn?.form === 'open');
    const model = [].concat(open.turn.spec.model_md)[0].slice(0, 40);
    assert.ok(!part(open.title).includes(model), 'not before he has written');
    has(part(open.title, 'afterwards'), model);
    const later = part(open.title, 'what only shows later');
    has(later, 'REVIEW · MODEL ANSWER (shown after the learner submits)');
    has(later, open.turn.spec.pushback.md.slice(0, 40));
    // a picture with faults, and one that goes step by step and asks on the way
    const screen = t.screens[1];
    has(part(screen.title, 'afterwards'), `${MEM_DEFAULT.title}, step by step:`);
    const notes = part(screen.title, 'what only shows later');
    for (const p of FAULTS.spec.faults.points) has(notes, `Outcome: ${p.outcome}. ${p.md.slice(0, 30)}`);
    has(notes, 'REVIEW · PAUSE QUESTION (the picture stops before step 5 and asks this when the learner presses Next; a guess, no marks)');
    has(notes, MEM_DEFAULT.pauses[0].turn.prompt_md.replace(/`/g, '').slice(0, 30));
    has(text, 'REVIEW · PAUSE NOTE (the picture stops before step 6');
    // the skip offer, and every question's feedback
    const sk = t.screens.find((s) => s.skip);
    has(part(sk.title, 'what only shows later'), `“${sk.skip.label || 'Know this already? Check and skip ahead'}”`);
    assert.ok((text.match(/REVIEW · ANSWER AND FEEDBACK \(shown after the learner checks\)/g) || []).length >= 5);

    const plain = tmp('adhy-render-plain-');
    assert.doesNotMatch(render(plain, '--look', 'code', '--night'), /review:/);
    assert.deepEqual(readdirSync(plain).filter((f) => !f.startsWith('.')).sort(), [`${TOPIC}-1280.png`, `${TOPIC}-1440.png`, `${TOPIC}-console.txt`, `${TOPIC}-text.txt`, 'slices']);
    assert.doesNotMatch(readFileSync(join(plain, `${TOPIC}-text.txt`), 'utf8'), /REVIEW ·/);
  });
});
