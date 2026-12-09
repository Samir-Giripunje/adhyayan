# Brief: the blind solve of a unit's items

Every practice item, exit ticket item and sealed test item of a unit is answered by a solver from **another
provider** than the author, with the answer keys removed. The solver does two things. It answers, so the lead can
check the keys. And it flags every item a careful expert could argue with, so the lead can fix the wording before a
learner meets it.

In the pilot this mattered more than any other check of the items. The keys were nearly always right (Python 188 of
189 machine-gradable items, System Design 157 of 159). But 61 items were flagged, and almost every flag was the same
fault: the item relied on a model it did not state, or claimed more than was true (guide §11 F1, §12.4).

This brief has three parts: the lead prepares the items (§2), the solver answers (§3), the lead grades and decides
(§4). Paths (from [`README.md`](README.md) §2): APP (the app repo), WORK, UNIT = `WORK/<course>/units/<unit>`, WT =
`UNIT/courses` (the unit worktree), PY = `/opt/homebrew/bin/python3.12` (always with `-I`), PILOT = `WORK/pilot` (the pilot
archive). The blind folder is `UNIT/blind/`.

## 1. When

After every topic of the unit is built, has passed its checks, and its author has self-solved every item (AUTHOR.md
C3). Before the panel's notes are acted on: revisers get the blind-solve decisions and the panel notes together.

## 2. The lead: prepare the items

Save the script below once as `WORK/tools/blind-items.mjs`. Then, for the unit's topics in course order:

```bash
node WORK/tools/blind-items.mjs WT UNIT/blind <topic> <topic> ...
```

It writes `UNIT/blind/solve/<topic>.json` (each item with its prompt, context, code, options and visible check names,
and nothing else: no key, hint, solution, feedback or derivation) and `UNIT/blind/keys.json` (the keys). Options are
shuffled and relabelled the way the app shuffles them, because the pilot's authors put the right option first in
110 of 171 one-answer items. Launch the solver with **only** `UNIT/blind/solve/` as its working folder, and the §3
brief as its task. It must never see `keys.json`, the worktree, the courses repo or the lessons.

```js
// Strip the answer keys from a unit's items so a solver from another provider can answer them blind.
//   node blind-items.mjs <courses repo or worktree> <blind dir> <topic> [<topic> ...]
// Writes <blind dir>/solve/<topic>.json (items with no keys, hints, solutions or feedback): give the solver only the
// solve folder. Writes <blind dir>/keys.json (for grading; never give it to the solver).
// Options are shuffled and relabelled, as the app shuffles them, so their position or id cannot give the answer away:
// pick options become a, b, c …; order options A, B …; match rows 1, 2 … and match choices A, B …
// Assert-reason options keep their fixed order and ids. keys.json uses the new labels.
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const [content, out, ...topics] = process.argv.slice(2);
if (!content || !out || !topics.length) { console.error('usage: node blind-items.mjs <courses repo> <blind dir> <topic> ...'); process.exit(2); }
mkdirSync(join(out, 'solve'), { recursive: true });
const KEEP = ['id', 'kind', 'form', 'level', 'use', 'prompt_md', 'context_md', 'code', 'file'];
const list = (f) => { const d = JSON.parse(readFileSync(f, 'utf8')); return Array.isArray(d) ? d : d.items || []; };
const seeded = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296); };
const shuffle = (a, rnd) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const keys = {};
function blind(x, source) {
  const o = { source }; for (const k of KEEP) if (x[k] != null) o[k] = x[k];
  const key = { answer: x.answer, solution_md: x.solution_md, derivation: x.derivation, common_wrong: x.common_wrong, rubric: x.rubric };
  const opts = Array.isArray(x.options) ? x.options : [];
  if (opts.length) {
    const rnd = seeded(x.id || '');
    let rename = new Map(opts.map((p) => [p.id, p.id]));
    if (x.kind === 'match') {
      const left = new Set(Object.keys(x.answer?.rows || {}));
      const L = shuffle(opts.filter((p) => left.has(p.id)), rnd), R = shuffle(opts.filter((p) => !left.has(p.id)), rnd);
      rename = new Map([...L.map((p, i) => [p.id, String(i + 1)]), ...R.map((p, i) => [p.id, String.fromCharCode(65 + i)])]);
    } else if (x.kind !== 'assert_reason') {
      const base = x.kind === 'order' ? 65 : 97;
      rename = new Map(shuffle(opts, rnd).map((p, i) => [p.id, String.fromCharCode(base + i)]));
    }
    o.options = [...opts].sort((a, b) => rename.get(a.id).localeCompare(rename.get(b.id), 'en', { numeric: true })).map((p) => ({ id: rename.get(p.id), md: p.md }));
    key.correct = opts.filter((p) => p.correct).map((p) => rename.get(p.id));
    if (x.answer?.sequence) key.answer = { sequence: x.answer.sequence.map((id) => rename.get(id)) };
    if (x.answer?.rows) key.answer = { rows: Object.fromEntries(Object.entries(x.answer.rows).map(([l, r]) => [rename.get(l), rename.get(r)])) };
  }
  if (x.tests?.visible) o.checks_you_will_see = x.tests.visible.map((t) => t.name);
  if (Array.isArray(x.parts)) o.parts = x.parts.map((p) => blind(p, source));
  if (x.id) keys[x.id] = key;
  return o;
}
for (const t of topics) {
  const dir = join(content, 'atlas/topics', t);
  const files = [['items.json', join(dir, 'items.json')], ...(existsSync(join(dir, 'sealed')) ? readdirSync(join(dir, 'sealed')).sort().map((f) => [`sealed/${f}`, join(dir, 'sealed', f)]) : [])];
  const items = files.flatMap(([name, f]) => list(f).map((x) => blind(x, name)));
  writeFileSync(join(out, 'solve', `${t}.json`), JSON.stringify(items, null, 1));
  console.log(`${t}: ${items.length} items (${items.reduce((a, x) => a + (x.parts?.length || 1), 0)} to answer)`);
}
writeFileSync(join(out, 'keys.json'), JSON.stringify(keys, null, 1));
```

## 3. The solver

You are a careful expert, answering a set of exercises from a study app, one at a time. The exercises are in the
JSON files in your working folder, one file per topic. You have no answer keys and no lessons, on purpose. Your
answers check the keys. Your flags find the items whose wording a careful expert could argue with. The flags matter
as much as the answers.

### 3.1 How to answer

- **Answer each item alone.** Use only its own text: `prompt_md`, `context_md`, `code`, `options`, and
  `checks_you_will_see` (the names of the tests a code answer must pass). Do not use another item, even one from the
  same topic. Where an item has `parts`, answer each part under the part's own id; the parts share the item's
  context.
- **Assume the learner's level, not yours.** The items are for a beginner learning Python, or an engineer preparing
  for system design interviews. Python items mean Python 3.12.
- **Run code where it helps.** You may run Python with `/opt/homebrew/bin/python3.12 -I` in a scratch folder inside
  your working folder (`scratch/`). For "what does it print" items, answer first from reading, then run it, and flag
  the item if the output surprised you because of a fact the item did not give.
- **Do every calculation in writing.** For numeric and estimate items, show your arithmetic.
- **When an item allows two readings, answer the one you think is meant, and flag it.**

### 3.2 The answer format

Write `answers.json` in your working folder: one entry per item id (or part id), in this shape:

```json
{
  "py-numbers/set-3": { "answer": "b", "confidence": "high", "flag": null },
  "sd-cache-basics/set-1": { "answer": "1000 reads/s", "confidence": "high", "flag": null,
                             "arithmetic": "10000 reads/s x (1 - 0.90) = 1000 misses/s, each one a database read" },
  "py-numbers/set-18": { "answer": "Put brackets round the sum.", "confidence": "high", "flag": null,
                         "code": "jan = 900\nfeb = 1200\nmar = 600\naverage = (jan + feb + mar) / 3\nprint(average)" }
}
```

What `answer` holds, by `kind`:

| kind | answer |
|---|---|
| single, case, pattern_id, assert_reason | the option id: `"b"` |
| multi | every right option id, as a list: `["a", "c"]` |
| numeric, estimate | the number, with its unit if the prompt names one: `"1000 reads/s"`. Add `arithmetic`. |
| predict_output | exactly what the code prints, line breaks as `\n`: `"16 4.0"` |
| trace | the values for the `?` cells of the table, as a list, in reading order (left to right, then top to bottom): `["4.0", "5.0", "12"]` |
| order | the option ids, first to last: `["C", "A", "D", "B"]` |
| match | `{ "rows": { "1": "B", "2": "A" } }`: each numbered row to its lettered choice |
| code, debug | one line saying what you changed, and your whole program in `code`. Run it, and say in `flag` if it fails a check you can see. |
| explain | your written answer, in a few sentences |

`confidence` is `high`, `medium` or `low`. `flag` is `null`, or one or two sentences (§3.3).

### 3.3 When to flag an item

Flag an item when any of these is true. Say exactly what is missing or wrong, and what wording would make it have one
answer.

1. **It depends on a model it does not state.** You need an assumption to get one answer: steady state, when the
   clock starts, whether arrivals are evenly spread, who can reach whom during a network split, whether a cache miss
   also pays the cache check, whether writes are idempotent, how a percentile is counted, which Python value is
   actually stored. (The pilot's commonest flag: guide §12.4 rules I1, I6, I7, I8, I11, I14.)
2. **Two options are defensible**, or an option the key probably calls wrong is true as written, or the option the key
   probably calls right is true only under a condition the item does not give.
3. **A claim is broader than true**: in the stem or an option ("always", "never", "any", "the previous Python").
4. **It asks one thing but seems to want another** ("which line is the bug": where it failed, or where you change
   it?). Or "when may it…" has several valid answers.
5. **It points at something not in it** ("the traceback above", "the earlier screen", "the shop").
6. **It needs a fact the learner may not have.** Say which fact. The lead checks the course order before changing the
   item.
7. **A code check could be passed by a wrong program**, as far as you can tell from the check names (a hard-coded
   answer, a fix in the wrong place).

Do not flag style, length or difficulty. Do not flag an item because you would teach it differently.

### 3.4 FLAGS.md

Also write `FLAGS.md` in your working folder:

```
# Blind solve flags

| Topic | Items answered | Flagged |
|---|---:|---:|
| <topic> | 38 | 5 |

## <topic>
- `<item id>` — <what a careful expert could argue, in one or two sentences>. <The wording that would fix it.>
```

### 3.5 Rules for the solver

Write only `answers.json`, `FLAGS.md` and files in `scratch/`, all in your working folder. Read nothing outside it.
No network. No git. End your final message with the counts: items answered, flagged, and any you could not answer.

## 4. The lead: grade and decide

Save the grader below once as `WORK/tools/blind-grade.mjs`, then:

```bash
node WORK/tools/blind-grade.mjs UNIT/blind
```

It writes `UNIT/blind/GRADE.txt`: how many auto-graded answers agree with the key, a `MISMATCH` line for each that
does not, and the `MANUAL` list (code, debug and explain items). The grader accepts the answer shapes in §3.2, so a
mismatch is a real disagreement, not a format slip.

Then write `UNIT/blind/BLIND-REVIEW.md`: the score, then a decision for **every** mismatch and **every** flag.

**For each mismatch**, run the item's code or derivation yourself, then decide one of:
- *the solver slipped*: the key is right (say why, in a line);
- *our wording*: the key is right only under a reading the item does not force; fix the item;
- *the key is wrong*: fix the key and its derivation in the build source.

**For each manual item**, read the solver's code or answer against the item's solution and rubric. Run its code
against the checks. A working answer the checks reject, or a wrong one they accept, is a check to fix.

**For each flag**, decide *fix* or *no change*:
- **Fix** when a careful learner could reach a different answer from the text alone. Name the rule from guide §12.4
  (I1 to I15) and say how: state the model in one clause; narrow the claim; ask for the earliest point; put the output
  in the item; ask "which line do you change". Group flags that share one fix (the pilot's eight float items shared
  one: give the stored value, then ask what the code does with it).
- **No change** when the item is fair as written for this learner at this point in the course. Check the route before
  deciding a prerequisite is missing: `type()` looked untaught in py-numbers, but py-variables teaches it first
  (rule I15). Say why in one line.

The pilot's decisions are a model: `PILOT/panel/python/BLIND-REVIEW.md` and `PILOT/panel/sd/BLIND-REVIEW.md`.

The decisions are binding on the revisers (REVISER.md part 2). Each reviser answers every decision on its topic in
`REVISION.md`. After the revision, the author self-solves the changed items again. A second blind solve is needed
only when more than a quarter of a topic's items changed, or a topic had five or more "fix" decisions.

```js
// Grade a blind solve against the keys. The lead runs this; the solver never sees keys.json.
//   node blind-grade.mjs <blind dir>
// Reads <dir>/keys.json, and the solver's <dir>/solve/answers.json and item files <dir>/solve/<topic>.json;
// writes <dir>/GRADE.txt.
// Auto-graded: single, multi, case, assert_reason, pattern_id (option ids), numeric and estimate (within the
// tolerance), predict_output (same text), trace (the ? cells in reading order), order (sequence), match (rows).
// Code, debug and explain items, and items with no key, are listed as MANUAL: read them yourself.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2];
if (!dir) { console.error('usage: node blind-grade.mjs <blind dir>'); process.exit(2); }
const keys = JSON.parse(readFileSync(join(dir, 'keys.json'), 'utf8'));
const answers = JSON.parse(readFileSync(join(dir, 'solve', 'answers.json'), 'utf8'));
const items = {};
const walk = (x) => { if (x.id) items[x.id] = x; (x.parts || []).forEach(walk); };
for (const f of readdirSync(join(dir, 'solve')).filter((f) => f.endsWith('.json') && f !== 'answers.json')) JSON.parse(readFileSync(join(dir, 'solve', f), 'utf8')).forEach(walk);
const norm = (s) => String(s ?? '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();
const num = (s) => (typeof s === 'number' ? s : Number(String(s ?? '').replace(/[, _]/g, '').match(/-?\d+(\.\d+)?(e-?\d+)?/i)?.[0]));
const ids = (a) => (Array.isArray(a) ? a : String(a ?? '').split(/[\s,]+/)).map((s) => String(s).trim()).filter(Boolean).sort();
const seq = (a) => (Array.isArray(a) ? a : a?.sequence || String(a ?? '').split(/[\s,>-]+/)).map((s) => String(s).trim()).filter(Boolean);
function grade(x, k, got) {
  const a = k.answer;
  if (k.correct?.length) return JSON.stringify(ids(got)) === JSON.stringify([...k.correct].sort());
  if (a?.sequence) return JSON.stringify(seq(got)) === JSON.stringify(a.sequence);
  if (a?.rows) { const g = got?.rows || got || {}; return Object.entries(a.rows).every(([l, r]) => String(g[l]).trim() === r); }
  if (a?.cells) {
    const want = Object.entries(a.cells).sort(([p], [q]) => { const [r1, c1] = p.split(',').map(Number), [r2, c2] = q.split(',').map(Number); return r1 - r2 || c1 - c2; });
    const g = Array.isArray(got) ? got.flat(Infinity) : got && typeof got === 'object' ? want.map(([c]) => (got.cells || got)[c]) : String(got ?? '').split('\n');
    return g.length === want.length && want.every(([, v], i) => norm(g[i]) === norm(v));
  }
  if (a && 'value' in a) {
    if (typeof a.value === 'number') return Math.abs(num(got) - a.value) <= (a.tolerance || 0) + 1e-9;
    return norm(got) === norm(a.value);
  }
  return null;
}
const lines = [], manual = [];
let auto = 0, agree = 0, flags = 0;
for (const [id, x] of Object.entries(items)) {
  const k = keys[id], ans = answers[id];
  if (ans?.flag) flags++;
  if (x.parts?.length) continue;
  const ok = k && ans ? grade(x, k, ans.answer) : null;
  if (ok === null) { manual.push(`${id}(${x.kind})`); continue; }
  auto++;
  if (ok) agree++;
  else lines.push(`MISMATCH ${id} | key: ${JSON.stringify(k.correct?.length ? k.correct : k.answer)} | got: ${JSON.stringify(ans.answer)}`);
}
const missing = Object.keys(items).filter((id) => !items[id].parts?.length && !answers[id]);
const head = `auto-graded ${agree}/${auto} agree with the key; manual ${manual.length}; flags ${flags}; unanswered ${missing.length}`;
writeFileSync(join(dir, 'GRADE.txt'), [head, ...lines, `MANUAL ${manual.join(' ')}`, missing.length ? `UNANSWERED ${missing.join(' ')}` : ''].join('\n') + '\n');
console.log(head);
```
