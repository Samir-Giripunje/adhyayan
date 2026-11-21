import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonLayout, finishEvents, lessonBeats, isV2, v2Parts, lessonWords, benchNames, mainEnd, EXIT_MIN, PART_CAPS, WORD_CAPS } from '../../app/core/lesson.js';
import { lessonReport } from '../../app/core/stock.js';
import { readJson } from './course-fixtures.js';
import { validator } from '../../tools/node.mjs';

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

const exemplar = readJson('framework/lesson-exemplar.json').topic;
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

test('author contract v2 lints: answer length, story openers, caveats in the answer, word caps, a running example outside a case study, skeleton drift', () => {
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
  assert.deepEqual(failing(v2Topic({ example: 'At Stubwhistle, a fan compares two vectors.' }), { bench: ['Stubwhistle'] }), ['running-example']);
  assert.deepEqual(failing(v2Topic({ example: 'At Stubwhistle, a fan compares two vectors.' }), { bench: ['Stubwhistle'], caseStudy: true }), [], 'a case-study unit may run its bench through the lesson');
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

test('items that name the unit bench are refused outside a case-study unit, and the bench name comes from the unit title', async () => {
  const { benchFailures } = await import('../../tools/referee.mjs');
  assert.deepEqual(benchNames({ bench: { title: 'Stubwhistle: a concert-ticket booking site' } }), ['Stubwhistle']);
  assert.deepEqual(benchNames({ bench: { title: '25-article help centre' } }), [], 'a generic bench is not a name');
  const item = { id: 'sd-dns/set-1', prompt_md: 'A fan opens www.stubwhistle.example…', options: [{ id: 'a', md: 'x' }] };
  assert.equal(benchFailures([item], { bench: ['Stubwhistle'] }).length, 1);
  assert.deepEqual(benchFailures([item], { bench: ['Stubwhistle'], caseStudy: true }), []);
  assert.deepEqual(benchFailures([{ ...item, prompt_md: 'A browser opens example.com' }], { bench: ['Stubwhistle'] }), []);
});
