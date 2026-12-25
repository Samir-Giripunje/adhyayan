// The Referee's G1 rows for a flow lesson (hook, answer, flow of steps, recap): the exemplar passes every row, and a
// targeted change to it fails exactly the row it should, with a message that says what to fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, code, readJson, diagramValidator } from '../../tools/node.mjs';
import { lessonReport, visualChecks } from '../../app/core/stock.js';
import { flowParts, lessonLayout } from '../../app/core/lesson.js';
import { lessonDiagrams, visualFitIssues } from '../../app/core/diagram.js';
import { flowLesson, answerFirstLesson } from '../content.mjs';

const exemplar = readJson(code('framework', 'lesson-exemplar.json')).topic;
const cache = flowLesson(); // the frozen flow lesson (tests/fixtures/lessons), never the live topic
const ctx = { bench: ['Stubwhistle'], validate: diagramValidator() };
const base = () => {
  const { parts, ...head } = cache;
  // the exemplar glosses "hit ratio"; the fixture's stub introduces "cache hit ratio"
  return structuredClone({ ...head, ...exemplar, introduces: ['cache hit', 'cache miss', 'hit ratio'] });
};
const mut = (fn = () => {}) => { const t = base(); fn(t); return { ...t, parts: flowParts(t) }; };
const failing = (t, c = ctx) => lessonReport(t, c).filter((x) => !x.ok).map((x) => x.id);
const detail = (t, id, c = ctx) => lessonReport(t, c).find((x) => x.id === id).detail;
const pick = (id) => ({ type: 'turn', id, form: 'pick', prompt_md: 'Which one?', spec: { options: [{ id: 'a', md: 'This', correct: true, why_md: 'It follows.' }, { id: 'b', md: 'That', why_md: 'It would mean the opposite.' }] } });
const widget = (id) => ({ type: 'visual', id, widget: 'flow', params: { steps: [{ label: 'One' }, { label: 'Two' }] }, goal_md: 'Walk the steps.', alt: 'Two steps, one after the other, shown in order.', tasks: [{ id: 't1', prompt: 'Walk to the end.', when: { all: [{ var: 'step', op: '>=', value: 1 }] }, aha_md: 'Done.' }] });
const W = (n) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

test('the flow exemplar passes every G1 row of the contract, in the contract order', () => {
  const t = mut();
  const rows = lessonReport(t, ctx);
  assert.deepEqual(rows.map((r) => r.id), ['hook', 'answer', 'answer-first', 'answer-caveats', 'flow', 'concrete', 'doing', 'rhythm', 'turn', 'recap', 'deeper', 'words', 'callouts', 'skeleton', 'running-example', 'diagram', 'visual-fit', 'doubts', 'glossary']);
  assert.deepEqual(rows.filter((r) => !r.ok).map((r) => `${r.id}: ${r.detail}`), []);
  assert.deepEqual(failing(cache, ctx).filter((x) => x !== 'diagram'), [], 'the drafted fixture flow lesson passes too');
  assert.deepEqual(failing(cache, ctx), []);
});

test('hook: md present, ≤ 60 words and concrete; a pick or number guess', () => {
  assert.deepEqual(failing(mut((t) => { t.hook.md = W(61); })), ['hook']);
  assert.match(detail(mut((t) => { t.hook.md = W(61); }), 'hook'), /hook\.md is 61 words \(at most 60\)/);
  assert.match(detail(mut((t) => { t.hook.md = 'In this lesson you will learn what a cache does.'; }), 'hook'), /open with a concrete situation/);
  assert.match(detail(mut((t) => { delete t.hook.guess; }), 'hook'), /hook\.guess is missing: a pick or number turn/);
  assert.match(detail(mut((t) => { delete t.hook.md; }), 'hook'), /hook\.md is missing/);
  const order = { type: 'turn', id: 'tn-g', form: 'order', prompt_md: 'Order them.', spec: { items: [{ id: 'a', md: 'A' }, { id: 'b', md: 'B' }, { id: 'c', md: 'C' }] }, explain_md: 'A first.' };
  const t = mut((x) => { x.hook.guess = order; });
  assert.deepEqual(failing(t), ['hook', 'turn']);
  assert.match(detail(t, 'hook'), /must be a turn of form pick or number, not order/);
  assert.match(detail(t, 'turn'), /hook guess: turn tn-g: a guess must be a pick or a number turn/);
});

test('answer, answer-first and answer-caveats as for answer-first lessons; the situation belongs in the hook', () => {
  assert.deepEqual(failing(mut((t) => { t.answer = `A cache hit is ${W(45)}.`; })), ['answer']);
  assert.match(detail(mut((t) => { t.answer = `A cache hit is ${W(45)}.`; }), 'answer'), /answer 4\d words, 1 sentence\(s\) \(need 1–40 words, ≤ 2 sentences\)/);
  assert.deepEqual(failing(mut((t) => { t.answer = 'A read answered from memory is quick.'; })), ['answer-first']);
  assert.deepEqual(failing(mut((t) => { t.answer = 'Imagine a busy shop. A cache hit is a read answered from memory.'; })), ['answer-first']);
  assert.match(detail(mut((t) => { t.answer = 'Imagine a busy shop. A cache hit is a read answered from memory.'; }), 'answer-first'), /the situation belongs in the hook/);
  assert.deepEqual(failing(mut((t) => { t.answer = 'A cache hit is usually a read answered from memory.'; })), ['answer-caveats']);
  // A hedge word inside inline code is code: Python's `except` keyword does not count, the plain word still does.
  assert.ok(!failing(mut((t) => { t.answer = t.answer.replace(/\.$/, ', as a `try` with an `except` shows.'); })).includes('answer-caveats'));
  assert.ok(failing(mut((t) => { t.answer = t.answer.replace(/\.$/, ', except on a cold start.'); })).includes('answer-caveats'));
});

test('flow: step count per size, titles, kinds, fields and caps per kind, no answer-first fields', () => {
  const two = mut((t) => { t.flow = t.flow.slice(0, 2); });
  assert.deepEqual(failing(two), ['flow']);
  assert.match(detail(two, 'flow'), /^2 steps \(need 3–5 for standard\)/);
  const long = mut((t) => { t.flow[0].title = 'The first read of a key misses and the second one hits'; });
  assert.deepEqual(failing(long), ['flow']);
  assert.match(detail(long, 'flow'), /step 1 \(example “The first read of a key misses and the …”\): title is 12 words \(at most 8\): state the point/);
  assert.match(detail(mut((t) => { delete t.flow[2].title; }), 'flow'), /step 3 \(explain\): no title/);
  assert.match(detail(mut((t) => { t.flow[2].kind = 'aside'; }), 'flow'), /step 3 \(kind "aside" “The average follows the hit ratio”\): kind must be one of explain, example, worked, try/);
  assert.match(detail(mut((t) => { delete t.flow[2].md; }), 'flow'), /step 3 \(explain “The average follows the hit ratio”\): needs md \(the idea, stated, ≤ 90 words\)/);
  assert.match(detail(mut((t) => { t.flow[2].md = W(91); }), 'flow'), /step 3 .*: md is 91 words \(at most 90\)/);
  assert.match(detail(mut((t) => { t.flow[2].turn = pick('tn-extra'); }), 'flow'), /step 3 .*: has a turn: only a try step or a worked step carries one/);
  assert.match(detail(mut((t) => { t.flow[1].md = W(41); }), 'flow'), /step 2 \(try “Spot the misses”\): lead-in md is 41 words \(at most 40 for a try step\)/);
  assert.match(detail(mut((t) => { t.flow[1].block = { type: 'callout', kind: 'tip', title: 'Hint', md: 'Look for first reads.' }; }), 'flow'), /step 2 .*: block type "callout" is not allowed here \(use diagram, code, code_cell\)/);
  assert.match(detail(mut((t) => { delete t.flow[1].turn; }), 'flow'), /step 2 .*: needs a turn or a code cell with a check: the thing the learner does/);
  assert.match(detail(mut((t) => { t.flow[3].block.steps = t.flow[3].block.steps.slice(0, 1); }), 'flow'), /step 4 \(worked “What 99% buys the database”\): the worked example has 1 step \(need 2–5\)/);
  assert.match(detail(mut((t) => { t.flow[3].block.steps[1].md = W(41); }), 'flow'), /step 4 .*: worked step 2 is 41 words \(at most 40\)/);
  assert.match(detail(mut((t) => { t.flow[3].block = { type: 'diagram', ...t.flow[0].block, id: 'dg-x' }; }), 'flow'), /step 4 .*: block type "diagram" is not allowed here \(use worked_example\) · step 4 .*: needs a worked_example block/);
  assert.match(detail(mut((t) => { t.check = { prompt_md: 'Which?' }; t.example = 'An example.'; }), 'flow'), /example is an answer-first field: a flow lesson does not write it · check is an answer-first field/);
  assert.deepEqual(failing(mut((t) => { t.size = 'big'; t.flow = t.flow.slice(0, 3); })), ['flow'], 'big lessons have 4–6 steps');
});

test('concrete: an example or worked step among the first three steps', () => {
  const t = mut((x) => {
    const [ex, tr, expl] = x.flow;
    x.flow = [expl, tr, { id: 's-misses-cost-the-database', kind: 'explain', title: 'Misses cost the database', md: 'Each miss is one read the database must serve.' }, ex];
  });
  assert.deepEqual(failing(t), ['concrete']);
  assert.match(detail(t, 'concrete'), /no example or worked step among the first 3 steps \(they are explain, try, explain\): show a concrete case before or with the rule/);
});

test('doing: try steps and worked steps with a turn, 1–2 for a standard lesson', () => {
  const none = mut((t) => { delete t.flow[3].turn; t.flow = [t.flow[0], t.flow[2], t.flow[3]]; });
  assert.deepEqual(failing(none), ['doing']);
  assert.match(detail(none, 'doing'), /^0 thing\(s\) to do, counting try steps, worked steps with a turn and code cells with a check \(need 1–2 for standard\)/);
  const three = mut((t) => { t.flow.push({ id: 's-one-more-go', kind: 'try', title: 'One more go', turn: pick('tn-more') }); });
  assert.deepEqual(failing(three), ['doing']);
  assert.match(detail(three, 'doing'), /3 thing\(s\) to do \(step 2, 4, 5\)/);
  assert.deepEqual(failing(mut((t) => { t.size = 'big'; t.flow.push({ id: 's-one-more-go', kind: 'try', title: 'One more go', turn: pick('tn-more') }); })).filter((x) => x === 'doing'), [], 'a big lesson may have 3');
});

test('rhythm: no two text-only steps in a row; a long run of prose is no longer refused (each step is revealed on its own)', () => {
  const twin = mut((t) => {
    delete t.flow[2].block;
    t.flow.splice(2, 0, { id: 's-two-more-reads-hit', kind: 'example', title: 'Two more reads hit', md: 'Read user:42 twice more: two hits.' });
  });
  assert.deepEqual(failing(twin), ['rhythm']);
  assert.match(detail(twin, 'rhythm'), /steps 3 and 4 are both text only \(explain or example with no block\)/);
  const run = mut((t) => { t.size = 'big'; t.flow[2].md = W(70); t.flow[2].block = { type: 'callout', kind: 'tip', title: 'Note', md: W(60) }; });
  assert.deepEqual(failing(run), []);
  assert.equal(detail(run, 'rhythm'), 'no two text-only steps in a row');
});

test('flow: a comparison table has at most 4 columns, 8 rows and no cell over 20 words', () => {
  const table = (cols, rows) => ({ type: 'compare', title: 'Hit or miss', columns: cols, rows });
  const ok = mut((t) => { t.flow[2].block = table(['Read', 'Cache', 'Database', 'Time'], Array.from({ length: 8 }, (_, i) => [`Read ${i}`, 'hit', 'skipped', '0.5 ms'])); });
  assert.deepEqual(failing(ok).filter((x) => x !== 'visual-fit'), []);
  const wide = mut((t) => { t.flow[2].block = table(['A', 'B', 'C', 'D', 'E'], [['1', '2', '3', '4', '5']]); });
  assert.match(detail(wide, 'flow'), /step 3 \(explain .*\): the comparison table has 5 columns \(at most 4\)/);
  const tall = mut((t) => { t.flow[2].block = table(['A', 'B'], Array.from({ length: 9 }, () => ['1', '2'])); });
  assert.match(detail(tall, 'flow'), /the comparison table has 9 rows \(at most 8\)/);
  const prose = mut((t) => { t.flow[2].block = table(['A', 'B'], [['1', W(21)]]); });
  assert.match(detail(prose, 'flow'), /1 table cell over 20 words \(“w0 w1 w2 .*” is 21\): a cell holds a short fact/);
});

test('flow: a code block of lang text or http holds literal text (≤ 24 lines, no drawing); a ```text fence in md is still refused', () => {
  const code = (lang, text) => mut((t) => { t.flow[2].block = { type: 'code', lang, code: text }; t.visual_fit = { kind: 'sequence', why: 'who is asked, in order' }; });
  const request = 'GET /users/42 HTTP/1.1\nHost: api.example.com\nAccept: application/json';
  assert.deepEqual(failing(code('http', request)), []);
  assert.deepEqual(failing(code('text', 'example.com.  300  IN  A  93.184.216.34')), []);
  assert.deepEqual(failing(code('text', '2026-12-07T10:00:01Z INFO cache miss key=user:42 took=10ms')), []);
  assert.match(detail(code('text', Array.from({ length: 25 }, (_, i) => `line ${i}`).join('\n')), 'flow'), /the text code block is 25 lines \(at most 24\)/);
  assert.match(detail(code('text', '┌──────┐\n│ app  │\n└──────┘'), 'flow'), /the text code block draws \(box-drawing characters/);
  assert.match(detail(code('text', '+-----+-----+\n| app | db  |\n+-----+-----+'), 'flow'), /draws \(\+--- rules, \| column rules\)/);
  assert.match(detail(code('http', 'app --> cache ==> db'), 'flow'), /the http code block draws \(arrows/);
  assert.match(detail(code('text', 'db <-- cache'), 'flow'), /arrows/);
  assert.deepEqual(failing(code('python', Array.from({ length: 14 }, (_, i) => `x = ${i}`).join('\n'))), [], 'other languages keep their rules');
});

test('answer-first: a term the topic introduces, a glossary term or a significant title word names it, in any case and simple inflection', async () => {
  const { namesTopic } = await import('../../app/core/stock.js');
  const t = { title: 'Choosing a model for embeddings', introduces: ['model card'], glossary: [{ term: 'context window', md: 'x' }] };
  assert.ok(namesTopic(t, 'Choose the model whose training data matches your text.'), 'choosing ~ choose, model');
  assert.ok(namesTopic(t, 'An embedding turns text into numbers.'), 'embeddings ~ embedding');
  assert.ok(namesTopic(t, 'Model cards list what each one was trained on.'), 'an introduced term, plural');
  assert.ok(namesTopic(t, 'Its Context Windows cap the input.'), 'a glossary term, any case');
  assert.ok(!namesTopic(t, 'Pick the one that fits your data.'));
  assert.ok(!namesTopic({ title: 'How caching works' }, 'A copy kept close is fast.'), 'stop words never count');
  assert.ok(namesTopic({ title: 'How caching works' }, 'A cached copy answers in 0.5 ms.'), 'caching ~ cached');
  assert.deepEqual(failing(mut((t) => { t.answer = 'Hits and misses decide how fast reads are; the **hit ratio** is the share of hits.'; })), []);
  assert.deepEqual(failing(mut((t) => { t.answer = 'Imagine a cache hit. It is a read answered from memory.'; })), ['answer-first'], 'the story-opening refusal is unchanged');
});

test('flow: step ids are present, well formed and unique; a try step with a block has md; a caption is at most 50 words', () => {
  assert.match(detail(mut((t) => { delete t.flow[1].id; }), 'flow'), /step 2 \(try “Spot the misses”\): no id: give it one, s-<slug> from its title/);
  assert.match(detail(mut((t) => { t.flow[1].id = 's-recap'; }), 'flow'), /id "s-recap" is not s-<slug>/);
  assert.match(detail(mut((t) => { t.flow[1].id = 'Spot'; }), 'flow'), /id "Spot" is not s-<slug>/);
  assert.match(detail(mut((t) => { t.flow[1].id = t.flow[0].id; }), 'flow'), /step id s-first-read-misses-second-hits is used twice/);
  const tryBlock = mut((t) => { delete t.flow[1].md; t.flow[1].block = { type: 'code', lang: 'text', code: 'A B A C D' }; });
  assert.match(detail(tryBlock, 'flow'), /step 2 \(try “Spot the misses”\): has a block but no md/);
  assert.match(detail(mut((t) => { t.flow[0].block.caption_md = W(51); }), 'flow'), /step 1 .*: the diagram's caption is 51 words \(at most 50\)/);
  assert.match(detail(mut((t) => { t.deeper[0].visual = { ...t.flow[2].block, id: 'dg-deep', caption_md: W(51) }; }), 'deeper'), /the diagram's caption is 51 words \(at most 50\)/);
});

test('the running-example scan reads every learner-visible field; a diagram\'s own text never exempts its labels from the later-terms check', () => {
  const where = {
    'a diagram label': (t) => { t.flow[0].block.spec.participants[0].label = 'Stubwhistle'; },
    'a Go deeper diagram title': (t) => { t.deeper[0].visual = { ...t.flow[2].block, id: 'dg-deep', title: 'Stubwhistle reads' }; },
    'an option\'s feedback': (t) => { t.hook.guess.explain_md = 'Stubwhistle measured it.'; },
    'a pick option': (t) => { t.flow[1].turn.spec.options[0].md = 'Stubwhistle'; },
    'a table cell': (t) => { t.flow[2].block = { type: 'compare', title: 'Reads', columns: ['Shop', 'Hits'], rows: [['Stubwhistle', '90%']] }; },
  };
  // the scan still finds the running product anywhere; naming it is reported, not failed (LESSON-DESIGN §5)
  for (const [name, fn] of Object.entries(where)) { assert.ok(!failing(mut(fn)).includes('running-example'), name); assert.match(detail(mut(fn), 'running-example'), /running product \(Stubwhistle\)/, name); }
  assert.equal(detail(mut(), 'running-example'), 'no running product named');
  const later = { ...ctx, later: ['write-back'] };
  const titled = mut((t) => { t.flow[0].block.title = 'Write-back, read twice'; t.flow[0].block.spec.participants[1].label = 'Write-back'; });
  assert.match(detail(titled, 'diagram', later), /write-back/i, 'the term in the diagram\'s own title does not make it the lesson\'s');
  const defined = mut((t) => { t.flow[0].md += ' A write-back cache stores writes first.'; t.flow[0].block.spec.participants[1].label = 'Write-back'; });
  assert.equal(lessonReport(defined, later).find((x) => x.id === 'diagram').ok, true, 'a term the lesson\'s prose uses is its own');
});

test('turn: every turn, the guess included, passes turnIssues; turn ids are unique', () => {
  const chip = mut((t) => { t.flow[1].turn.spec.options[0].md = 'a very long chip text'; });
  assert.deepEqual(failing(chip), ['turn']);
  assert.match(detail(chip, 'turn'), /step 2 \(try “Spot the misses”\): turn tn-spot-misses: chip "a very long chip text" is 5 words \(at most 3\)/);
  assert.match(detail(mut((t) => { t.hook.guess.spec.answer = 99; }), 'turn'), /hook guess: turn tn-guess-average: answer 99 is outside 0\.5–10\.5/);
  assert.match(detail(mut((t) => { t.flow[3].turn.id = 'tn-spot-misses'; }), 'turn'), /turn id tn-spot-misses is used twice/);
});

test('recap: an ask, 2–6 points and a pitfall within their caps', () => {
  assert.deepEqual(failing(mut((t) => { delete t.recap.ask; })), ['recap']);
  assert.match(detail(mut((t) => { delete t.recap.ask; }), 'recap'), /recap\.ask is missing: one question/);
  assert.match(detail(mut((t) => { t.recap.points = [1, 2, 3, 4, 5, 6, 7].map((n) => `Point ${n}.`); }), 'recap'), /recap has 7 points \(need 2–6/);
  assert.match(detail(mut((t) => { t.recap.points[1] = W(36); }), 'recap'), /recap point 2 is 36 words \(at most 35\)/);
  assert.match(detail(mut((t) => { delete t.recap.pitfall; }), 'recap'), /recap\.pitfall is missing/);
  assert.match(detail(mut((t) => { t.recap.ask = W(41); }), 'recap'), /recap\.ask is 41 words \(at most 40\)/);
});

test('deeper and words: ≤ 3 sections of ≤ 400 words; main and total caps per size', () => {
  const four = mut((t) => { t.deeper = [0, 1, 2, 3].map((i) => ({ title: `Section ${i}`, md: 'Short.' })); });
  assert.deepEqual(failing(four), ['deeper']);
  assert.match(detail(four, 'deeper'), /4 Go deeper sections \(at most 3\)/);
  assert.match(detail(mut((t) => { t.deeper[0].md = W(410); }), 'deeper'), /Go deeper “Why a cache that just started is slow” is 4\d\d words \(at most 400\)/);
  const micro = mut((t) => { t.size = 'micro'; });
  assert.deepEqual(failing(micro), ['words']);
  assert.match(detail(micro, 'words'), /main text is 332 words \(cap 300 for micro: hook 54, answer 35, steps 53 \+ 36 \+ 50 \+ 104; the longest is step 4; feedback is not counted\): cut, or move detail to Go deeper · everything the learner can read is 480 words \(cap 400 for micro, recap 79 and Go deeper 69 included, feedback not\)/);
  // feedback (why_md, explain_md) costs no words: a long explanation leaves both counts unchanged
  const fb = mut((t) => { t.flow[3].turn.explain_md = W(40); t.hook.guess.explain_md = W(40); });
  assert.deepEqual(failing(fb), []);
  assert.match(detail(fb, 'words'), /^main 3\d\d words \(cap 450\), \d+ in all \(cap 800\); \d+ words of feedback, not counted$/);
  assert.equal(detail(fb, 'words').split(';')[0], detail(mut(), 'words').split(';')[0]);
  // a step's title does not count towards its 90-word cap
  assert.deepEqual(failing(mut((t) => { t.flow[2].md = W(90); t.flow[2].title = 'The average read follows the hit ratio'; })), []);
});

test('visual-fit and diagram read the steps: counts, the kind named, and step tags against the step\'s own text', () => {
  assert.match(detail(mut((t) => { t.visual_fit = { kind: 'none', why: 'nothing to draw' }; }), 'visual-fit'), /visual_fit is none, but the flow has pictures: sequence \(step 1\), chart \(step 3\)/);
  assert.match(detail(mut((t) => { t.visual_fit = { kind: 'flow', why: 'a path' }; }), 'visual-fit'), /visual_fit says flow, but no step shows one \(the steps show sequence \(step 1\), chart \(step 3\)\)/);
  assert.deepEqual(failing(mut((t) => { t.visual_fit = { kind: 'chart', why: 'a number that changes' }; })), [], 'any picture in the flow may be the main one');
  assert.match(detail(mut((t) => { delete t.visual_fit; }), 'visual-fit'), /no visual_fit: give \{ kind, why \}/);
  const three = mut((t) => { t.flow[1].block = { ...t.flow[2].block, id: 'dg-again' }; });
  assert.deepEqual(failing(three), ['visual-fit']);
  assert.match(detail(three, 'visual-fit'), /3 diagrams or comparison tables in the flow \(steps 1, 2, 3; at most 2\)/);
  const widgets = mut((t) => { t.size = 'big'; t.flow[2].block = widget('v-one'); t.flow.splice(3, 0, { id: 's-walk-it-again', kind: 'explain', title: 'Walk it again', md: 'Step through it once more.', block: widget('v-two') }); });
  assert.deepEqual(failing(widgets), ['visual-fit']);
  assert.match(detail(widgets, 'visual-fit'), /2 widgets in the flow \(steps 3, 4; at most 1\)/);
  const deeper = mut((t) => { t.deeper = [0, 1].map((i) => ({ title: `More ${i}`, md: 'Words.', visual: { ...t.flow[2].block, id: `dg-deep-${i}` } })); });
  assert.match(detail(deeper, 'visual-fit'), /2 diagrams in Go deeper \(at most 1\)/);
  // step tags: the sequence's steps 1 and 2 are the numbered list in step 1's md; moved to the explain step, they dangle
  assert.deepEqual(lessonDiagrams(mut()).map((d) => d.where), ['step 1', 'step 3']);
  assert.equal(lessonDiagrams(mut())[0].howMd, exemplar.flow[0].md);
  const moved = mut((t) => { [t.flow[0].block, t.flow[2].block] = [t.flow[2].block, t.flow[0].block]; });
  assert.deepEqual(failing(moved), ['diagram']);
  assert.match(detail(moved, 'diagram'), /an element is tagged step 1, but the text beside the diagram has no numbered steps/);
  assert.deepEqual(visualFitIssues({ ...mut(), visual_fit: { kind: 'doodle', why: 'x' } }), ['visual_fit "doodle" is not one of none, flow, architecture, sequence, chart, memory, image, traceback, compare, widget', 'visual_fit says doodle, but no step shows one (the steps show sequence (step 1), chart (step 3)): name the kind of the lesson\'s main picture, or none with a reason']);
  assert.equal(visualChecks(mut(), ctx).every((r) => r.ok), true);
});

test('callouts, skeleton, doubts, glossary and the running example', () => {
  const two = mut((t) => {
    t.flow[2].block = { type: 'callout', kind: 'tip', title: 'Note', md: 'Misses cost the most.' };
    t.flow.splice(3, 0, { id: 's-count-only-the-misses', kind: 'explain', title: 'Count only the misses', md: 'Only misses reach the database.', block: { type: 'callout', kind: 'warning', title: 'Careful', md: 'Not the hits.' } });
  });
  assert.deepEqual(failing(two), ['callouts']);
  assert.match(detail(two, 'callouts'), /2 callout\(s\) in the flow \(step 3, 4\) \(at most 1\)/);
  const drift = mut();
  assert.deepEqual(failing({ ...drift, answer: `${drift.answer} ` }), ['skeleton']);
  assert.match(detail({ ...drift, answer: `${drift.answer} ` }, 'skeleton'), /parts are not the skeleton derived from hook, answer, flow, recap and deeper \(flowParts\)/);
  assert.deepEqual(failing(mut((t) => { t.anticipated_doubts = t.anticipated_doubts.slice(0, 1); })), ['doubts']);
  assert.match(detail(mut((t) => { t.anticipated_doubts = t.anticipated_doubts.slice(0, 1); }), 'doubts'), /1 anticipated doubt\(s\) on b-lesson \(need ≥ 2\)/);
  assert.deepEqual(failing(mut((t) => { t.glossary = t.glossary.slice(1); })), ['glossary']);
  assert.match(detail(mut((t) => { t.glossary = t.glossary.slice(1); }), 'glossary'), /no glossary entry for cache hit/);
  const bench = mut((t) => { t.hook.md = t.hook.md.replace('A page', 'A Stubwhistle page'); });
  assert.deepEqual(failing(bench), [], 'the running product may appear in a lesson');
  assert.match(detail(bench, 'running-example'), /^names the unit's running product \(Stubwhistle\)/);
  assert.deepEqual(failing(bench, { ...ctx, caseStudy: true }), [], 'a case-study unit may run its bench through the lesson');
});

test('old-shape lessons keep their rows: an answer-first lesson gets no flow rows, a flow lesson no answer-first rows', () => {
  const dns = answerFirstLesson();
  const ids = lessonReport(dns).map((r) => r.id);
  assert.deepEqual(ids, ['answer', 'answer-first', 'answer-caveats', 'example', 'how', 'check', 'deeper', 'words', 'running-example', 'skeleton', 'diagram', 'visual-fit', 'doubts', 'glossary', 'recap']);
  assert.equal(lessonLayout(mut()).flow, true);
});

test('the course map\'s one line for a flow lesson is the first sentence of its answer', async () => {
  const { answerLine } = await import('../../app/core/step.js');
  assert.equal(answerLine(cache), 'A cache hit is a read the cache answers from memory; a cache miss is one it must pass on to the slower database.');
});

test('the author skill and AUTHORING.md §0 name exactly the G1 rows the Referee runs on a flow lesson', async () => {
  const { readFileSync } = await import('node:fs');
  const rows = lessonReport(mut(), ctx).map((r) => r.id).sort();
  const skill = readFileSync(code('desk', '.agents', 'skills', 'adhy-author', 'SKILL.md'), 'utf8');
  const table = skill.slice(skill.indexOf('### Rules the Referee checks'), skill.indexOf('### Style'));
  assert.deepEqual([...table.matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]).sort(), rows);
  const authoring = readFileSync(code('AUTHORING.md'), 'utf8');
  const s0 = authoring.slice(authoring.indexOf('**Rules the Referee enforces**'), authoring.indexOf('### 0.1 Legacy'));
  const named = new Set([...s0.matchAll(/^\|.*\| (`[a-z-]+`(?:, `[a-z-]+`)*)(?:, item G1)?(?: \(G6 in the Referee\))? \|$/gm)].flatMap((m) => [...m[1].matchAll(/`([a-z-]+)`/g)].map((x) => x[1])));
  assert.deepEqual([...named].sort(), rows);
});
