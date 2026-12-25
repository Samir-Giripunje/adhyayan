import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { diagramIssues, diagramText, diagramSummary, playSteps, stepTargets, stepOfKey, textSteps, laterTerms, notOwn, lessonDiagrams, visualFitIssues, DIAGRAM_KINDS, imageAssets, IMAGE_MAX_BYTES, ASSET_PATH, faultIssues, faultWhere, goneFrames, keepsState, picShape } from '../../app/core/diagram.js';
import { layoutDiagram } from '../../app/core/diagram-layout.js';
import { FAULTS, TRACEBACK, MEM_DEFAULT } from '../../app/core/demo-pictures.js';
import { v2Parts, lessonLayout, mainEnd, isFlow } from '../../app/core/lesson.js';
import { lessonReport } from '../../app/core/stock.js';
import { bridgeProblems, assembleBridge, blockText } from '../../app/core/tutor.js';
import { diagramValidator, validator } from '../../tools/node.mjs';
import { readJson } from './course-fixtures.js';
import { CONTENT } from '../content.mjs';

const validate = diagramValidator();
const D = (kind, spec, over = {}) => ({ type: 'diagram', id: `dg-t-${kind}`, kind, title: `A ${kind} diagram`, alt: `What the ${kind} diagram shows, in words.`, spec, ...over });
const flow = () => D('flow', { nodes: [{ id: 'a', label: 'Browser' }, { id: 'b', label: 'Cache' }, { id: 'c', label: 'Server' }], edges: [{ from: 'a', to: 'b', label: 'request', step: 1 }, { from: 'b', to: 'c', label: 'on a miss', step: 2 }] });
const arch = () => D('architecture', { nodes: [{ id: 'u', type: 'user', label: 'Users' }, { id: 'app', type: 'server', label: 'App servers', count: 3, step: 1 }, { id: 'db', type: 'db', label: 'Database', step: 2 }], edges: [{ from: 'u', to: 'app', label: 'HTTPS' }, { from: 'app', to: 'db', label: 'query' }, { from: 'db', to: 'app', label: 'rows' }], zones: [{ label: 'Region A', nodes: ['app', 'db'] }] });
const seq = () => D('sequence', { participants: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Server' }], messages: [{ from: 'c', to: 's', label: 'GET /', step: 1 }, { from: 's', kind: 'note', label: 'reads the page' }, { from: 's', to: 'c', kind: 'reply', label: '200 OK', step: 2 }], frames: [{ kind: 'loop', label: 'each page', from: 1, to: 3 }] });
const chart = () => D('chart', { type: 'line', x: { label: 'Load', unit: 'requests/s', min: 0, max: 500 }, y: { label: 'In flight', unit: 'requests', min: 0, max: 50 }, series: [{ label: '100 ms', points: [[0, 0], [500, 50]] }, { label: '50 ms', points: [[0, 0], [500, 25]] }], annotations: [{ x: 200, y: 10, label: '200/s × 0.05 s = 10', step: 1 }] });
const mem = () => D('memory', { code: 'a = [1]\nb = a', steps: [
  { line: 1, run: 'a = [1]', label: 'a names a list', step: 1, frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }] }], objects: [{ id: 'l', type: 'list', label: 'list', fields: [{ name: '0', value: '1' }] }] },
  { line: 2, run: 'b = a', label: 'b names the same list', step: 2, frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }, { name: 'b', ref: 'l' }] }], objects: [{ id: 'l', type: 'list', label: 'list', fields: [{ name: '0', value: '1' }] }], output: [] },
] });
const img = () => D('image', { src: 'app/assets/server-rack.svg', credit: 'Drawn for Adhyayan', licence: 'CC0', width: 480, height: 240 });
const tb = () => D('traceback', { text: TRACEBACK.spec.text, sources: TRACEBACK.spec.sources });
const ALL = { flow, architecture: arch, sequence: seq, chart, memory: mem, image: img, traceback: tb };

test('every kind has a good example that validates against its schema and passes the gate', () => {
  assert.deepEqual(Object.keys(ALL).sort(), [...DIAGRAM_KINDS].sort());
  for (const [kind, make] of Object.entries(ALL)) {
    assert.deepEqual(validate(make()), [], `${kind} schema`);
    assert.deepEqual(diagramIssues(make(), { validate, exists: () => true }), [], `${kind} gate`);
  }
});

test('each kind schema rejects a malformed spec', () => {
  const bad = {
    flow: { nodes: [{ id: 'a' }], edges: [] },
    architecture: { nodes: [{ id: 'a', type: 'robot', label: 'A' }, { id: 'b', type: 'db', label: 'B' }], edges: [{ from: 'a', to: 'b' }] },
    sequence: { participants: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], messages: [{ from: 'a', label: 'no target' }] },
    chart: { type: 'pie', x: { label: 'x' }, y: { label: 'y' }, series: [] },
    memory: { steps: [{ label: 'x', frames: [{ name: 'global', vars: [{ name: 'a', ref: 'l' }] }], objects: [{ id: 'l', type: 'gadget', label: 'l' }] }] },
    image: { src: 'https://example.com/cat.png', credit: 'x', licence: 'y' },
  };
  for (const [kind, spec] of Object.entries(bad)) assert.ok(validate(D(kind, spec)).length > 0, kind);
  assert.ok(validate({ ...flow(), alt: 'too short' }).length > 0, 'alt of at least 20 characters');
  assert.ok(validate({ ...flow(), svg: '<path d="M0 0"/>' }).length > 0, 'no drawn SVG rides along');
});

test('the topic schema takes a diagram in how.visual and in one Go deeper section, and a visual_fit tag', () => {
  const dns = readJson('atlas/topics/sd-dns/topic.json');
  const v = validator();
  assert.deepEqual(v('topic', dns), []);
  assert.deepEqual(v('topic', { ...dns, deeper: [{ ...dns.deeper[0], visual: chart() }, ...dns.deeper.slice(1)] }), []);
  assert.ok(v('topic', { ...dns, visual_fit: { kind: 'doodle', why: 'x' } }).length > 0);
  assert.ok(v('topic', { ...dns, how: { ...dns.how, visual: { ...dns.how.visual, kind: 'doodle' } } }).length > 0);
});

test('gate: too many nodes, a missing alt, a term a later lesson introduces, a long label, no chart units, a remote image', () => {
  const big = D('flow', { nodes: Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, label: `Step ${i}` })), edges: Array.from({ length: 9 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })) });
  assert.match(diagramIssues(big).join('\n'), /10 nodes \(at most 9\)/);
  assert.match(diagramIssues({ ...flow(), alt: '' }).join('\n'), /alt text missing/);
  assert.match(diagramIssues(flow(), { later: ['cache'] }).join('\n'), /node b label "Cache" uses "cache", which a later lesson introduces/);
  assert.deepEqual(diagramIssues(flow(), { later: notOwn(['cache'], 'A cache keeps copies.') }), [], 'a term the lesson itself already uses is its own');
  const long = flow(); long.spec.edges[0].label = 'the request goes to the cache first';
  assert.match(diagramIssues(long).join('\n'), /edge 1 label .* is 7 words \(at most 4\)/);
  const noUnit = chart(); delete noUnit.spec.y.unit;
  assert.match(diagramIssues(noUnit).join('\n'), /y axis has no unit/);
  assert.match(diagramIssues(D('image', { src: 'https://example.com/a.png', credit: 'x', licence: 'y' })).join('\n'), /local file/);
  assert.match(diagramIssues(img(), { exists: () => false }).join('\n'), /does not exist/);
  const dangling = flow(); dangling.spec.edges.push({ from: 'a', to: 'zz' });
  assert.match(diagramIssues(dangling).join('\n'), /names a node that does not exist/);
  const memBad = mem(); memBad.spec.steps[1].frames[0].vars[1].ref = 'gone';
  assert.match(diagramIssues(memBad).join('\n'), /points at gone/);
  assert.match(diagramIssues(flow(), { howMd: 'No numbered steps here.' }).join('\n'), /tagged step 1, but the text beside the diagram has no numbered steps/);
  assert.deepEqual(diagramIssues(flow(), { howMd: '1. Ask.\n2. Miss.' }), []);
});

test('gate: it must lay out legibly on a laptop', () => {
  const wide = D('sequence', { participants: Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, label: `Participant number ${i}` })), messages: [{ from: 'p0', to: 'p8', label: 'hello' }] });
  assert.match(diagramIssues(wide).join('\n'), /its letters fall under 12 px|too small to read/);
});

test('laterTerms reads the course order: terms only a later lesson introduces', () => {
  const topics = { a: { introduces: ['IP address'] }, b: { introduces: ['DNS'] }, c: { introduces: ['TTL', 'dns'] } };
  assert.deepEqual(laterTerms(['a', 'b', 'c'], topics, 'a'), ['dns', 'ttl']);
  assert.deepEqual(laterTerms(['a', 'b', 'c'], topics, 'b'), ['ttl']);
  assert.deepEqual(laterTerms(['a', 'b', 'c'], topics, 'zz'), []);
});

test('step sync: numbered text steps, the elements each step lights, and the play frames', () => {
  assert.deepEqual(textSteps('Intro.\n\n1. Ask the root.\n2. Ask the TLD.\n3. Ask the server.\n\nAfter.\n\n1. Another list'), [{ n: 1, text: 'Ask the root.' }, { n: 2, text: 'Ask the TLD.' }, { n: 3, text: 'Ask the server.' }]);
  assert.deepEqual(textSteps('```python\n1. not a step\n```\nNo list.'), []);
  assert.deepEqual([...stepTargets(flow())], [[1, ['e:0']], [2, ['e:1']]]);
  assert.deepEqual([...stepTargets(arch())], [[1, ['n:app']], [2, ['n:db']]]);
  assert.deepEqual([...stepTargets(seq())], [[1, ['m:0']], [2, ['m:2']]]);
  assert.deepEqual([...stepTargets(chart())], [[1, ['a:0']]]);
  assert.deepEqual([...stepTargets(mem())], [[1, ['snap:0']], [2, ['snap:1']]]);
  assert.equal(stepOfKey(seq(), 'm:2'), 2);
  assert.equal(stepOfKey(seq(), 'm:1'), null);
  const f = playSteps(flow());
  assert.equal(f.length, 2);
  assert.deepEqual(f[0].keys, ['e:0', 'n:a', 'n:b']);
  assert.equal(f[1].caption, 'Cache → Server: on a miss');
  assert.equal(playSteps(seq())[1].caption, 'Server: reads the page');
  assert.equal(playSteps(mem())[1].snapshot, 1);
  assert.deepEqual(playSteps(chart()), [], 'a chart has no play steps');
});

test('the text alternative lists what the diagram says, for screen readers, the tutor and the novice simulation', () => {
  assert.deepEqual(diagramText(seq()), ['[loop: each page]', 'Client → Server: GET /', 'Note at Server: reads the page', 'Server → Client: 200 OK (reply)']);
  assert.match(diagramText(arch()).join('\n'), /App servers: server ×3, in Region A/);
  assert.match(diagramText(chart())[0], /100 ms: 0 requests\/s → 0 requests, 500 requests\/s → 50 requests/);
  assert.match(diagramText(mem())[1], /b = a: b names the same list\. Names: your script: a → l, b → l\..* Values: l = /);
  assert.match(diagramSummary(flow()), /^\[Flow diagram\] A flow diagram\./);
  assert.match(blockText(flow()), /Browser → Cache: request/);
});

test('a diagram is appended to the lesson blocks: adding one never renumbers what bridges anchor to', () => {
  const dns = readJson('atlas/topics/sd-dns/topic.json');
  const bare = { ...dns, how: { md: dns.how.md } };
  const before = v2Parts(bare)[0].beats[0].blocks.map((b) => b.id);
  const after = v2Parts(dns)[0].beats[0].blocks;
  assert.deepEqual(after.slice(0, before.length).map((b) => b.id), before);
  assert.equal(after.at(-1).block.type, 'diagram');
  const L = lessonLayout(dns);
  assert.equal(L.visual.id, after.at(-1).id);
  assert.equal(after[mainEnd(dns.parts[0].beats[0])].block.type, 'check', 'a bridge with no focus still goes after the check');
  const withDeeper = { ...dns, deeper: [{ ...dns.deeper[0], visual: chart() }, ...dns.deeper.slice(1)] };
  const L2 = lessonLayout({ ...withDeeper, parts: v2Parts(withDeeper) });
  assert.equal(L2.deeper[0].visual.block.kind, 'chart');
  assert.deepEqual(v2Parts(withDeeper)[0].beats[0].blocks.slice(0, before.length).map((b) => b.id), before);
});

test('lesson gates: the diagram and visual_fit rows, and visual_fit none passes "how it works" with a reason', () => {
  const dns = readJson('atlas/topics/sd-dns/topic.json');
  const rows = Object.fromEntries(lessonReport(dns, { validate }).map((c) => [c.id, c]));
  assert.equal(rows.diagram.ok, true, rows.diagram.detail);
  assert.equal(rows['visual-fit'].ok, true);
  assert.equal(rows.how.ok, true);
  const none = { ...dns, how: { md: dns.how.md }, visual_fit: { kind: 'none', why: 'one idea, no structure to draw' } };
  none.parts = v2Parts(none);
  const r2 = Object.fromEntries(lessonReport(none).map((c) => [c.id, c]));
  assert.equal(r2.how.ok, true, r2.how.detail);
  assert.deepEqual(visualFitIssues({ ...dns, visual_fit: { kind: 'none', why: 'x' } }), ['visual_fit is none, but the lesson has a sequence visual']);
  assert.deepEqual(visualFitIssues({ ...dns, visual_fit: { kind: 'chart', why: 'x' } }), ["visual_fit says chart, but the lesson's visual is sequence"]);
  const broken = { ...dns, how: { ...dns.how, visual: { ...dns.how.visual, alt: 'short' } } };
  assert.equal(lessonReport(broken).find((c) => c.id === 'diagram').ok, false);
  assert.equal(lessonDiagrams(dns).length, 1);
});

test('every converted lesson carries a visual_fit tag, and every diagram in the atlas passes the gate', () => {
  const ids = readdirSync(new URL('atlas/topics/', `file://${CONTENT}`));
  let n = 0;
  for (const id of ids) {
    let t;
    try { t = readJson(`atlas/topics/${id}/topic.json`); } catch { continue; }
    if (isFlow(t)) {
      // A flow lesson's pictures sit in its steps (each step's md is the text beside it); visual_fit names the first.
      const shown = [...t.flow.map((s) => ({ block: s.block, howMd: s.md })), ...(t.deeper || []).map((d) => ({ block: d.visual, howMd: d.md }))].filter((d) => d.block?.type === 'diagram');
      for (const d of shown) { n++; assert.deepEqual(diagramIssues(d.block, { validate, howMd: d.howMd, exists: () => true }), [], id); }
      assert.equal(t.visual_fit.kind, t.flow.map((s) => s.block).find((b) => b && ['diagram', 'compare', 'visual'].includes(b.type))?.kind, id);
      continue;
    }
    for (const d of lessonDiagrams(t)) { n++; assert.deepEqual(diagramIssues(d.block, { validate, howMd: d.howMd, exists: () => true }), [], id); }
    if (t.answer) assert.ok(t.visual_fit, `${id}: v2 lesson without visual_fit`);
    assert.deepEqual(visualFitIssues(t), [], id);
  }
  assert.ok(n >= 16, `${n} diagrams`);
});

test('a tutor bridge may carry one diagram, held to the same gate', () => {
  const out = { kind: 'contrast', title: 'Cache hit vs miss', md: ['A hit skips the server.'], check: { prompt_md: 'Which is faster?', options: [{ id: 'a', md: 'hit', correct: true, why_md: 'y' }, { id: 'b', md: 'miss', correct: false, why_md: 'n' }], kcs: ['kc-x'], difficulty: 1 } };
  assert.deepEqual(bridgeProblems({ ...out, diagram: flow() }, ['kc-x']), []);
  assert.match(bridgeProblems({ ...out, diagram: { ...flow(), alt: '' } }, ['kc-x']).join(), /the diagram: .*alt text missing/);
  const block = assembleBridge({ out: { ...out, diagram: flow() }, anchor: { topic: 't', layer: 'p1', beat: 'b-lesson' }, doubt: 'd1', n: 1, agent: 'test', created: 'now' });
  assert.equal(block.diagram.kind, 'flow');
  assert.equal(assembleBridge({ out, anchor: { topic: 't', layer: 'p1', beat: 'b-lesson' }, doubt: 'd1', n: 1, agent: 'test', created: 'now' }).diagram, undefined);
});

// ── batch 3: fault toggles, call frames that end, traceback pictures, state kept in the lesson draft ──────────────
const clone = (x) => JSON.parse(JSON.stringify(x));
const fz = (fn) => { const b = clone(FAULTS); fn(b.spec.faults, b); return faultIssues(b); };

test('fault toggles: the demo passes; each place is a real spot with an outcome from the list and the reason', () => {
  assert.deepEqual(faultIssues(FAULTS), []);
  assert.deepEqual(diagramIssues(FAULTS, { validate, exists: () => true }), []);
  assert.deepEqual(FAULTS.spec.faults.points.map((p) => faultWhere(FAULTS, p)), [
    'Queue crashes between messages 1 and 2', 'Worker A crashes between messages 4 and 5', 'Worker A is slow between messages 4 and 5',
    'Worker A crashes between messages 6 and 7', 'the link Worker A–Queue is cut between messages 6 and 7',
  ]);
  assert.deepEqual(fz((f) => { f.outcomes = ['one book']; }).slice(0, 1), ['faults: 1 outcomes (2 to 4: lost / once / twice, or which side answers)']);
  assert.deepEqual(fz((f) => { f.ok = 'three books'; }), ['faults: ok "three books" is not one of the outcomes']);
  assert.deepEqual(fz((f) => { f.points = f.points.slice(0, 1); }), ['faults: 1 places for the fault (2 to 6)']);
  assert.deepEqual(fz((f) => { f.points[1].id = f.points[0].id; }), ['faults: two places with id q-before-store']);
  assert.deepEqual(fz((f) => { f.start = 'nowhere'; }), ['faults: start "nowhere" is not one of the places']);
  assert.deepEqual(fz((f) => { f.points[0].kind = 'flood'; }), ['fault q-before-store: kind "flood" (use crash, slow, cut)']);
  assert.deepEqual(fz((f) => { f.points[0].after = 9; f.points[0].skip = []; }), ['fault q-before-store: after 9 must be a message number from 0 (before the first) to 8']);
  assert.deepEqual(fz((f) => { f.points[0].at = 'zz'; }), ['fault q-before-store: at "zz" is not a participant (the one that crashes)']);
  assert.deepEqual(fz((f) => { f.points[4].between = ['wa', 'wa']; }), ['fault ack-lost: a cut link is between two different participants (between: [a, b])']);
  assert.deepEqual(fz((f) => { f.points[0].outcome = 'a fire'; }), ['fault q-before-store: outcome "a fire" is not one of "no book", "one book", "two books"']);
  assert.deepEqual(fz((f) => { f.points[0].md = ' '; }), ['fault q-before-store: no md (what happens and why, shown with the outcome)']);
  assert.deepEqual(fz((f) => { f.points[3].skip = [6, 7]; }), ['fault a-after-ok: skip 6 must be a message after the fault (7 to 8)']);
  assert.deepEqual(fz((f) => { f.points[2].kind = 'crash'; }), ['faults: a-before-send and a-slow put the same fault in the same place']);
  assert.deepEqual(fz((f) => { f.points.forEach((p) => { p.outcome = 'one book'; }); }), ['faults: every place gives the same outcome, so moving the fault teaches nothing']);
  // the schema holds the shape too
  const bad = clone(FAULTS); bad.spec.faults.points[0].color = 'red';
  assert.ok(validate(bad).length > 0);
});

test('memory: the frame of a call that has returned is named, for one step, in the picture and its text', () => {
  const steps = MEM_DEFAULT.spec.steps;
  assert.deepEqual(steps.map((st) => goneFrames(steps, st).map((f) => f.id)), [[], [], [], ['c1'], [], [], ['c2']]);
  assert.match(diagramText(MEM_DEFAULT).join('\n'), /add_note finished, its frame is gone/);
});

test('pictures that keep state: a stepped picture keeps its old signature; faults and a tap question add theirs', () => {
  const stepped = { ...mem(), start: 1 };
  assert.deepEqual(picShape(stepped), { start: 1, n: 2 }, 'a stepped picture saved before batch 3 still comes back');
  assert.equal(keepsState(stepped), true);
  assert.equal(keepsState(mem()), false, 'a picture that plays freely keeps nothing');
  assert.equal(keepsState(FAULTS), true);
  assert.deepEqual(picShape(FAULTS).faults, FAULTS.spec.faults.points.map((p) => [p.id, p.outcome]));
  assert.equal(keepsState(TRACEBACK), true);
  assert.equal(keepsState(tb()), false, 'a traceback with no question keeps nothing');
  assert.deepEqual(picShape(TRACEBACK).ask.targets, TRACEBACK.spec.ask.targets);
  // an answer saved against other options does not come back onto a changed question
  const moved = clone(TRACEBACK); moved.spec.ask.targets.c = 'error';
  assert.notDeepEqual(picShape(moved), picShape(TRACEBACK));
});

test('a traceback picture: its gate runs through diagramIssues, and its summary names the question', () => {
  assert.deepEqual(diagramIssues(TRACEBACK, { validate, exists: () => true }), []);
  const bad = clone(TRACEBACK); bad.spec.sources[0].code = bad.spec.sources[0].code.replace('item, amount = parse(row)', 'item, amount = parse(line)');
  assert.match(diagramIssues(bad, { validate, exists: () => true }).join(' | '), /entry 2 quotes "item, amount = parse\(row\)"/);
  assert.match(diagramSummary(TRACEBACK), /tap/i);
  assert.ok(diagramText(TRACEBACK).length === 4);
});

test('memory pictures use plain words: Names and Values, the module frame is "your script", a function frame keeps its name; a spec may override', async () => {
  const { memoryLabels, frameName, MEMORY_LABELS } = await import('../../app/core/diagram.js');
  const { layoutMemory } = await import('../../app/core/diagram-layout.js');
  assert.deepEqual(MEMORY_LABELS, { names: 'Names', values: 'Values', module: 'your script' });
  for (const n of ['global', 'Global', '<module>', '__main__']) assert.equal(frameName(n, {}), 'your script', n);
  assert.equal(frameName('average(counts)', {}), 'average(counts)');
  const spec = MEM_DEFAULT.spec;
  const L = layoutMemory(spec);
  assert.deepEqual(L.labels, MEMORY_LABELS);
  const names = L.steps.flatMap((s) => [...s.frames, ...(s.ghosts || [])].map((f) => f.name));
  assert.ok(names.includes('your script') && !names.includes('global'), names.join(', '));
  assert.ok(names.some((n) => n !== 'your script'), 'a function frame keeps its own name');
  const own = { ...spec, labels: { names: 'Variables', values: 'Objects', module: 'main.py' } };
  assert.deepEqual(memoryLabels(own), { names: 'Variables', values: 'Objects', module: 'main.py' });
  assert.ok(layoutMemory(own).steps[0].frames.some((f) => f.name === 'main.py'));
  assert.match(diagramText({ ...MEM_DEFAULT, spec: own }).join('\n'), /Variables: main\.py: .* Objects: /);
  // the schema takes labels, and only these three
  assert.deepEqual(diagramValidator()({ ...MEM_DEFAULT, spec: own }), []);
  assert.ok(diagramValidator()({ ...MEM_DEFAULT, spec: { ...spec, labels: { frames: 'x' } } }).length > 0);
});

test('item 2: the chart gate takes named data points (up to 8 annotations) and refuses ones that do not resolve', () => {
  const named = (annotations) => { const c = chart(); c.spec.annotations = annotations; return c; };
  const ok = named([{ series: '100 ms', x: 'end', label: 'at 500/s' }, { series: '50 ms', x: 'start' }, { x: 200, y: 10, label: 'a spot' }]);
  assert.deepEqual(validate(ok), [], 'the schema takes a named point');
  assert.deepEqual(diagramIssues(ok), []);
  assert.deepEqual(diagramText(ok).filter((l) => l.startsWith('Marked')), ['Marked: at 500/s: 50 requests (500 requests/s, 50 requests)', 'Marked: 0 requests (0 requests/s, 0 requests)', 'Marked: a spot (200 requests/s, 10 requests)']);
  assert.match(diagramIssues(named([{ series: 'nope', x: 'end' }])).join('\n'), /annotation 1 names series "nope"/);
  assert.match(diagramIssues(named([{ series: '50 ms', x: 123 }])).join('\n'), /annotation 1 has no data point at x = 123/);
  assert.match(diagramIssues(named([{ x: 'end' }])).join('\n'), /annotation 1 needs series \(the chart has 2\)/);
  assert.match(diagramIssues(named([{ x: 5, y: 5 }])).join('\n'), /annotation 1 marks a spot and needs a label/);
  const nine = named(Array.from({ length: 9 }, (_, i) => ({ series: '50 ms', x: 'end', label: `m${i}` })));
  assert.match(diagramIssues(nine).join('\n'), /9 annotations \(at most 8\)/);
  assert.deepEqual(diagramIssues(named(Array.from({ length: 8 }, (_, i) => ({ series: '50 ms', x: 'end', label: `m${i}` })))), []);
});

test('pictures that travel in a course file: listed from anywhere in a lesson, named plainly, at most 2 MB', () => {
  const pic = (src, id = 'dg-p') => ({ type: 'diagram', id, kind: 'image', title: 'P', alt: 'A picture drawn for the test, with words.', spec: { src, credit: 'x', licence: 'CC0' } });
  const topic = { screens: [{ blocks: [pic('atlas/assets/b.svg'), pic('app/assets/server-rack.svg')] }, { blocks: [pic('atlas/assets/a.png'), pic('atlas/assets/b.svg', 'dg-q')] }], deeper: [{ visual: pic('atlas/assets/c.webp') }] };
  assert.deepEqual(imageAssets(topic), ['atlas/assets/a.png', 'atlas/assets/b.svg', 'atlas/assets/c.webp'], 'sorted, once each; app/assets pictures ship with the app');
  assert.deepEqual(imageAssets({ flow: [{ block: { type: 'code', code: 'atlas/assets/x.png' } }] }), [], 'only image diagrams count');
  const ok = { exists: () => true, bytes: () => 1000 };
  assert.deepEqual(diagramIssues(pic('atlas/assets/py-window.svg'), ok), []);
  assert.match(diagramIssues(pic('atlas/assets/py-window.svg'), { exists: () => true, bytes: () => IMAGE_MAX_BYTES + 1 }).join('\n'), /is 2\.0 MB; at most 2 MB/);
  assert.match(diagramIssues(pic('atlas/assets/My Window.svg'), ok).join('\n'), /letters, digits/);
  assert.ok(ASSET_PATH.test('atlas/assets/python/py-window.svg') && !ASSET_PATH.test('atlas/assets/../x.svg') && !ASSET_PATH.test('atlas/assets/x.gif'));
});

test('a memory picture follows spec.order top to bottom, and an object may leave its type word out', () => {
  const step = { label: 's', frames: [{ name: 'global', vars: [{ name: 'r', ref: 'r' }, { name: 'c', ref: 'child' }, { name: 'p', ref: 'parent' }] }],
    objects: [{ id: 'r', type: 'object', label: 'r' }, { id: 'child', type: 'class', label: 'Child' }, { id: 'parent', type: 'class', label: 'Parent', hide_type: true }] };
  const block = { type: 'diagram', id: 'dg-order', kind: 'memory', title: 'Order', alt: 'Three boxes', spec: { order: ['parent', 'child', 'r'], steps: [step] } };
  const top = (spec) => layoutDiagram({ ...block, spec }).steps[0].objects.slice().sort((a, b) => a.y - b.y).map((o) => o.id);
  assert.deepEqual(top(block.spec), ['parent', 'child', 'r']);
  assert.deepEqual(top({ steps: [step] }), ['r', 'child', 'parent'], 'without order, the references decide');
  assert.equal(layoutDiagram(block).steps[0].objects.find((o) => o.id === 'parent').hideType, true);
  assert.ok(diagramIssues({ ...block, spec: { ...block.spec, order: ['nobody'] } }).some((m) => /order names nobody/.test(m)));
});
