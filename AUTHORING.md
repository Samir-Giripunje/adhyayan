# AUTHORING: the swarm contract

One topic is one file, `topics/<id>.json`, valid against [`topic-schema.json`](topic-schema.json) (JSON Schema 2020-12). The schema checks shape. This document defines quality: what an agent must write so that a learner who knows nothing walks out interview-ready. A topic is mergeable when it passes all three gates:

```bash
python3 tools/check_topic.py topics/<id>.json   # exercises execute, references resolve, questions well-formed
# open the app → Notebook → Swarm contract       # Ajv schema validation + depth minimums, in the browser
# verifier agent: every number has a source      # provenance.verified_claims
```

`topics/embeddings.json` is the reference implementation. When this document and the sample disagree, the document wins.

---

## 0. Lesson style: the flow contract

**This section supersedes the lesson ladder and the lesson minimums below (§2, §3 "Basics, Intermediate, Advanced" and "Per layer") for every Adhyayan lesson.** Items, interview questions, real-world material and accuracy rules (§4–§9) still apply. The live contract is `desk/.agents/skills/adhy-author/SKILL.md` (with the recipes per kind of topic and the turn rules); the gates are `lessonReport` / `flowChecks` in `app/core/stock.js` (G1), the turn checks in `app/core/turn.js`, the diagram gate in `app/core/diagram.js` (G6). The exemplar is [`framework/lesson-exemplar.json`](framework/lesson-exemplar.json): a whole standard lesson (cache hits, misses and hit ratio) that passes every row.

A lesson is a short sequence of small steps, revealed one at a time. It opens with a real situation and a question the learner guesses at, gives the answer straight away, builds the idea in 3–6 steps (each a little text plus at most one picture, example or thing to do), and closes with points to remember. Depth and caveats wait behind Go deeper. There is no end-of-lesson check: scored practice and the exit ticket follow the lesson.

```jsonc
{
  "hook":   { "md": "A page needs a user's profile. Reading it from the database takes 10 ms…",   // ≤ 60 words: a real situation and its question
              "guess": { "type": "turn", "form": "number", "…": "…" } },                              // pick or number, on the central idea; never marked wrong
  "answer": "A **cache hit** is a read the cache answers from memory; …",                              // ≤ 40 words, ≤ 2 sentences, no caveats
  "flow": [                                                                                           // 3–4 (micro), 3–5 (standard), 4–6 (big)
    { "id": "s-first-read-misses-second-hits", "kind": "example", "title": "The first read misses, the second hits", "md": "1. … 2. …", "block": { "type": "diagram", "kind": "sequence", "…": "…" } },
    { "id": "s-spot-misses", "kind": "try", "title": "Spot the misses", "md": "…", "turn": { "type": "turn", "form": "pick", "…": "…" } },
    { "id": "s-average-follows-hit-ratio", "kind": "explain", "title": "The average follows the hit ratio", "md": "…", "block": { "type": "diagram", "kind": "chart", "…": "…" } },
    { "id": "s-what-99-buys-database", "kind": "worked", "title": "What 99% buys the database", "block": { "type": "worked_example", "…": "…" }, "turn": { "form": "fill", "…": "…" } }
  ],
  "recap":  { "ask": "…?", "points": ["…", "…"], "pitfall": "…", "formula": "…" },                   // ask ≤ 25, 2–3 points ≤ 20, pitfall ≤ 30 words
  "deeper": [{ "title": "Why a cache that just started is slow", "md": "…" }],                         // ≤ 3 collapsed sections, ≤ 200 words each
  "visual_fit": { "kind": "sequence", "why": "…" },                                                   // the main picture's kind (one a step shows), or none + reason
  "glossary": [ … ], "misconceptions": [ … ], "anticipated_doubts": [ … ], "depth_threads": [ … ]
}
```

**What each part is for.**

| Part | For |
|---|---|
| `hook` | Makes the learner want the answer: a real situation (real numbers, real names) and the question the lesson answers. The guess commits them to an expectation on the central idea; the page says "Your guess", then shows the answer. Not a definition, not "In this lesson you will learn". |
| `answer` | The answer, stated plainly before any explanation. Also the "In one line" of the recap and the line the course map shows. |
| `explain` step | One idea, stated (≤ 90 words), with at most one support: a diagram, a comparison table, code, a callout or a widget. |
| `example` step | One concrete case (≤ 90 words), with the same optional support. At least one `example` or `worked` step comes among the first three steps. |
| `worked` step | A worked example of 2–5 steps (≤ 40 words each) after an optional lead-in (≤ 40 words); with a turn, the learner finishes it. |
| `try` step | The learner applies the idea to a new case: a turn, after an optional lead-in, with an optional diagram or code it is about. |
| `recap` | One question to answer in your head, then 2–3 points to remember, the pitfall, and the formula if there is one. |
| `deeper` | Edge cases, caveats, numbers, history, the interview angle, collapsed. |

Every step has an `id` (`s-<slug>` of its title, at most 40 characters, unique in the lesson): its blocks' ids derive from it (`blk-<topic>-<slug>-01` text, `-02` block, `-03` turn), so a learner's saved tutor explanations stay on the right content when the lesson changes; a revision keeps the id of every step it keeps. Every step has a `title` of at most 8 words (not counted in the step's 90 words). An explain, example or worked step's title states the point ("The average follows the hit ratio"), not the topic ("Average latency"); a `try` step's title names the task ("Sort the three cases") and never gives the answer away. Show the case before or with the rule: the example step comes before the explain step unless the rule is needed to read the example. A micro lesson is one idea: three steps, one turn.

**Blocks in a step.** A comparison table (`compare`) is a small grid of short facts: at most 4 columns and 6 rows, no cell over 12 words. Literal text (a raw HTTP request, a DNS record, a log line) goes in a `code` block of lang `text` or `http`, at most 12 lines, that does not draw (no box-drawing characters, `+---` rules, `|` column rules or arrows such as `-->`); a ```` ```text ```` fence inside `md` is refused. Code never goes inside a turn's `prompt_md`: it goes in the step's `code` block, or the turn is an `output` turn. Widgets: one of the ten generic widgets for a new lesson; a revision keeps a purpose-built widget of its course (params and tasks), fixing task wording that refers to things that no longer exist.

**Turns** (`{ "type": "turn", "id": "tn-…", "form", "prompt_md" (≤ 40 words), "spec", "explain_md"? (≤ 40 words) }`): something the learner does. Never scored; the page says whether they are right and shows the answer on request.

| form | spec | rules |
|---|---|---|
| `pick` | `options: [{ id, md, correct?, why_md?, misconception? }]`, `multi?`, `layout?: list \| chips` | list: 2–4 options, each with a `why_md` (≤ 30 words) that says what that choice would imply; one correct (or ≥ 1 with `multi`). chips: 4–10 options of ≤ 3 words, `explain_md` required. `misconception`: the `mc-…` id (of the lesson or the course) a wrong choice reveals |
| `number` | `min, max, step, unit?, start?, answer, tolerance?` | a slider on the grid `min + k × step` (`max` and `start` on it, ≤ 1,000 positions); the answer reachable, the start not on it; `explain_md` with the arithmetic |
| `order` | `items` (3–6, in the right order, no two reading the same) | shuffled by the app; `explain_md` required; asks for an order the learner reasons out, not the list just above it |
| `sort` | `buckets` (2–3), `items: [{ id, md, bucket, why_md? }]` (4–8) | every bucket gets an item; `why_md` ≤ 30 words |
| `fill` | `text` with `{{1}}`…, `blanks` (1–3) with `answer`, `options?` (2–4), `accept?`, `numeric?`, `tolerance?` | blanks numbered `{{1}}`–`{{n}}`, no other `{{…}}`; the answer is one of its options when there are options (none empty); a numeric blank takes a plain number within `tolerance` or any `accept` text; `explain_md` required |
| `output` | `lang: python`, `code` (≤ 12 lines), `answer`, `options?` (2–4) | "What does this print?"; only the final newline is dropped, blank lines count; answer and options not blank; the gates do not run the code (the critic traces it); `explain_md` required |

A turn needs the idea just taught (apply it, never repeat a sentence back); wrong options are things a learner would really think; most learners should get it on the first or second go.

**Words.** The main cap counts what the learner reads before acting: the hook's md and the guess's prompt and options, the answer, each step's title and md, callouts, worked examples (problem, steps and their why), and each turn's prompt, option text, items, bucket labels and fill sentence. Feedback (an option's or a sort item's `why_md`, ≤ 30 words each, and `explain_md`, ≤ 40) counts towards neither the main nor the total cap: write feedback that teaches; it does not cost you words.

**Rules the Referee enforces** (G1 rows, in `lessonReport` order):

| Rule | Gate (G1 row) |
|---|---|
| `hook.md` present, ≤ 60 words, not an "In this lesson" or "Imagine" opener; `hook.guess` a `pick` or `number` turn (whether the hook is a concrete situation with a question is the critic's check) | `hook` |
| The answer is present, ≤ 40 words and ≤ 2 sentences | `answer` |
| The answer names the topic (a term it introduces, a glossary term or a significant word of its title, ignoring case and simple inflection) and does not open with a story or scene (the situation belongs in the hook) | `answer-first` |
| No caveats in the answer ("usually", "unless", "except", "generally", "can avoid", "in some cases", …): they go in Go deeper | `answer-caveats` |
| 3–4 steps (micro), 3–5 (standard), 4–6 (big); every step a known kind with a unique `id` (`s-<slug>`) and a title ≤ 8 words; fields and caps per kind (above); a `try` step with a block has `md`; a caption ≤ 30 words; a comparison table ≤ 4 columns, ≤ 6 rows, cells ≤ 12 words; a `text` or `http` code block ≤ 12 lines that does not draw; no `example`, `how` or `check` field | `flow` |
| An `example` or `worked` step among the first three steps | `concrete` |
| `try` steps plus `worked` steps with a turn: 1–2 (micro, standard), 1–3 (big) | `doing` |
| No two text-only steps in a row (an `explain` or `example` without a block) | `rhythm` |
| Every turn, the guess included, passes `turnIssues` (`app/core/turn.js`): each `why_md` ≤ 30 words, `explain_md` ≤ 40, the guess with an `explain_md`; turn ids unique | `turn` |
| Recap: an ask (≤ 25 words), 2–3 points (≤ 20 words each), a pitfall (≤ 30 words) | `recap` |
| ≤ 3 Go deeper sections, each ≤ 200 words | `deeper` |
| Main text (what the learner reads before acting, above) ≤ 300 / 450 / 650 words; everything the learner can read, recap and Go deeper included, ≤ 400 / 800 / 1,200 (micro / standard / big); feedback counts towards neither. A topic that needs more is split | `words` |
| At most 1 callout in the flow | `callouts` |
| `parts` is the skeleton the Referee derives (`flowParts`: one part, one beat `b-lesson` with every KC, block ids `blk-<topic>-f-NN` in reading order), never hand-written | `skeleton` |
| No running-example name (the unit bench, e.g. "Stubwhistle") outside a case-study unit (`unit.case_study`). Items are held to the same rule | `running-example`, item G1 |
| Every diagram passes the diagram gate: valid spec that lays out at 680 and 358 px, ≤ 9 boxes and ≤ 10 arrows, labels ≤ 4 words in the lesson's own terms (none a later lesson introduces), alt text, chart units; a diagram's `step: n` tags refer to the numbered list in **its own step's** `md` | `diagram` (G6 in the Referee) |
| `visual_fit` present; its kind is one a step shows (or `none` when no step has a picture); at most 2 diagrams or comparison tables and 1 widget in the flow; at most 1 diagram in Go deeper | `visual-fit` |
| At least 2 anticipated doubts (write 2–4 for a new lesson; keep the existing ones when revising) | `doubts` |
| Every term in `introduces` has a glossary entry spelled the same | `glossary` |

Before the rows, the Referee refuses any lesson that is not a flow lesson (new or revised: `G1 format`) or that also writes `example`, `how`, `check`, `parts` or `recap.template`, a field of the wrong shape (`G0 shape`, by path), a ```` ```text ```` diagram in the hook, a step or Go deeper (G6), and schema errors (G0); references (G0 ref) are checked against the lesson and the whole course, with the topic's items, sealed pools and held-out tests, as for items, so a lesson never copies another topic's misconception; a revision that comes back unchanged fails G4. Widgets must have tasks that start false and can be reached (G6). After the deterministic gates, the novice simulation reads the hook, the guess and the answer first and must restate the topic in one sentence (`answer_clear`), then reads every step and answers the exit ticket; the critic reads the lesson in reading order with each turn's answer marked.

Style: plain sentences of about 12–18 words and paragraphs of at most 3; the first sentence of a step carries its point; bullets only for 3 or more parallel items, a numbered list for a sequence, prose for a reason; the answer bolds at most three terms and a step at most one new term; never "step 1" in prose when the lesson has a numbered list (name the thing: "the first read"); "you", never "In this lesson"; define each term in the sentence where it first appears; real names when there is an honest real example (`google.com`, a browser, a phone), otherwise a plain generic ("a web server"), never an invented company; an analogy only when it makes the idea easier. Topic minutes (`est_min`, lesson plus exit ticket) follow the architect's size table: micro 5–8, standard 6–12, big 12–16; lint L19 also accepts the lesson's reading time (`readingMinutes`) plus its exit ticket.

**Visuals.** A picture goes in only when it shows what prose can't: spatial structure, steps over time, changing quantities or program state; a widget only when moving it produces the insight. Each sits in the `block` of the step it explains. It is data the app draws, never drawn SVG and never a ```` ```text ```` diagram: a typed **diagram** `{ "type": "diagram", "id": "dg-…", "kind", "title", "caption_md"?, "alt", "spec" }` of kind `flow`, `architecture`, `sequence`, `chart`, `memory` or `image` (a local file with credit and licence), a comparison table (`compare`), or a generic widget with tasks. The schemas are `topic-schema.json#/$defs/block_diagram` and `diagram_<kind>`; the kinds, spec shapes and one example each are in `desk/.agents/skills/adhy-visual/SKILL.md`. An element tagged `step: n` lights up with step `n.` of its step's text. The style guide (`#/dev/kit?dev=1`, Diagrams) shows every kind in both themes.

**A lesson written outside the queue** (by hand, or by an agent in a chat) goes in through the same deterministic gates: `node tools/lesson-apply.mjs --atlas <dir containing topics/> --topic <id> --from <author-output.json> [--dry]`. It prints every failing row with its message and writes `topic.json` (drafted; the version bumped on a rewrite; provenance noting the manual rewrite) only when all pass. `--check` instead of `--from` runs every deterministic gate on the `topic.json` already on disk (no revision check, nothing written), to re-check a whole course after the gates change; `adhy validate` and pack export also run the lesson rows on every drafted flow lesson. The novice and critic rounds then run in the queue as for any drafted lesson.

**Course files.** A course file (`.adhy`) that holds any flow lesson declares `needs.app` 0.2.0; an app older than that refuses it with a clear message. A course with none still opens in 0.1.0.

### 0.1 Legacy: the answer-first contract (v2)

*Legacy. Lessons written before the flow format (installed courses hold many) keep this shape and keep passing these rows (`v2Checks` in `app/core/stock.js`); the app shows them as before. No new lesson is written this way: a lesson job or a revision that returns these fields is refused, and `framework/lesson-exemplar-v2.json` is kept only for the tests.*

A lesson answers its title the way a good teacher answers a direct question.

```jsonc
{
  "answer":  "DNS turns a name like google.com into the IP address computers use to connect.",   // ≤ 40 words, ≤ 2 sentences
  "example": "You type google.com. Your computer asks a DNS resolver, gets 142.250.80.46 back, and connects.",   // ≤ 80 words, one real example
  "how":     { "md": "1. … 2. … 3. …", "visual": { "type": "diagram", "kind": "sequence", "…": "…" } },  // ≤ 150 words + at most one visual
  "visual_fit": { "kind": "sequence", "why": "a lookup is a chain of questions between parties, in order" },  // or "none", with the reason
  "check":   { "id": "q-…", "kind": "mcq", "options": [ /* 3, each with why_md */ ] },              // one quick check
  "deeper":  [{ "title": "Record types", "md": "…" }]                                                // ≤ 3 collapsed sections, ≤ 250 words each
}
```

| Rule | Gate (G1 check id) |
|---|---|
| The answer is present, ≤ 40 words and ≤ 2 sentences | `answer` |
| The answer names the topic and does not open with a story or scene | `answer-first` |
| No caveats in the answer ("usually", "unless", "except", "generally", "can avoid", "in some cases", …): they go in Go deeper | `answer-caveats` |
| Example ≤ 80 words; how it works ≤ 150 words with one visual (or `visual_fit: none` and a reason); one quick check; ≤ 3 Go deeper sections of ≤ 250 words | `example`, `how`, `check`, `deeper` |
| `visual_fit` names the kind of the lesson's one visual, or `none` with a reason; at most one more diagram, in one Go deeper section | `visual-fit` |
| Every diagram passes the diagram gate: valid spec that lays out at 680 and 358 px, ≤ 9 boxes and ≤ 10 arrows, labels ≤ 4 words in the lesson's own terms (none a later lesson introduces), alt text, chart units, step tags that match the numbered steps | `diagram` (G6 in the Referee) |
| Whole lesson (everything the learner can read, Go deeper included) ≤ 400 / 800 / 1,200 words for micro / standard / big. A topic that needs more is split | `words` |
| No running-example name (the unit bench, e.g. "Stubwhistle") outside a case-study unit (`unit.case_study`). Items are held to the same rule | `running-example`, item G1 |
| `parts` is the skeleton the Referee derives from these fields (one part, one beat `b-lesson` with every KC), never hand-written | `skeleton` |

Style: plain sentences of about 12–18 words; define each term in the sentence where it first appears; real names when there is an honest real example (`google.com`, a browser, a phone), otherwise a plain generic ("a web server"), never an invented company; an analogy only when it makes the idea easier; the guess-first question is optional and never a gate. Topic minutes (`est_min`, lesson plus exit ticket) follow the architect's v2 size table: micro 5–8, standard 6–12, big 12–16.

**Visuals.** A visual goes in only when it shows what prose can't: spatial structure, steps over time, changing quantities or program state. It is data the app draws, never drawn SVG and never a ```` ```text ```` diagram (the Referee refuses those): a typed **diagram** `{ "type": "diagram", "id": "dg-…", "kind", "title", "caption_md"?, "alt", "spec" }` of kind `flow`, `architecture`, `sequence`, `chart`, `memory` or `image` (a local file with credit and licence), a comparison table (`compare`), or a generic widget with tasks. The schemas are `topic-schema.json#/$defs/block_diagram` and `diagram_<kind>`; the gate is `diagramIssues` in `app/core/diagram.js`; the kinds, spec shapes and one example each are in `desk/.agents/skills/adhy-visual/SKILL.md`. A diagram's block is appended after every other block of the lesson, so adding one never renumbers what tutor explanations are anchored to; an element tagged `step: n` lights up with step `n.` of the text beside it. The style guide (`#/dev/kit?dev=1`, Diagrams) shows every kind in both themes.

The novice simulation reads only the answer first and must restate the topic in one sentence (`answer_clear`); then it reads the whole lesson as before.

---

## 1. The file at a glance

```jsonc
{
  "schema_version": "strata.topic/1",
  "id": "embeddings", "title": "…", "subtitle": "…", "status": "draft",   // draft → reviewed after verification
  "roadmap": { "roadmap": "ai-engineer", "node": "embeddings" },
  "summary_md": "…", "outcomes": ["…"], "prerequisites": [{ "topic": "vectors-basics", "title": "…", "why": "…" }],
  "kcs":            [{ "id": "kc-dot-cosine", "statement": "…one testable sentence…", "layer": "basics" }],
  "misconceptions": [{ "id": "mc-cosine-uses-length", "wrong_belief": "…", "why_wrong_md": "…", "kcs": ["kc-dot-cosine"] }],
  "glossary":       [{ "term": "cosine similarity", "aliases": ["cosine"], "definition_md": "…" }],
  "layers": {
    "basics":       { "title": "Basics: …", "goal_md": "…", "est_minutes": 40, "beats": [ /* beat */ ], "checkpoint": { "pass": 3, "questions": [ /* question */ ] } },
    "intermediate": { … }, "advanced": { … }
  },
  "hands_on":   { "runtime": "pyodide-0.27", "intro_md": "…", "prelude": "python shared by all exercises", "exercises": [ /* exercise */ ] },
  "interview":  { "intro_md": "…", "questions": [ /* interviewQuestion */ ] },
  "real_world": { "intro_md": "…", "use_cases": […], "case_studies": […], "failure_modes": […], "tradeoffs": […] },
  "dpp_bank":   [ /* question with "layer" */ ],
  "proof_pool": [ /* question with "set": 1 | 2 */ ],
  "anticipated_doubts": [ /* doubt + bridge */ ],
  "sources": [{ "id": "…", "title": "…", "url": "…", "kind": "paper" }],
  "provenance": { "authored_by": "…", "date": "…", "verified_claims": [{ "claim": "…", "source": "<source id>" }] }
}
```

A **beat** is one idea: `{ "id": "b-…", "title": "…", "kcs": [...], "blocks": [...] }`. Blocks are `prose`, `predict`, `check`, `visual`, `worked_example`, `math`, `code`, `callout`, `compare` and `rewind`. The tutor adds `bridge` blocks at runtime, and the swarm never writes them.

A **stub** topic (`"status": "stub"`) needs only `id`, `title`, `summary_md`, `kcs` and `dpp_bank`. Stubs exist so the DPP can review earlier topics before those topics are fully written.

**Ids.** `kc-`, `mc-`, `b-`, `q-`, `v-`, `ex-`, `iq-`, `d-` prefixes, kebab-case, unique per file. Question ids are global evidence keys: **never reuse or rename an id** after a topic ships, because learners' progress is keyed on it.

**Markdown fields** (`*_md`, `md`) accept a string or an array of paragraphs. Inline math is `$…$`, display math is `$$…$$`, and a glossary link is `[[term]]`. Write a literal dollar sign as `\$`.

---

## 2. What “ground-up” means (legacy Strata lessons)

*Superseded for Adhyayan lessons by §0. The ladder below is how the migrated Strata topics were written; its rungs survive in the flow lesson as tools (the guess is the predict rung, a `worked` step the worked example), never as a mandatory per-beat structure.*

The learner is smart and knows **nothing** about this topic. Every beat climbs the same ladder, and you may skip a rung only when the previous beat already stands on it.

1. **Need.** What problem does this idea solve? Show the failure without it. (Keyword search misses *low-cost airfare*.)
2. **Predict.** Before explaining, make the learner commit to a guess (a `predict` block). A wrong guess is the best set-up for the explanation that follows. Predictions pay no XP and never count as mistakes.
3. **Intuition.** Plain words, one analogy, no jargon. Any new term gets a `[[glossary]]` link, and a prerequisite the learner might lack gets a collapsed `rewind` block.
4. **Concrete by hand.** A `worked_example` with numbers small enough to compute on paper (2–3 dimensions, round values). Each step says *why* in `why_md`.
5. **See it.** A `visual` the learner manipulates, with tasks that force the insight (section 4).
6. **Formalise.** The definition or formula (`math` with `parts`, read symbol by symbol), then `code`.
7. **Break it.** The misconception (`callout` with `kind: misconception`), edge cases, the limit.
8. **Check.** At least one `check` per beat, at the level the beat taught.

Hard rules:

- **Never use an undefined term.** If a sentence needs a word the learner hasn't met, define it right there, link the glossary, or add a rewind.
- **One new idea per beat.** If a beat needs two KCs, it's probably two beats.
- **No “simply”, “obviously” or “it's easy to see”.** If it were obvious, you wouldn't be writing it.
- **Every number in the basics layer must be computable by hand.** Advanced numbers may be large, but show the arithmetic (`10⁷ × 768 × 4 B = 30.7 GB`).
- **Name the cartoon.** A 2-D picture of a 384-D space must say it's a teaching cartoon.
- **Each layer builds on the one below** and refers back to it by name (“the identity from the Intermediate layer”).

## 3. Minimum depth per section (legacy lesson rows)

The lesson rows (Basics, Intermediate, Advanced; Per layer; Per beat) are legacy Strata minimums; Adhyayan lessons follow §0 instead.

| Section | Minimum | Notes |
|---|---|---|
| Basics, Intermediate, Advanced | ≥ 4 beats each (≥ 12 total) | Basics = intuition and by-hand math; Intermediate = how it really works and how to use it well; Advanced = scale, internals, production edge cases |
| Per layer | ≥ 1 `predict`, ≥ 1 `worked_example`, ≥ 1 `visual`, checkpoint of 4–5 questions | Checkpoint `pass` ≈ 75–80%. Checkpoint questions must not repeat beat checks verbatim |
| Per beat | ≥ 1 `check` **or** a visual with tasks | Every KC must be checked somewhere in its layer |
| Hands-on | ≥ 5 exercises covering ≥ 4 stages of `worked → faded → scratch → debug → build` | Each needs ≥ 2 visible tests and ≥ 1 hidden test, a `fail_md` on every test, ≥ 2 hints (except `worked`), and a solution walkthrough. Starters must fail and solutions must pass (`check_topic.py`) |
| Interview | ≥ 6 questions across all four tiers (`screening`, `core`, `deep`, `design`) | Section 6 |
| Real world | ≥ 3 use cases, ≥ 3 case studies, ≥ 5 failure modes, ≥ 1 trade-off table | Section 7 |
| DPP bank | ≥ 24 items | Difficulty mix ≈ 30% ★, 35% ★★, 25% ★★★, 10% ★★★★. Every KC has ≥ 2 items. ≥ 3 numeric items and ≥ 2 predict-the-output items (questions with `code`). Every item has a fully worked `solution_md` |
| Proof pool | set 1 ≥ 6 items covering all three layers; set 2 ≥ 5 **transfer** items | Never shown in lessons or the DPP. Set 2 changes the context (music recs instead of docs search) so it tests understanding, not recall of wording |
| Anticipated doubts | ≥ 10, with ≥ 1 per Basics beat | Section 8 |

The app's **Notebook → Swarm contract** tab computes these counts live for every loaded topic.

## 4. Writing questions

- **Kinds:** `mcq` (exactly one correct), `multi` (≥ 1 correct), `numeric` (`value`, `tolerance`, optional `unit`), `order` (`sequence` lists every option id), `short` (rubric + `pass`). A predict-the-output item is an `mcq` or `numeric` with a `code` snippet.
- **Difficulty:** 1 recall · 2 apply · 3 analyse or multi-step · 4 transfer or challenge.
- **Every option has `why_md`**, explaining the right answer and every wrong one. A learner who picks a distractor must leave knowing *why* it was tempting and why it's wrong.
- **Distractors are misconceptions, not noise.** Tag them with `misconception: "mc-…"`. That tag drives the mistake log: three misses on the same tag form one entry, not three.
- **Numeric items list `common_wrong`.** Predict the 1–3 wrong numbers people actually produce (the dot product instead of the cosine, precision instead of recall) and explain each one. This is the single highest-value feedback you can write.
- `hint_md` points toward the method without giving the answer away. `solution_md` is the full working, the way a coaching DPP answer key shows it.
- Set `est_seconds` honestly. The DPP sheet adds them up into a target time.

## 5. Writing a visual spec

A visual earns its place only if manipulating it produces an insight that reading would not. Write:

```jsonc
{
  "type": "visual", "id": "v-cosine-dial", "widget": "cosine-dial",
  "title": "The cosine dial",
  "goal_md": "Drag the tips. Watch which numbers change with direction and which with length.",   // the insight, phrased as an invitation
  "alt": "Two draggable arrows from the origin; a live panel shows lengths, dot product, angle, cosine and distance.",
  "params": { "a": [2, 1], "b": [1, 2] },
  "tasks": [
    { "id": "t1", "prompt": "Make them perpendicular (cos ≈ 0).",
      "when": { "all": [{ "var": "cos", "op": "between", "value": [-0.03, 0.03] }] },
      "aha_md": "Perpendicular = no shared direction. Length was irrelevant." }
  ],
  "caption_md": "Optional honesty note: e.g. ‘a 2-D cartoon of a 384-D space’."
}
```

- **Tasks are predicates over the widget's exposed variables** (registry below). Operators: `<`, `<=`, `>`, `>=`, `==`, `!=` and `between`, combined with `all` or `any`.
- **Tasks are sequential, and count only after the learner interacts.** Task *n* is evaluated after task *n−1* is done. A task must **not** be satisfied by the initial `params`.
- **Order tasks to stage the aha:** first “break it” (find the failure), then “fix it” (reach the goal cheaply). Each `aha_md` names the insight in one or two sentences.
- **2–3 tasks per visual.** Every task should take under a minute.
- **Unknown widget?** Use the id you want, and add a `storyboard` of frames (what's on screen, what the learner does, what changes). The app renders the storyboard and the widget request is queued for a widget-building agent. Never fake interactivity with a static image.

**Widget registry** (live in the app under Notebook → Swarm contract):

| widget | exposed vars | params |
|---|---|---|
| `cosine-dial` | `cos, dot, len_a, len_b, len_ratio, angle_deg, euclid, normalized, dot_minus_cos` | `a, b, showNormalize` |
| `embedding-map` | `metric, top1, agree, query_x, query_y` | `points, query` |
| `onehot-dense` | `stage, picked_pair, picked_sim` | n/a |
| `contrastive` | `steps, cos_pos, max_cos_neg, loss, lr` | n/a |
| `chunker` | `size, overlap, n_chunks, answer_intact` | `text, answer, question, size, overlap` |
| `ivf` | `nprobe, ncells, recall, scanned_pct, missed_true_nn` | `points, cells, nprobe` |
| `hnsw` | `ef, done, found_true_nn, distance_computations, step` | `points, M, ef` |
| `rrf` | `k, top1` | `k` |
| `memory-calc` | `n, dims, dtype, gb, hnsw` | `n, dims, dtype` |
| `search-pipeline` | `step` | n/a |

## 6. Writing interview questions

```jsonc
{ "id": "iq-hnsw", "tier": "deep", "difficulty": 3, "prompt": "How does HNSW work, and what do M, efConstruction and efSearch trade off?",
  "probing_md": "What the interviewer is really checking.",
  "model_answer_md": "A strong answer, written as spoken English, 120–250 words.",
  "rubric": [{ "id": "r4", "point": "efSearch = query-time beam; recall vs latency", "weight": 3, "signals": ["efsearch", "ef_search", "beam", "query time"] }],
  "wrong_answers": [{ "answer": "“It hashes vectors into buckets.”", "why_md": "That's LSH, a different family." }],
  "follow_ups": [{ "id": "f1", "q": "Recall is low but latency has headroom. What first?", "trigger": "missed:r4", "answer_md": "…", "signals": ["efsearch", "rebuild"] }] }
```

- **Tiers.** `screening` = define it simply and correctly · `core` = trade-offs and how you'd do it · `deep` = internals, knobs, failure modes · `design` = an end-to-end system under constraints (numbers, tenancy, evaluation, operations).
- **Rubric.** 3–6 points with weights 1–3. Weight 3 is the point whose absence fails the answer. `signals` are lower-case phrases matched at word starts (`normaliz` matches *normalize* and *normalization*). Prefix `re:` for a regex. Signals are only the offline fallback: in the real product the learner's own AI grades against `point` and quotes the sentences it credits. So write `point` for a human grader first.
- **Follow-ups are where interviews are won.** Rules:
  - At least 2 per question, and at least one triggered by `missed:<rubric id>`. The interviewer goes straight at the gap, so the follow-up for a missed point must **force** that point (“why not just raise M?” forces the build-time vs query-time distinction).
  - Go one level down the same axis: *what → why → how at scale → what breaks → how you'd detect it*. Don't wander to a new topic.
  - Include at least one quantitative follow-up per `deep` or `design` question (“ballpark the cost”, “how much RAM?”).
  - `answer_md` is 2–4 sentences, the answer a strong candidate would actually say.
- **Wrong answers** are the plausible-sounding ones a confident candidate gives. Each `why_md` says why an interviewer marks it down.

## 7. Writing real-world material

- **Use cases** map to the roadmap node's subtopics (for embeddings: search, RAG retrieval, recommendations, dedup and clustering, classification, anomaly detection). Each has a one-line concrete example.
- **Case studies** are judgment training, not reading. Each one has:
  - `context_md`: the situation and the symptom, with concrete scale;
  - `pipeline`: 3–6 steps (mark the open decision with a detail like “Your call: see the decision below”);
  - `numbers`: the back-of-envelope figures, with arithmetic in `note`;
  - `decision`: 3–4 options with **exactly one `best`** and at least one `trap`. Every `outcome_md` says what happens in production if you choose it;
  - `failure_modes` (ids from the catalogue), `lessons_md` (one transferable rule) and `sources`.
- **Never invent facts about named companies.** Composite scenarios set `"archetype": true` and are labelled as such in the UI. Claims about real tools, papers or companies must cite a `sources` entry.
- **Failure modes** use the shape symptom (what you'd see on a dashboard or in a ticket) → cause → detect (a measurement) → fix.

## 8. Anticipated doubts (the tutor's grounding)

For every beat, ask what a confused learner would type, in their words. Each doubt:

- `match`: 2–6 lower-case phrases that signal it;
- `answer_md`: a direct answer in ≤ 120 words;
- `deeper_md`: the same idea **one level more basic**, built on a different analogy or a tiny worked example. It's used when the learner says “still confused”;
- `bridge`: a self-contained block (`kind`: `rewind`, `analogy`, `worked-example`, `contrast` or `zoom-in`) that can be inserted into the lesson at the confusion point, plus a `verify` question that proves the bridge held. The verify question must test the **doubt**, not the whole beat.

Doubts serve three jobs: they ground the live AI tutor (it sees them as context), they're the offline fallback when no AI is available, and they're the seed for the bridges the tutor writes at runtime (DESIGN.md § Big idea).

## 9. Accuracy

- Every number, date, default value and attribution goes in `provenance.verified_claims` with a source id. The verifier agent re-fetches the source and fails the merge on any mismatch.
- Prefer primary sources: papers, official docs, the project's README. Prices and model specs drift, so say “check current docs” in the prose, and date the provenance.
- Keep hedges where the field is uncertain (“often”, “typically”) rather than inventing precision.

## 10. Swarm roles (in pipeline order)

1. **Planner**: KCs (one testable sentence each), misconceptions, glossary and prerequisites, from the roadmap node and its subtopics.
2. **Layer writers ×3**: basics → intermediate → advanced, strictly in that order. Each reads the layer below.
3. **Visual designer**: visual blocks against the registry, plus storyboards for new widgets.
4. **Exercise smith**: the fading ladder, verified with `tools/check_topic.py`.
5. **Interviewer**: graded questions, rubrics, follow-ups and wrong answers.
6. **Field engineer**: use cases, case studies, failure modes and trade-offs.
7. **Drill master**: DPP bank and both proof sets.
8. **Doubt anticipator**: anticipated doubts with bridges.
9. **Verifier**: claims against sources, then `provenance`.
10. **Validator**: schema, lint and depth minimums. It merges only a passing file and flips `status` to `reviewed` only after the verifier signs off.

## 11. Merge checklist

- [ ] `check_topic.py` passes (solutions pass, starters fail, no dangling KC/misconception/glossary/source refs)
- [ ] Ajv validation passes and every depth minimum is met (Notebook → Swarm contract)
- [ ] The lesson passes §0 (answer first, caps, no running example outside a case study). No undefined term appears before its definition
- [ ] Every distractor has `why_md`, and most are tagged with a misconception
- [ ] Every visual task fails in the initial state and passes after a deliberate manipulation
- [ ] Every interview question has a `missed:` follow-up
- [ ] Every case study has exactly one `best` option and at least one `trap`
- [ ] Every factual number has a verified source; composite scenarios are flagged `archetype`

---

## 12. Course activities: what agents may change at runtime, and what is code

A course path is lessons, unit tests and **activities**: a question bank, timed mocks, case studies, projects, a build task, anything else that sits between or after lessons. An activity is one file, `courses/<c>/sections/<id>.json` (listed in `courses/index.json` under `sections`), of a **kind** registered in `app/kinds/`. Its `after` anchor says where it sits: `"end"`, `"topic:<lesson id>"`, `"unit:<unit id>"` or `"stage:<part id>"` (a bare id is a part, the original form). An anchor that falls off the path (a skipped lesson, an empty unit) moves to the nearest place still on it, never out of sight.

**The boundary.**
- **At runtime, agents create, move, remove and revise *instances* of registered kinds.** The "Change this course" plan (`adhy-change`: `add_activity`, `remove_activity`, `move_activity`, `revise_lesson`) and the sections writer (`adhy-sections`: `extract`, `projects`, `cases`, `build`) only ever return data. Deterministic code (`app/core/change.js`, `tools/change.mjs`, `tools/sections.mjs`, `tools/referee.mjs`) validates it, previews it in plain words, and writes files only after the learner presses Apply. A lesson revision goes through the author's revise mode and the same gates as any other lesson job.
- **A new kind is always a code change through the registry**, reviewed like any other code. No model output can add a kind, a schema, a renderer or a done rule.
- An activity never counts as proof of learning. Each kind has an `evidence` hook that returns nothing; changing that is a deliberate engine change (evidence, grading and review scheduling, then the sim gate).

**How to add a kind** (it should touch only these; if it needs more, extend the registry first):
1. `app/kinds/<kind>.js`, default-exporting every part `kindIssues()` checks: `id`, `noun` and `label` (plain words), `schema` (`properties`, `then` (what is required when `kind` is this), `defs`), `template` (`id`, `title`, `blurb`), `archetypes` (default instances by course archetype, or `{}`), `make` (the fields of a new instance, including `status`), `writer` (`{ mode, schema, apply }` for the `adhy-sections` writer, or `null`), `preview` (the tail of the plain-words preview line), `ready`, `done` and `minutes` (from the activity and the learner's events: `activity.paper`, `activity.answer`, `activity.mark`), `evidence` (`() => []`) and `view(ui)` (the renderer, built from the `html` and helpers the views pass in; no imports from `app/lib.js` or the store).
2. Add it to `KIND_LIST` in `app/kinds/index.js`. The section schema's kind enum and per-kind blocks, the plan schema's `kind` enum, archetype defaults, the writer modes and the path renderer all follow from it.
3. One paragraph in `desk/.agents/skills/adhy-sections/SKILL.md`: a row in the kinds table and, if it has a writer, a `## Mode \`<mode>\`` section with its output shape and guideline.
4. Tests: `tests/core/kinds.test.js` checks every registered kind is complete and its writer mode is documented; add a test that makes an instance, validates it, renders its preview line and walks its done rule.

### 12.1 The `try-it` kind: short hands-on tasks, and how lessons are chosen for them

A **try-it** (`app/kinds/try-it.js`) is one short task right after a lesson (`after: "topic:<id>"`) that practises that lesson and up to 2 lessons before it in the unit (`brief.topics`, 2+ ideas in `brief.kcs` where it can), in 10–25 minutes. Every try-it can be skipped ("Skip for now": an `activity.skip` event; it leaves Next, shows as skipped on the path and opens any time; skipping is not failing). Three formats (`tryit.format`):

| format | holds | done when | counts as proof? |
|---|---|---|---|
| `code` | a `topic-schema.json` `exercise` (starter, reference solution, tests with hidden ones, hints), run in the Lab's Workspace | its tests all pass on Submit (`exercise_submit`) | through the existing rules only: each Submit also emits the Lab's `graded` event (`ctx: "lab"`, one per lesson covered), so code practice is recorded exactly as for a Lab code item |
| `written` | a question, a model answer, a rubric of 3–5 points | submitted (`activity.submit`) and checked (`activity.check`) | never |
| `design` | a scenario, constraints, 1–3 numbers to estimate, an outline model answer, a rubric of 3–6 points | submitted and checked | never |

**Checking a written or design answer.** With the tutor connected, the bridge's `POST /judge` asks the learner's chosen provider, model and effort for one verdict per rubric point (`pass`, `revise` or `uncertain`), each with a quote from the answer, plus one line of feedback. Code (`checkVerdicts` in `app/core/tryit.js`) keeps a verdict only if its quote occurs verbatim in the answer (whitespace and curly quotes aside); otherwise, or for a `pass` without a quote, it becomes `uncertain`. The screen labels it "AI feedback · <provider> <model>". Like a doubt, `/judge` is refused while a test or check is open. Offline, out of quota or on any error, the learner checks themselves: the model answer and the rubric as a checklist (`by: "self"`). "Revise and check again" starts a new round; every round stays in the events. No score, no negative marking, no MOCK label.

**Switching them off.** You → Settings → "Hands-on tasks" per course (`settings.handson[course] = false`): try-its leave Next and fold on the path. "No hands-on" in "Change this course" removes them with `remove_activity`; a removed try-it is never planned again. "Add a design question after X" is `add_activity` with `kind: "try-it"`, `format: "design"`, `anchor: "topic:X"`.

**In Next**, a try-it comes up once its lesson's practice is done (the lesson is done, a practice set on it was submitted, or the lesson has no practice questions), before the next lesson, never inside a test.

**Choosing lessons** (`app/core/tryit-plan.js`, pure and deterministic). Input: the course model and a fit tag per lesson, `practice_fit: none | code | written | design` with a one-line reason. Fit tags come from the architect's stage pass for new courses (`practice_fit`, `practice_fit_why`), from `adhy tryit plan --fits <file>` for existing ones (judged), else a guess from the lesson's mode, marked `guess`.
- **Course profile** (`none | code | design | mixed`, with its reason, saved in `courses/<c>/practice.json`): an exam syllabus is `none` unless the learner asks (`--profile`); otherwise it follows the fits. A `none` course also stops being offered its unit Lab (the planner's `hands-on` step); the Lab page itself stays.
- **Budget:** about one task per 3 lessons on the path: per unit `round(lessons / 3)`, at least 1 when any lesson fits, at most 3; never on two lessons in a row; each task sits at the end of its share of the unit and covers back to the previous task (at most 3 lessons), so the unit's ideas are all touched when the spacing allows; formats rotate within a unit where fits allow (code goes last in a unit that already has a Lab); all tasks take at most 15% of the course's lesson and practice minutes (dropping extra tasks from the fullest unit first, then shortening, then dropping from the end). Written or learner-added tasks stay as they are and count.
- **Output:** the planned try-its, `status: "writing"`, `origin: "default"`. When a lesson is generated ("Generate"), its planned try-it is written in the same run (`bridge/lessons.mjs`) by the `adhy-sections` mode `tryit`.

**Gates before a try-it is saved** (`tools/tryit.mjs`, inside the writer's retry loop and in `adhy tryit check`): its schema; 10–25 minutes; its ideas belong to its lessons; for code, the reference solution passes every test in `python3` and the starter parses and fails at least one; for written and design, 3–5 or 3–6 rubric points, no two the same, and the model answer addresses every point (each point's key words appear in it).

```bash
node tools/adhy.mjs tryit fits  --course <id> > fits.json     # every lesson on the path with its tag, title, mode and ideas; edit fit/why
node tools/adhy.mjs tryit plan  --course <id> --fits fits.json --dry-run   # print the plan and its rule checks
node tools/adhy.mjs tryit plan  --course <id> --fits fits.json            # write practice.json and the planned try-its
node tools/adhy.mjs section write --course <id> --section <id>-tryit-<lesson>   # write one (or Generate in the app)
node tools/adhy.mjs tryit check --course <id>                  # re-run every gate on the written ones
```
