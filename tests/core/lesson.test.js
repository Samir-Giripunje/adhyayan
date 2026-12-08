import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonLayout, finishEvents, lessonBeats, isV2, v2Parts, lessonWords, benchNames, mainEnd, EXIT_MIN, PART_CAPS, WORD_CAPS, isFlow, flowParts, flowWords, readingMinutes, words, FLOW_CAPS } from '../../app/core/lesson.js';
import { turnIssues, turnWords, turnFeedbackWords } from '../../app/core/turn.js';
import { diagramIssues } from '../../app/core/diagram.js';
import { lessonReport } from '../../app/core/stock.js';
import { readJson } from './course-fixtures.js';
import { flowLesson } from '../content.mjs';
import { validator, diagramValidator } from '../../tools/node.mjs';

const dns = readJson('atlas/topics/sd-dns/topic.json');
const legacy = readJson('atlas/topics/emb-cosine/topic.json');

test('a legacy (beat-format) lesson maps to answer → example → how it works → one check, the rest in Go deeper', () => {
  const L = lessonLayout(legacy);
  const b1 = legacy.parts[0].beats[0];
  assert.equal(L.v2, false);
  assert.equal(L.answer.id, b1.blocks.find((x) => x.block.type === 'prose').id, 'the opener is the first paragraph block');
  assert.equal(L.example.block.type, 'worked_example');
  assert.equal(L.visual.block.type, 'visual');
  assert.equal(L.check.block.type, 'check');
  const shown = [L.answer, L.example, L.visual, L.check, ...L.how].map((x) => x.id);
  const deeper = L.deeper.flatMap((d) => d.blocks.map((x) => x.id));
  const all = lessonBeats(legacy).flatMap((b) => b.blocks.map((x) => x.id));
  assert.deepEqual([...shown, ...deeper].sort(), [...all].sort(), 'every block is shown once: nothing dropped, nothing doubled');
  assert.ok(L.deeper[0].blocks.some((x) => x.block.type === 'predict'), 'guess-first moves to Go deeper: never a gate');
  assert.deepEqual(L.deeper.slice(1).map((d) => d.title), lessonBeats(legacy).slice(1).map((b) => b.title));
});

test('the re-authored DNS lesson is answer-first: each section carries the id of its derived block, so tutor bridges land in place', () => {
  assert.ok(isV2(dns));
  const L = lessonLayout(dns);
  const ids = dns.parts[0].beats[0].blocks.map((x) => x.id);
  assert.deepEqual([L.answer.id, L.example.id, L.how[0].id, L.check.id, ...L.deeper.map((d) => d.id), L.visual.id], ids);
  assert.equal(L.visual.block.type, 'diagram', 'the sequence diagram that replaced the text diagram');
  assert.deepEqual(ids, ['01', '02', '03', '04', '05', '06', '07', '08'].map((n) => `blk-sd-dns-${n}`), 'the diagram is appended: every earlier block keeps its id');
  assert.match(L.answer.md, /^\*\*DNS\*\*/);
  assert.equal(mainEnd(dns.parts[0].beats[0]), ids.indexOf(L.check.id), 'a bridge with no focus goes after the main body, never inside Go deeper');
});

test('the answer-first format (v2) renders its own fields and validates against the topic schema', () => {
  const v2 = { ...dns, answer: 'DNS turns a name like google.com into an IP address, the number your browser needs to connect.', example: 'You type `google.com` and get an address back.', how: { md: 'A resolver asks a root server, then a `.com` server, then the domain’s own server.' }, check: dns.check, deeper: [{ title: 'Record types', md: 'A, AAAA, CNAME, NS.' }] };
  assert.ok(isV2(v2));
  const L = lessonLayout(v2);
  assert.equal(L.v2, true);
  assert.equal(L.answer.md, v2.answer);
  assert.equal(L.check.block.question.id, v2.check.id);
  assert.deepEqual(L.deeper.map((d) => d.title), ['Record types']);
  const v = validator();
  assert.deepEqual(v('topic', v2), []);
  assert.ok(v('topic', { ...v2, deeper: [1, 2, 3, 4].map((i) => ({ title: `t${i}`, md: 'x' })) }).length > 0, 'Go deeper holds at most 3');
  assert.ok(v('topic', { ...v2, how: { md: 'x', extra: 1 } }).length > 0);
});

test('finishing a lesson records every unread beat and each part once', () => {
  const read = { beats: new Set([dns.parts[0].beats[0].id]), parts: new Set() };
  const ev = finishEvents(dns, read);
  assert.equal(ev.filter(([t]) => t === 'lesson.beat').length, lessonBeats(dns).length - 1);
  assert.deepEqual(ev.filter(([t]) => t === 'study.encounter').map(([, e]) => e.part), dns.parts.map((p) => p.id));
  assert.deepEqual(finishEvents(dns, { beats: new Set(lessonBeats(dns).map((b) => b.id)), parts: new Set(dns.parts.map((p) => p.id)) }), []);
});

const exemplar = readJson('framework/lesson-exemplar-v2.json').topic;
const v2Topic = (over = {}) => {
  const t = { schema: 'adhy.topic/2', id: 'emb-cos', version: 1, title: 'Cosine similarity', size: 'micro', est_min: 6, kcs: [{ id: 'kc-cosine', version: 1, statement: 'Cosine similarity is the dot product divided by both lengths.' }], introduces: ['cosine similarity', 'dot product'], ...exemplar, ...over };
  return { ...t, parts: v2Parts(t) };
};
const failing = (t, ctx) => lessonReport(t, ctx).filter((c) => !c.ok).map((c) => c.id);

test('author contract v2: the exemplar lesson passes every G1 check, and the engine skeleton is derived from its fields', () => {
  const t = v2Topic();
  assert.deepEqual(failing(t, { bench: ['Stubwhistle'] }), []);
  const [p] = t.parts;
  assert.equal(p.beats.length, 1);
  assert.deepEqual(p.beats[0].kcs, ['kc-cosine'], 'one beat carries every KC');
  assert.equal(p.beats[0].est_minutes, 6 - EXIT_MIN.micro, 'beat minutes = topic minutes − the exit ticket');
  assert.deepEqual(p.beats[0].blocks.map((x) => x.block.type), ['prose', 'prose', 'prose', 'check', 'callout', 'callout', 'diagram'], 'the diagram comes after every other block');
  assert.deepEqual(p.beats[0].blocks.map((x) => x.id), [1, 2, 3, 4, 5, 6, 7].map((i) => `blk-emb-cos-0${i}`));
  assert.equal(t.visual_fit.kind, t.how.visual.kind, 'the exemplar shows visual_fit with its diagram');
  const w = lessonWords(t);
  assert.ok(w.answer <= PART_CAPS.answer && w.total <= WORD_CAPS.micro, JSON.stringify(w));
});

test('author contract v2 lints: answer length, story openers, caveats in the answer, word caps, the running product reported, skeleton drift', () => {
  const long = `Cosine similarity ${'measures direction '.repeat(20)}.`;
  assert.deepEqual(failing(v2Topic({ answer: long })), ['answer']);
  assert.deepEqual(failing(v2Topic({ answer: 'Imagine two arrows on a page. Cosine similarity says how closely they point the same way.' })), ['answer-first']);
  assert.deepEqual(failing(v2Topic({ answer: 'It is a score from −1 to 1 for two vectors.' })), ['answer-first'], 'the answer must name the topic');
  assert.deepEqual(failing(v2Topic({ answer: 'Cosine similarity measures how closely two vectors point the same way, unless one of them is zero.' })), ['answer-caveats']);
  assert.deepEqual(failing(v2Topic({ answer: 'Cosine similarity usually measures direction.' })), ['answer-caveats']);
  const padded = { title: 'Padding', md: 'word '.repeat(240) };
  assert.deepEqual(failing(v2Topic({ deeper: [padded, padded] })), ['words'], 'micro cap 400 words, Go deeper included');
  assert.deepEqual(failing(v2Topic({ size: 'standard', est_min: 8, deeper: [padded, padded] })), [], 'the same text fits a standard topic (800)');
  assert.deepEqual(failing(v2Topic({ size: 'standard', est_min: 8, deeper: [{ title: 'Too long', md: 'word '.repeat(260) }] })), ['deeper']);
  // the unit's running product may run through a lesson (LESSON-DESIGN §5): the row reports it and passes
  const named = v2Topic({ example: 'At Stubwhistle, a fan compares two vectors.' });
  assert.deepEqual(failing(named, { bench: ['Stubwhistle'] }), []);
  assert.match(lessonReport(named, { bench: ['Stubwhistle'] }).find((c) => c.id === 'running-example').detail, /^names the unit's running product \(Stubwhistle\): allowed in a lesson and its practice; exit tickets and sealed forms must not name it$/);
  assert.deepEqual(failing(named, { bench: ['Stubwhistle'], caseStudy: true }), [], 'a case-study unit may run its bench through the lesson');
  assert.deepEqual(failing(v2Topic({ how: { md: 'Divide the dot product by both lengths.' }, visual_fit: undefined })), ['how'], 'how it works needs one visual, or visual_fit none with a reason');
  assert.deepEqual(failing(v2Topic({ how: { md: 'Divide the dot product by both lengths.' }, visual_fit: { kind: 'none', why: 'one formula; nothing to draw' } })), []);
  assert.deepEqual(failing(v2Topic({ how: { md: 'Divide the dot product by both lengths.' } })), ['how', 'visual-fit'], 'visual_fit must match the visual');
  const drift = v2Topic();
  assert.deepEqual(failing({ ...drift, answer: `${drift.answer} ` }), ['skeleton'], 'parts must be re-derived whenever the fields change');
  assert.ok(lessonReport(v2Topic({ answer: long })).find((c) => c.id === 'answer').detail.includes('need 1–40 words'));
});

test('mergeLesson takes a v2 answer: derives parts, ignores returned parts, points every doubt at the lesson beat, and lessonText shows the reading order', async () => {
  const { mergeLesson, lessonText } = await import('../../app/core/referee.js');
  const stub = { ...Object.fromEntries(['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'].map((k) => [k, dns[k]])), size: 'micro', est_min: 6, kcs: [dns.kcs[0]], status: 'stub' };
  const out = { answer: 'DNS turns a name like google.com into the IP address computers use to connect.', example: 'You type google.com and get an address back.', how: { md: 'A resolver asks for you.\n\n```text\nyou -> resolver\n```' }, check: dns.check, deeper: [{ title: 'Records', md: 'A, AAAA, CNAME, NS.' }], glossary: dns.glossary, misconceptions: dns.misconceptions, recap: dns.recap, anticipated_doubts: dns.anticipated_doubts.slice(0, 2), depth_threads: dns.depth_threads, parts: dns.parts };
  const m = mergeLesson(stub, out, { job: 'lesson-x' });
  assert.deepEqual(m.parts, v2Parts(m));
  assert.ok(m.anticipated_doubts.every((d) => d.beat === 'b-lesson'));
  assert.deepEqual(validator()('topic', m), []);
  const text = lessonText(m, { answers: true });
  assert.ok(['## Answer', '## Example', '## How it works', '## Quick check', '## Go deeper (collapsed): Records'].every((h, i, a) => text.indexOf(h) >= 0 && (i === 0 || text.indexOf(h) > text.indexOf(a[i - 1]))), text);
  assert.match(text, /\(correct\)/);
});

test('practice items may name the unit\'s running product; exit-ticket and sealed items may not outside a case-study unit; the name comes from the unit title', async () => {
  const { benchFailures } = await import('../../tools/referee.mjs');
  assert.deepEqual(benchNames({ bench: { title: 'Stubwhistle: a concert-ticket booking site' } }), ['Stubwhistle']);
  assert.deepEqual(benchNames({ bench: { title: '25-article help centre' } }), [], 'a generic bench is not a name');
  const item = { id: 'sd-dns/set-1', use: 'set', seal: 'public', prompt_md: 'A fan opens www.stubwhistle.example…', options: [{ id: 'a', md: 'x' }] };
  const exit = { ...item, id: 'sd-dns/exit-1', use: 'exit' };
  const sealed = { A: { ...item, id: 'sd-dns/A-1', use: 'test', seal: 'sealed' }, transfer: { ...item, id: 'sd-dns/T-1', use: 'transfer', seal: 'sealed' }, lab: { ...item, id: 'sd-dns/L-1', use: 'lab-check', seal: 'sealed' } };
  assert.deepEqual(benchFailures([item], { bench: ['Stubwhistle'] }), [], 'practice may use the running product');
  assert.deepEqual(benchFailures([exit], { bench: ['Stubwhistle'] }), ['G1 sd-dns/exit-1: names the unit\'s running product (Stubwhistle) in an exit-ticket item; exit tickets and sealed forms test the idea in a fresh context: use a plain real-world one']);
  for (const [k, x] of Object.entries(sealed)) assert.match(benchFailures([x], { bench: ['Stubwhistle'] })[0] || '', /in a sealed item;/, k);
  assert.deepEqual(benchFailures([exit, ...Object.values(sealed)], { bench: ['Stubwhistle'], caseStudy: true }), []);
  assert.deepEqual(benchFailures([{ ...exit, prompt_md: 'A browser opens example.com' }], { bench: ['Stubwhistle'] }), []);
});

// ── flow lessons ───────────────────────────────────────────────────────────────────────────────────────────────────
const flowEx = readJson('framework/lesson-exemplar.json');
const cache = flowLesson(); // the frozen flow lesson, never the live topic
const flowTopic = (over = {}) => {
  const { parts, ...head } = cache;
  const t = { ...head, ...flowEx.topic, ...over };
  return { ...t, parts: flowParts(t) };
};

test('a flow lesson is told apart from the answer-first format: isFlow, and isV2 is false although it has an answer', () => {
  assert.ok(isFlow(cache) && isFlow(flowTopic()));
  assert.equal(isV2(cache), false);
  assert.ok(typeof cache.answer === 'string');
  assert.equal(isFlow(dns), false);
  assert.ok(isV2(dns));
  assert.equal(isFlow(legacy), false);
  assert.equal(lessonLayout(dns).flow, undefined, 'old layouts keep their shape');
});

test('flowParts: one beat, blocks in reading order with ids from the step ids (fixed slots); a step with no text carries its title on its first block', () => {
  const t = flowTopic();
  const [p] = flowParts(t);
  assert.equal(p.id, 'p1');
  assert.equal(p.beats.length, 1);
  const beat = p.beats[0];
  assert.equal(beat.id, 'b-lesson');
  assert.deepEqual(beat.kcs, t.kcs.map((k) => k.id));
  assert.equal(beat.est_minutes, t.est_min - EXIT_MIN[t.size]);
  assert.deepEqual(beat.blocks.map((x) => x.block.type), ['prose', 'turn', 'prose', 'prose', 'diagram', 'prose', 'turn', 'prose', 'diagram', 'worked_example', 'turn', 'remember', 'callout']);
  const T = 'blk-sd-cache-basics';
  assert.deepEqual(beat.blocks.map((x) => x.id), [`${T}-hook-01`, `${T}-hook-02`, `${T}-hook-03`, `${T}-first-read-misses-second-hits-01`, `${T}-first-read-misses-second-hits-02`,
    `${T}-spot-misses-01`, `${T}-spot-misses-03`, `${T}-average-follows-hit-ratio-01`, `${T}-average-follows-hit-ratio-02`, `${T}-what-99-buys-database-02`, `${T}-what-99-buys-database-03`, `${T}-recap-01`, `${T}-deeper1-01`]);
  // removing or moving a step, or adding a picture, never gives a kept block another id
  const ids = (x) => flowParts(x)[0].beats[0].blocks.map((b) => b.id);
  const before = new Set(ids(t));
  const edited = flowTopic();
  edited.flow = [edited.flow[2], edited.flow[1], edited.flow[3]];
  edited.flow[1] = { ...edited.flow[1], block: { type: 'code', lang: 'text', code: 'A B A C' } };
  const after = flowParts(edited)[0].beats[0].blocks;
  for (const x of after) if (before.has(x.id)) assert.deepEqual(x.block, beat.blocks.find((y) => y.id === x.id).block, x.id);
  assert.ok(!after.some((x) => x.id.startsWith(`${T}-first-read`)), 'a removed step\'s ids vanish: its bridges re-anchor');
  assert.ok(after.some((x) => x.id === `${T}-spot-misses-02` && x.block.type === 'code'), 'a picture added later takes its own slot');
  // a flow lesson written before step ids keeps its positional ids
  const legacy = flowTopic();
  legacy.flow = legacy.flow.map(({ id, ...s }) => s);
  assert.deepEqual(ids(legacy), ids(legacy).map((_, i) => `${T}-f-${String(i + 1).padStart(2, '0')}`));
  const b = beat.blocks.map((x) => x.block);
  assert.deepEqual(b[0], { type: 'prose', md: t.hook.md });
  assert.equal(b[1], t.hook.guess);
  assert.deepEqual(b[2], { type: 'prose', md: t.answer });
  assert.deepEqual(Object.keys(b[3]), ['type', 'title', 'md']);
  assert.equal(b[3].title, t.flow[0].title);
  assert.equal(b[9].step_title, 'What 99% buys the database', 'the worked step has no md');
  assert.equal(b[10].step_title, undefined, 'only the first block carries it');
  assert.equal(t.flow[3].block.step_title, undefined, 'the topic itself is not changed');
  assert.deepEqual(b[11], { type: 'remember', ...t.recap });
  assert.deepEqual(Object.keys(b[11]), ['type', 'ask', 'points', 'pitfall', 'formula']);
  assert.deepEqual(b[12], { type: 'callout', kind: 'tip', title: t.deeper[0].title, md: t.deeper[0].md });
  const tryOnly = flowTopic({ flow: [...t.flow.slice(0, 3), { id: 's-your-go', kind: 'try', title: 'Your go', turn: t.flow[3].turn }] });
  const last = tryOnly.parts[0].beats[0].blocks.at(-3).block;
  assert.equal(last.type, 'turn');
  assert.equal(last.step_title, 'Your go');
  const visual = { type: 'diagram', id: 'dg-x', kind: 'flow', title: 'x', alt: 'twenty characters or more', spec: {} };
  const withDeeper = flowTopic({ deeper: [{ ...t.deeper[0], visual }] }).parts[0].beats[0].blocks.map((x) => x.block.type);
  assert.deepEqual(withDeeper.slice(-3), ['remember', 'callout', 'diagram'], 'a Go deeper picture comes after every section');
});

test('lessonLayout of a flow lesson: hook, answer, numbered steps, recap and Go deeper, each with the id of its derived block', () => {
  const t = flowTopic({ deeper: [...flowEx.topic.deeper, { title: 'More', md: 'Words.', visual: { type: 'diagram', id: 'dg-x', kind: 'flow', title: 'x', alt: 'twenty characters or more', spec: {} } }] });
  const L = lessonLayout(t);
  const ids = t.parts[0].beats[0].blocks.map((x) => x.id);
  assert.equal(L.flow, true);
  assert.equal(L.v2, false);
  assert.equal(L.beat.id, 'b-lesson');
  assert.equal(L.beats.length, 1);
  assert.deepEqual(Object.keys(L), ['flow', 'v2', 'beats', 'beat', 'hook', 'answer', 'steps', 'recap', 'deeper']);
  assert.deepEqual(L.hook, { id: ids[0], md: t.hook.md, guess: { id: ids[1], block: t.hook.guess } });
  assert.deepEqual(L.answer, { id: ids[2], md: t.answer });
  assert.deepEqual(L.steps.map((s) => [s.n, s.kind, s.title]), t.flow.map((s, i) => [i + 1, s.kind, s.title]));
  assert.deepEqual(L.steps[0], { n: 1, id: t.flow[0].id, kind: 'example', title: t.flow[0].title, text: { id: ids[3], md: t.flow[0].md }, block: { id: ids[4], block: t.flow[0].block }, turn: null });
  assert.deepEqual(L.steps[1].block, null);
  assert.equal(L.steps[1].turn.block.id, 'tn-spot-misses');
  assert.equal(L.steps[3].text, null);
  assert.equal(L.steps[3].block.block.step_title, t.flow[3].title);
  assert.equal(L.recap.block.type, 'remember');
  assert.equal(L.recap.id, ids[11]);
  assert.deepEqual(L.deeper.map((d) => d.id), [ids[12], ids[13]]);
  assert.equal(L.deeper[0].visual, undefined);
  assert.deepEqual(L.deeper[1].visual, { id: ids[14], block: t.deeper[1].visual });
  const shown = [L.hook.id, L.hook.guess.id, L.answer.id, ...L.steps.flatMap((s) => [s.text?.id, s.block?.id, s.turn?.id]).filter(Boolean), L.recap.id, ...L.deeper.flatMap((d) => [d.id, d.visual?.id]).filter(Boolean)];
  assert.deepEqual(shown, ids, 'every block is shown once, in order');
  assert.equal(mainEnd(t.parts[0].beats[0]), 10, 'a bridge with no focus goes after the last step, before the points to remember');
  const noGuess = lessonLayout(flowTopic({ hook: { md: 'Just the situation.' } }));
  assert.equal(noGuess.hook.guess, null);
  assert.equal(noGuess.answer.id, 'blk-sd-cache-basics-hook-03', 'the answer keeps its slot without a guess');
});

test('flowWords counts each part; main stays within the cap for its size, total within the cap for everything', () => {
  const t = flowTopic();
  const w = flowWords(t);
  assert.deepEqual(Object.keys(w), ['hook', 'answer', 'steps', 'recap', 'deeper', 'main', 'total', 'feedback']);
  assert.equal(w.feedback, turnFeedbackWords(t.hook.guess) + t.flow.reduce((a, s) => a + (s.turn ? turnFeedbackWords(s.turn) : 0), 0), 'why_md and explain_md: counted apart, in no cap');
  assert.equal(w.hook, words(t.hook.md) + turnWords(t.hook.guess));
  assert.equal(w.answer, words(t.answer));
  assert.equal(w.steps.length, 4);
  assert.equal(w.steps[1], words(`${t.flow[1].title} ${t.flow[1].md}`) + turnWords(t.flow[1].turn));
  assert.equal(w.main, w.hook + w.answer + w.steps.reduce((a, n) => a + n, 0));
  assert.equal(w.total, w.main + w.recap + w.deeper.reduce((a, n) => a + n, 0));
  assert.ok(w.main <= FLOW_CAPS.main[t.size] && w.total <= FLOW_CAPS.total[t.size], JSON.stringify(w));
  assert.equal(readingMinutes(t), Math.ceil((w.total + w.feedback) / 200 + 2 + 0.5 * 3), 'words (feedback included) / 200, a minute per diagram, half a minute per turn');
  assert.ok(words(t.hook.md) <= FLOW_CAPS.hook && words(t.answer) <= FLOW_CAPS.answer);
  assert.ok(t.flow.every((s) => words(s.title) <= FLOW_CAPS.title && (!s.md || words(s.md) <= FLOW_CAPS.step_md)));
  assert.ok(inRange(t.flow.length, FLOW_CAPS.steps[t.size]) && inRange(t.recap.points.length, FLOW_CAPS.points));
  assert.deepEqual(Object.keys(FLOW_CAPS.steps), ['micro', 'standard', 'big']);
  assert.deepEqual(FLOW_CAPS.main, { micro: 300, standard: 450, big: 650 });
});
const inRange = (n, [lo, hi]) => n >= lo && n <= hi;

test('the flow exemplar and the fixture lesson validate, store parts equal to flowParts, and pass the turn and diagram gates', () => {
  const v = validator();
  assert.deepEqual(v('topic', cache), []);
  assert.equal(cache.status, 'drafted');
  assert.equal(JSON.stringify(cache.parts), JSON.stringify(flowParts(cache)), 'the stored skeleton is the derived one, key order included');
  assert.deepEqual(v('topic', flowTopic()), []);
  for (const k of ['example', 'how', 'check']) assert.equal(flowEx.topic[k], undefined, k);
  assert.deepEqual(Object.keys(flowEx), ['note', 'topic']);
  assert.deepEqual(turnIssues(flowEx.topic.hook.guess, { guess: true }), []);
  for (const s of flowEx.topic.flow) if (s.turn) assert.deepEqual(turnIssues(s.turn), [], s.title);
  for (const s of flowEx.topic.flow) if (s.block?.type === 'diagram') assert.deepEqual(diagramIssues(s.block, { validate: diagramValidator(), howMd: s.md }), [], s.block.id);
  assert.ok(flowEx.topic.anticipated_doubts.every((d) => d.beat === 'b-lesson'));
});

test('the topic schema: a flow topic needs a hook, an answer and the new recap, and has no example, how or check', () => {
  const v = validator();
  const t = flowTopic();
  const { hook, ...noHook } = t;
  assert.ok(v('topic', noHook).length > 0);
  assert.ok(v('topic', { ...t, how: { md: 'x' } }).length > 0, 'one shape or the other, never both');
  assert.ok(v('topic', { ...t, check: dns.check }).length > 0);
  assert.ok(v('topic', { ...t, recap: { pitfall: 'x' } }).length > 0, 'ask and points');
  assert.ok(v('topic', { ...t, flow: t.flow.slice(0, 2) }).length > 0, 'at least 3 steps');
  assert.ok(v('topic', { ...t, flow: [...t.flow.slice(0, 3), { id: 's-no-turn', kind: 'try', title: 'No turn' }] }).length > 0, 'a try step needs a turn');
  assert.ok(v('topic', { ...t, flow: [...t.flow.slice(0, 3), { id: 's-no-example', kind: 'worked', title: 'No example', md: 'x' }] }).length > 0, 'a worked step needs its worked example');
  assert.ok(v('topic', { ...t, flow: [...t.flow.slice(0, 3), { id: 's-text', kind: 'explain', title: 'Text', md: 'x', turn: t.flow[1].turn }] }).length > 0, 'an explain step does nothing');
  assert.ok(v('topic', { ...t, flow: [...t.flow.slice(0, 3), { id: 's-no-text', kind: 'explain', title: 'No text' }] }).length > 0, 'an explain step needs md');
  assert.ok(v('topic', { ...t, hook: { ...t.hook, guess: { ...t.hook.guess, spec: { min: 1 } } } }).length > 0, 'the guess spec is checked for its form');
  // fields and blocks only the flow format has are valid only on a flow topic, so a course file holding them always needs the new app
  assert.ok(v('topic', { ...dns, recap: { ...dns.recap, points: ['A point.'] } }).length > 0, 'an old lesson cannot carry recap points');
  assert.ok(v('topic', { ...dns, recap: { ...dns.recap, ask: 'Why?' } }).length > 0, 'nor a recap ask');
  assert.ok(v('topic', { ...dns, hook: t.hook }).length > 0, 'nor a hook');
  const withTurn = structuredClone(dns);
  withTurn.parts[0].beats[0].blocks.push({ id: 'blk-sd-dns-99', block: t.flow[1].turn });
  assert.ok(v('topic', withTurn).length > 0, 'nor a turn block');
  assert.deepEqual(v('topic', dns), []);
  assert.ok(v('topic', { ...t, recap: { ...t.recap, template: 'x' } }).length > 0, 'recap.template is for old lessons only');
  // every step has an id, s-<slug>, never a reserved one
  const { id, ...noId } = t.flow[0];
  assert.ok(v('topic', { ...t, flow: [noId, ...t.flow.slice(1)] }).length > 0, 'a step needs its id');
  for (const bad of ['s-hook', 's-recap', 's-deeper2', 's-f', 'x-step', 's-Step', `s-${'a'.repeat(39)}`]) assert.ok(v('topic', { ...t, flow: [{ ...t.flow[0], id: bad }, ...t.flow.slice(1)] }).length > 0, bad);
});
