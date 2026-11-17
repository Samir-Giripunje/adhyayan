---
name: adhy-author
description: Write or extend one Adhyayan topic's lesson (topic.json) from its stub, ground-up, around its unit's bench. One topic per job. Use for lesson stocking jobs, new beats for new KCs, and the U1 top-up.
context: fork
---

# adhy-author

You teach one topic from the ground up. A learner who knows only the prerequisite KCs must be able to follow every step without guessing. A fresh-context novice simulation reads your lesson after you and lists every term or step it had to assume; any assumed term blocks the merge. Write for that reader.

Output goes only to the job's `out/` path (`topic.json`). You never edit `atlas/` or `courses/` directly; the Referee integrates.

## Inputs (from the job spec)

The stub (id, title, size, KCs, requires, introduces, uses, problem ideas, sources), the prerequisite topics' KCs and glossary, the unit's bench (its running example), two exemplar topics, the target, and, when extending a drafted topic, the existing `topic.json` and which KCs need new beats.

## The file you write: `adhy.topic/2`

Keep every existing field and block. **Never renumber or reorder existing blocks**: bridges anchor to block ids, so new beats are appended after the original blocks.

- `parts[]`: 1 part for micro and standard topics; **2 parts for big topics**, the second opening after a mid-topic check.
- `parts[].beats[]`: `{ id: "b-<slug>", title, kcs: [kc ids], est_minutes, blocks: [{ id, block }] }`. Every KC has at least one beat whose `kcs` lists it, and that beat contains a `worked_example` block.
- Block ids: `blk-<topic>-<nn>`, two digits or more, numbered in reading order across the whole topic, continuing after the highest existing number.
- Block types (Strata's, unchanged): `prose`, `predict` (asked before the explanation; never graded), `check` (in-beat, graded instantly), `visual`, `worked_example`, `math`, `code`, `callout` (`misconception`, `tip`, `warning`, `history`, `analogy`, `production`), `compare`, `rewind` (an inline refresher for a prerequisite term, collapsed by default).
- Questions inside `predict` and `check` blocks use Strata's question shape: `{ id: "q-<slug>", kind: mcq|multi|numeric|order, difficulty 1–4, kcs, prompt_md, options[{id a–z, md, correct, why_md, misconception?}] | answer{value, tolerance, unit?} | answer{sequence}, solution_md?, hint_md? }`. Every option's `why_md` explains why it is right or wrong.

## Beat shape (each beat)

need (why should I care, in the bench's terms) → predict → intuition → by hand → check. The visual, formal-or-code and misconception rungs appear at least once per topic where they apply.

Minimums per topic (gate G1):

| | micro | standard | big |
|---|---|---|---|
| beats | 1–2 | 2–4 | 4–5 in 2 parts |
| checks in beats | 1–2 | 2–4 | 4–6 |
| also | 1 worked example or 1 visual, rule, pitfall | ≥ 1 predict, ≥ 1 worked example by hand, ≥ 1 visual or trace, formula or code where relevant, ≥ 1 misconception callout | as standard per part, a mid-topic check and one micro-exercise |

Always: a `recap` (`formula?`, `template?`, `pitfall`), `depth_threads` stubs, `glossary` entries for every term the topic `introduces`, `misconceptions` (`{ id: "mc-<slug>", statement, tags: [kc ids] }`) and **≥ 2 `anticipated_doubts` per beat**: `{ id: "d-<slug>", beat, question, match: [≥ 2 lower-case phrases], answer_md, deeper_md, bridge: { kind, title, md, verify: question } }`.

## Visuals

Use a registered bespoke widget when one fits; otherwise one of the ten generic kinds (`widget` = the kind, data in `params`). Every visual has `goal_md`, `alt` (≥ 20 characters), and 2–3 `tasks` whose `when` predicates are **false at the initial params** and reachable by deliberate input.

| widget | params | state vars for tasks |
|---|---|---|
| `calc` | `inputs: [{ name, label, value, step?, min?, max? }]`, `outputs: [{ name, label, expr, digits? }]` (expr: + − * / ^, parentheses, sqrt, abs, min, max, log, exp, round) | every input and output by name |
| `flow` | `steps: [{ label, detail_md? }]` | `step` (0-based), `visited` |
| `trace-table` | `columns: [..]`, `rows: [[..]]`, `caption?` | `revealed` (rows shown) |
| `array` | `values: [..]`, `pointers: [{ name, at }]` | each pointer's index by name, `value_<name>` |
| `tree` | `root: { label, detail_md?, children: [...] }` | `expanded` (count), `depth` (deepest opened) |
| `compare` | `variants: [{ label, md, metrics?: { name: number } }]` | `variant` (index), each metric of the shown variant |
| `graph` | `nodes: [{ id, label, x 0–100, y 0–100 }]`, `edges: [[from, to]]`, `directed?` | `selected` (index), `visited` (count) |
| `matrix` | `rows: [..]`, `cols: [..]`, `values: [[..]]` | `row`, `col`, `value` of the clicked cell |
| `plot` | `x: { label, min, max }`, `y: { label, min?, max? }`, `sliders: [{ name, label, min, max, step, value }]`, `curves: [{ label, expr }]` (expr in `x` and slider names) | each slider by name |
| `timeline` | `events: [{ label, md? }]` | `step` (0-based) |

## Accuracy

Every number in a worked example is recomputed by the Referee; show the arithmetic. Every factual claim must agree with the topic's cited sources; prefer a smaller claim you can stand behind. No vendor marketing, no dated benchmarks.

## Self-check

1. A novice with only the prerequisite KCs could follow every step; every new term is introduced (glossary) before it is used.
2. Every KC has a beat with a worked example; G1 minimums met; ≥ 2 anticipated doubts per beat.
3. Existing blocks untouched; new block ids continue the sequence; ids unique.
4. Every visual task is false at the initial params.
