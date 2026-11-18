import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { architect, scout, outputValidator } from '../../tools/architect.mjs';
import { makeAgent } from '../../tools/agent.mjs';
import { intentFor } from '../../app/core/intake.js';
import { lint, blocking } from '../../app/core/lint.js';
import { parseMarkdownToc, sourceQuality } from '../../app/core/scout.js';
import { useFakeEnv } from './desk-fixture.js';

const SITE = 'https://docs.widgets.example/exam/wdg-c01';
const GUIDE_HTML = `<!doctype html><html><body><main><h1>Widgets exam guide</h1><p>Rendered by scripts.</p></main></body></html>`;
const GUIDE_MD = `# Widgets Certified Fundamentals (WDG-C01)

## Content outline
+ [Domain 1: Gears](wdg-c01-domain1.md)
+ [Domain 2: Springs](wdg-c01-domain2.md)
+ [Domain 3: Levers](wdg-c01-domain3.md)

## Survey
+ [Take our survey](https://survey.widgets.example/form)
`;
const domain = (n, name, items) => `# Domain ${n}: ${name}\n\n## Task ${n}.1: Explain ${name.toLowerCase()}\nKnowledge of:\n${items.map((i) => `+ ${i}`).join('\n')}\n`;
const JUNK = `# Widget notes

## Buy This Widget Study Notes PDF
- [Buy now](https://shop.example/pdf)

## Table of contents
- [Gears](#gears)
- [Springs](#springs)

## Other Widget And Gadget Certification Notes
- [Gadget notes](https://example.com/gadget)
- [Doohickey notes](https://example.com/doo)

## Star History
[![chart](https://stars.example/x.svg)](https://stars.example)
`;
const NOTES = `# Widget study notes

## Buy This Widget Study Notes PDF
- [Buy now](https://shop.example/pdf)

## Table of contents
- [Gears](./sections/gears.md)
  - Gear ratios, Gear trains, Backlash
- [Springs](./sections/springs.md)
  - Hooke's law, Spring rate, Fatigue
- [Levers](./sections/levers.md)
  - Fulcrum, Mechanical advantage, Lever classes

## Star History
[![chart](https://stars.example/x.svg)](https://stars.example)
`;
const PAGES = {
  'https://raw.example/junk/README.md': JUNK,
  'https://raw.example/notes/README.md': NOTES,
  [`${SITE}.html`]: GUIDE_HTML,
  [`${SITE}.md`]: GUIDE_MD,
  [`https://docs.widgets.example/exam/wdg-c01-domain1.md`]: domain(1, 'Gears', ['Gear ratios', 'Gear trains']),
  [`https://docs.widgets.example/exam/wdg-c01-domain2.md`]: domain(2, 'Springs', ['Spring rate']),
  [`https://docs.widgets.example/exam/wdg-c01-domain3.md`]: domain(3, 'Levers', ['Lever classes']),
};
const fetched = [];
const fetchText = async (url) => { fetched.push(url); return PAGES[url] ? { ok: true, status: 200, text: PAGES[url] } : { ok: false, status: 404, text: '' }; };

const kc = (id) => ({ id: `kc-${id}`, statement: `The ${id} rule holds.` });
const topic = (id, extra = {}) => ({
  id: `wd-${id}`, title: id, size: 'standard', est_min: 8, section: 'basics', mode_hint: 'quiz', kcs: [kc(`${id}-1`), kc(`${id}-2`)],
  serves: [{ outcome: 'o1', reason: 'needed' }], requires: [], suggests: [], confusable_with: [], introduces: [id], uses: [],
  sources: [{ source: 'wd-guide', entry: 'task-1-1-explain-gears/gear-ratios' }],
  problem_ideas: [1, 2, 3, 4, 5, 6].map((i) => `${id} idea ${i}`), depth_threads: [], lens: { score: 0.8, reason: 'core' }, ...extra,
});
const pass = (topics) => ({ stage: { id: 'wd-p1', title: 'Widgets', outcome: ['o1'], assumes: [], provides: [] }, sections: [{ id: 'basics', title: 'Basics', rank: 1 }], topics, groups: {} });
const SOURCED = pass([topic('gear'), topic('spring'), topic('lever')]);
const UNSOURCED = pass([topic('gear'), topic('spring', { sources: [] }), topic('lever', { sources: [] })]);
const CYCLE = pass([topic('gear', { requires: [{ topic: 'wd-lever', reason: 'loop' }] }), topic('spring'), topic('lever', { requires: [{ topic: 'wd-gear', reason: 'loop' }] })]);
const PROPOSE = (urls) => ({ reading: 'Widgets Certified Fundamentals (WDG-C01)', roadmap: '', urls });
const GUIDE = { id: 'wd-guide', kind: 'syllabus', authority: 'official', ref: `${SITE}.html`, why: 'the official exam guide' };
const SCRIPT = (stage) => ({
  propose: PROPOSE([GUIDE, { id: 'wd-notes', kind: 'toc', authority: 'secondary', ref: 'https://raw.example/notes/README.md', why: 'a widely used notes repo' }]),
  map: { items: [{ id: 'gear-ratios', title: 'Gear ratios', aliases: [], refs: [{ source: 'wd-guide', section: 'task-1-1-explain-gears', entry: 'gear-ratios' }] }] },
  course: { course_pass: { course: { id: 'widgets', title: 'Widgets', archetype: 'concept', unit_prefix: 'wd', first_unit: 1 }, outcomes: [{ id: 'o1', text: 'do o1', observable: 'a o1' }], exclusions: [], stages: [{ id: 'wd-p1', title: 'Widgets', outcome: ['o1'], assumes: [], provides: [], topic_estimate: 3 }] }, fork: null },
  stage, repair: stage,
});

function fakeCli(script) {
  const root = mkdtempSync(join(tmpdir(), 'adhy-cb-'));
  const file = join(root, 'script.json');
  writeFileSync(file, JSON.stringify(script));
  const restore = useFakeEnv(root, { FAKE_ARCHITECT: file });
  const calls = () => (existsSync(join(root, '.fake-state', 'calls.jsonl')) ? readFileSync(join(root, '.fake-state', 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  return { root, calls, restore };
}

const agentFor = (root, extra = {}) => makeAgent({ vendor: 'claude', validate: outputValidator(), cacheDir: join(root, 'cache'), effort: 'high', ...extra });
const run = (root, agent, out) => architect({ goal: 'Widgets certified CLF2', agent, critic: null, fetchText, outDir: join(root, out), writeAtlas: false, maxLintRounds: 1 });

test('sources: a junk README (ads, anchor-only contents, other notes) is rejected; a notes repo whose contents list links to its own documents is read through that list', () => {
  const junk = parseMarkdownToc(JUNK);
  assert.deepEqual(junk.sections, []);
  assert.deepEqual(junk.dropped, ['Buy This Widget Study Notes PDF', 'Other Widget And Gadget Certification Notes', 'Star History', 'Table of contents']);
  assert.match(sourceQuality(junk).reason, /no course content: only 3 section\(s\) of ads, link lists or other notes/);
  const notes = parseMarkdownToc(NOTES);
  assert.deepEqual(notes.sections.map((s) => s.title), ['Gears', 'Springs', 'Levers']);
  assert.deepEqual(notes.sections[1].entries.map((e) => e.title), ['Springs', "Hooke's law", 'Spring rate', 'Fatigue']);
  assert.equal(sourceQuality(notes).ok, true);
  const plain = parseMarkdownToc('# Services\n\n## Compute\n+ Virtual machines\n+ Containers\n+ This sentence is prose, not a topic.\n\n## Storage\n### Object storage\n+ A bullet under a heading block is not an entry\n');
  assert.deepEqual(plain.sections.map((s) => s.entries.map((e) => e.title)), [['Compute', 'Virtual machines', 'Containers'], ['Storage', 'Object storage']], 'short plain bullets count only in list-shaped sections');
});

test('sources (fake CLI): the scout reads the goal, rejects a junk README, asks again, and pins an official guide (Markdown twin, linked pages followed) plus a secondary source', async () => {
  const { root, calls, restore } = fakeCli({
    propose: [PROPOSE([{ id: 'wd-junk', kind: 'toc', authority: 'secondary', ref: 'https://raw.example/junk/README.md', why: 'notes' }]),
      PROPOSE([GUIDE, { id: 'wd-notes', kind: 'toc', authority: 'secondary', ref: 'https://raw.example/notes/README.md', why: 'notes repo' }])],
    map: { items: [] },
  });
  try {
    const lines = [];
    const sc = await scout({ goal: 'Widgets certified CLF2', intent: intentFor('Widgets certified CLF2'), courseId: 'widgets-certified-clf2', agent: agentFor(root), fetchText, log: (m) => lines.push(m) });
    assert.equal(sc.reading, 'Widgets Certified Fundamentals (WDG-C01)');
    assert.equal(intentFor('AWS Certified Cloud Practitioner').chips.target, 'exam', 'a certification goal is an exam goal');
    const log = sc.report.proposed;
    const junk = log.find((x) => x.id === 'wd-junk');
    assert.equal(junk.kept, false);
    assert.match(junk.reason, /ads, link lists or other notes/);
    assert.deepEqual(sc.sources.entries.map((e) => e.id), ['wd-guide', 'wd-notes']);
    const guide = log.find((x) => x.id === 'wd-guide');
    assert.deepEqual([guide.kept, guide.read, guide.followed, guide.round, guide.authority], [true, `${SITE}.md`, 3, 2, 'official']);
    assert.deepEqual(guide.dropped, ['Survey']);
    assert.deepEqual(sc.sources.entries[0].sections.map((s) => s.title), ['Content outline', 'Task 1.1: Explain gears', 'Task 2.1: Explain springs', 'Task 3.1: Explain levers']);
    assert.deepEqual(sc.sources.entries[0].sections[1].entries.map((e) => e.title), ['Task 1.1: Explain gears', 'Gear ratios', 'Gear trains']);
    assert.ok(lines.some((l) => /1 usable source|0 usable source/.test(l) && /asking for more/.test(l)), lines.join('\n'));
    assert.deepEqual(calls().map((c) => c.mode), ['propose', 'propose', 'map'], 'two propose rounds through the CLI, then the map');
    assert.ok(calls().every((c) => c.effort === 'high'), 'the scout runs at the build effort');
  } finally { restore(); }
});

test('gap proceeds (fake CLI): must topics still unsourced after the repair rounds are kept as generated-only and recorded in the run file; the build is ready', async () => {
  const { root, calls, restore } = fakeCli(SCRIPT(UNSOURCED));
  try {
    const lines = [];
    const r = await architect({ goal: 'Widgets certified CLF2', agent: agentFor(root), critic: null, fetchText, outDir: join(root, 'course'), writeAtlas: false, maxLintRounds: 1, log: (m) => lines.push(m) });
    assert.equal(r.report.outcome, 'ready');
    assert.equal(r.report.gap, null);
    assert.deepEqual(r.report.accepted.generated_only, ['wd-spring', 'wd-lever']);
    assert.deepEqual(calls().map((c) => c.mode), ['propose', 'map', 'course', 'stage', 'repair'], 'one repair round tried first');
    for (const id of ['wd-spring', 'wd-lever']) {
      assert.equal(r.course.placements[id].tier, 'must');
      assert.equal(r.course.placements[id].sourcing_gap, true);
      assert.ok(r.course.placements[id].badges.includes('generated-only'), id);
    }
    assert.ok(!r.course.placements['wd-gear'].badges.includes('generated-only'));
    const l14 = r.results.find((x) => x.id === 'L14');
    assert.deepEqual([l14.result, l14.detail], ['pass', '2 must generated-only (sourcing gap recorded)']);
    assert.deepEqual(blocking(lint({ course: r.course, architect: r.passes }, { phases: ['S'] })), []);
    const file = JSON.parse(readFileSync(join(root, 'course', 'runs', 'architect-1.json'), 'utf8'));
    assert.deepEqual(file.accepted.generated_only, ['wd-spring', 'wd-lever']);
    assert.equal(file.outcome, 'ready');
    assert.ok(lines.some((l) => /kept 2 item\(s\) after 1 repair round\(s\): 2 must topic\(s\) without a source become generated-only/.test(l)), lines.join('\n'));
  } finally { restore(); }
});

test('retry is not cached (fake CLI): a failed attempt drops its saved outputs, so the retry makes real calls; an unfailed attempt is reused unless the retry is fresh', async () => {
  const { root, calls, restore } = fakeCli(SCRIPT(CYCLE));
  try {
    const lines = [];
    const first = await architect({ goal: 'Widgets certified CLF2', agent: agentFor(root), critic: null, fetchText, outDir: join(root, 'a1'), writeAtlas: false, maxLintRounds: 1, log: (m) => lines.push(m) });
    assert.equal(first.report.outcome, 'failed', 'a cycle is a real blocker');
    assert.deepEqual(first.report.gap.failures.map((f) => f.id), ['L1']);
    const n1 = calls().length;
    assert.equal(n1, 5);
    assert.deepEqual(readdirSync(join(root, 'cache')), [], 'the failed attempt left nothing to replay');
    assert.ok(lines.some((l) => /cache · dropped 5 saved output\(s\) from this failed attempt/.test(l)), lines.join('\n'));
    const second = await run(root, agentFor(root), 'a2');
    assert.equal(calls().length, 2 * n1, 'the retry made every call again');
    assert.ok(second.report.calls.every((c) => !c.cached));
    writeFileSync(join(root, 'script.json'), JSON.stringify(SCRIPT(SOURCED)));
    const ok = await run(root, agentFor(root), 'b1');
    assert.equal(ok.report.outcome, 'ready');
    const n2 = calls().length;
    assert.equal(readdirSync(join(root, 'cache')).length, 4, 'a good attempt keeps its outputs for a resume');
    const resumed = await run(root, agentFor(root), 'b2');
    assert.equal(calls().length, n2, 'a resume after an interruption reuses them');
    assert.ok(resumed.report.calls.every((c) => c.cached));
    await run(root, agentFor(root, { fresh: true }), 'b3');
    assert.equal(calls().length, n2 + 4, 'a fresh attempt never reads them');
  } finally { restore(); }
});
