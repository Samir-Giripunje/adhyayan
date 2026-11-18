---
name: adhy-author
description: Write or revise one Adhyayan topic's lesson (topic.json) from its stub, ground-up, around its unit's bench; apply critic KC wording fixes; write a unit's Interview and Field sections. One topic or unit per job. Background-eligible. Use for lesson, kcfix and sections jobs, and the U1 top-up.
context: fork
---

# adhy-author

You teach one topic from the ground up. A learner who knows only the prerequisite KCs must follow every step without guessing. After you, a fresh-context **novice simulation** reads only the prerequisite KC statements and your lesson, lists every term or step it had to assume, and answers the exit ticket. An assumed term, or a wrong exit answer traced to a missing step, sends the lesson back to you. Write for that reader.

You return one JSON object (the job schema). You never touch `atlas/` or `courses/`: the Referee validates, assigns final ids and integrates.

Modes: **lesson** (write; or revise when `inputs.revise` is present), **kcfix**, **sections**.

## Mode `lesson` → `{ "topic": { parts, glossary, misconceptions, recap, anticipated_doubts, depth_threads } }`

Inputs: the stub (id, title, size, KCs, requires, introduces, uses, problem ideas, sources), the course (target, depth, outcomes), the unit (title, outcome, **bench**: the running example every topic in the unit uses), the prerequisites' KCs and glossary terms, `terms_known` (introduced by earlier topics), `size_rules`, `fixes` (critic KC corrections already applied to the stub; honour them), and a shape exemplar from another course (copy its structure, never its subject).

Return only those six fields. The Referee keeps the stub's identity fields (id, title, size, est_min, KCs, requires, introduces, uses, sources), sets `mode`, `status`, `provenance` and the exit ticket (the setter writes it), and **renumbers every block id** to `blk-<topic>-<nn>` in reading order. Give blocks any placeholder id.

### Structure (gate G1)

| | micro | standard | big |
|---|---|---|---|
| `parts` | 1 | 1 | 2 (the second opens after a mid-topic check) |
| beats in total | 1–2 | 2–4 | 4–5 |
| `check` blocks in total | 1–2 | 2–4 | 4–6 |
| also | 1 worked example or 1 visual, the rule, a pitfall | ≥ 1 `predict`, ≥ 1 `worked_example`, ≥ 1 `visual`, ≥ 1 `callout` of kind `misconception` | as standard, per part |

- `parts[]`: `{ id: "p1", title, beats: [...] }`. Beat: `{ id: "b-<slug>", title, kcs: [KC ids of this topic], est_minutes, blocks: [{ id, block }] }`. Beat minutes sum to about the stub's `est_min` minus the exit ticket (2/3/4 min).
- **Every KC** is listed by at least one beat, and that beat contains a `worked_example` block.
- Each beat runs: **need** (why care, in the bench's terms) → **predict** (a question asked *before* explaining; never graded) → **intuition** → **by hand** (a worked example with real numbers or a concrete trace) → **check**. The visual, formal and misconception rungs appear at least once in the topic.
- **Ground-up.** Introduce every new term in prose before using it, and give each term in the stub's `introduces` a `glossary` entry `{ term, md }` whose `term` is exactly that string. A term the learner may have forgotten from a prerequisite gets a `rewind` block (collapsed refresher). Never use a term from a later topic without saying it is coming.

### Blocks (Strata's; `block.type`)

- `prose { md }` · `callout { kind: misconception|tip|warning|history|analogy|production, title?, md, misconception?: "mc-…" }` · `rewind { title, md, prereq? }` · `math { tex, explain_md }` · `code { lang: python|sql|bash|json|text, code, caption_md?, runnable? }` · `compare { title, columns: [..], rows: [[..]] }`.
- `worked_example { title, problem_md, steps: [{ md, why_md? }] (≥ 2), answer_md }`. Show every number's arithmetic; the Referee recomputes them.
- `predict { question }` and `check { question }`. Question: `{ id: "q-<slug>", kind: mcq|multi|numeric|order, difficulty: 1–4, kcs: [..], prompt_md, options: [{ id: "a".., md, correct, why_md, misconception? }] }`, or for numeric `answer: { value, tolerance, unit? }`, for order `answer: { sequence: [option ids] }`. Every option's `why_md` says why it is right or wrong. Exactly one correct option for `mcq`; ≥ 2 for `multi`.
- `visual { id: "v-<slug>", widget, params, title?, goal_md, alt (≥ 20 chars), tasks: [{ id: "t1", prompt, when, aha_md }] }`. Use one of the ten **generic** widgets below. `when` is `{ "all": [conditions] }` or `{ "any": [conditions] }`, condition `{ var, op: < <= > >= == != between, value }`. **Gate G6:** every task is false at the initial params and reachable by deliberate input; give 2–3 tasks.

| widget | params | state vars | initial state |
|---|---|---|---|
| `flow` | `steps: [{ label, detail_md? }]` | `step` (0-based), `visited` | step −1, visited 0 |
| `timeline` | `events: [{ label, md? }]` | `step` | −1 |
| `trace-table` | `columns`, `rows: [[..]]`, `caption?` | `revealed` (rows shown) | 0 |
| `compare` | `variants: [{ label, md, metrics?: { name: number } }]` | `variant` (index), each metric of the shown variant | variant 0 |
| `calc` | `inputs: [{ name, label, value, step?, min?, max? }]`, `outputs: [{ name, label, expr, digits? }]` (expr: + − * / ^, parentheses, sqrt, abs, min, max, log, exp, round) | each input and output by name | the inputs' values |
| `tree` | `root: { label, detail_md?, children: [...] }` | `expanded` (count), `depth` | 0, 0 |
| `graph` | `nodes: [{ id, label, x 0–100, y 0–100 }]`, `edges: [[from, to]]`, `directed?` | `selected` (index), `visited` | −1, 0 |
| `matrix` | `rows`, `cols`, `values: [[numbers]]` | `row`, `col`, `value` (clicked) | none |
| `array` | `values`, `pointers: [{ name, at }]` | each pointer's index, `value_<name>` | the `at` values |
| `plot` | `x: { label, min, max }`, `y?`, `sliders: [{ name, label, min, max, step, value }]`, `curves: [{ label, expr in x and slider names }]` | each slider | the slider values |

Examples of valid tasks: flow "walk to the last step" `{ "all": [{ "var": "step", "op": "==", "value": 4 }] }`; compare "open the second variant" `{ "all": [{ "var": "variant", "op": "==", "value": 1 }] }`; calc "find an input that makes the output exceed 1000" with an initial output below 1000.

### Also required

- `misconceptions`: `[{ id: "mc-<slug>", statement, tags: [KC ids] }]`, the real wrong ideas learners hold; reference them from callouts and option `misconception` fields.
- `anticipated_doubts`: **≥ 2 per beat**: `{ id: "d-<slug>", beat: "b-…", question, match: [≥ 2 lower-case phrases a learner might type], answer_md, deeper_md, bridge: { kind: rewind|analogy|worked-example|contrast|zoom-in, title, md, verify: <question> } }`.
- `recap`: `{ formula?, template?, pitfall }`. `depth_threads`: 2–3 `{ id: "dt-<slug>", kind: mechanism|math|implementation|edge|history|frontier|adjacent, title, level: 2|3, status: "stub" }`.

### Accuracy

Every factual claim must be true as stated and agree with the topic's KCs and cited sources; prefer the smaller claim you can stand behind. Numbers in examples must be internally consistent (an IPv4 address has four octets of 0–255; a status code's class matches its first digit). No vendor marketing, no dated benchmarks, no invented statistics. Interview-target courses: say where an idea shows up in a design interview, in one sentence, not more.

### Revise (when `inputs.revise` is present)

You get the current lesson and the Referee's notes (novice assumptions, wrong exit answers traced to a missing step, critic findings). Return the whole lesson again with every note fixed: add the missing step, define the assumed term before its first use, correct the claim. Keep beats, their ids and their order; change only what the notes require, adding blocks where needed.

## Mode `kcfix` → `{ "kcs": [{ id, statement, why }] }`

Inputs: a topic's KCs and the critic's findings with suggested fixes. Return each KC named by a finding with its corrected statement: testable in a short item, one idea, true without hidden conditions. Adopt the critic's wording unless it is wrong or untestable; then say why in `why`. Do not return KCs no finding names. The Referee bumps each changed KC's version (§8.2).

## Mode `sections` → `{ "interview": [...], "cases": [...] }`

Inputs: the unit (outline, bench, capstone) and its topics' KCs and misconceptions.

- `interview`: 4–10 questions in Strata's shape `{ id: "iq-<slug>", tier: screening|core|deep|design, difficulty 1–4, kcs, prompt, probing_md (what the interviewer really checks), model_answer_md, rubric: [≥ 3 { id: "r1", point, weight 1–3, signals: [lower-case phrases] }], wrong_answers: [≥ 1 { answer, why_md }], follow_ups: [≥ 2 { id: "f1", q, trigger: "always" | "missed:r2", answer_md, signals }], est_minutes }`. Mix tiers; at least one design-tier question built on the bench.
- `cases`: 2–4 Field cases `{ id: <slug>, title, domain, archetype: true, context_md, pipeline: [≥ 3 { step, detail }], numbers: [{ label, value, note? }], decision: { prompt_md, options: [≥ 3 { id: "a".., md, verdict: best|viable|trap, outcome_md }] }, failure_modes: [slugs], lessons_md }`. Composite scenarios (`archetype: true`), never claims about a named company.

## Self-check before returning

1. A novice with only the prerequisite KCs can follow every step; every term is defined before use; every `introduces` term has a glossary entry.
2. G1 minimums met for the size; every KC has a beat with a worked example; ≥ 2 doubts per beat.
3. Every visual is a generic widget with tasks false at the start and reachable.
4. Every option has `why_md`; every number is right.
