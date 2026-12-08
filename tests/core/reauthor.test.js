import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { at, readJson } from '../../tools/node.mjs';
import { flowLesson } from '../content.mjs';
import { lessonReport } from '../../app/core/stock.js';
import { isV2, isFlow, lessonWords, flowWords, benchNames, WORD_CAPS, FLOW_CAPS } from '../../app/core/lesson.js';
import { parseFlowchart } from '../../app/core/mermaid.js';

const SD = 'system-design';
const unit = readJson(at('courses', SD, 'units', 'sd-u0-request-path.json'));
const course = readJson(at('courses', SD, 'course.json'));
const topic = (t) => readJson(at('atlas', 'topics', t, 'topic.json'));
const FILES = ['items.json', 'sealed/A.json', 'sealed/B.json', 'sealed/transfer.json', 'placement.json'];
const itemsOf = (t) => FILES.filter((f) => existsSync(at('atlas', 'topics', t, f))).flatMap((f) => readJson(at('atlas', 'topics', t, f)));
const ids = unit.topics.map((x) => x.id);

test('System design unit 1 is answer-first: every lesson passes the v2 contract, fits its word cap and takes 5–12 minutes', () => {
  const ctx = { bench: benchNames(unit), caseStudy: !!unit.case_study };
  for (const id of ids) {
    const t = topic(id);
    assert.ok(isV2(t), `${id} is answer-first`);
    assert.deepEqual(lessonReport(t, ctx).filter((c) => !c.ok).map((c) => `${c.id}: ${c.detail}`), [], id);
    assert.ok(lessonWords(t).total <= WORD_CAPS[t.size], `${id}: ${lessonWords(t).total} words`);
    assert.ok(t.est_min >= 5 && t.est_min <= 12, `${id}: ${t.est_min} min`);
  }
});

test('no unit-1 lesson, practice item, sealed form or placement item names the old running example; the bench stays for the capstone', () => {
  assert.deepEqual(benchNames(unit), ['Stubwhistle']);
  assert.equal(unit.case_study, false);
  assert.match(unit.capstone.prompt_md, /Stubwhistle/, 'the capstone combines the unit on its shared scenario');
  for (const id of ids) {
    const t = topic(id);
    const lesson = JSON.stringify([t.answer, t.example, t.how, t.check, t.deeper, t.glossary, t.anticipated_doubts, t.recap]);
    assert.doesNotMatch(lesson, /stubwhistle/i, `${id} lesson`);
    for (const x of itemsOf(id)) assert.doesNotMatch(JSON.stringify(x), /stubwhistle/i, x.id);
  }
});

test('DNS is split in three: each topic owns its KCs and items; unit, route, halfway point and concept map agree', () => {
  const dns = ['sd-dns', 'sd-dns-records', 'sd-dns-routing'];
  assert.deepEqual(ids.slice(ids.indexOf('sd-dns'), ids.indexOf('sd-dns') + 3), dns);
  assert.deepEqual(dns.map((t) => topic(t).kcs.map((k) => k.id)), [['kc-dns-resolution', 'kc-dns-caching'], ['kc-dns-records'], ['kc-dns-routing']]);
  for (const t of dns) {
    const own = new Set(topic(t).kcs.map((k) => k.id));
    for (const x of itemsOf(t)) {
      assert.ok(x.id.startsWith(`${t}/`) && x.topic === t, x.id);
      assert.ok(x.kcs.some((k) => own.has(k)), `${x.id} tags a KC of ${t}`);
    }
    assert.equal(course.placements[t].tier, 'must', t);
    assert.ok(course.committed_route.topics.includes(t), t);
  }
  const route = ids.filter((t) => course.committed_route.topics.includes(t));
  assert.equal(unit.halfway_after, Math.ceil(route.length / 2));
  const g = parseFlowchart(unit.concept_map);
  assert.deepEqual(ids.filter((t) => !g.nodes.some((n) => n.id === t)), []);
  assert.ok(dns.every((t) => unit.capstone.uses.includes(t)));
});

test('the frozen flow lesson (sd-cache-basics as written for the flow format) passes every flow row with its unit\'s bench', () => {
  const t = flowLesson();
  const u = readJson(at('courses', SD, 'units', `${course.placements['sd-cache-basics'].unit}.json`));
  assert.ok(isFlow(t) && !isV2(t));
  assert.deepEqual(lessonReport(t, { bench: benchNames(u), caseStudy: !!u.case_study }).filter((c) => !c.ok).map((c) => `${c.id}: ${c.detail}`), []);
  assert.ok(flowWords(t).main <= FLOW_CAPS.main[t.size] && flowWords(t).total <= FLOW_CAPS.total[t.size]);
  assert.doesNotMatch(JSON.stringify([t.hook, t.answer, t.flow, t.deeper, t.recap]), /stubwhistle/i);
});
