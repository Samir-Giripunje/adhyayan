// A demo of the screen lesson (app/core/screens.js), the learner-first lesson shape: every feature of the shape in one
// correct lesson to copy. Recall questions before screen 1; a guess screen with a reveal (after_md); a columns screen
// (a comparison beside a callout); typed numbers with a unit, a tolerance and a common wrong answer; a "you know this"
// check that skips ahead; typed fill blanks; a wide screen with a code cell whose test runs on every variant against
// the solution; a second turn that opens once the first is answered (then); a recap closing the first sitting; a second
// sitting with a "last time" recap; system tabs (Mac/Linux, Command Prompt, PowerShell); an
// open answer with an authored pushback and a rubric; carried answers shown again; a chart; a stepped picture that
// stops once with a note; a recap.
// The style guide, the smoke tests and the screenshot run serve it on top of sd-cache-basics (demoScreens); the core
// tests hold it to every gate the Referee runs, Python included.
import { screenParts } from './screens.js';
import { demoBase } from './demo-base.js';

const T = (id, form, prompt_md, spec, over = {}) => ({ type: 'turn', id, form, prompt_md, spec, ...over });

export const RECALL = [
  T('tn-recall-fastest', 'pick', 'From the last topic: which read is fastest?', { options: [
    { id: 'a', md: 'A read from memory on the same machine', correct: true, why_md: 'Memory is about a thousand times quicker than a network hop.' },
    { id: 'b', md: 'A read from a database across the network', why_md: 'The network hop alone costs more than a memory read.' },
  ] }, { explain_md: 'Memory on the same machine answers in well under a millisecond; a database across the network takes milliseconds.' }),
  T('tn-recall-per-second', 'number', 'A database read takes 20 ms. How many reads, one after another, fit in a second?', { min: 10, max: 100, step: 10, start: 30, answer: 50 },
    { explain_md: 'A second is 1,000 ms, and 1,000 ÷ 20 = 50.' }),
];

export const CHART = {
  type: 'diagram', id: 'dg-average-by-hit-ratio', kind: 'chart', title: 'Average read time falls as hits rise',
  alt: 'Average read time against hit ratio from 50% to 100%: 11 ms at 50%, 9 ms at 60%, 5 ms at 80%, 3 ms at 90%, 1.2 ms at 99% and 1 ms at 100%.',
  spec: { type: 'line', x: { label: 'Hit ratio', unit: '%', min: 50, max: 100 }, y: { label: 'Average read time', unit: 'ms', min: 0, max: 12 },
    series: [{ label: 'Average read time', points: [[50, 11], [60, 9], [70, 7], [80, 5], [90, 3], [99, 1.2], [100, 1]] }],
    annotations: [{ x: 80, y: 5, label: '80%: 5 ms' }] },
};

// Line 1 is the data (locked). The test compares the learner's `ratio` with the solution's on the same reads, on the
// data shown and on both variants, so typing in 0.5 fails.
const READS = 'reads = ["a", "b", "a", "c", "a", "b"]\nseen = set()\nhits = 0\nfor key in reads:\n    if key in seen:\n        hits += 1\n    seen.add(key)\n';
export const CELL_RATIO = {
  type: 'code_cell', id: 'cc-hit-ratio', lang: 'python', file: 'ratio.py',
  goal_md: 'The ratio comes out as 1.0, which cannot be right. Fix the last-but-one line so `ratio` is hits out of **all** reads.',
  code: `${READS}ratio = hits / len(seen)\nprint(ratio)`,
  locked: [1, 2, 3, 4, 5, 6, 7, 9],
  check: {
    tests: [{ id: 'ratio', name: 'ratio is hits out of all reads', code: 'assert ratio == ref.ratio', every_variant: true }],
    variants: [{ lines: { 1: 'reads = ["x", "x", "x", "y"]' } }, { lines: { 1: 'reads = ["p", "q", "p", "p", "r"]' } }],
  },
  hints: ['`seen` holds each key once. What should you divide by instead?', 'Divide by `len(reads)`.'],
  solution: `${READS}ratio = hits / len(reads)\nprint(ratio)`,
  success_md: 'Three hits in six reads: 0.5. And it stays right for any reads.',
};

export const SYSTEMS_TTL = {
  type: 'systems', title: 'Set how long entries live',
  variants: [
    { system: 'mac-linux', md: 'In Terminal:', blocks: [{ type: 'code', lang: 'bash', code: 'export CACHE_TTL=60\necho $CACHE_TTL' }] },
    { system: 'windows-cmd', md: 'In Command Prompt:', blocks: [{ type: 'code', lang: 'text', code: 'set CACHE_TTL=60\necho %CACHE_TTL%' }] },
    { system: 'windows-ps', md: 'In PowerShell:', blocks: [{ type: 'code', lang: 'text', code: '$env:CACHE_TTL = "60"\necho $env:CACHE_TTL' }] },
  ],
};

export const PLAN = T('tn-cache-plan', 'open', 'Your product page gets 20,000 reads a second. In three or four sentences: what do you cache, for how long, and what happens when a price changes?', {
  rubric: [
    { id: 'what', md: 'Names what is cached: the rendered page or the product record' },
    { id: 'ttl', md: 'Gives a time to live and a reason for it' },
    { id: 'change', md: 'Says what happens to the cached copy when the price changes' },
    { id: 'miss', md: 'Says what the database sees on a miss' },
  ],
  model_md: 'Cache the product record by id for 60 seconds: prices change a few times a day, so a minute of staleness is fine for browsing. When a price changes, delete the key so the next read misses and loads the new price. At a 90% hit ratio the database sees about 2,000 reads a second.',
  pushback: { md: 'A shopper sees the old price at checkout and is charged the new one. Does your plan allow that? What would you change?',
    model_md: 'Checkout must read the price from the database, never the cache: the cache is for browsing. Deleting the key on change shortens the window but cannot close it.' },
  lines: 5,
}, { carry: 'Your cache plan' });

const LOAD = T('tn-db-load', 'number', '20,000 reads a second reach the cache, and 90% of them are hits. How many reads a second reach the database?',
  { typed: true, answer: 2000, unit: 'reads/s', rel_tolerance: 0.02, common_wrong: [{ value: 18000, why_md: 'That is the hits: the database only sees the misses.' }] },
  { explain_md: 'Misses are 10% of 20,000: 2,000 reads a second.', carry: 'Database load at a 90% hit ratio' });

// A stepped picture that opens at its first message and stops once with a note (no question) before the second read.
export const MISS_THEN_HIT = {
  type: 'diagram', id: 'dg-miss-then-hit', kind: 'sequence', title: 'A miss, then a hit',
  alt: 'The app asks the cache for product 42 and misses, reads it from the database in 20 ms and keeps the copy. The next read of product 42 is answered by the cache in 1 ms.',
  start: 1,
  pauses: [{ before: 6, note_md: 'The copy is kept now. The next reader asks for the same product: watch where the answer comes from.' }],
  spec: {
    participants: [{ id: 'app', label: 'App' }, { id: 'c', label: 'Cache' }, { id: 'db', label: 'Database' }],
    messages: [
      { from: 'app', to: 'c', label: 'get product 42' },
      { from: 'c', to: 'app', label: 'miss', kind: 'reply' },
      { from: 'app', to: 'db', label: 'read product 42' },
      { from: 'db', to: 'app', label: 'row, 20 ms', kind: 'reply' },
      { from: 'app', to: 'c', label: 'keep the copy' },
      { from: 'app', to: 'c', label: 'get product 42' },
      { from: 'c', to: 'app', label: 'hit, 1 ms', kind: 'reply' },
    ],
  },
};

export const SCREENS = [
  { id: 's-the-slow-page', title: 'Why the second visit is fast', introduces: ['cache hit', 'cache miss'],
    sitting: { title: 'Hits and misses', recap: { ask: 'A read misses. What does the database see?', points: ['A hit costs the 1 ms check; a miss costs the check and the database: 21 ms.', 'Hit ratio is hits out of all reads.', 'The database sees only the misses.'], pitfall: 'Leaving out the 1 ms check when you add up a miss.' } },
    md: 'A product page takes 21 ms the first time anyone opens it and 1 ms after that. The app keeps a copy in memory: a **cache**. A read the cache can answer is a **cache hit**; one it cannot is a **cache miss**, and goes on to the database.',
    guess: true,
    turn: T('tn-guess-first', 'pick', 'Ten people open the page, one after another. How many of them wait 21 ms?', { options: [
      { id: 'a', md: 'All ten', why_md: 'That would mean nothing is kept between reads.' },
      { id: 'b', md: 'Just the first', correct: true, why_md: 'The first read misses and fills the cache; the next nine hit.' },
      { id: 'c', md: 'About half', why_md: 'A hit does not depend on luck once the copy is there.' },
    ] }, { explain_md: 'The first read finds nothing kept, so it goes to the database; its answer stays in memory for the rest.' }),
    after_md: 'Only the first reader waits: that read misses, and its answer is kept. Every later read of the same page hits.' },
  { id: 's-hit-or-miss', title: 'What a hit and a miss cost', layout: 'columns',
    md: 'Each read checks the cache first (1 ms). A miss then goes to the database (20 ms more).',
    blocks: [
      { type: 'compare', title: 'One read', columns: ['', 'Hit', 'Miss'], rows: [['Cache check', '1 ms', '1 ms'], ['Database', 'none', '20 ms'], ['Total', '1 ms', '21 ms']] },
      { type: 'callout', kind: 'tip', title: 'Count misses, not reads', md: 'The database only feels the misses. That is why the share of hits matters so much.' },
    ],
    turn: T('tn-which-costs', 'pick', 'A read misses. What does it cost?', { options: [
      { id: 'a', md: '20 ms: just the database', why_md: 'The cache was checked first, and that took 1 ms too.' },
      { id: 'b', md: '21 ms: the check, then the database', correct: true, why_md: 'Every read pays for the check.' },
    ] }),
    then: {
      turn: T('tn-four-reads', 'number', 'Four reads: three hit and one misses. How long do the four take together?', { typed: true, answer: 24, unit: 'ms', tolerance: 0.5,
        common_wrong: [{ value: 23, why_md: 'The miss pays for the cache check too: 21 ms, not 20.' }] },
      { explain_md: 'Three hits at 1 ms each, plus one miss at 21 ms: 3 + 21 = 24 ms.' }),
      after_md: 'The one miss takes 21 of the 24 ms. Misses are where the time goes.' } },
  { id: 's-hit-ratio', title: 'Hit ratio: hits out of all reads', introduces: ['cache hit ratio'],
    md: 'The **cache hit ratio** is hits divided by all reads. Out of 120 reads, 90 were hits.',
    turn: T('tn-ratio-typed', 'number', 'What is the hit ratio?', { typed: true, answer: 75, unit: '%', tolerance: 0.5, common_wrong: [{ value: 25, why_md: 'That is the share of misses.' }] },
      { explain_md: '90 ÷ 120 = 0.75, so 75% of reads were hits.' }),
    skip: { label: 'Know hit ratios? Check and skip ahead', to: 's-count-in-code',
      turn: T('tn-skip-ratio', 'number', 'Out of 50 reads, 40 were hits. What is the hit ratio?', { typed: true, answer: 80, unit: '%', tolerance: 0.5 }, { explain_md: '40 ÷ 50 = 0.8: 80%.' }) } },
  { id: 's-ratio-words', title: 'Say it as a formula',
    md: 'Write the ratio in words. Any wording that means the same is fine.',
    turn: T('tn-ratio-fill', 'fill', 'Fill in both blanks.', { text: 'hit ratio = {{1}} ÷ {{2}}', blanks: [
      { id: '1', answer: 'hits', accept: ['cache hits', 'number of hits'] },
      { id: '2', answer: 'reads', accept: ['all reads', 'total reads', 'hits + misses', 'requests'] },
    ] }, { explain_md: 'Hits on top, every read underneath: misses count in the total.' }) },
  { id: 's-what-reaches-the-db', title: 'What reaches the database',
    md: 'Now the busy version. Work it out on paper first if you like.',
    blocks: [CHART], layout: 'wide',
    turn: LOAD,
    after_md: 'At 90% hits the database does a tenth of the work. At 99% it would do a hundredth: that is where the curve flattens.' },
  { id: 's-count-in-code', title: 'Count hits in code', layout: 'wide',
    md: 'This script counts hits for a list of reads: a key seen before is a hit.',
    blocks: [CELL_RATIO] },
  { id: 's-ttl-by-system', title: 'Entries live for a set time',
    sitting: { title: 'Design a cache', recap_md: 'A hit costs 1 ms, a miss 21 ms, and the database only sees the misses. At 90% hits, you worked out its load.' },
    md: 'A cached copy can go stale. A **time to live** (TTL) says how long an entry is kept before the next read misses on purpose. Here is how to set one for a local test server.',
    blocks: [SYSTEMS_TTL],
    turn: T('tn-ttl-effect', 'pick', 'You shorten the TTL from 60 s to 5 s. What happens to the hit ratio?', { options: [
      { id: 'a', md: 'It falls: entries expire sooner, so more reads miss', correct: true, why_md: 'Each expiry turns the next read into a miss.' },
      { id: 'b', md: 'It stays the same', why_md: 'The TTL decides when a read misses on purpose.' },
    ] }) },
  { id: 's-write-plan', title: 'Your plan for the product page',
    md: 'Interviewers ask this as an open question. Write your answer before you see a model one: the rubric shows what a strong answer covers.',
    turn: PLAN },
  { id: 's-check-plan', title: 'Check the plan against the load',
    md: 'Here are your own answers again.',
    blocks: [{ type: 'carried', title: 'Your answers so far', turns: ['tn-db-load', 'tn-cache-plan'] }],
    turn: T('tn-price-change', 'pick', 'A price changes. Which step keeps browsing fresh without hurting the database?', { options: [
      { id: 'a', md: 'Delete that product\'s key, so the next read loads the new price', correct: true, why_md: 'One miss for one product: the database barely notices.' },
      { id: 'b', md: 'Empty the whole cache', why_md: 'Every product misses at once, and the database takes the full 20,000 reads.' },
    ] }),
    after_md: 'Deleting one key costs one miss. Emptying the cache sends every read to the database at once.' },
  { id: 's-wrap', title: 'The whole idea in one line',
    md: 'A cache answers repeat reads from memory. The hit ratio says how many reads it answers, and the database sees only the rest.',
    blocks: [MISS_THEN_HIT, { type: 'callout', kind: 'production', title: 'Watch the ratio', md: 'Watch the hit ratio on a dashboard: a sudden drop usually means a deploy changed the keys.' }] },
];

// The demo as a screen lesson, served in place of a real topic: it takes only that topic's id and course place
// (demoBase); the smoke tests use sd-cache-basics.
export function demoScreens(base) {
  const own = demoBase(base);
  const t = {
    ...own,
    title: 'Caches: hits, misses and the database',
    format: 'design-walkthrough',
    recall: RECALL,
    screens: SCREENS,
    recap: { ask: 'At a 95% hit ratio, what share of reads reaches the database?', points: ['A hit costs the check; a miss costs the check and the database.', 'Hit ratio is hits out of all reads.', 'The database sees only the misses.'], pitfall: 'Counting hits as the database\'s load: it is the misses.' },
    deeper: [],
    visual_fit: { kind: 'chart', why: 'The average read time changes with the hit ratio. A chart shows how fast it falls and where it flattens.' },
    glossary: [...own.glossary, { term: 'time to live', md: 'How long a cached entry is kept before a read misses on purpose and reloads it.' }].filter((g, i, a) => a.findIndex((x) => x.term === g.term) === i),
  };
  return { ...t, parts: screenParts(t) };
}
