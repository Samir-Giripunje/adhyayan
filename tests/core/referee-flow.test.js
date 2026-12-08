// The Referee on flow lessons: mergeLesson, the text the critic and the novice read, the lesson checksum, and the
// deterministic gates a lesson job runs (tools/referee.mjs lessonGates, also used by tools/lesson-apply.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, code, readJson, validator, diagramValidator } from '../../tools/node.mjs';
import { mergeLesson, lessonText } from '../../app/core/referee.js';
import { flowParts, isFlow, V2_FIELDS } from '../../app/core/lesson.js';
import { lessonGates, lessonSha, textDiagrams } from '../../tools/referee.mjs';
import { flowLesson, answerFirstLesson } from '../content.mjs';

const exemplar = readJson(code('framework', 'lesson-exemplar.json')).topic;
const cache = flowLesson(); // the frozen flow lesson (tests/fixtures/lessons), never the live topic
const dns = answerFirstLesson(); // frozen, never the live topic
const IDENTITY = ['schema', 'id', 'version', 'title', 'size', 'est_min', 'kcs', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'introduces', 'uses', 'problem_ideas', 'sources'];
const stub = () => ({ ...Object.fromEntries(IDENTITY.filter((k) => cache[k] !== undefined).map((k) => [k, structuredClone(cache[k])])), introduces: ['cache hit', 'cache miss', 'hit ratio'], status: 'stub' });
const author = () => structuredClone(exemplar);
const ctx = { validate: diagramValidator() };

test('mergeLesson takes a flow lesson: parts from flowParts, doubts on b-lesson, answer-first fields and returned parts dropped, the stub keeps its identity', () => {
  const out = { ...author(), example: 'An example.', how: { md: 'How.' }, check: dns.check, parts: dns.parts, title: 'Renamed by the model', est_min: 99, evil: true,
    anticipated_doubts: exemplar.anticipated_doubts.map((d) => ({ ...d, beat: 'b-somewhere' })) };
  const m = mergeLesson(stub(), out, { job: 'lesson-x' });
  assert.ok(isFlow(m));
  for (const k of [...V2_FIELDS.filter((k) => !['answer', 'deeper'].includes(k)), 'evil']) assert.equal(m[k], undefined, k);
  assert.deepEqual(m.parts, flowParts(m));
  assert.equal(m.title, cache.title);
  assert.equal(m.est_min, cache.est_min);
  assert.ok(m.anticipated_doubts.every((d) => d.beat === 'b-lesson'));
  assert.equal(m.status, 'drafted');
  assert.deepEqual(m.provenance, { origin: 'generated', job: 'lesson-x' });
  assert.deepEqual(m.exit_ticket, []);
  assert.deepEqual(validator()('topic', m), []);
  assert.deepEqual(mergeLesson(stub(), author(), { job: 'x', provenance: { origin: 'static', note: 'by hand' } }).provenance, { origin: 'static', note: 'by hand' });
});

test('lessonText reads a flow lesson in reading order: hook, the guess as a question, answer, titled steps with their turns, recap, Go deeper; only the critic sees answers', () => {
  const novice = lessonText(cache);
  const heads = ['## Hook', 'Guess first: What is the average time of a read?', '## Answer', '## Step 1 (example): The first read misses, the second hits', '[Sequence diagram]',
    '## Step 2 (try): Spot the misses', 'Your turn: Tap every read that is a miss.', '## Step 3 (explain)', '[Chart diagram]', '## Step 4 (worked): What 99% buys the database', '**Worked example: From 90% to 99%**',
    'Your turn: Finish it.', '## To remember', 'Ask yourself: Why is the average', 'Pitfall: 90% to 99%', '## Go deeper (collapsed): Why a cache that just started is slow'];
  let at0 = -1;
  for (const h of heads) { const i = novice.indexOf(h); assert.ok(i > at0, `${h} after the previous heading\n${novice}`); at0 = i; }
  assert.match(novice, /Why: Nine reads take 0\.5 ms/, 'turns carry their explanation');
  assert.doesNotMatch(novice, /\nAnswer: 1\.5 ms/);
  const critic = lessonText(cache, { answers: true });
  assert.match(critic, /\nAnswer: 1\.5 ms \(± 0\.3\)/);
  assert.match(critic, /\nAnswer: a, b, d, g/);
  assert.match(critic, /\nAnswer: \{\{1\}\} = 10/);
});

test('lessonSha changes whenever learner-visible flow content changes', () => {
  const sha = (fn) => { const t = structuredClone(cache); fn(t); return lessonSha({ ...t, parts: flowParts(t) }); };
  const base = sha(() => {});
  assert.equal(base, lessonSha(cache));
  const edits = {
    'hook md': (t) => { t.hook.md += ' Really.'; },
    'guess prompt': (t) => { t.hook.guess.prompt_md = 'Guess the average.'; },
    'guess answer': (t) => { t.hook.guess.spec.answer = 1.6; },
    answer: (t) => { t.answer += ' Really.'; },
    'step title': (t) => { t.flow[0].title = 'A miss, then a hit'; },
    'step md': (t) => { t.flow[2].md += ' Really.'; },
    'step diagram': (t) => { t.flow[0].block.title = 'Two reads'; },
    'worked step': (t) => { t.flow[3].block.steps[0].md += ' Really.'; },
    'turn option': (t) => { t.flow[1].turn.spec.options[0].md = 'Z'; },
    'turn explanation': (t) => { t.flow[3].turn.explain_md = 'Ten times fewer.'; },
    'step order': (t) => { [t.flow[1], t.flow[2]] = [t.flow[2], t.flow[1]]; },
    'step kind only': (t) => { t.flow[2].kind = 'example'; },
    'step id only': (t) => { t.flow[2].id = 's-average-read-time'; },
    'visual_fit only': (t) => { t.visual_fit = { ...t.visual_fit, why: 'Another reason.' }; },
    'recap ask': (t) => { t.recap.ask = 'Why?'; },
    'recap point': (t) => { t.recap.points[0] = 'Hits are fast.'; },
    'recap pitfall': (t) => { t.recap.pitfall = 'Small steps add up.'; },
    'deeper md': (t) => { t.deeper[0].md += ' Really.'; },
    'deeper visual': (t) => { t.deeper[0].visual = { ...t.flow[2].block, id: 'dg-deep' }; },
    glossary: (t) => { t.glossary[0].md += ' Really.'; },
    doubts: (t) => { t.anticipated_doubts[0].answer_md += ' Really.'; },
  };
  for (const [name, fn] of Object.entries(edits)) assert.notEqual(sha(fn), base, name);
});

test('lesson gates: a flow lesson passes from a stub; an answer-first or beat-format answer is refused with a clear note; a text diagram anywhere in the prose is refused, program output in a text fence is not', () => {
  const ok = lessonGates(stub(), author(), { job: 'lesson-x', ctx });
  assert.deepEqual(ok.failures, []);
  assert.ok(isFlow(ok.merged));
  const v2 = lessonGates(stub(), { answer: dns.answer, example: dns.example, how: dns.how, check: dns.check }, { job: 'x', ctx });
  assert.equal(v2.failures.length, 1);
  assert.match(v2.failures[0], /^G1 format: return a flow lesson \(hook with a guess, answer, flow of 3–6 steps.*this came back as an answer-first lesson \(answer, example, how, check\)/);
  assert.match(lessonGates(stub(), { parts: dns.parts }, { job: 'x', ctx }).failures[0], /this came back as a lesson in the old beat format \(parts\)/);
  assert.match(lessonGates(stub(), null, { job: 'x', ctx }).failures[0], /^G1 format: return a flow lesson/);
  const fenced = author();
  fenced.flow[2].md += '\n\n```text\napp -> cache -> db\n```';
  fenced.deeper[0].md += '\n\n```text\n+------+\n| app  |\n+------+\n```';
  assert.deepEqual(textDiagrams(fenced), ['step 3 md', 'Go deeper 1 md']);
  assert.match(lessonGates(stub(), fenced, { job: 'x', ctx }).failures[0], /^G6 visual: a text diagram \(```text\) in step 3 md, Go deeper 1 md draws a picture in text, which reads as code; .*a text fence that only shows what a program printed is fine/);
  assert.doesNotMatch(lessonGates(stub(), fenced, { job: 'x', ctx }).failures[0], /phone/);
  const hook = author();
  hook.hook.md = 'Look:\n```text\napp → cache\n```';
  assert.deepEqual(textDiagrams(hook), ['hook.md']);
  // what a program printed, in a text fence, is literal text: not a diagram (py-init-attributes screen 8)
  const output = author();
  output.flow[2].md += "\n\nRun:\n\n```text\n{'number': 'INV-101', 'customer': 'Acme', 'amount': 1200, 'days_late': 0}\n1200 1200\n<class 'dict'> <class '__main__.Invoice'>\n```";
  output.deeper[0].md += '\n\n~~~text\nTotal: 2150\n~~~';
  assert.deepEqual(textDiagrams(output), []);
  assert.deepEqual(lessonGates(stub(), output, { job: 'x', ctx }).failures, []);
  for (const pic of ['a -> b', 'a <- b', 'x => y', '┌─┐', 'up ↑', '+--', 'a | b']) assert.deepEqual(textDiagrams({ hook: { md: `\`\`\`text\n${pic}\n\`\`\`` } }), ['hook.md'], pic);
  // null optional fields mean "none", as in a job's output
  assert.deepEqual(lessonGates(stub(), { ...author(), deeper: null }, { job: 'x', ctx }).failures, []);
});

test('lesson gates on a revision: a rewrite must come back as a flow lesson and must change; G1, widget and diagram gates run on it', () => {
  const cur = { ...lessonGates(stub(), author(), { job: 'a', ctx }).merged, status: 'drafted' };
  assert.deepEqual(lessonGates(cur, author(), { job: 'b', ctx }).failures, ['G4 revision: the lesson came back unchanged; apply every note']);
  const changed = author();
  changed.flow[0].title = 'A first read misses; a second hits';
  assert.deepEqual(lessonGates(cur, changed, { job: 'b', ctx }).failures, []);
  assert.match(lessonGates({ ...dns, status: 'drafted' }, { answer: dns.answer, example: dns.example, how: dns.how, check: dns.check }, { job: 'b', ctx }).failures[0], /^G1 format: return a flow lesson/, 'an answer-first lesson is revised into a flow lesson');
  const bad = author();
  bad.flow[0].title = 'A first read misses; a second hits';
  bad.flow[2].block = { type: 'visual', id: 'v-bad', widget: 'flow', params: { steps: [{ label: 'One' }, { label: 'Two' }] }, goal_md: 'Walk.', alt: 'Two steps shown one after the other.', tasks: [{ id: 't1', prompt: 'Start.', when: { all: [{ var: 'step', op: '>=', value: -1 }] }, aha_md: 'x' }] };
  bad.flow[0].block.spec.participants[0].label = 'The app that asks first';
  bad.recap.points = ['Only one point.'];
  const f = lessonGates(cur, bad, { job: 'b', ctx }).failures;
  assert.ok(f.some((x) => /^G1 recap: recap has 1 point \(need 2–3/.test(x)), f.join('\n'));
  assert.ok(f.includes('G6 visual v-bad task t1: true at the initial params (must start false)'), f.join('\n'));
  assert.ok(f.some((x) => /^G6 diagram dg-miss-then-hit: participant app label "The app that asks first" is 5 words \(at most 4\)/.test(x)), f.join('\n'));
});

test('lesson gates check references with the course context, as the item gates do: other topics\' KCs and misconceptions, held-out tests, a pick option\'s misconception', () => {
  const cur = { ...lessonGates(stub(), author(), { job: 'a', ctx }).merged, status: 'drafted' };
  const changed = author();
  changed.flow[0].title = 'A first read misses; a second hits';
  const T = cur.id;
  const items = [
    { id: `${T}/p-1`, topic: T, kind: 'single', kcs: ['kc-cache-hit-miss', 'kc-dns-caching'], options: [{ id: 'a', md: 'x', correct: true }, { id: 'b', md: 'y', misconception: 'mc-root-knows-ip' }] },
    { id: `${T}/p-2`, topic: T, kind: 'code', kcs: ['kc-cache-hit-ratio'] },
  ];
  const sealed = { A: [{ id: `${T}/t-1`, topic: T, kind: 'single', kcs: ['kc-effective-latency'], options: [{ id: 'a', md: 'x', misconception: 'mc-dns-one-server' }] }] };
  const heldOut = { [`${T}/p-2`]: [{ call: 'f()', expect: 1 }] };
  const refs = { courseKcs: ['kc-dns-caching'], courseMcs: ['mc-root-knows-ip', 'mc-dns-one-server'] };
  assert.deepEqual(lessonGates(cur, changed, { job: 'b', ctx, items, sealed, heldOut, refs }).failures, []);
  const bare = lessonGates(cur, changed, { job: 'b', ctx, items, sealed }).failures;
  assert.ok(bare.includes(`G0 ref ${T}/p-1: unknown KC kc-dns-caching`), bare.join('\n'));
  assert.ok(bare.includes(`G0 ref ${T}/p-1: option b names unknown misconception mc-root-knows-ip`), bare.join('\n'));
  assert.ok(bare.includes(`G0 ref ${T}/t-1: option a names unknown misconception mc-dns-one-server`), bare.join('\n'));
  assert.ok(bare.includes(`G0 ref ${T}/p-2: no held-out tests in held-out.json`), bare.join('\n'));
  // a pick option may name the misconception a wrong choice reveals: the lesson's own, or the course's
  const named = (mc) => { const o = author(); o.flow[0].title = 'A first read misses; a second hits'; o.flow[1].turn.spec.options[2].misconception = mc; return o; };
  assert.deepEqual(lessonGates(cur, named(exemplar.misconceptions[0].id), { job: 'b', ctx }).failures, []);
  assert.deepEqual(lessonGates(cur, named('mc-root-knows-ip'), { job: 'b', ctx, refs }).failures, []);
  assert.deepEqual(lessonGates(cur, named('mc-nowhere'), { job: 'b', ctx, refs }).failures, ['G0 ref turn tn-spot-misses: option c names unknown misconception mc-nowhere']);
  assert.match(lessonGates(cur, named('Not an id'), { job: 'b', ctx }).failures.join('\n'), /^G0 schema .*misconception/m);
});

test('lesson gates: malformed author fields are reported by path before anything is derived; example, how, check, parts and recap.template are refused before the merge', () => {
  const g = (edit) => { const o = author(); edit(o); return lessonGates(stub(), o, { job: 'x', ctx }).failures; };
  assert.deepEqual(g((o) => { o.flow[0] = null; }), ['G0 shape /flow/0: must be a step object { id, kind, title, md?, block?, turn? } (got null)']);
  assert.deepEqual(g((o) => { o.deeper = {}; }), ['G0 shape /deeper: must be a list of { title, md, visual? } (got an object)']);
  assert.deepEqual(g((o) => { o.hook = 'A string'; }), ['G0 shape /hook: must be an object { md, guess } (got string)']);
  assert.deepEqual(g((o) => { o.flow[1].md = 7; o.recap.points = 'one'; }), ['G0 shape /flow/1/md: must be text (got number)', 'G0 shape /recap/points: must be a list (got string)']);
  assert.deepEqual(g((o) => { o.example = 'An example.'; o.parts = dns.parts; }), ['G1 format: a flow lesson does not write /example, /parts: example, how and check belong to the answer-first shape, recap.template to old lessons, and the Referee derives parts; remove them']);
  assert.match(g((o) => { o.recap.template = 'x'; })[0], /^G1 format: a flow lesson does not write \/recap\/template/);
  // CRLF and spaced fences are still text diagrams
  assert.match(g((o) => { o.flow[2].md += '\r\n\r\n``` text\r\na -> b\r\n```'; })[0], /^G6 visual: a text diagram/);
  assert.match(g((o) => { o.flow[2].md += '\n\n  ~~~text\na -> b\n~~~'; })[0], /^G6 visual: a text diagram/);
});
