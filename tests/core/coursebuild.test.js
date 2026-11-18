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
  course: { course_pass: { course: { id: 'widgets', title: 'Widgets', archetype: 'concept', unit_prefix: 'wd', first_unit: 1 }, outcomes: [{ id: 'o1', text: 'do o1', observable: 'a o1' }], exclusions: [], stages: [{ id: 'wd-p1', title: 'Widgets', outcome: ['o1'], assumes: [], provides: [], topic_estimate: 3 }] }, plan: [{ stage: 'wd-p1', topics: ['gear', 'spring', 'lever'].map((x) => ({ id: `wd-${x}`, title: x })) }], fork: null },
  stage, patch: { topics: [], remove: [] },
});

function fakeCli(script, extra = {}) {
  const root = mkdtempSync(join(tmpdir(), 'adhy-cb-'));
  const file = join(root, 'script.json');
  writeFileSync(file, JSON.stringify(script));
  const restore = useFakeEnv(root, { FAKE_ARCHITECT: file, ...extra });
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
    assert.deepEqual(calls().map((c) => c.mode), ['propose', 'map', 'course', 'stage', 'patch'], 'one repair round (a patch of the two topics) tried first');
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
    assert.deepEqual(readdirSync(join(root, 'course', 'sections')).sort(), ['widgets-cases.json', 'widgets-mixed.json'], 'a new concept course gets its default sections: mixed practice and case studies');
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

const stageOf = (n, topics, outcome = ['o1']) => ({ stage: { id: `wd-p${n}`, title: `Stage ${n}`, outcome, assumes: [], provides: [] }, sections: [{ id: `part-${n}`, title: `Part ${n}`, rank: 1 }], topics: topics.map((t) => ({ ...t, section: `part-${n}` })), groups: {} });
const NOTES_SRC = { id: 'wd-notes', kind: 'toc', authority: 'secondary', ref: 'https://raw.example/notes/README.md', why: 'notes repo' };
function multiScript(stages, { estimates = stages.map((x) => x.topics.length), plan, outcomes = ['o1'], extra = {} } = {}) {
  return {
    propose: PROPOSE([GUIDE, NOTES_SRC]),
    map: SCRIPT(null).map,
    course: { course_pass: { course: { id: 'widgets', title: 'Widgets', archetype: 'concept', unit_prefix: 'wd', first_unit: 1 }, outcomes: outcomes.map((id) => ({ id, text: `do ${id}`, observable: `a ${id}` })), exclusions: [],
      stages: stages.map((x, i) => ({ id: x.stage.id, title: x.stage.title, outcome: x.stage.outcome, assumes: [], provides: [], topic_estimate: estimates[i] })) },
    plan: plan || stages.map((x) => ({ stage: x.stage.id, topics: x.topics.map(({ id, title }) => ({ id, title })) })), fork: null },
    stage: { byStage: Object.fromEntries(stages.map((x) => [x.stage.id, x])) },
    ...extra,
  };
}
const spy = (agent, modes) => {
  const seen = [];
  const run = agent.run.bind(agent);
  agent.run = async (job) => {
    const row = { id: job.id, mode: job.mode, input: job.input, start: Date.now() };
    if (modes.includes(job.mode)) seen.push(row);
    const out = await run(job);
    row.end = Date.now();
    return out;
  };
  return seen;
};

test('parallel stage passes (fake CLI): six stages run at most four at a time (the 4-job cap, even when more is asked), heaviest first, each given the whole stage plan; the course compiles clean with no repair', async () => {
  const stages = [1, 2, 3, 4, 5, 6].map((n) => stageOf(n, ['a', 'b', 'c'].map((x) => topic(`s${n}${x}`))));
  const script = multiScript(stages, { estimates: [3, 3, 9, 3, 6, 3] });
  const { root, calls, restore } = fakeCli(script, { FAKE_SLOW_MS: '150' });
  try {
    const lines = [];
    const agent = agentFor(root);
    const seen = spy(agent, ['stage']);
    const r = await architect({ goal: 'Widgets certified CLF2', agent, critic: null, fetchText, outDir: join(root, 'course'), writeAtlas: false, maxLintRounds: 1, parallel: 8, log: (m) => lines.push(m) });
    assert.equal(r.report.outcome, 'ready');
    assert.deepEqual(r.report.rounds.map((x) => `${x.kind}:${x.blocking}`), ['compile:0']);
    assert.deepEqual(calls().map((c) => c.mode), ['propose', 'map', 'course', 'stage', 'stage', 'stage', 'stage', 'stage', 'stage'], 'no repair, no patch');
    assert.equal(readFileSync(join(root, '.fake-state', 'max'), 'utf8'), '4', 'never more than four model calls at once');
    assert.equal(r.report.parallel, 4);
    assert.deepEqual(seen.map((x) => x.input.stage.id), ['wd-p3', 'wd-p5', 'wd-p1', 'wd-p2', 'wd-p4', 'wd-p6'], 'the biggest stages start first');
    const firstFour = seen.slice(0, 4), lastStart = Math.max(...firstFour.map((x) => x.start)), firstEnd = Math.min(...firstFour.map((x) => x.end));
    assert.ok(lastStart < firstEnd, 'the first four stage passes overlap');
    for (const job of seen) {
      assert.deepEqual(job.input.plan, script.course.plan, `${job.id} sees every stage's planned topics`);
      assert.ok(!('earlier' in job.input), 'no stage waits for the earlier ones');
    }
    assert.deepEqual(r.passes.map((p) => p.stage.id), ['wd-p1', 'wd-p2', 'wd-p3', 'wd-p4', 'wd-p5', 'wd-p6'], 'passes come back in stage order');
    assert.deepEqual(blocking(lint({ course: r.course, architect: r.passes }, { phases: ['S'] })), []);
    assert.ok(!lines.some((l) => /^outline ready/.test(l)), 'with no critic there is no last round to overlap');
  } finally { restore(); }
});

test('merge and reconcile (fake CLI): a cross-stage prerequisite whose id drifted from the plan and a topic two stages both wrote are fixed without a model call; the merged topic keeps its outcome, so every lint passes', async () => {
  const p1 = stageOf(1, [
    topic('gears-basic', { title: 'Gear basics' }),
    topic('gear-train'),
    topic('shared', { title: 'Shared idea', kcs: [{ id: 'kc-shared-1', statement: 'A shared idea links gears and springs.' }, { id: 'kc-shared-2', statement: 'Shared ideas carry across stages.' }] }),
  ], ['o1', 'o2']);
  const p2 = stageOf(2, [
    topic('spring-intro', { requires: [{ topic: 'wd-gear-basics', reason: 'springs turn gears' }] }),
    topic('shared-idea', { title: 'Shared idea', kcs: [{ id: 'kc-shared-idea-1', statement: 'A shared idea links springs and gears.' }, { id: 'kc-shared-idea-2', statement: 'Shared ideas move between stages.' }], serves: [{ outcome: 'o2', reason: 'the only o2 topic' }] }),
    topic('spring-rate'),
    topic('spring-fatigue', { requires: [{ topic: 'wd-shared-idea', reason: 'builds on it' }] }),
  ], ['o1', 'o2']);
  const plan = [{ stage: 'wd-p1', topics: [{ id: 'wd-gear-basics', title: 'Gear basics' }, { id: 'wd-gear-train', title: 'gear-train' }, { id: 'wd-shared', title: 'Shared idea' }] },
    { stage: 'wd-p2', topics: ['spring-intro', 'spring-rate', 'spring-fatigue'].map((x) => ({ id: `wd-${x}`, title: x })) }];
  const { root, calls, restore } = fakeCli(multiScript([p1, p2], { plan, outcomes: ['o1', 'o2'] }));
  try {
    const lines = [];
    const r = await architect({ goal: 'Widgets certified CLF2', agent: agentFor(root), critic: null, fetchText, outDir: join(root, 'course'), writeAtlas: false, maxLintRounds: 1, log: (m) => lines.push(m) });
    assert.equal(r.report.outcome, 'ready');
    assert.deepEqual(calls().map((c) => c.mode), ['propose', 'map', 'course', 'stage', 'stage'], `nothing went back to the model\n${lines.join('\n')}`);
    assert.deepEqual(r.report.rounds.map((x) => `${x.kind}:${x.blocking}`), ['compile:0']);
    const kinds = r.report.reconciled.map((c) => `${c.kind}:${c.topic}`);
    assert.deepEqual(kinds, ['duplicate:wd-shared-idea', 'requires:wd-spring-intro', 'requires:wd-spring-fatigue']);
    assert.deepEqual(r.report.reconciled.filter((c) => c.kind === 'requires').map((c) => `${c.from} → ${c.to}`), ['wd-gear-basics → wd-gears-basic', 'wd-shared-idea → wd-shared']);
    assert.ok(!('wd-shared-idea' in r.course.placements));
    assert.equal(r.course.placements['wd-shared'].tier, 'must');
    assert.deepEqual(r.passes[0].topics.find((t) => t.id === 'wd-shared').serves.map((x) => x.outcome), ['o1', 'o2']);
    assert.deepEqual(blocking(lint({ course: r.course, architect: r.passes }, { phases: ['S'] })), []);
    assert.deepEqual(r.report.lints.filter((x) => x.result === 'fail'), []);
    assert.ok(lines.some((l) => /reconcile: 1 duplicate topic merged, 2 prerequisite resolved/.test(l)), lines.join('\n'));
  } finally { restore(); }
});

const BAD = [{ source: 'wd-guide', entry: 'task-9-9-nothing/made-up' }];
const GOOD = [{ source: 'wd-guide', entry: 'task-1-1-explain-gears/gear-trains' }];
function repairScript() {
  const p1 = stageOf(1, [topic('g1', { sources: BAD }), topic('g2'), topic('g3')]);
  const p2 = stageOf(2, [topic('s1'), topic('s2', { sources: BAD }), topic('s3')]);
  const fixed = (pass, id, change) => ({ ...pass.topics.find((t) => t.id === id), ...change });
  const finding = (id, target, claim) => ({ id, severity: 'blocking', rule: '', target, claim, evidence_source: '', evidence_quote: '', fix: 'fix it' });
  return { p1, p2, script: multiScript([p1, p2], { extra: {
    patch: { byStage: {
      'wd-p1': [{ topics: [fixed(p1, 'wd-g1', { sources: GOOD })], remove: [] }, { topics: [fixed(p1, 'wd-g2', { serves: [{ outcome: 'o1', reason: 'g2 is needed to read a gear train' }] })], remove: [] }],
      'wd-p2': { topics: [fixed(p2, 'wd-s2', { sources: GOOD })], remove: [] },
    } },
    review: [{ items: [finding('f1', 'wd-g2', 'the serves reason does not say why')] }, { items: [finding('f9', 'wd-s3', 'a KC is too absolute')] }],
  } }) };
}

test('targeted repair (fake CLI): a bad citation or a critic finding sends a patch for just that topic, not the stage; patches for different stages run in parallel; every other topic comes back untouched', async () => {
  const { p1, p2, script } = repairScript();
  const { root, calls, restore } = fakeCli(script, { FAKE_SLOW_MS: '150' });
  try {
    const lines = [];
    const agent = agentFor(root);
    const patches = spy(agent, ['patch']);
    const critic = agentFor(root, { vendor: 'codex' });
    const r = await architect({ goal: 'Widgets certified CLF2', agent, critic, fetchText, outDir: join(root, 'course'), writeAtlas: false, log: (m) => lines.push(m) });
    assert.equal(r.report.outcome, 'ready');
    assert.deepEqual(calls().map((c) => c.mode), ['propose', 'map', 'course', 'stage', 'stage', 'patch', 'patch', 'review', 'patch', 'review'], 'patches only: no whole-stage repair');
    assert.deepEqual(r.report.rounds.map((x) => `${x.kind}:${x.blocking}`), ['compile:2', 'compile:0', 'critic:1', 'compile:0', 'critic:1']);
    const [a, b, c] = patches;
    assert.deepEqual([a, b].map((x) => [x.input.stage.id, x.input.topics.map((t) => t.id), x.input.editable]).sort(), [['wd-p1', ['wd-g1'], ['wd-g1']], ['wd-p2', ['wd-s2'], ['wd-s2']]], 'each lint patch sees only its topic');
    assert.match(a.input.failures[0].message, /cites unknown entry wd-guide\/task-9-9-nothing\/made-up/);
    assert.ok(Math.max(a.start, b.start) < Math.min(a.end, b.end), 'the two stages were patched at the same time');
    assert.deepEqual([c.input.topics.map((t) => t.id), c.input.findings.map((f) => f.claim)], [['wd-g2'], ['the serves reason does not say why']], 'a critic finding is patched on its topic alone');
    const final = Object.fromEntries(r.passes.flatMap((p) => p.topics.map((t) => [t.id, t])));
    assert.deepEqual(final['wd-g1'].sources, GOOD);
    assert.deepEqual(final['wd-s2'].sources, GOOD);
    assert.equal(final['wd-g2'].serves[0].reason, 'g2 is needed to read a gear train');
    for (const t of [...p1.topics, ...p2.topics].filter((x) => !['wd-g1', 'wd-s2', 'wd-g2'].includes(x.id))) assert.deepEqual(final[t.id], t, `${t.id} untouched`);
    assert.deepEqual(r.passes.map((p) => p.topics.map((t) => t.id)), [['wd-g1', 'wd-g2', 'wd-g3'], ['wd-s1', 'wd-s2', 'wd-s3']], 'order kept');
    assert.equal(r.report.gap.kind, 'critic', 'the last round\'s finding is recorded, not applied');
    assert.deepEqual(blocking(lint({ course: r.course, architect: r.passes }, { phases: ['S'] })), []);
  } finally { restore(); }
});

test('early outline (fake CLI): once the last repair round is done, the course is written and "outline ready" is logged before the last critic round, which runs alongside; never before stage 1 is final', async () => {
  const { script } = repairScript();
  const { root, restore } = fakeCli(script);
  try {
    const lines = [];
    const out = join(root, 'course');
    const critic = agentFor(root, { vendor: 'codex' });
    const at = {};
    const run = critic.run.bind(critic);
    critic.run = async (job) => {
      at[job.id] = { course: existsSync(join(out, 'course.json')), run: existsSync(join(out, 'runs', 'architect-1.json')) ? JSON.parse(readFileSync(join(out, 'runs', 'architect-1.json'), 'utf8')) : null, log: lines.length };
      return run(job);
    };
    const r = await architect({ goal: 'Widgets certified CLF2', agent: agentFor(root), critic, fetchText, outDir: out, writeAtlas: false, log: (m) => lines.push(m) });
    assert.equal(at['critic-1'].course, false, 'nothing is published while a repair round can still change stage 1');
    assert.equal(at['critic-2'].course, true, 'the course was written before the last critic round started');
    assert.equal(at['critic-2'].run.pending, 'the last critic round');
    assert.equal(at['critic-2'].run.outcome, 'ready');
    const ready = lines.findIndex((l) => /^outline ready: widgets/.test(l));
    const lastPatch = lines.map((l, i) => (/^ {2}patch wd-p1: .*critic round 1/.test(l) ? i : -1)).filter((i) => i >= 0).at(-1);
    assert.ok(lastPatch > 0 && ready > lastPatch, 'the outline is published only after stage 1\'s last patch');
    assert.ok(ready < at['critic-2'].log, 'and before the last critic round');
    assert.match(lines[ready + 1], /^5 critic \(codex\) · last round: its findings are recorded, not applied/);
    const file = JSON.parse(readFileSync(join(out, 'runs', 'architect-1.json'), 'utf8'));
    assert.equal(file.early_outline, true);
    assert.equal(file.pending, undefined);
    assert.ok(existsSync(join(out, 'findings', '2.json')), 'the last round\'s findings are written when it ends');
    assert.ok(file.timeline.outline <= file.timeline.done);
    assert.deepEqual(JSON.parse(readFileSync(join(out, 'course.json'), 'utf8')), r.course, 'the course written early is the final course');
  } finally { restore(); }
});

