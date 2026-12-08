// What the demos (demo-lesson.js, demo-screens.js, demo-pictures.js) sit on. They are served in place of a real topic
// (the smoke tests and the screenshot run use sd-cache-basics), so they take only that topic's id and course place
// from it: everything a learner reads, and the KCs it cites, is the demo's own and never changes when the live topic is
// rewritten. The text below is sd-cache-basics as it was when the flow format shipped (tests/fixtures/lessons).
const PLACE = ['schema', 'id', 'version', 'status', 'mode', 'mode_hint', 'requires', 'suggests', 'confusable_with', 'sources', 'exit_ticket', 'provenance'];
export const DEMO_TEXT = {
  size: 'standard',
  est_min: 28,
  kcs: [
    { id: 'kc-cache-hit-miss', version: 1, statement: 'A cache hit returns data from the cache without touching the backing store; a cache miss forces a read from the slower backing store.' },
    { id: 'kc-cache-hit-ratio', version: 1, statement: 'Cache hit ratio = hits / (hits + misses), measured over a window of requests.' },
    { id: 'kc-effective-latency', version: 1, statement: 'Average read latency ≈ hit ratio × cache latency + (1 − hit ratio) × (cache check + store latency), and raising the hit ratio from 90% to 99% cuts reads reaching the store tenfold.' },
  ],
  introduces: ['cache hit', 'cache miss', 'cache hit ratio'],
  uses: ['latency', 'latency numbers', 'qps'],
  problem_ideas: ['Cache 0.5 ms, database 10 ms, hit ratio 95%: compute average read latency', 'A database handles 2,000 QPS; reads are 20,000 QPS. What hit ratio keeps the database within capacity?', 'Given a log of 20 hits and misses, compute the hit ratio', 'Hit ratio drops from 99% to 90% after a deploy: by what factor does database read load grow?', 'Explain why a 50% hit ratio cache may not be worth its network hop', 'Product page reads at 30,000 QPS with 80% hits: how many reads per second reach the database?', 'Decide whether a 1 ms cache in front of a 2 ms store is worth it at a 60% hit ratio'],
  glossary: [
    { term: 'cache hit', md: 'A read the cache answers from its own copy, without asking the database.' },
    { term: 'cache miss', md: 'A read the cache has no copy for, so it goes on to the slower database.' },
    { term: 'cache hit ratio', md: 'The share of reads that are hits: hits ÷ (hits + misses). 9 hits in 10 reads is 90%.' },
  ],
  misconceptions: [
    { id: 'mc-cache-average-is-midpoint', statement: 'The average read time sits halfway between the cache time and the database time.', tags: ['kc-effective-latency'] },
    { id: 'mc-cache-ratio-small-step', statement: 'Going from a 90% to a 99% hit ratio only helps the database by about 10%.', tags: ['kc-cache-hit-ratio','kc-effective-latency'] },
  ],
  anticipated_doubts: [
    { id: 'd-cache-miss-cost', beat: 'b-lesson', question: 'Why does a miss cost 10.5 ms and not just 10 ms?', match: ['10.5','miss cost','why not 10','cache check'], answer_md: 'The app asks the cache first. Only when the cache has no copy does it go to the database. So a miss pays for both: 0.5 ms + 10 ms.', deeper_md: 'Think of checking your pocket for keys before going back home. A miss is the pocket check plus the trip home.', bridge: {kind: 'worked-example', title: 'Adding up a miss', md: 'Cache check: 0.5 ms, and nothing is there. Database read: 10 ms. Total for the miss: 0.5 + 10 = 10.5 ms.', verify: {id: 'q-br-cache-miss-cost', kind: 'mcq', difficulty: 1, kcs: ['kc-effective-latency'], prompt_md: 'The cache takes 1 ms and the database 20 ms. How long does a miss take?', options: [{id: 'a', md: '21 ms', correct: true, why_md: 'Right. The cache is checked first, then the database is read.'},{id: 'b', md: '20 ms', correct: false, why_md: 'That leaves out the cache check, which happens before every database read.'}]}} },
    { id: 'd-cache-ratio-window', beat: 'b-lesson', question: 'Over which reads do you count the hit ratio?', match: ['which reads','count the hit ratio','window','measure hit ratio'], answer_md: 'Over a recent window, such as the last five minutes. A count since the cache started mixes in the early misses of a cold cache.', deeper_md: 'A cache that just started misses every key once. Counting from then pulls the number down long after the cache has warmed up.', bridge: {kind: 'contrast', title: 'All reads or recent reads', md: 'Since start: 600 misses in the first minute, then 1 miss in 100. The total looks poor. Over the last five minutes: 1 miss in 100, a 99% hit ratio.', verify: {id: 'q-br-cache-ratio-window', kind: 'mcq', difficulty: 1, kcs: ['kc-cache-hit-ratio'], prompt_md: 'A cache restarted an hour ago. Which hit ratio tells you how it is doing now?', options: [{id: 'a', md: 'The one over the last five minutes', correct: true, why_md: 'Right. A recent window leaves out the misses of the cold start.'},{id: 'b', md: 'The one since it restarted', correct: false, why_md: 'That count still carries the misses from when the cache was empty.'}]}} },
  ],
  depth_threads: [
    { id: 'dt-cache-latency-tail', kind: 'math', title: 'Why the slowest reads are all misses', level: 2, status: 'stub' },
    { id: 'dt-cache-eviction', kind: 'adjacent', title: 'What a full cache throws away', level: 2, status: 'stub' },
  ],
};
export const demoBase = (base = {}) => ({
  ...Object.fromEntries(PLACE.filter((k) => base[k] !== undefined).map((k) => [k, structuredClone(base[k])])),
  ...structuredClone(DEMO_TEXT),
});
