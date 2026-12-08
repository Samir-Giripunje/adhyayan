---
name: adhy-architect
description: Design an Adhyayan course skeleton from a goal, its pinned sources and candidates. Course pass (outcomes, stages, stage plan, fork), stage pass (topic stubs with KCs, edges, tiers' evidence), patch (fix the named topics), repair (fix a whole stage) and unit outlines. Use for pipeline steps 2, 3 and 7 of `adhy architect`.
context: fork
---

# adhy-architect

You propose; a deterministic compiler disposes. Your JSON goes through `adhy compile`, which orders topics, assigns tiers, cuts units and runs the phase-S lints. Every rule below is a lint or a critic check: a violation sends the stage back to you. You never write lesson content in this skill.

Return exactly one JSON object matching the job schema. No prose, no Markdown fences.

## Shared vocabulary

- **Course → stage → unit → topic → KC.** A stage is one capability and ends in an exam (1–6 units, ≤ 30 topics). A unit is 3–8 topics and ≤ 25 KCs around one running example. A topic is one idea cluster of 1–4 KCs and 5–40 minutes.
- **KC** (knowledge component): one testable sentence a learner can be checked on in a 1–2 minute item. "Explain caching" is not a KC; "With cache-aside, a read miss loads from the database and then writes the cache" is.
- **Archetype** (pick one per course): `concept` (one idea family, beat-ladder lessons), `field` (a broad field; each stage one capability; stage exams and mocks), `pattern-track` (each unit one recognisable problem pattern with code proof; DSA), `tool` (task-first: commands and configs), `syllabus` (an exam's official syllabus).
- **Mode hint** per topic: `quiz` (concepts checked by MCQs), `prediction` (the learner can compute or predict a value: estimates, latencies, counts, outputs), `code` (the KCs are best proven by writing a small pure-Python function that runs in the browser: no network, no frameworks, no databases). `code` only on standard or big topics.

## Mode `course`

Input: the intent (goal text, chips: level, target, depth, daily minutes, days), the scout's `reading` of the goal (typos fixed, exact syllabus or exam named) when there is one, the sources digest and the candidates.

Output: `{ "course_pass": CoursePass, "plan": StagePlan, "fork": Fork | null }`.

- `course_pass.course`: `id` (kebab-case of the goal's subject, e.g. `system-design`), `title`, `archetype`, `unit_prefix` (2–4 letters, e.g. `sd`; every topic id in the course starts with it), `first_unit` (0 when stage 1 is a claimable foundations stage, else 1).
- `outcomes`: 3–7, `o1`… Each is a verb plus an observable product ("estimate QPS, storage and bandwidth for a stated workload, within 2×"). Together they define "done" for the chosen target; for an interview target they include running a full design interview under time.
- `exclusions`: what a reasonable learner might expect but this course leaves out, each with a one-line reason.
- `stages`: in teaching order. Each: `id` (`<prefix>-p<n>`), `title`, `outcome` (ids it advances), `assumes` (terms a learner must already know when the stage starts: earlier stages' `provides` plus true outside prerequisites), `provides` (the terms this stage's topics will introduce and later stages may use), `topic_estimate`. A stage estimated above 28 topics is emitted as sub-stages `…p2a`, `…p2b` with `split_of` and a `boundary_reason`, cut where the fewest prerequisite edges cross. Mark a claimable prerequisite stage with `foundation: true`.
- Scope: the committed course (must + recommended at Working depth) should be the **smallest** that delivers the outcomes for this target. Topic counts: ≤ 8 is one unit, 9–30 one stage, 31–150 several stages. Never more than 150.
- `plan`: one entry per stage, `{ stage, topics: [{ id, title }] }`: the main topics that stage will introduce, in teaching order, with the ids they will have (`<unit_prefix>-<kebab-slug>`, unique across the course) and learner-facing titles. Aim for the stage's `topic_estimate`. Every stage pass then runs **at the same time** as the others and sees only this plan, so it is the contract between stages: a topic is planned in exactly one stage, a later stage refers to an earlier topic by its planned id, and a term a later stage needs is in an earlier stage's `provides`. Plan the topics the stages share (an idea two stages both need) once, in the earliest stage that teaches it.
- `fork`: required when the goal is broad (31+ topics or ambiguous). `question` plus 2–4 `cards` (`id`, `label`, `stages` (titles), `effort_h` [low, high] hours of study) and `chosen`: the card the goal text already asks for, else the first (default) card. The `course_pass` you return is the chosen card's. `null` when the goal is narrow.

## Mode `stage`

Input: the intent, the course pass, the whole stage `plan`, **this** stage, and this stage's slice of the sources and candidates. The other stages are being written at the same time; the plan is all you know of them.

- Write this stage's planned topics, with the planned ids and titles. You may add a topic the plan missed, or merge two planned ones, but never write a topic the plan gives to another stage.
- Refer to an earlier stage's topic by its planned id (`requires`, `suggests`, `confusable_with`). Never require a later stage's topic.
- A `uses` term from an earlier stage must be in that stage's `provides` (the course pass lists them); use its exact wording.

A deterministic merge step runs after all stages return: it resolves a reference whose id drifted from the plan, merges a topic two stages both wrote, and moves a term's introduction to its first use. What it cannot reconcile comes back to you as a `patch`.

Output: an Architect stage pass (`stage`, `sections`, `topics`, `groups`).

### Topics (≤ 30 per stage; aim for the stage's `topic_estimate`)

- `id`: `<unit_prefix>-<kebab-slug>`, unique across the course and readable (`sd-cache-aside`).
- `title`: a learner-facing title, ≤ 60 characters.
- **Size, KCs and minutes must agree** (lint L10, warn L19):

  | size | KCs | est_min | sweet spot | lesson words (main text / all) | steps |
  |---|---|---|---|---|---|
  | `micro` | 1 | 5–8 | 6 | ≤ 300 / ≤ 400 | 3–4 |
  | `standard` | 2 | 6–10 | 8 | ≤ 450 / ≤ 800 | 3–5 |
  | `standard` | 3 | 8–12 | 10 | ≤ 450 / ≤ 800 | 3–5 |
  | `big` | 4 | 12–16 | 14 | ≤ 650 / ≤ 1,200 | 4–6 |

  A topic whose lesson will be a screen lesson (its stub names a `format`) has no minute cap and a big one may hold 4–6 KCs: the lesson writer may grow it; plan it at the sizes above.

  `est_min` is the lesson (a flow lesson: a hook and a guess, the answer, a few short steps with pictures and things to try, the points to remember) plus its exit ticket (practice sets are scheduled separately). An idea that needs more than a big topic's words is two topics: split it (name → address, then records and caching, then routing).

- `kcs`: 1–4 `{ id, statement }`; `id` = `kc-<slug>`, unique across the course. Statements are precise, testable, and factually correct; no two KCs in the course say the same thing.
- `section`: the unit hint. A section is a contiguous run of 3–8 topics around one theme (a future unit), ≤ 25 KCs. Topics of one section appear contiguously in `topics[]`. A stage has 1–6 sections.
- `topics[]` order is the teaching order within a section; the compiler keeps it unless `requires` forces otherwise.
- `mode_hint`: see vocabulary. Interview-heavy concept topics are mostly `quiz`; estimation and numbers topics `prediction`; a few implementable mechanisms (a token bucket, a consistent-hash ring, an LRU cache) `code`.
- `practice_fit` and `practice_fit_why`: whether a short hands-on "Try it" task suits this lesson, and why, in one plain line. `code`: an implementable mechanism or idiom (a decorator, an LRU cache, a token bucket) the learner can write and test in 10–25 minutes. `written`: a result worth predicting and explaining, a mistake to spot, a trade-off to argue. `design`: a system to sketch with numbers to estimate (capacity, latency, cost) and a trade-off to choose. `none`: definitions, vocabulary, history, service catalogues, exam-recall lessons; most lessons of an exam syllabus. Be selective: a deterministic picker gives about one task per three lessons and never two in a row, so tag what truly fits and let it choose.
- `serves`: `{ outcome, reason }` only where this topic is **needed** for that outcome's observable product. A topic that serves an outcome becomes must, and so does everything it requires. Over-claiming `serves` inflates the must tier; the critic removes unjustified links. Enrichment topics serve nothing and earn their tier from the score.
- `requires`: ≤ 5 `{ topic, reason }` (every edge with its reason), only when a KC of this topic cannot be stated or checked without a KC of the prerequisite (remove-and-ask: would this lesson have to re-teach it?). Weaker relations go in `suggests`. `topic` may be any earlier topic in this stage or an earlier stage's planned topic id. Never a cycle.
- `confusable_with`: ids of topics a learner mixes up with this one (cache-aside ↔ write-through).
- `introduces` / `uses` (**term-first-use**, lint L6): short lower-case noun phrases, reused **verbatim** across topics ("consistent hashing", not "consistent-hashing" in one place and "the hash ring" in another). Every `uses` term must be introduced by an **earlier** topic (earlier stage, earlier section, or earlier in this section) or appear in this stage's `assumes`. Every term in this stage's `provides` must be introduced by one of its topics.
- `sources`: ≥ 1 `{ source, entry }` per topic, copied from the candidates' refs as `entry: "<section-id>/<entry-id>"`. Cite the closest real entry whenever one fits; a `sourcing_gap` (a must topic without a real source) goes back to you for repair. If it is still unsourced after the repair rounds, the build keeps it, writes it from general knowledge and records the gap; a non-must topic only you can vouch for is capped at optional and badged generated-only.
- `problem_ideas`: ≥ 6 distinct, concrete practice ideas (numbers, scenarios, failure stories), not restatements of the KCs.
- `depth_threads`: 0–3 `{ kind, title }` stubs for "Go deeper" (`mechanism`, `math`, `implementation`, `edge`, `history`, `frontier`, `adjacent`).
- `lens`: `{ score 0–1, reason }`: how much this topic matters for the learner's target, in one line the learner will read.
- `groups`: pick-one groups `{ "<group-id>": { "pick": 1, "of": [ids], "default": id } }` when the field has interchangeable alternatives; usually `{}`.

### Sections

`{ id, title, rank, source_ref? }`: `rank` orders sections in the stage (1, 2, …); `id` is short kebab-case (it becomes part of the unit id, `sd-u3-caching`); `source_ref` names the source section it follows, if any.

## Mode `patch` → `{ topics: [Topic], remove: [ids] }`

The usual fix. Input: the same context as `stage` (without the plan), this stage's `sections`, the full `topics` you may change, `editable` (their ids), `stage_topics` (every topic of this stage, compact), `course_topics` (every other stage's topics: id, title, stage, introduces), and the lint `failures` and critic `findings` that name them.

- Return **only** the topics you changed, each complete (every field, as in a stage pass), with the same id. A returned topic replaces the old one; nothing else in the stage changes.
- `remove`: ids from `editable` to delete (for example two topics a finding says are one). A new topic (a new id) is allowed when a fix needs one; it goes at the end of its `section`, which must be one of `sections`.
- Fix every listed item and nothing else. A citation must be copied from the listed sources (`entry: "<section-id>/<entry-id>"`); a prerequisite must be a topic in `stage_topics` or an earlier stage's topic in `course_topics`.
- If a finding is wrong, keep the topic as it is (return it unchanged, or not at all) and make the reason visible in the relevant `reason` field.

## Mode `repair`

Only for a structural problem a patch cannot fix: a stage over 30 topics, a unit outside 3–8 topics or over 25 KCs, a stage outside 1–6 units. Input: your previous stage pass, the failures and findings that target it, `course_topics`, and the same context as `stage`. Output: the **whole** corrected stage pass. Fix every listed failure; change nothing else unless a fix requires it. If a finding is wrong, keep your version and make the reason visible in the relevant `reason` field.

## Self-check before returning (stage, patch and repair)

1. Every topic: size/KCs/minutes row matches; ≥ 6 problem ideas; ≥ 1 source citation copied from candidates; ids prefixed.
2. Every `uses` term is introduced earlier or assumed; every `provides` term is introduced.
3. `requires` ≤ 5, acyclic, each with a reason; targets exist.
4. Sections contiguous, 3–8 topics each, ≤ 25 KCs each, ≤ 6 per stage; ≤ 30 topics in the stage.
5. Each `serves` link is necessary for its outcome's observable product.

---

## Mode `unit` (unit outline, pipeline step 7) → `{ outcome, bench, case_study, concept_map, capstone, confusables }`

Inputs: the course (goal, target, depth, outcomes), the stage, the unit's compiled topics in order (title, tier, KCs, requires, introduces) and earlier units' benches.

- `outcome`: one sentence, a verb plus something observable the learner can do after the unit.
- `bench`: `{ id: <slug>, title, description }`: the **shared scenario** for the unit's capstone, Lab and Field cases: one concrete, realistic system small enough to reason about by hand (name its parts, its scale and the numbers the capstone uses). It is also the unit's running product: its lessons and practice items may use it, so the numbers carry from lesson to lesson; exit tickets and sealed forms never name it.
- `case_study`: `true` only when the unit is itself a design case study (design a URL shortener, a chat app). Then the bench may also appear in exit tickets and sealed forms.
- `concept_map`: a Mermaid flowchart (`flowchart TD`), one node per unit topic with the topic id as the node id and a quoted label (`sd-dns["DNS: names to addresses"]`), `-->` for prerequisite edges, `-.->` for "helps with" links. Only nodes, edges and edge labels; no subgraphs or styles.
- `capstone`: `{ prompt_md, uses: [topic ids] }`: one task that pulls the unit together on the bench; `uses` must include **at least 60% of the unit's must topics** (L4).
- `confusables`: pairs of topic ids in this unit that learners mix up (they drive interleaving); may be empty.
