// Screen lessons (app/core/screens.js): the shape a topic opts into with `format` and `screens`, next to the flow lesson.
// The demo (app/core/demo-screens.js) is a correct lesson to copy: it validates, passes every G1 row, the Referee's
// author gates and the Python run. Then each gate the Referee runs on screens, the reveal rule, sittings, the skip
// check, carried answers, system tabs, the block ids the tutor's notes anchor to, and the text the tutor reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validator, diagramValidator } from '../../tools/node.mjs';
import { demoScreens, SCREENS, SYSTEMS_TTL, PLAN, CELL_RATIO } from '../../app/core/demo-screens.js';
import { demoTopic } from '../../app/core/demo-lesson.js';
import { FORMATS, FORMAT_IDS, compactCarried, formatAdvice, SCREEN_SANITY, isScreens, screenParts, screenLayout, sittingsOf, sittingAt, revealIssues, carriedTurns, carriedText, variantFor, guessSystem, covers, screenBlocks, screensMinutes, saysLastTime } from '../../app/core/screens.js';
import { lessonReport, screenChecks, systemsIssues } from '../../app/core/stock.js';
import { isFlow, isV2, lessonLayout, readingMinutes } from '../../app/core/lesson.js';
import { mergeLesson, lessonText } from '../../app/core/referee.js';
import { blockText } from '../../app/core/tutor.js';
import { lessonGates, lessonSha, lessonCellFailures, textDiagrams } from '../../tools/referee.mjs';
import { flowLesson } from '../content.mjs';

const base = flowLesson(); // the frozen flow lesson (tests/fixtures/lessons), never the live topic
const ctx = { validate: diagramValidator(), exists: () => true };
const demo = () => demoScreens(base);
const rows = (t) => Object.fromEntries(lessonReport(t, ctx).map((r) => [r.id, r]));
const failing = (t) => lessonReport(t, ctx).filter((x) => !x.ok).map((x) => `${x.id}: ${x.detail}`);
const row = (t, id) => rows(t)[id];
const with_ = (fn) => { const t = structuredClone(demo()); fn(t); return { ...t, parts: screenParts(t) }; };
const has = (list, re) => list.some((m) => re.test(m));

test('the old shapes are untouched: a flow lesson and an answer-first lesson keep their rows and layout', () => {
  const flow = demoTopic(base);
  assert.deepEqual(failing(flow), []);
  assert.ok(!lessonReport(flow, ctx).some((r) => ['format', 'screens', 'reveal', 'sittings'].includes(r.id)));
  assert.ok(lessonLayout(flow, flow.parts[0].beats).flow);
  assert.equal(lessonLayout(flow, flow.parts[0].beats).screens, undefined);
  assert.equal(isScreens(base), false);
});

test('the Referee takes a screen lesson from a stub; a topic that names a format must come back as screens', () => {
  const IDENTITY = ['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'];
  const stub = (over = {}) => ({ ...Object.fromEntries(IDENTITY.map((k) => [k, structuredClone(base[k])])), status: 'stub', ...over });
  const { parts, schema, id, version, title, size, est_min, kcs, mode_hint, requires, suggests, confusable_with, introduces, uses, problem_ideas, sources, mode, exit_ticket, status, provenance, ...authored } = demo();
  const ok = lessonGates(stub(), authored, { job: 'lesson-x', ctx });
  assert.deepEqual(ok.failures, []);
  assert.deepEqual(ok.merged.parts, screenParts(ok.merged));
  assert.equal(ok.merged.format, 'design-walkthrough');
  assert.match(lessonGates(stub({ format: 'tinker-lab' }), { hook: base.hook, answer: base.answer, flow: base.flow }, { job: 'x', ctx }).failures[0], /^G1 format: this topic is a tinker-lab screen lesson/);
  assert.match(lessonGates(stub(), { ...authored, format: 'lecture' }, { job: 'x', ctx }).failures[0], /^G1 format: format "lecture" is not one of predict-step/);
  assert.match(lessonGates(stub(), { ...authored, hook: base.hook }, { job: 'x', ctx }).failures[0], /^G1 format: a screen lesson does not write \/hook/);
  assert.match(lessonGates(stub(), { ...authored, screens: [{ ...SCREENS[0], blocks: 'a chart' }, ...SCREENS.slice(1)] }, { job: 'x', ctx }).failures[0], /^G0 shape \/screens\/0\/blocks: must be a list/);
  const fenced = { ...authored, screens: [{ ...SCREENS[0], md: 'Look:\n\n```text\n+--+\n```' }, ...SCREENS.slice(1)] };
  assert.deepEqual(textDiagrams(fenced), ['screen 1 md']);
  // a merged screen lesson validates; the stub's identity is kept
  const m = mergeLesson(stub(), { ...authored, title: 'Renamed' }, { job: 'x' });
  assert.equal(m.title, base.title);
  assert.deepEqual(validator()('topic', m), []);
});

test('the schema: screens need a format and never carry the other shapes\' fields; a screen lesson\'s recap is optional', () => {
  const v = (t) => validator()('topic', t);
  const t = demo();
  const { format, ...noFormat } = t;
  assert.ok(v(noFormat).some((e) => /format/.test(e)));
  assert.ok(v({ ...t, hook: base.hook }).length > 0);
  const { recap, ...noRecap } = t;
  assert.deepEqual(v({ ...noRecap, parts: screenParts(noRecap) }), []);
  assert.ok(v({ ...base, format: 'tinker-lab' }).length > 0, 'a flow lesson has no format');
  assert.ok(v({ ...t, screens: [{ ...SCREENS[0], id: 's-recall' }, ...SCREENS.slice(1)] }).length > 0, 's-recall… is reserved');
  const { recap: r2, ...flowNoRecap } = base;
  assert.ok(v(flowNoRecap).some((e) => /recap/.test(e)), 'a written flow lesson still needs its recap');
});

test('each format: its screen range, its sittings and its signature', () => {
  assert.equal(FORMAT_IDS.length, 13);
  for (const [id, f] of Object.entries(FORMATS)) {
    assert.ok(f.screens[0] >= 2 && f.screens[1] <= 32 && f.screens[0] < f.screens[1], id);
    assert.equal(typeof f.needs, 'function', id);
  }
  const t = demo();
  const fmt = (format, fn = () => {}) => row(with_((x) => { x.format = format; fn(x); }), 'format');
  // the range is advice: ten screens in a Clear explanation pass, with a warning (item 9)
  const ce = fmt('clear-explanation');
  assert.equal(ce.ok, true);
  assert.match(ce.detail, /10 screens \(usually 2–6\).*warning: 10 screens: a Clear explanation lesson usually has 2–6\. This is a warning, not a cap/);
  assert.match(fmt('fluency-drill', (x) => { for (const s of x.screens) if (s.turn?.form === 'pick') delete s.turn; }).detail, /needs reps: at least five marked questions/);
  assert.match(fmt('model-explorer').detail, /needs a widget to explore/);
  assert.match(fmt('protocol-stepper', (x) => { x.screens[9].blocks.shift(); }).detail, /needs a sequence, flow or architecture picture that opens at step 1/);
  assert.equal(fmt('tinker-lab').ok, true, 'a code cell with a check');
  assert.equal(fmt('do-along-terminal').ok, true, 'a systems block');
  assert.equal(fmt('predict-step').ok, true, 'a guess screen');
  assert.equal(fmt('diagnosis-clinic').ok, true, 'a code cell and marked questions');
  const noOpen = fmt('design-walkthrough', (x) => { x.screens[7].turn = { ...x.screens[8].turn, id: 'tn-z' }; });
  assert.match(noOpen.detail, /needs the learner decides and says it/);
  // a third sitting in a two-sitting format is a warning too (item 13), never a failure
  const three = with_((x) => { x.format = 'tinker-lab'; x.screens[3].sitting = { title: 'Three' }; });
  assert.equal(row(three, 'sittings').ok, true);
  assert.match(row(three, 'format').detail, /warning: 3 sittings: a Tinker lab lesson usually has at most 2/);
  assert.doesNotMatch(fmt('design-walkthrough', (x) => { x.screens.length = 7; x.screens[6].blocks.splice(0, 1); }).detail, /screens \(a Design walkthrough lesson has/, 'the screen range is no longer a failure');
  // no total word cap and no step cap: a long lesson within the format's range is fine
  const long = with_((x) => { for (let i = 0; i < 12; i++) x.screens.push({ id: `s-more-${i}`, title: `More ${i}`, md: 'word '.repeat(150) }); });
  assert.equal(row(long, 'format').ok, true);
  assert.equal(row(long, 'screens').ok, true);
});

test('items 9 and 13: the format\'s screen range and sitting count are warnings; only a runaway lesson is refused', () => {
  const t = demo();
  assert.deepEqual(formatAdvice(t), []);
  const big = JSON.parse(JSON.stringify(t));
  big.format = 'design-walkthrough';
  for (let i = 0; i < 30; i++) big.screens.push({ id: `s-extra-${i}`, title: `Extra ${i}`, md: 'A line.' });
  assert.equal(big.screens.length, 40);
  assert.match(formatAdvice(big)[0], /^40 screens: a Design walkthrough lesson usually has 8–32/);
  const five = JSON.parse(JSON.stringify(big));
  [12, 20, 28, 36].forEach((i, k) => { five.screens[i].sitting = { title: `Part ${k + 3}`, recap_md: 'Last time.' }; }); // the demo's own second sitting starts at screen 7
  assert.equal(sittingsOf(five).length, 6);
  assert.ok(formatAdvice(five).some((m) => /^6 sittings: a Design walkthrough lesson usually has at most 3/.test(m)));
  const fiveRows = lessonReport(five, ctx);
  assert.equal(fiveRows.find((r) => r.id === 'sittings').ok, true, 'six sittings do not fail the sittings row');
  assert.equal(fiveRows.find((r) => r.id === 'format').ok, true, 'forty screens do not fail the format row');
  assert.equal(SCREEN_SANITY.screens, 60);
  const runaway = JSON.parse(JSON.stringify(t));
  for (let i = 0; i < 70; i++) runaway.screens.push({ id: `s-run-${i}`, title: `Run ${i}`, md: 'A line.' });
  assert.match(lessonReport(runaway, ctx).find((r) => r.id === 'format').detail, /screens \(a screen lesson has 1–60/);
});

test('per-piece limits: screen md, after_md, titles, options, blocks, two new words per screen', () => {
  const issue = (fn) => row(with_(fn), 'screens').detail;
  assert.match(issue((x) => { x.screens[1].md = 'word '.repeat(301); }), /screen 2 “What a hit and a miss cost”: md is 301 words \(at most 300\)/);
  assert.match(issue((x) => { x.screens[0].after_md = 'word '.repeat(251); }), /after_md is 251 words \(at most 250\)/);
  assert.match(issue((x) => { x.screens[9].after_md = 'Shown later.'; }), /has after_md but no turn/);
  assert.match(issue((x) => { x.screens[0].title = 'word '.repeat(11); }), /title is 11 words \(at most 10\)/);
  assert.match(issue((x) => { x.screens[1].turn.spec.options[0].md = 'word '.repeat(51); }), /option a is 51 words \(at most 50\)/);
  assert.match(issue((x) => { x.screens[1].blocks.push(...Array.from({ length: 9 }, () => ({ type: 'callout', kind: 'tip', md: 'x' }))); }), /11 blocks \(at most 10\)/);
  assert.match(issue((x) => { x.screens[1].blocks.push({ type: 'poem', md: 'x' }); }), /block type "poem"/);
  assert.match(issue((x) => { x.screens[9].blocks.shift(); x.screens[9].layout = 'columns'; }), /layout columns puts blocks side by side: it needs two or more/);
  assert.match(issue((x) => { x.screens[0].introduces = ['cache hit', 'cache miss', 'cache hit ratio']; x.screens[2].introduces = []; }), /introduces 3 new terms \(at most 2 per screen\)/);
  assert.match(issue((x) => { x.screens[2].introduces = []; }), /“cache hit ratio” \(topic introduces\) is not introduced on any screen/);
  assert.match(issue((x) => { x.screens[2].introduces = ['cache hit ratio', 'cache hit']; }), /“cache hit” is introduced on two screens/);
  assert.match(issue((x) => { x.screens[1].id = 's-the-slow-page'; }), /screen id s-the-slow-page is used twice/);
  assert.match(issue((x) => { x.screens[0].guess = true; x.screens[0].turn = { ...x.screens[3].turn }; }), /a guess is a pick or a slider, not fill/);
  assert.match(row(with_((x) => { x.screens[0].turn.prompt_md = 'word '.repeat(81); }), 'turn').detail, /screen 1 “Why the second visit is fast”: turn tn-guess-first: prompt is 81 words/);
});

test('the reveal rule: a screen must not show the answer to its own question', () => {
  const r = (s) => revealIssues(s);
  const pick = (md, right) => ({ title: 'X', md, turn: { type: 'turn', id: 'tn-x', form: 'pick', prompt_md: 'Which?', spec: { options: [{ id: 'a', md: right, correct: true }, { id: 'b', md: 'Something else entirely' }] } } });
  assert.match(r(pick('The answer is that the read goes to the database.', 'the read goes to the database'))[0], /md shows the right choice/);
  assert.deepEqual(r(pick('Either the read goes to the database or something else entirely.', 'the read goes to the database')), [], 'both choices named: nothing given away');
  assert.deepEqual(r({ ...pick('x', 'the read goes to the database'), after_md: 'Yes: the read goes to the database.' }), [], 'after_md is shown after');
  const num = (md, answer = 2000) => ({ title: 'X', md, turn: { type: 'turn', id: 'tn-n', form: 'number', prompt_md: 'How many?', spec: { typed: true, answer, unit: 'reads/s' } } });
  assert.match(r(num('About 2,000 reads a second reach it.'))[0], /shows the answer, 2,000/);
  assert.match(r(num('About 2000 reads a second reach it.'))[0], /the answer, 2,000/);
  assert.deepEqual(r(num('20,000 reads a second, 90% hits.')), [], '20,000 is not 2,000');
  assert.deepEqual(r(num('One read in 4.', 4)), [], 'small whole numbers are too common to judge');
  const out = { title: 'X', blocks: [{ type: 'code_cell', id: 'cc-a', lang: 'python', code: 'print(1 + 1)', readonly: true }], turn: { type: 'turn', id: 'tn-o', form: 'output', prompt_md: 'What prints?', spec: { lang: 'python', code: 'print(1 + 1)', answer: '2' } } };
  assert.match(r(out)[0], /the same code as a cell the learner can run/);
  const fill = { title: 'X', md: 'Divide hits by reads.', turn: { type: 'turn', id: 'tn-f', form: 'fill', prompt_md: 'Fill it.', spec: { text: '{{1}} ÷ reads', blanks: [{ id: '1', answer: 'hits' }] } } };
  assert.match(r(fill)[0], /blank 1's answer \("hits"\)/);
  const t = with_((x) => { x.screens[4].md = 'At 90%, 2,000 reads a second reach the database.'; });
  assert.match(row(t, 'reveal').detail, /screen 5 “What reaches the database”: md shows the answer, 2,000/);
});

test('sittings: where each starts, the screens in each, a "last time" recap only on a later sitting', () => {
  const t = demo();
  assert.deepEqual(sittingsOf(t).map(({ n, title, from, to }) => [n, title, from, to]), [[1, 'Hits and misses', 0, 5], [2, 'Design a cache', 6, 9]]);
  assert.equal(sittingAt(t, 7).n, 2);
  assert.match(sittingsOf(t)[1].recap_md, /^A hit costs 1 ms/);
  const sit = (fn) => row(with_(fn), 'sittings').detail;
  assert.match(sit((x) => { x.screens[8].sitting = { title: 'Short' }; }), /sitting 2 has 2 screens \(3–16\)/);
  assert.match(sit((x) => { x.screens[0].sitting = { title: 'One', recap_md: 'Nothing yet.' }; }), /sitting 1 has recap_md/);
  assert.match(sit((x) => { x.screens[6].sitting = { title: 'word '.repeat(9) }; }), /title is 9 words \(at most 8\)/);
  assert.equal(screensMinutes(t), readingMinutes(t));
  assert.ok(screensMinutes(t) >= 5);
});

test('recall: 1–3 questions, never marked, never carried; they come before screen 1', () => {
  const rc = (fn) => row(with_(fn), 'recall');
  assert.match(rc((x) => { x.recall = [...x.recall, ...x.recall.map((b) => ({ ...b, id: `${b.id}-2` }))]; }).detail, /recall has 4 questions \(1–3\)/);
  assert.match(rc((x) => { x.recall[0].carry = 'Mine'; }).detail, /recall tn-recall-fastest carries/);
  assert.match(row(with_((x) => { x.recall[0] = { ...SCREENS[3].turn, id: 'tn-recall-fill' }; }), 'turn').detail, /recall 1: turn tn-recall-fill: a guess must be a pick or a number turn/);
  assert.equal(row(with_((x) => { delete x.recall; }), 'recall').detail, 'no recall');
  const L = screenLayout(demo(), demo().parts[0].beats);
  assert.deepEqual(L.recall.map((x) => x.id), ['blk-sd-cache-basics-recall-01', 'blk-sd-cache-basics-recall-02']);
});

test('"you know this": the skip check jumps at least two screens ahead within the sitting, and is a marked question', () => {
  const sk = (fn) => row(with_(fn), 'screens').detail;
  assert.match(sk((x) => { x.screens[2].skip.to = 's-nowhere'; }), /skip.to "s-nowhere" is not a screen id/);
  assert.match(sk((x) => { x.screens[2].skip.to = 's-ratio-words'; }), /must be at least two screens later/);
  assert.match(sk((x) => { x.screens[2].skip.to = 's-write-plan'; }), /is in another sitting/);
  assert.match(sk((x) => { x.screens[2].skip.turn = PLAN; }), /a skip check is a marked question .* not open/);
  assert.match(sk((x) => { delete x.screens[2].skip.turn; }), /skip needs a turn/);
  const L = screenLayout(demo(), demo().parts[0].beats);
  assert.deepEqual(L.steps[2].skip, { id: 'blk-sd-cache-basics-hit-ratio-05', block: SCREENS[2].skip.turn, to: 's-count-in-code', label: 'Know hit ratios? Check and skip ahead' });
});

test('carried answers: labelled turns, shown again on later screens as the learner wrote them', () => {
  const t = demo();
  assert.deepEqual(carriedTurns(t).map((x) => [x.turn.id, x.screen, x.label]), [['tn-db-load', 4, 'Database load at a 90% hit ratio'], ['tn-cache-plan', 7, 'Your cache plan']]);
  const load = SCREENS[4].turn;
  assert.equal(carriedText(load, { v: '2k', s: 'right', n: 1 }), '2k reads/s');
  assert.equal(carriedText(load, { v: '2000 reads/s', s: 'right', n: 1 }), '2000 reads/s');
  assert.equal(carriedText(load, { v: '', s: 'idle', n: 0 }), null);
  assert.equal(carriedText(PLAN, { v: { text: 'Cache by id.', again: 'Checkout reads the DB.', ticks: {} }, s: 'idle', n: 1 }), 'Cache by id.\n\nThen: Checkout reads the DB.');
  assert.equal(carriedText(SCREENS[1].turn, { v: 'b', s: 'right', n: 1 }), '21 ms: the check, then the database');
  const cr = (fn) => row(with_(fn), 'screens').detail;
  assert.match(cr((x) => { x.screens[8].blocks[0].turns = ['tn-price-change']; }), /tn-price-change is not a carried turn \(one with carry\) on an earlier screen/);
  assert.match(cr((x) => { x.screens[6].blocks.unshift({ type: 'carried', turns: ['tn-cache-plan'] }); }), /tn-cache-plan is not a carried turn/);
  assert.match(cr((x) => { x.screens[8].blocks[0].turns = []; }), /a carried block lists 0 turns \(1–6\)/);
});

test('system tabs: one variant per system, the learner\'s first, every learner system covered', () => {
  assert.deepEqual(systemsIssues(SYSTEMS_TTL), []);
  assert.equal(variantFor(SYSTEMS_TTL, 'linux').system, 'mac-linux');
  assert.equal(variantFor(SYSTEMS_TTL, 'windows-ps').system, 'windows-ps');
  assert.ok(covers('windows', 'windows-cmd') && !covers('mac', 'linux'));
  assert.equal(guessSystem({ platform: 'Win32', userAgent: '' }), 'windows-cmd');
  assert.equal(guessSystem({ platform: 'MacIntel', userAgent: '' }), 'mac');
  assert.equal(guessSystem({ platform: 'Linux x86_64', userAgent: '' }), 'linux');
  const two = { ...SYSTEMS_TTL, variants: SYSTEMS_TTL.variants.slice(0, 2) };
  assert.ok(has(systemsIssues(two), /no variant for Windows PowerShell/));
  assert.ok(has(systemsIssues({ ...SYSTEMS_TTL, variants: [...SYSTEMS_TTL.variants, { system: 'beos', blocks: [{ type: 'code', lang: 'bash', code: 'x' }] }] }), /system "beos"/));
  assert.ok(has(systemsIssues({ ...SYSTEMS_TTL, variants: [SYSTEMS_TTL.variants[0], { ...SYSTEMS_TTL.variants[0] }, SYSTEMS_TTL.variants[2]] }), /system mac-linux is listed twice/));
  assert.ok(has(systemsIssues({ ...SYSTEMS_TTL, variants: SYSTEMS_TTL.variants.map((v) => ({ ...v, blocks: [CELL_RATIO] })) }), /holds a code_cell block \(code or callout only\)/));
  assert.ok(validator()('topic', with_((x) => { x.screens[6].blocks[0].variants[0].system = 'macos'; })).length > 0, 'the schema knows the systems');
  assert.match(blockText(SYSTEMS_TTL), /Windows PowerShell:\nIn PowerShell:\n```text\n\$env:CACHE_TTL = "60"/);
});

test('block ids are stable: they derive from screen ids, so a revision that keeps a screen keeps its notes', () => {
  const t = demo();
  const ids = t.parts[0].beats[0].blocks.map((b) => b.id.replace('blk-sd-cache-basics-', ''));
  assert.deepEqual(ids.slice(0, 9), ['recall-01', 'recall-02', 'the-slow-page-01', 'the-slow-page-03', 'the-slow-page-04', 'hit-or-miss-01', 'hit-or-miss-11', 'hit-or-miss-12', 'hit-or-miss-03']);
  assert.ok(ids.includes('hit-ratio-05'), 'the skip check');
  assert.ok(ids.includes('ttl-by-system-11') && ids.includes('check-plan-11'));
  assert.equal(ids.at(-1), 'recap-01');
  const moved = with_((x) => { [x.screens[3], x.screens[4]] = [x.screens[4], x.screens[3]]; });
  const idOf = (tt, sid) => screenLayout(tt, tt.parts[0].beats).steps.find((s) => s.id === sid).turn.id;
  assert.equal(idOf(moved, 's-what-reaches-the-db'), idOf(t, 's-what-reaches-the-db'));
  assert.deepEqual(screenBlocks(t).filter((x) => x.block.type === 'code').length, 3, 'nested systems code blocks are found');
  assert.notEqual(lessonSha(t), lessonSha(with_((x) => { x.screens[0].after_md += ' Really.'; })));
  assert.notEqual(lessonSha(t), lessonSha(with_((x) => { x.format = 'tinker-lab'; })));
  assert.notEqual(lessonSha(t), lessonSha(with_((x) => { x.recall[0].prompt_md = 'Changed?'; })));
});

test('the text the tutor and the critic read: every screen in order, sittings, recall; answers only for the critic', () => {
  const t = demo();
  const novice = lessonText(t);
  const heads = ['Format: Design walkthrough', '## Quick recall (no marks, can be skipped)', '## Screen 1: Why the second visit is fast', '(After the learner answers) Only the first reader waits',
    '(Then, once that is answered) Your turn: Four reads', '(After the learner answers that) The one miss takes 21', '## Screen 3: Hit ratio', '(“You know this” check: passing it skips to Count hits in code)', '## To remember from part 1', 'Pitfall: Leaving out the 1 ms check', '# Sitting 2: Design a cache', 'Last time: A hit costs 1 ms', 'Commands for each system', '## Screen 8: Your plan for the product page', 'Names what is cached', "The learner's own earlier answers are shown here again (“Your answers so far”)", '## To remember\n'];
  let at0 = -1;
  for (const h of heads) { const i = novice.indexOf(h, at0 + 1); assert.ok(i > at0, `${h} after the previous heading\n${novice}`); at0 = i; }
  assert.doesNotMatch(novice, /ref\.ratio|len\(reads\)/, 'never the solution');
  const critic = lessonText(t, { answers: true });
  assert.match(critic, /Answer: 2,000/);
  assert.ok(critic.length > novice.length);
});

test('screen layout: steps with their blocks, turns, reveals, skip checks, guess flags, layouts and sittings', () => {
  const t = demo();
  const L = lessonLayout(t, t.parts[0].beats);
  assert.ok(L.screens && !L.flow);
  assert.equal(L.steps.length, 10);
  assert.deepEqual(L.steps.map((s) => s.sitting), [1, 1, 1, 1, 1, 1, 2, 2, 2, 2]);
  assert.deepEqual(L.steps.map((s) => s.layout), [null, 'columns', null, null, 'wide', 'wide', null, null, null, null]);
  assert.equal(L.steps[0].guess, true);
  assert.equal(L.steps[0].after.id, 'blk-sd-cache-basics-the-slow-page-04');
  assert.equal(L.recap.block.type, 'remember');
  assert.equal(screenChecks(t, {}).length, 10);
});

test('minutes do not decide a screen lesson: no minute cap, a big one holds 4–6 KCs, up to 8 Go deeper sections; a flow lesson keeps its limits', async () => {
  const { SCREEN_TOPIC, SITTING_MINUTES, sittingMinutes, screenShaped } = await import('../../app/core/screens.js');
  const { flowChecks } = await import('../../app/core/stock.js');
  const v = (t) => validator()('topic', t);
  const kcs = (n) => Array.from({ length: n }, (_, i) => ({ id: `kc-x${i + 1}`, version: 1, statement: `Claim ${i + 1} holds.` }));
  const deeper = (n) => Array.from({ length: n }, (_, i) => ({ title: `More ${i + 1}`, md: 'A short note.' }));
  const t = demo();
  const big = { ...t, size: 'big', est_min: 75, kcs: kcs(6), deeper: deeper(5) };
  assert.deepEqual(v({ ...big, parts: screenParts(big) }).filter((e) => /est_min|kcs|deeper/.test(e)), []);
  assert.ok(v({ ...big, kcs: kcs(7) }).some((e) => /kcs/.test(e)), 'seven KCs is too many even for a screen lesson');
  assert.ok(v({ ...big, deeper: deeper(9) }).some((e) => /deeper/.test(e)));
  // a stub that names its format may already carry the bigger numbers
  const { screens, recall, ...stubbish } = t;
  assert.equal(screenShaped(stubbish), true);
  // the flow lesson keeps 40 minutes, 4 KCs and 3 Go deeper sections
  for (const [k, x] of [['est_min', 41], ['kcs', kcs(5)], ['deeper', deeper(4)]]) assert.ok(v({ ...base, [k]: x }).some((e) => e.includes(k)), k);
  assert.equal(screenShaped(base), false);
  // the deeper row: 5 sections pass in a screen lesson, 9 fail; a flow lesson still stops at 3
  assert.equal(row(with_((x) => { x.deeper = deeper(5); }), 'deeper').ok, true);
  assert.match(row(with_((x) => { x.deeper = deeper(9); }), 'deeper').detail, /9 Go deeper sections \(at most 8\)/);
  assert.equal(SCREEN_TOPIC.deeper_sections, 8);
  assert.ok(!flowChecks({ ...base, deeper: deeper(4) }).find((r) => r.id === 'deeper').ok);
  // each sitting's minutes, recall in the first; the demo's sittings are all under the warning line
  const sits = sittingMinutes(t);
  assert.equal(sits.length, sittingsOf(t).length);
  assert.ok(sits.every((x) => x.min > 0 && x.min <= SITTING_MINUTES), JSON.stringify(sits));
  assert.ok(sits.reduce((a, x) => a + x.min, 0) >= screensMinutes(t) - sits.length);
});

test('then: a second turn on a screen that opens once the first is answered, with its own reveal', () => {
  const t = demo();
  const L = screenLayout(t, t.parts[0].beats);
  const s = L.steps[1];
  assert.equal(s.then.id, 'blk-sd-cache-basics-hit-or-miss-06');
  assert.equal(s.then.block.id, 'tn-four-reads');
  assert.equal(s.then.guess, false);
  assert.equal(s.then.after.id, 'blk-sd-cache-basics-hit-or-miss-07');
  assert.match(s.then.after.md, /^The one miss takes 21/);
  assert.equal(L.steps[0].then, null, 'a screen without then keeps its shape');
  const ids = t.parts[0].beats[0].blocks.map((b) => b.id.replace('blk-sd-cache-basics-', ''));
  assert.deepEqual(ids.slice(ids.indexOf('hit-or-miss-01'), ids.indexOf('hit-ratio-01')), ['hit-or-miss-01', 'hit-or-miss-11', 'hit-or-miss-12', 'hit-or-miss-03', 'hit-or-miss-06', 'hit-or-miss-07']);
  assert.deepEqual(validator()('topic', t), []);
  assert.deepEqual(failing(t), []);
  // the schema: then needs its turn, a guess is only `true`, nothing else is allowed
  const v = (fn) => validator()('topic', with_(fn));
  assert.ok(v((x) => { delete x.screens[1].then.turn; }).some((m) => /then must have required property 'turn'/.test(m)));
  assert.ok(v((x) => { x.screens[1].then.guess = false; }).length > 0);
  assert.ok(v((x) => { x.screens[1].then.why = 'x'; }).some((m) => /then must NOT have additional properties/.test(m)));
  // the G1 rows
  const issue = (fn) => row(with_(fn), 'screens').detail;
  assert.match(issue((x) => { x.screens[5].then = { turn: x.screens[1].then.turn }; }), /has then but no turn/);
  assert.match(issue((x) => { x.screens[1].then = { turn: { type: 'prose', md: 'x' } }; }), /then needs a turn/);
  assert.match(issue((x) => { x.screens[1].then = { guess: true, turn: { ...x.screens[3].turn, id: 'tn-fill-again' } }; }), /then: a guess is a pick or a slider, not fill/);
  assert.match(issue((x) => { x.screens[1].then.after_md = 'word '.repeat(251); }), /then\.after_md is 251 words \(at most 250\)/);
  assert.match(row(with_((x) => { x.screens[1].then.turn.prompt_md = 'word '.repeat(81); }), 'turn').detail, /screen 2 “What a hit and a miss cost” then: turn tn-four-reads: prompt is 81 words/);
  // the reveal rule: the screen, its first reveal and the first turn's explanation are all shown before the second turn
  assert.match(row(with_((x) => { x.screens[1].after_md = 'Three hits and a miss: 24 ms in all.'; }), 'reveal').detail, /then: after_md shows the answer, 24/);
  assert.match(row(with_((x) => { x.screens[1].turn.explain_md = 'So four reads with one miss take 24 ms.'; }), 'reveal').detail, /then: the first turn's explanation shows the answer, 24/);
  assert.deepEqual(revealIssues({ ...SCREENS[1], then: { ...SCREENS[1].then, after_md: 'It is 24 ms.' } }), [], 'then.after_md is shown after');
  // carried: a then turn can be carried like any other
  const c = with_((x) => { x.screens[1].then.turn.carry = 'Four reads'; x.screens[8].blocks[0].turns.push('tn-four-reads'); });
  assert.deepEqual(carriedTurns(c).find((x) => x.turn.id === 'tn-four-reads') && carriedTurns(c).find((x) => x.turn.id === 'tn-four-reads').then, true);
  assert.deepEqual(failing(c), []);
});

test('sitting recap: the points to remember close every sitting but the last; the lesson recap closes the last', () => {
  const t = demo();
  const L = screenLayout(t, t.parts[0].beats);
  assert.deepEqual(L.sittings.map((x) => x.recap && x.recap.id), ['blk-sd-cache-basics-the-slow-page-08', null]);
  assert.equal(L.sittings[0].recap.block.type, 'remember');
  assert.equal(L.recap.id, 'blk-sd-cache-basics-recap-01', 'the lesson recap stays the lesson recap');
  const ids = t.parts[0].beats[0].blocks.map((b) => b.id.replace('blk-sd-cache-basics-', ''));
  assert.equal(ids[ids.indexOf('count-in-code-11') + 1], 'the-slow-page-08', 'it sits after the last screen of its sitting');
  assert.equal(ids.at(-1), 'recap-01');
  const sit = (fn) => row(with_(fn), 'sittings').detail;
  assert.match(sit((x) => { x.screens[6].sitting.recap = structuredClone(x.screens[0].sitting.recap); }), /sitting 2's recap: the last part ends with the lesson's recap/);
  assert.match(sit((x) => { x.screens[0].sitting.recap.points = []; }), /sitting 1's recap has 0 points \(1–5\)/);
  assert.match(sit((x) => { x.screens[0].sitting.recap.points.push('One more.', 'And another.', 'And a last one.'); }), /sitting 1's recap has 6 points/);
  assert.match(sit((x) => { delete x.screens[0].sitting.recap.ask; }), /sitting 1's recap: ask is missing/);
  assert.match(sit((x) => { delete x.screens[0].sitting.recap.pitfall; }), /sitting 1's recap: pitfall is missing/);
  assert.match(sit((x) => { x.screens[0].sitting.recap.points[0] = 'word '.repeat(36); }), /sitting 1's recap point 1 is 36 words \(at most 35\)/);
  assert.match(sit((x) => { delete x.recap; }), /the lesson needs its recap to close the last part/);
  const v = (fn) => validator()('topic', with_(fn));
  assert.ok(v((x) => { delete x.screens[0].sitting.recap.pitfall; }).some((m) => /recap must have required property 'pitfall'/.test(m)));
  assert.ok(v((x) => { x.screens[0].sitting.recap.formula = 'x'; }).some((m) => /recap must NOT have additional properties/.test(m)));
});

test('old screen lessons stay valid: no then and no sitting recap is the same lesson as before', () => {
  const old = with_((x) => { delete x.screens[1].then; delete x.screens[0].sitting; });
  assert.deepEqual(validator()('topic', old), []);
  assert.deepEqual(failing(old), []);
  const L = screenLayout(old, old.parts[0].beats);
  assert.ok(L.steps.every((s) => s.then === null));
  assert.ok(L.sittings.every((x) => x.recap === null));
  assert.ok(!old.parts[0].beats[0].blocks.some((b) => /-0[678]$/.test(b.id)));
});

test('item 1: the carried history is one line an answer; the latest two long answers start open, earlier ones folded', () => {
  const long = (n) => `${'The cache holds the product record by id. '.repeat(3)}${n}`;
  const rows = [
    { id: 'a', label: 'Database load', text: '2k reads/s', where: 'S1' },
    { id: 'b', label: 'Your cache plan', text: long('b'), where: 'S2' },
    { id: 'c', label: 'Your TTL', text: long('c'), where: 'S3' },
    { id: 'd', label: 'Your eviction rule', text: 'Least recently used\n\nThen: keep hot keys', where: 'S4' },
    { id: 'e', label: 'Your shard key', text: null, where: 'S5' },
  ];
  const out = compactCarried(rows);
  assert.deepEqual(out.map((r) => r.long), [false, true, true, true, false], 'a short answer is only a line; a long or multi-line one opens');
  assert.deepEqual(out.map((r) => r.open), [false, false, true, true, false], 'the latest two answered long ones start open; the first, and unanswered, folded');
  assert.ok(out.every((r) => !/\n/.test(r.line) && r.line.length <= 70), 'one line each, at most 70 characters');
  assert.match(out[1].line, /…$/);
  assert.equal(out[0].line, '2k reads/s');
  assert.equal(out[4].line, '');
  // nothing answered yet: nothing open, nothing long
  assert.ok(compactCarried(rows.map((r) => ({ ...r, text: null }))).every((r) => !r.open && !r.long));
  // the count of open answers is a parameter
  assert.deepEqual(compactCarried(rows, { openLast: 1 }).map((r) => r.open), [false, false, false, true, false]);
  assert.deepEqual(compactCarried([]), []);
});

test('item 3: hide_record on a later sitting\'s screen holds the Last time record back; the gate checks where it sits', () => {
  const t = with_((x) => { x.screens.find((y) => y.id === 's-ttl-by-system').hide_record = true; });
  const sits = sittingsOf(t);
  assert.equal(sits[0].hideRecord, null);
  assert.equal(sits[1].hideRecord, 6, 'the screen index in the lesson');
  assert.equal(row(t, 'sittings').ok, true);
  assert.equal(screenLayout(t, [{ blocks: [] }]).sittings[1].hideRecord, 6);
  const bad = (fn) => row(with_(fn), 'sittings').detail;
  assert.match(bad((x) => { x.screens[1].hide_record = true; }), /screen 2 “What a hit and a miss cost”: hide_record: sitting 1 has no "Last time" card to hold back/);
  assert.match(bad((x) => { x.screens[7].hide_record = true; x.screens[8].hide_record = true; }), /one screen a sitting holds the record back/);
  assert.match(bad((x) => { x.screens[6].hide_record = false; }), /hide_record must be true/);
  assert.match(bad((x) => { x.screens[9].hide_record = true; }), /screen 10 .*hide_record needs a turn/);
});

test('item 7: a comparison table on a screen holds up to 8 rows; a ninth is refused', () => {
  const table = (n) => ({ type: 'compare', title: 'Exceptions', columns: ['Name', 'Raised when'], rows: Array.from({ length: n }, (_, i) => [`Error ${i}`, 'something goes wrong']) });
  const withTable = (n) => with_((x) => { x.screens[1].blocks[0] = table(n); });
  assert.equal(row(withTable(8), 'screens').ok, true, row(withTable(8), 'screens').detail);
  assert.match(row(withTable(9), 'screens').detail, /the comparison table has 9 rows \(at most 8\)/);
});

test('a screen may put body text between and after its blocks, in the author\'s order', () => {
  const text = (md) => ({ type: 'prose', md });
  const i = SCREENS.findIndex((s) => s.blocks?.length === 1 && !s.turn);
  const t = with_((x) => { x.screens[i].blocks = [text('Before it.'), x.screens[i].blocks[0], text('After it: **this** is why.')]; });
  assert.deepEqual(failing(t), []);
  assert.deepEqual(validator()('topic', t), []);
  // each piece keeps its place, with a block id of its own
  const L = screenLayout(t, t.parts[0].beats);
  assert.deepEqual(L.steps[i].blocks.map((x) => x.block.type), ['prose', t.screens[i].blocks[1].type, 'prose']);
  assert.equal(new Set(L.steps[i].blocks.map((x) => x.id)).size, 3);
  // the tutor and the critic read it where it stands, and it counts as reading
  assert.match(lessonText(t), /Before it\.[\s\S]*After it: \*\*this\*\* is why\./);
  assert.ok(screensMinutes(t) >= screensMinutes(demo()));
  // text does not count against the block limit; an eleventh other block still does
  const many = (n) => with_((x) => { const b = x.screens[i].blocks[0]; x.screens[i].blocks = Array.from({ length: n }, () => [structuredClone(b), text('x')]).flat(); });
  assert.equal(validator()('topic', many(10)).length, 0);
  assert.ok(validator()('topic', many(11)).length > 0, 'at most ten blocks besides text');
  assert.equal(validator()('topic', with_((x) => { x.screens[i].blocks = [text('only text')]; })).length, 0);
  const bad = (b) => row(with_((x) => { x.screens[i].blocks = [b]; }), 'screens');
  assert.match(bad({ type: 'prose', md: ' ' }).detail, /a text block needs md/);
  assert.match(bad({ type: 'prose', md: 'x', title: 'T' }).detail, /a text block has no title/);
  assert.match(bad(text('word '.repeat(301))).detail, /the text is 301 words/);
  assert.deepEqual(textDiagrams(with_((x) => { x.screens[i].blocks = [text('```text\n+--+\n```')]; })), [`screen ${i + 1} block 1 md`]);
});

test('text in a block is held to the reveal rule: it shows before the question', () => {
  const s = { id: 's-x', title: 'X', turn: { type: 'turn', id: 'tn-x', form: 'pick', prompt_md: 'Which?', spec: { options: [{ id: 'a', md: 'the iterator stays where it was', correct: true }, { id: 'b', md: 'the loop starts over' }] } } };
  assert.equal(revealIssues(s).length, 0);
  assert.equal(revealIssues({ ...s, blocks: [{ type: 'prose', md: 'Note that the iterator stays where it was.' }] }).length, 1);
});

test('a Clear explanation may ask nothing at all; the other formats still need what they needed', () => {
  const quiet = with_((x) => { x.format = 'clear-explanation'; for (const s of x.screens) { delete s.turn; delete s.guess; delete s.after_md; delete s.then; delete s.skip; s.blocks = (s.blocks || []).filter((b) => !['carried', 'code_cell', 'diagram'].includes(b.type)); if (!s.blocks.length) delete s.blocks; s.md ||= 'Text.'; } delete x.recall; });
  assert.equal(row(quiet, 'format').ok, true, row(quiet, 'format').detail);
  assert.match(row(with_((x) => { x.format = 'fluency-drill'; for (const s of x.screens) delete s.turn; }), 'format').detail, /needs reps/);
});

test('"Last time" is said or not: never a number, which the page would draw', () => {
  assert.equal(saysLastTime({ n: 2 }, 0, null, 5), false);
  assert.equal(saysLastTime(undefined, undefined, null, 5), false);
  assert.equal(saysLastTime({ n: 2, recap_md: 'x' }, 0, null, 5), true);
  assert.equal(saysLastTime({ n: 2 }, 2, 4, 5), false);
});
