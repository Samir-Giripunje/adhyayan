import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonLayout, finishEvents, lessonBeats, isV2 } from '../../app/core/lesson.js';
import { readJson } from './course-fixtures.js';
import { validator } from '../../tools/node.mjs';

const dns = readJson('atlas/topics/sd-dns/topic.json');

test('an existing lesson maps to answer → example → how it works → one check, the rest in Go deeper', () => {
  const L = lessonLayout(dns);
  const b1 = dns.parts[0].beats[0];
  assert.equal(L.v2, false);
  assert.equal(L.answer.id, b1.blocks.find((x) => x.block.type === 'prose').id, 'the opener is the first paragraph block');
  assert.equal(L.example.block.type, 'worked_example');
  assert.equal(L.visual.block.type, 'visual');
  assert.equal(L.check.block.type, 'check');
  const shown = [L.answer, L.example, L.visual, L.check, ...L.how].map((x) => x.id);
  const deeper = L.deeper.flatMap((d) => d.blocks.map((x) => x.id));
  const all = lessonBeats(dns).flatMap((b) => b.blocks.map((x) => x.id));
  assert.deepEqual([...shown, ...deeper].sort(), [...all].sort(), 'every block is shown once: nothing dropped, nothing doubled');
  assert.ok(L.deeper[0].blocks.some((x) => x.block.type === 'predict'), 'guess-first moves to Go deeper: never a gate');
  assert.deepEqual(L.deeper.slice(1).map((d) => d.title), lessonBeats(dns).slice(1).map((b) => b.title));
});

test('the answer-first format (v2) renders its own fields and validates against the topic schema', () => {
  const v2 = { ...dns, answer: 'DNS turns a name like google.com into an IP address, the number your browser needs to connect.', example: 'You type `google.com`; DNS replies `142.250.80.46`.', how: { md: 'A resolver asks a root server, then a `.com` server, then the domain’s own server.' }, check: dns.parts[0].beats[0].blocks.find((x) => x.block.type === 'check').block.question, deeper: [{ title: 'Record types', md: 'A, AAAA, CNAME, NS.' }] };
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
