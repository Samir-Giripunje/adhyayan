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

A topic that names a `format` is a screen lesson instead: see §0b, which also covers the blocks any lesson may use (code cells, stepped pictures and their pauses, memory functions and call frames, tracebacks, faults, the queue, near-cells, hash-ring, quorum-boxes, shard-boxes and lanes widgets).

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
  "recap":  { "ask": "…?", "points": ["…", "…"], "pitfall": "…", "formula": "…" },                   // ask ≤ 40, 2–6 points ≤ 35, pitfall ≤ 50 words
  "deeper": [{ "title": "Why a cache that just started is slow", "md": "…" }],                         // ≤ 3 collapsed sections, ≤ 400 words each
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
| `recap` | One question to answer in your head, then 2–3 points to remember (up to 6 when the lesson needs them), the pitfall, and the formula if there is one. |
| `deeper` | Edge cases, caveats, numbers, history, the interview angle, collapsed. |

Every step has an `id` (`s-<slug>` of its title, at most 40 characters, unique in the lesson): its blocks' ids derive from it (`blk-<topic>-<slug>-01` text, `-02` block, `-03` turn), so a learner's saved tutor explanations stay on the right content when the lesson changes; a revision keeps the id of every step it keeps. Every step has a `title` of at most 8 words (not counted in the step's 90 words). An explain, example or worked step's title states the point ("The average follows the hit ratio"), not the topic ("Average latency"); a `try` step's title names the task ("Sort the three cases") and never gives the answer away. Show the case before or with the rule: the example step comes before the explain step unless the rule is needed to read the example. A micro lesson is one idea: three steps, one turn.

**Blocks in a step.** A comparison table (`compare`) is a small grid of short facts: at most 4 columns and 8 rows, no cell over 20 words. Literal text (a raw HTTP request, a DNS record, a log line) goes in a `code` block of lang `text` or `http` (JavaScript: `js`), at most 12 lines, that does not draw (no box-drawing characters, `+---` rules, `|` column rules or arrows such as `-->`); a ```` ```text ```` fence inside `md` that draws (box-drawing characters, arrows, `|`, `+--`) is refused, while one that only shows what a program printed is fine. A `text` block right after a `python` or `bash` block is shown as its **output**: labelled so, with no Copy button, joined to the program, and a caption that only says "What it prints." is left out. Lines to type (`python …`, `cd …`, `$ …`), a file's contents and a folder listing are not taken for output (a listing starts with `name/`; a file's caption names it). Code never goes inside a turn's `prompt_md`: it goes in the step's `code` block, or the turn is an `output` turn. Widgets: one of the generic widgets for a new lesson (`GENERIC_KINDS` in `app/core/vstate.js`); a revision keeps a purpose-built widget of its course (params and tasks), fixing task wording that refers to things that no longer exist.

**Turns** (`{ "type": "turn", "id": "tn-…", "form", "prompt_md" (≤ 80 words), "spec", "explain_md"? (≤ 80 words) }`): something the learner does. Never scored; the page says whether they are right and shows the answer on request.

| form | spec | rules |
|---|---|---|
| `pick` | `options: [{ id, md, correct?, why_md?, misconception? }]`, `multi?`, `layout?: list \| chips` | list: 2–4 options, each with a `why_md` (≤ 70 words) that says what that choice would imply; one correct (or ≥ 1 with `multi`). chips: 4–10 options of ≤ 3 words, `explain_md` required. `misconception`: the `mc-…` id (of the lesson or the course) a wrong choice reveals |
| `number` | `min, max, step, unit?, start?, answer, tolerance?` | a slider on the grid `min + k × step` (`max` and `start` on it, ≤ 1,000 positions); the answer reachable, the start not on it; `explain_md` with the arithmetic |
| `order` | `items` (3–6, in the right order, no two reading the same) | shuffled by the app; `explain_md` required; asks for an order the learner reasons out, not the list just above it |
| `sort` | `buckets` (2–3), `items: [{ id, md, bucket, why_md? }]` (4–8) | every bucket gets an item; `why_md` ≤ 70 words |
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
| 3–4 steps (micro), 3–5 (standard), 4–6 (big); every step a known kind with a unique `id` (`s-<slug>`) and a title ≤ 8 words; fields and caps per kind (above); a `try` step with a block has `md`; a caption ≤ 50 words; a comparison table ≤ 4 columns, ≤ 8 rows, cells ≤ 12 words; a `text` or `http` code block ≤ 12 lines that does not draw; no `example`, `how` or `check` field | `flow` |
| An `example` or `worked` step among the first three steps | `concrete` |
| `try` steps plus `worked` steps with a turn: 1–2 (micro, standard), 1–3 (big) | `doing` |
| No two text-only steps in a row (an `explain` or `example` without a block) | `rhythm` |
| Every turn, the guess included, passes `turnIssues` (`app/core/turn.js`): each `why_md` ≤ 70 words, `explain_md` ≤ 80, the guess with an `explain_md`; turn ids unique | `turn` |
| Recap: an ask (≤ 40 words), 2–6 points (≤ 35 words each), a pitfall (≤ 50 words) | `recap` |
| ≤ 3 Go deeper sections, each ≤ 400 words | `deeper` |
| Main text (what the learner reads before acting, above) ≤ 300 / 450 / 650 words; everything the learner can read, recap and Go deeper included, ≤ 400 / 800 / 1,200 (micro / standard / big); feedback counts towards neither. A topic that needs more is split | `words` |
| At most 1 callout in the flow | `callouts` |
| `parts` is the skeleton the Referee derives (`flowParts`: one part, one beat `b-lesson` with every KC, block ids `blk-<topic>-f-NN` in reading order), never hand-written | `skeleton` |
| No running-example name (the unit bench, e.g. "Stubwhistle") outside a case-study unit (`unit.case_study`). Items are held to the same rule | `running-example`, item G1 |
| Every diagram passes the diagram gate: valid spec that lays out at 660 and 460 px (a 1280 px laptop's panel, and beside a question) with letters of 12 px or more, ≤ 9 boxes and ≤ 10 arrows, labels ≤ 4 words in the lesson's own terms (none a later lesson introduces), alt text, chart units; a diagram's `step: n` tags refer to the numbered list in **its own step's** `md` | `diagram` (G6 in the Referee) |
| `visual_fit` present; its kind is one a step shows (or `none` when no step has a picture); at most 2 diagrams or comparison tables and 1 widget in the flow; at most 1 diagram in Go deeper | `visual-fit` |
| At least 2 anticipated doubts (write 2–4 for a new lesson; keep the existing ones when revising) | `doubts` |
| Every term in `introduces` has a glossary entry spelled the same | `glossary` |

Before the rows, the Referee refuses any lesson that is not a flow lesson (new or revised: `G1 format`) or that also writes `example`, `how`, `check`, `parts` or `recap.template`, a field of the wrong shape (`G0 shape`, by path), a ```` ```text ```` diagram in the hook, a step or Go deeper (G6), and schema errors (G0); references (G0 ref) are checked against the lesson and the whole course, with the topic's items, sealed pools and held-out tests, as for items, so a lesson never copies another topic's misconception; a revision that comes back unchanged fails G4. Widgets must have tasks that start false and can be reached (G6). After the deterministic gates, the novice simulation reads the hook, the guess and the answer first and must restate the topic in one sentence (`answer_clear`), then reads every step and answers the exit ticket; the critic reads the lesson in reading order with each turn's answer marked.

Style: plain sentences of about 12–18 words and paragraphs of at most 3; the first sentence of a step carries its point; bullets only for 3 or more parallel items, a numbered list for a sequence, prose for a reason; the answer bolds at most three terms and a step at most one new term; never "step 1" in prose when the lesson has a numbered list (name the thing: "the first read"); "you", never "In this lesson"; define each term in the sentence where it first appears; real names when there is an honest real example (`google.com`, a browser, a phone), otherwise a plain generic ("a web server"), never an invented company; an analogy only when it makes the idea easier. Topic minutes (`est_min`, lesson plus exit ticket) follow the architect's size table: micro 5–8, standard 6–12, big 12–16; lint L19 also accepts the lesson's reading time (`readingMinutes`) plus its exit ticket.

**Visuals.** A picture goes in only when it shows what prose can't: spatial structure, steps over time, changing quantities or program state; a widget only when moving it produces the insight. Each sits in the `block` of the step it explains. It is data the app draws, never drawn SVG and never a ```` ```text ```` diagram: a typed **diagram** `{ "type": "diagram", "id": "dg-…", "kind", "title", "caption_md"?, "alt", "spec" }` of kind `flow`, `architecture`, `sequence`, `chart`, `memory` or `image` (a local file with credit and licence), a comparison table (`compare`), or a generic widget with tasks. The schemas are `topic-schema.json#/$defs/block_diagram` and `diagram_<kind>`; the kinds, spec shapes and one example each are in `desk/.agents/skills/adhy-visual/SKILL.md`. An element tagged `step: n` lights up with step `n.` of its step's text.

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
| Every diagram passes the diagram gate: valid spec that lays out at 660 and 460 px (a 1280 px laptop's panel, and beside a question) with letters of 12 px or more, ≤ 9 boxes and ≤ 10 arrows, labels ≤ 4 words in the lesson's own terms (none a later lesson introduces), alt text, chart units, step tags that match the numbered steps | `diagram` (G6 in the Referee) |
| Whole lesson (everything the learner can read, Go deeper included) ≤ 400 / 800 / 1,200 words for micro / standard / big. A topic that needs more is split | `words` |
| No running-example name (the unit bench, e.g. "Stubwhistle") outside a case-study unit (`unit.case_study`). Items are held to the same rule | `running-example`, item G1 |
| `parts` is the skeleton the Referee derives from these fields (one part, one beat `b-lesson` with every KC), never hand-written | `skeleton` |

Style: plain sentences of about 12–18 words; define each term in the sentence where it first appears; real names when there is an honest real example (`google.com`, a browser, a phone), otherwise a plain generic ("a web server"), never an invented company; an analogy only when it makes the idea easier; the guess-first question is optional and never a gate. Topic minutes (`est_min`, lesson plus exit ticket) follow the architect's v2 size table: micro 5–8, standard 6–12, big 12–16.

**Paper** (`paper`): words that somebody wrote or said, as one sheet: a card, a letter, a talk, a page to sign. A screen block, so it stands on the right. `{ "type": "paper", "form": "card" | "letter" | "talk" | "page", "title" (not on a letter), "from"? (a letter needs it), "to"?, "at"?, "fields"? (card: the names of each line's values), "before"?: { "name", "now", "by"? } (two versions, with buttons), "sign"? (page or letter: words under the line the learner signs), "signed"?, "sign_opens"?: "answered", "opens"?: "answered", "lines": [{ "id"?, "label"?, "md" or "values", "head"?, "who"?, "at"?, "new"?, "was"?, "gone"?, "opens"? }] }`. A card line with only a `label` is a blank still to be filled; `head` is a subheading and stands alone; `was` (the old words) and `gone` need `before`. A card that grows repeats its lines on each screen and marks the new ones. A later screen keeps the sheet with `beside` and says which lines its words speak of with `lit: [ids]`: they are lit, the others stand quiet, and the first is brought into sight. A speaker's name that opens a paragraph of the words (`**INTERVIEWER.** …`) is drawn small and spaced, for the names in `app/core/speakers.js` only.

**What the app places for you.** The lesson desk lays every screen out itself: a `layout` on a screen changes nothing (`validate` notes it), and on a block it is refused. On a screen with a picture and a question, a `compare` table stands in a tab of its own beside *Picture*, under its `title` (so give it one, and don't write "under the table" about it). Where the words are too long to leave the question in sight, the question stands under the drawing. A ```` ```mermaid ```` flow chart inside a text is drawn (arrows `-->`, `-.->`, `==>`, `<-->`); any other kind is shown as sentences, and `validate` names its file and line.

**A unit's opening** (`bench.description` of the unit file) stands on the unit's page until the unit is begun: write it to the learner, in two or three short paragraphs. One that says "the learner" is taken for a note to authors and is not shown.

**A screen that goes on from an earlier one** names it: `"beside": "s-<slug>"` (only on a screen with nothing of its own to show). Its picture, table or tool is shown again. On a question screen it stands under the question if all of it is seen there, else under the words in a closer form (four to six shard boxes in two rows), else behind a button. Nothing in it is a task.

**What would give the answer away waits**: `"opens": "answered"`, on a screen with a question, keeps a part or a block asleep until the learner has answered or pressed *Skip, just show me*. It goes on a `visual`, `diagram`, `compare` or `code_cell` (the chart of its run) block, which then shows only its name; on a `round` (its start buttons sleep); and inside a tool on a `shard-boxes` rule or question, or a `near-cells` control written `{ "id": "split", "opens": "answered" }`. It stays awake afterwards, on a later visit too. **Let a part wait where one can** (the button, the row, the bar that gives it away): a whole picture that waits leaves an empty half with a "?", so only where nothing of it can be shown before the guess.

**Visuals.** A visual goes in only when it shows what prose can't: spatial structure, steps over time, changing quantities or program state. It is data the app draws, never drawn SVG and never a ```` ```text ```` diagram (the Referee refuses those): a typed **diagram** `{ "type": "diagram", "id": "dg-…", "kind", "title", "caption_md"?, "alt", "spec" }` of kind `flow`, `architecture`, `sequence`, `chart`, `memory` or `image` (a local file with credit and licence), a comparison table (`compare`), or a generic widget with tasks. The schemas are `topic-schema.json#/$defs/block_diagram` and `diagram_<kind>`; the gate is `diagramIssues` in `app/core/diagram.js`; the kinds, spec shapes and one example each are in `desk/.agents/skills/adhy-visual/SKILL.md`. A diagram's block is appended after every other block of the lesson, so adding one never renumbers what tutor explanations are anchored to; an element tagged `step: n` lights up with step `n.` of the text beside it.

The novice simulation reads only the answer first and must restate the topic in one sentence (`answer_clear`); then it reads the whole lesson as before.

## 0b. Screen lessons: the learner-first shape

A topic that sets `format` and `screens` is a **screen lesson**. A topic with `flow` stays a flow lesson (§0), and nothing about it changes. Use the screen shape for a new lesson when the course plan names a format. The design behind it is in `docs/LESSON-DESIGN.md`. The code is `app/core/screens.js` (shape and formats), the `screenChecks` rows in `app/core/stock.js` (G1) and `app/views/screens.js` (the page). The demo `app/core/demo-screens.js` is a correct screen lesson that uses every feature below; the core tests hold it to every gate, Python included.

The learner sees the quick recall first, if there is one, then **one screen at a time**: Continue reveals the next screen. A screen with something left to do offers "Skip this one" instead of Continue. Answers, the place and the open tabs are kept when the learner leaves and comes back. On a laptop the text sits in a 700 px column. A `wide` screen, a screen with a picture, and side-by-side blocks use up to 1,100 px; a code cell on a wide screen puts its output beside the code.

```jsonc
{
  "format": "design-walkthrough",                  // one of the 13 formats below; it sets the usual number of screens and sittings (a warning, never a cap)
  "recall": [ turn ],                              // 1–3 questions from earlier topics, before screen 1: pick or slider, never marked, skippable
  "screens": [{
    "id": "s-hit-ratio",                           // s-<slug>, unique; its blocks' ids derive from it (below)
    "title": "Hit ratio: hits out of all reads",   // ≤ 10 words
    "md": "…",                                     // ≤ 300 words: what the idea needs, never a target
    "introduces": ["cache hit ratio"],             // ≤ 2 new terms per screen, each with a glossary entry
    "blocks": [ block ],                           // prose, plus ≤ 4 of: code, code_cell, diagram, compare, paper, callout, visual, systems, carried, worked_example, steps, round, round-review
    "turn": turn, "guess": true,                   // guess: a pick or slider turn, never marked
    "after_md": "…",                               // ≤ 250 words: the reveal, shown once the turn is answered
    "then": { "turn": turn, "guess": true, "after_md": "…" },   // a second turn that opens once the first is answered, with its own reveal
    "hide_record": true,                           // a screen in sitting 2+: the "Last time" record stays hidden until this turn is answered
    "skip": { "label": "…", "turn": turn, "to": "s-count-in-code" },   // "you know this": pass the check, jump ahead
    "sitting": { "title": "Design a cache", "recap_md": "…",         // this screen starts sitting 2, 3…
                 "recap": { "ask", "points", "pitfall" } }          // the points to remember, shown at the end of the sitting before it
  }],
  "recap": { "ask", "points", "pitfall" },         // optional; held to the flow caps when given
  "deeper": [ … ],                                 // optional
  "visual_fit": { … }, "glossary": [ … ], "misconceptions": [ … ], "anticipated_doubts": [ … ], "depth_threads": [ … ]
}
```

A screen lesson never writes `hook`, `answer`, `flow`, `example`, `how` or `check`. Block ids, which tutor notes anchor to: `blk-<topic>-<slug>-01` the screen's md, `-11`, `-12`, … its blocks (text blocks included, so adding one moves the ids after it), `-03` its turn, `-04` its after_md, `-05` its skip check; `blk-<topic>-recall-01`… for the recall. Keep a screen's id when you revise it.

**Formats.** Each format has a usual range of screens, a usual number of sittings and a signature the Referee checks. The range and the number are guidance, never caps: a topic that needs more screens or another sitting gets them. The Referee notes it (the `format` and `sittings` rows, and lint L24 as a warning), and refuses only a runaway lesson (more than 60 screens or 8 sittings). Never cut a screen that teaches to fit a range: split the lesson into sittings of about 25 minutes instead. L24 still warns on a sitting that runs well past that.

| `format` | usual screens | usual sittings | signature (the `format` row) |
|---|---|---|---|
| `predict-step` | 6–14 | 2 | a prediction before the reveal: a stepped picture with a question pause, or a guess screen |
| `tinker-lab` | 5–14 | 2 | a code cell with a check |
| `before-pain-after` | 6–16 | 2 | the pain first: a guess, an open answer or a code cell in the first half |
| `diagnosis-clinic` | 6–14 | 2 | a broken artefact (code block or cell) and ≥ 2 marked questions |
| `do-along-terminal` | 6–16 | 2 | commands to type: a `systems` block or a shell code block |
| `model-explorer` | 6–14 | 2 | a widget (`visual` block) and a typed number |
| `protocol-stepper` | 6–16 | 2 | a sequence, flow or architecture picture that opens at step 1 (`start`) |
| `contrasting-cases` | 5–14 | 2 | the options side by side (`compare` or a `columns` screen) and ≥ 3 decisions |
| `design-walkthrough` | 8–32 | 3 | an open answer, carried answers and a `carried` block |
| `fluency-drill` | 4–12 | 1 | ≥ 5 marked questions |
| `family-map` | 5–14 | 1 | the members in one layout (`compare` or a `sort`) and ≥ 3 "which one is this?" questions |
| `edge-sweep` | 5–12 | 1 | ≥ 6 predictions |
| `clear-explanation` | 2–6 | 1 | nothing: a theory lesson may ask no question at all |

A "marked question" is a screen's turn that is not a guess and not an open answer.

**Order turns** (`form: "order"`): the learner sees the items in a scrambled order with the hint "Drag or use the arrows to put them in order." Each row has a drag handle and up and down arrows. Slot numbers appear only after the first move, so the starting order does not read as an answer.

**The exit ticket** counts only the items the app can mark (every class but `judged`). A written item (`class: "judged"`) is checked by the learner, never scored or paid in XP: they write an answer, compare it with `solution_md` and tick the `rubric.criteria` they said. So write the model answer as a person would say it, and each criterion as one thing they can tell they did or did not say. Give the points that matter most a `weight` of 2 or more: a `set` item whose marked point was missed comes back in a later practice (with no marked point, only "I'm stuck" or ticking nothing brings it back). A practice set holds at most one written `set` item. The pass is every auto-marked item right; an exit ticket made only of open items passes once it has been attempted, so keep most of the ticket auto-marked.

### One example per feature

These come from the demo, trimmed. The `turn` blocks follow §0 (`type`, `id`, `form`, `prompt_md`, `spec`, `explain_md`).

**Recall** (before screen 1; a pick or a slider, never marked):

```json
"recall": [{ "type": "turn", "id": "tn-recall-fastest", "form": "pick", "prompt_md": "From the last topic: which read is fastest?",
  "spec": { "options": [{ "id": "a", "md": "A read from memory on the same machine", "correct": true, "why_md": "Memory is about a thousand times quicker than a network hop." },
    { "id": "b", "md": "A read from a database across the network", "why_md": "The network hop alone costs more than a memory read." }] },
  "explain_md": "Memory on the same machine answers in well under a millisecond; a database across the network takes milliseconds." }]
```

**A guess and its reveal**: the guess is never marked; `after_md` shows once it is locked in or skipped. Once locked in, the learner also reads the `why_md` of the option they picked (or of a known wrong number), above the explanation, so write each as something said to the person who chose it.

```json
{ "id": "s-the-slow-page", "title": "Why the second visit is fast", "md": "A product page takes 21 ms the first time…", "guess": true,
  "turn": { "type": "turn", "id": "tn-guess-first", "form": "pick", "prompt_md": "Ten people open the page, one after another. How many of them wait 21 ms?", "spec": { "options": [ … ] }, "explain_md": "…" },
  "after_md": "Only the first reader waits: that read misses, and its answer is kept." }
```

**A second turn on one screen** (`then`): when the first turn is answered, the second opens under it with its own reveal. Use it when a screen asks one question and the answer sets up the next (a pick, then the number it leads to). The second turn passes every turn check; with `guess: true` it is a pick or slider and never marked.

```json
{ "id": "s-hit-or-miss", "title": "What a hit and a miss cost", "md": "Each read checks the cache first (1 ms). A miss then goes to the database (20 ms more).",
  "turn": { "type": "turn", "id": "tn-which-costs", "form": "pick", "prompt_md": "A read misses. What does it cost?",
    "spec": { "options": [{ "id": "a", "md": "20 ms: just the database", "why_md": "The cache was checked first, and that took 1 ms too." },
                          { "id": "b", "md": "21 ms: the check, then the database", "correct": true, "why_md": "Every read pays for the check." }] } },
  "after_md": "A miss pays for the check and then the database: 21 ms.",
  "then": {
    "turn": { "type": "turn", "id": "tn-four-reads", "form": "number", "prompt_md": "Four reads: three hit and one misses. How long do the four take together?",
      "spec": { "typed": true, "answer": 24, "unit": "ms", "tolerance": 0.5, "common_wrong": [{ "value": 23, "why_md": "The miss pays for the cache check too: 21 ms, not 20." }] },
      "explain_md": "Three hits at 1 ms each, plus one miss at 21 ms: 3 + 21 = 24 ms." },
    "after_md": "The one miss takes 21 of the 24 ms. Misses are where the time goes." } }
```

**Text after code** (a `prose` block). `md` is drawn above the blocks. To explain after code, a picture or a table, put `{ "type": "prose", "md": "…" }` in `blocks` where you want it read; it looks like the `md` above. Order is yours: code, text, output, text. A caption still only names what a thing is ("What it prints."); the why goes in the text. Don't use it to break one short thought into pieces, or to repeat what the picture or output already shows.

```json
{ "id": "s-next-remembers", "title": "The iterator remembers its place", "md": "Ask by hand, twice.",
  "blocks": [{ "type": "code", "lang": "python", "code": "it = iter([\"Mon\", \"Tue\"])\nprint(next(it))\nprint(next(it))" },
             { "type": "code", "lang": "text", "code": "Mon\nTue", "caption_md": "What it prints." },
             { "type": "prose", "md": "The same line gave two answers, because the iterator keeps its place." }] }
```

**Columns**: two to four blocks side by side on a laptop (one under the other when the window is narrow).

```json
{ "id": "s-hit-or-miss", "title": "What a hit and a miss cost", "md": "…",
  "blocks": [{ "type": "compare", "title": "One read", "columns": ["", "Hit", "Miss"], "rows": [["Cache check", "1 ms", "1 ms"], ["Database", "none", "20 ms"]] },
             { "type": "callout", "kind": "tip", "title": "Count misses, not reads", "md": "The database only feels the misses." }], "turn": { … } }
```

**A typed number** (`spec.typed: true`): the learner types it, with the unit after the field. `2k`, `2,000`, `2000` and `2e3` all read as 2,000; text it cannot read says so before Check. Right within `tolerance` (absolute) and/or `rel_tolerance` (a share of the key, 0.02 is 2%); or `factor` (an estimate: 2 accepts half to twice the key); `bound: "at_least" | "at_most"` for a one-sided answer. A `common_wrong` value gets its own reason when the learner types it. No `min`, `max`, `step` or `start` (those are the slider's).

```json
{ "type": "turn", "id": "tn-db-load", "form": "number", "prompt_md": "20,000 reads a second reach the cache, and 90% of them are hits. How many reads a second reach the database?",
  "spec": { "typed": true, "answer": 2000, "unit": "reads/s", "rel_tolerance": 0.02,
            "common_wrong": [{ "value": 18000, "why_md": "That is the hits: the database only sees the misses." }] },
  "explain_md": "Misses are 10% of 20,000: 2,000 reads a second.", "carry": "Database load at a 90% hit ratio" }
```

**A typed blank**: a `fill` blank with no `options` is a text box. Outer spaces, a final full stop, the kind of quote and spaces around brackets and operators do not count; list other wordings in `accept`. Capitals do not count in a plain-words fill and do count in the code form (`"code": true`), where `True` is not `true`: list the other spellings in `accept` where the language itself ignores case (SQL keywords).

```json
{ "type": "turn", "id": "tn-ratio-fill", "form": "fill", "prompt_md": "Fill in both blanks.",
  "spec": { "text": "hit ratio = {{1}} ÷ {{2}}", "blanks": [{ "id": "1", "answer": "hits", "accept": ["cache hits"] }, { "id": "2", "answer": "reads", "accept": ["all reads", "hits + misses"] }] },
  "explain_md": "Hits on top, every read underneath: misses count in the total." }
```

**Lines in a fill.** A line break (`\n`) in `text` starts a new line, in the prose form as in the code form (`"code": true`, monospace): `"{{1}} /orders HTTP/1.1\nHost: {{2}}"` shows the request line above the `Host` line. A blank line is `\n\n`. Use the code form when the lines are code or a message the learner types; the prose form keeps Markdown in each line.

**"You know this"**: a marked check (pick, number, fill, output, order or sort). Passing it offers to jump to `to`, at least two screens later and in the same sitting; the screens between fold, and the learner can still open and answer them.

```json
"skip": { "label": "Know hit ratios? Check and skip ahead", "to": "s-count-in-code",
  "turn": { "type": "turn", "id": "tn-skip-ratio", "form": "number", "prompt_md": "Out of 50 reads, 40 were hits. What is the hit ratio?", "spec": { "typed": true, "answer": 80, "unit": "%", "tolerance": 0.5 }, "explain_md": "40 ÷ 50 = 0.8: 80%." } }
```

**Sittings**: `sitting` on a screen starts the next sitting (3–16 screens each; the format's usual number is advice, not a cap). Split a long lesson into sittings of about 25 minutes. The last screen of a sitting ends with "End of part 1 of 2", with Go on and Stop here. When the learner comes back, the lesson opens at the next part with a **Last time** card: `recap_md` (≤ 60 words) and every carried answer so far. Finished parts fold.

`sitting.recap` is the points to remember from the sitting that just ended, shown at its end with the same shape as the lesson's `recap`: `ask` (one question to answer in your head), 1–3 `points` (up to 6 when needed), and the `pitfall`. It goes on the screen that starts the *next* sitting, and never on the last sitting's start (that part ends with the lesson's own `recap`, which the lesson then needs).

```json
{ "id": "s-ttl-by-system", "title": "Entries live for a set time",
  "sitting": { "title": "Design a cache", "recap_md": "A hit costs 1 ms, a miss 21 ms, and the database only sees the misses. At 90% hits, you worked out its load.",
    "recap": { "ask": "A read misses. What does the database see?",
               "points": ["A hit costs the 1 ms check; a miss costs the check and the database: 21 ms.", "Hit ratio is hits out of all reads.", "The database sees only the misses."],
               "pitfall": "Leaving out the 1 ms check when you add up a miss." } }, … }
```

**Holding the record back** (`hide_record: true`): the Last time card shows the learner's earlier answers. When the first screen of a sitting asks them to recall one of those answers, set `hide_record: true` on that screen (it needs a turn, and only one screen a sitting may have it): the record stays out of the card until the turn is answered, so the card does not give the answer away.

```json
{ "id": "s-recall-load", "title": "What was the database load?", "hide_record": true, "sitting": { "title": "Keep it fresh", "recap_md": "…" },
  "turn": { "type": "turn", "id": "tn-recall-load", "form": "number", "prompt_md": "At a 90% hit ratio, how many reads a second reached the database?", "spec": { "typed": true, "answer": 2000, "unit": "reads/s" }, "explain_md": "…" } }
```

**System tabs** (`systems`): one variant per system, 2–4 of them, each `md` plus 1–3 `code` or `callout` blocks. Systems: `mac`, `linux`, `mac-linux`, `windows`, `windows-cmd`, `windows-ps`; together the variants must cover Mac, Linux, Command Prompt and PowerShell. The tabs open on the learner's system, and a tab the learner picks is remembered for every lesson.

```json
{ "type": "systems", "title": "Set how long entries live", "variants": [
  { "system": "mac-linux", "md": "In Terminal:", "blocks": [{ "type": "code", "lang": "bash", "code": "export CACHE_TTL=60\necho $CACHE_TTL" }] },
  { "system": "windows-cmd", "md": "In Command Prompt:", "blocks": [{ "type": "code", "lang": "text", "code": "set CACHE_TTL=60\necho %CACHE_TTL%" }] },
  { "system": "windows-ps", "md": "In PowerShell:", "blocks": [{ "type": "code", "lang": "text", "code": "$env:CACHE_TTL = \"60\"\necho $env:CACHE_TTL" }] }] }
```

**An open answer** (`form: "open"`): the learner writes a few sentences, never marked. With a `pushback` the interviewer's follow-up comes next and the learner writes a short second answer; then the learner ticks the rubric (3–5 points, ≤ 25 words each) against the model answer (≤ 160 words; the pushback's own `model_md` too). `prompt_md` ≤ 60 words; `lines` is the height of the box. When the learner's tutor is running, "Ask the tutor to check" gives a verdict per rubric point and one follow-up question; it never counts toward progress.

```json
{ "type": "turn", "id": "tn-cache-plan", "form": "open", "carry": "Your cache plan",
  "prompt_md": "Your product page gets 20,000 reads a second. In three or four sentences: what do you cache, for how long, and what happens when a price changes?",
  "spec": { "lines": 5,
    "rubric": [{ "id": "what", "md": "Names what is cached: the rendered page or the product record" }, { "id": "ttl", "md": "Gives a time to live and a reason for it" },
               { "id": "change", "md": "Says what happens to the cached copy when the price changes" }, { "id": "miss", "md": "Says what the database sees on a miss" }],
    "model_md": "Cache the product record by id for 60 seconds: …",
    "pushback": { "md": "A shopper sees the old price at checkout and is charged the new one. Does your plan allow that? What would you change?",
                  "model_md": "Checkout must read the price from the database, never the cache: …" } } }
```

**Carried answers**: `carry` (≤ 8 words) on a screen's turn labels the answer. A `carried` block on a later screen shows the learner's own answers again (1–6 turns, each a carried turn on an earlier screen); the Last time card shows them all. Recall answers are not carried. A long history shows one line per answer: the latest answers are open, and a longer earlier answer folds to its one line and opens on a tap.

```json
{ "type": "carried", "title": "Your answers so far", "turns": ["tn-db-load", "tn-cache-plan"] }
```

**A code cell whose test runs on every variant**: below, under "Blocks any lesson may use".

### The rows the Referee runs on a screen lesson (G1, then the shared rows)

| row | rule |
|---|---|
| `format` | `format` is one of the 13; its signature holds (table above); no `flow`, `hook`, `answer`, `example`, `how` or `check`; a screen count outside the usual range is advice in the detail, refused only above 60 |
| `screens` | each screen (`then`: a second turn with its own `after_md` ≤ 250 words, a guess a pick or slider): an `s-<slug>` id (not `s-recall…`, `s-hook`, `s-recap…`), unique; a title ≤ 10 words; md ≤ 300 words; not empty; `after_md` only with a turn, ≤ 120 words; a guess is a pick or slider; `layout` (changes nothing on the lesson desk: leave it out); ≤ 4 blocks of the allowed types besides `prose` text blocks (≤ 300 words each, no title), each passing its own checks (compare, code, code cell, systems, carried, a callout ≤ 160 words, a caption ≤ 50 words); a pick option ≤ 30 words; `skip.to` an existing screen at least two later in the same sitting, with a marked check and a label ≤ 12 words; ≤ 2 `introduces` per screen, each glossed, each topic term introduced on exactly one screen |
| `reveal` | no screen shows the answer to its own question before it is answered (the right pick's text, a typed answer, a fill answer, an output turn's output or code in a cell): move it to `after_md` or a later screen |
| `turn` | every turn (screens, recall, skip checks, picture pauses) passes the turn checks; turn ids and code cell ids unique |
| `recall` | 1–3 questions; none carries |
| `sittings` | more than the format's usual number is advice, refused only above 8; 3–16 screens each when there are two or more; every later sitting has a title (≤ 8 words); `recap_md` ≤ 100 words and only on a later sitting; a sitting `recap` is `{ ask ≤ 25 words, 1–6 points (usually 1–3) ≤ 20 words, pitfall ≤ 30 words }`, never on the last sitting (that ends with the lesson's `recap`); `hide_record: true` only on a screen with a turn, in sitting 2 or later, one screen a sitting |
| `recap` | optional; when given, the flow caps (ask ≤ 40, 2–6 points ≤ 35, pitfall ≤ 50); a lesson whose sittings end with their own recaps needs it to close the last part |
| `deeper` | ≤ 8 sections of ≤ 400 words |
| `skeleton` | `parts` is derived by the Referee (`screenParts`), never written |
| `running-example` | no unit bench name outside a case-study unit |
| `diagram`, `visual-fit` | as for a flow lesson (§0) |
| `doubts`, `glossary` | as for a flow lesson |

There is no total word cap and no step count: the format sets the screens, and each piece has its own cap. Before the rows the Referee refuses a screen lesson that writes `hook` or `answer` (G0 forbidden), names an unknown format, or fails the schema. When the stub names a format, the author's inputs carry `shape` and `screen_rules` instead of `size_rules`. Every code cell runs with real Python before the lesson is saved, as in a flow lesson.

### Blocks any lesson may use (flow steps and screens)

**Code cell** (`code_cell`; a flow step's block in `explain`, `example` and `try`, or a screen's block): Python the learner edits and runs.

```json
{ "type": "code_cell", "id": "cc-hit-ratio", "lang": "python", "file": "ratio.py",
  "goal_md": "The ratio comes out as 1.0, which cannot be right. Fix the last-but-one line so `ratio` is hits out of **all** reads.",
  "code": "reads = [\"a\", \"b\", \"a\", \"c\", \"a\", \"b\"]\nseen = set()\nhits = 0\nfor key in reads:\n    if key in seen:\n        hits += 1\n    seen.add(key)\nratio = hits / len(seen)\nprint(ratio)",
  "locked": [1, 2, 3, 4, 5, 6, 7, 9],
  "check": { "tests": [{ "id": "ratio", "name": "ratio is hits out of all reads", "code": "assert ratio == ref.ratio", "every_variant": true }],
             "variants": [{ "lines": { "1": "reads = [\"x\", \"x\", \"x\", \"y\"]" } }, { "lines": { "1": "reads = [\"p\", \"q\", \"p\", \"p\", \"r\"]" } }] },
  "hints": ["`seen` holds each key once. What should you divide by instead?", "Divide by `len(reads)`."],
  "solution": "…the starter with line 8 fixed…", "success_md": "Three hits in six reads: 0.5. And it stays right for any reads." }
```

- The starter is ≤ 30 lines of ≤ 60 characters (a cell with `mine: true`, the learner's own growing file: ≤ 200 lines of ≤ 79, ≤ 60 lines of `check.output`, ≤ 8 tests); `goal_md` and `success_md` ≤ 80 words; 1–4 hints of ≤ 60 words; `file` is the name a traceback shows (default `main.py`).
- `readonly: true` makes an example to run: no check, hints, solution or locked lines. `raises: "KeyError"` names the exception a readonly cell (or one with no check) is meant to end with, so the learner reads a real traceback.
- `locked` lists the lines (from 1) the learner cannot edit: the given data, or every line but the one to fix. The solution keeps them exactly; at least one line stays free.
- `check.output` is what a right run prints (≤ 20 lines). `check.tests` are 1–5 `{ id, name, code, fail_md? }`: Python run after the learner's code; the learner sees `name` when one fails.
- `check.errors` (1–6, optional) is a sentence of ours for a Python error: `{ "error": "NameError", "has": "'number'", "md": "Inside a method, write `self.number`. A bare `number` is looked for outside the object." }`. `error` is the exception's name; `has` (optional) must be in Python's message, so give it whenever one error name has several causes. The first entry that matches wins, so put the narrower ones first. It answers an error from the program itself and one raised inside a test that calls the learner's code, and stands beside Python's own message. Typical ones: a forgotten `self.` (`NameError`), a missing `return` (`TypeError`, `has`: `NoneType`), a call where a function was meant (`sorted(pairs, p[1])`). ≤ 80 words. Read Python's real message first by making the mistake in a Run.
- `check.variants` (2–6) swap other values into locked lines (`{ "lines": { "1": "…" } }`). The check runs the learner's code and the solution on the data shown and on each variant and compares what they print, so typing in the printed answer passes the data shown and fails the rest.
- A test marked `every_variant: true` runs on the data shown and on every variant, with `ref` holding the names the solution defined on that same data (`assert ratio == ref.ratio`). Use it when the cell checks a value rather than printed output. A test that reads `ref` must be marked; a cell with every-variant tests needs variants.
- A cell with a check needs a `solution`, and the Referee runs it: the solution must pass every check, and the starter must not.

**Given files** (`given` on a `code_cell`, or on a `code` or `debug` item, sealed ones too): code somebody else wrote and the learner's program uses, such as a library's stand-in, their own module from an earlier step, or a data file the program reads. The learner sees each above the editor, by name with its note, folded; opened, it is read-only.

```json
"given": [
  { "name": "requests.py", "note_md": "A small stand-in for the `requests` library, which the browser cannot install.",
    "code": "class Timeout(OSError):\n    pass\n\ndef get(path, timeout=None):\n    ..." },
  { "name": "prices.csv", "note_md": "The shop list, one item a line.", "code": "item,price\ntea,30\nrice,62" }
]
```

- 1–3 files, each `{ name, code, note_md }`, all three required. `name` ends in `.py`, `.csv`, `.json` or `.txt`; a module's is lower-case, never `main.py`, never the name of a standard module (`random.py`, `csv.py`), never the learner's own `file`. At most 120 lines and 6,000 characters a file; `note_md` is one sentence, ≤ 30 words.
- The files are in the working folder while the program runs: `import requests` finds `requests.py`, `open("prices.csv")` opens the file. Every run and every check gets them fresh and loads an imported module anew, so nothing is remembered from the run before, from the reference solution's run, or by the next cell. Code and tests of one run share the module, so a test can read what the learner's calls left there (`assert requests.asked == [5]`).
- A traceback that goes through one names it with its line (`File "requests.py", line 21, in raise_for_status`). The learner's program is what `locked`, `variants` and the solution are about; a variant cannot change a given file.
- The starter and the solution `import` the file themselves. Put nothing in a given file that the learner is meant to work out: they can open it.
- **Run starts a given program** (`run`). When the learner writes functions and a given program calls them, leave the calls out of the learner's file and name the program: `"file": "cuts.py"`, `"given": [{ "name": "try_cuts.py", "code": "import cuts\nprint(cuts.cut(\"handle\", 3))", "note_md": "Calls your function and prints what it gives." }]`, `"run": "try_cuts.py"`. `run` is the name of one of the cell's `given` `.py` files, outside any folder. Run, the check (`check.output` is what the given program prints) and the Referee all start it, so the learner's file ends without `import cuts` and `cuts.run(…)` lines.
- **A package.** A given file's name may hold one folder (`stall/money.py`), and so may the learner's `file` (`stall/receipt.py`); each such folder gets an empty `__init__.py`, so `from .money import label` works. The learner's file is then never run as a script: `run` names a given program outside the folder (`till.py`) that imports it, and Run starts that program. A file in a folder needs `run`. Tests import the module by its dotted name (`import stall.receipt`); the package's modules are forgotten between the program and the tests and between runs.

**`>>>` beside a screen** can import the screen's given `.py` files and open its data files. After Run it also has the learner's names as the program last ran (with `run`, the learner's file is a module there). The program runs again there with nothing printed and nothing typed to `input()`; an `endless` program is not run. So a hunt may ask the learner to try a given function at `>>>`.

**A chart of the run.** A given `.py` file can hand the app a chart of what the learner's program just did. It is drawn under the result, over the printed lines, and the chart of the run before stays behind it, faint. The learner's own file needs nothing: the given file calls it from the function their program already calls. Write these lines in the given file, as they are:

```python
import sys

def chart(spec):   # the run's chart, inside Adhyayan; in a terminal this does nothing
    show = getattr(sys, "adhy_chart", None)
    if show:
        show(spec)
```

and call it with the data, after the work is done:

```python
    chart({"type": "line", "title": "Free seats, minute by minute",
           "alt": f"Free seats with a hold of {hold} minutes. The last seat was sold at {sold_out}.",
           "x": {"label": "after 10:00", "unit": "min"},
           "y": {"label": "still free", "unit": "seats"},
           "series": [{"label": "free seats", "points": points}]})
```

- The dict is the `spec` of a `chart` diagram (`type` `line`, `area` or `bar`; `x`, `y`; `series` with `points` or `values`; `annotations`), plus `alt` (needed: what a screen reader and *In words* say, at most 400 characters, so put the run's own figure in it) and `title` (at most 60).
- Up to 4 series and 2,000 points a series; a long line is thinned before it is drawn and a sharp drop stays where it was. At most 8 annotations.
- **The last call of a run is its chart.** A program that runs two cases shows the second.
- A run that ends in an error, is stopped, or ends with `sys.exit(1)` has no chart. Nothing is printed, and a check never sees the chart: do not check one.
- *The run before* is shown only when `type`, the axis labels, units and categories are the same, so keep them fixed and let only the numbers (and the title, if you like) change. Fix `y.max` when the scale has a natural top.
- The chart is small (about 150 to 190 px of drawing): two series read well, four seldom do.
- `tools/stock-check.mjs` runs the cell and says what is wrong with a chart the app could not draw.

**A real database (`import sqlite3`)**: cells, code items, their tests and labs can use Python's `sqlite3`. The app loads it only for a program that names `sqlite3` (prelude, code or a test), from its own files, so nothing comes from the network and other lessons start as fast as before. The app has SQLite 3.39.0; no other package can be imported.

- **What a run leaves behind.** In practice and tests every Run, every check and the hand-in start in an empty folder holding only the given files. In a lesson's cells the files a program wrote stay, so a later cell may read what an earlier one wrote (nothing to ask for), until Python restarts. Everywhere, database connections are closed after each run, so a forgotten `commit` never leaves the next one "database is locked".
- `:memory:` works, and so does a file (`sqlite3.connect("shop.db")`). In a lesson a file stays between runs until Python restarts, and in the Referee it is shared by the lesson's cells and items, so a program that makes tables starts with `if os.path.exists("shop.db"): os.remove("shop.db")` (else the second Run says the table already exists, and a starter can pass on what the solution left). Use `:memory:` unless the file is the point.
- Foreign keys are off until `PRAGMA foreign_keys = ON`, as in SQLite itself. `EXPLAIN QUERY PLAN` works; the readable text is each row's last column (`row[-1]`).
- The Referee runs the same code with this machine's SQLite, which is newer. `SCAN`, `SEARCH … USING [COVERING] INDEX`, `USE TEMP B-TREE`, joins and subqueries read the same in both. A `UNION` plan is worded differently, and a plan with an automatic index gains a `BLOOM FILTER` line there: check for the line that matters (`any(l.startswith("SEARCH t USING INDEX") for l in plan)`), not the whole plan. Do not use what is newer than 3.39 (`concat()`, `ORDER BY` inside an aggregate): it passes the Referee and fails for the learner.
- Timings differ from machine to machine and run to run, so never check one: show them in a `readonly` cell, take the best of three runs of each side, and say "several times as long", not a number. A run is stopped after 8 seconds.

```json
{ "type": "code_cell", "id": "cc-plan", "lang": "python", "file": "plan.py", "readonly": true,
  "code": "import sqlite3\n\ndb = sqlite3.connect(\":memory:\")\ndb.execute(\"CREATE TABLE t (a INTEGER, b INTEGER)\")\n\ndef plan():\n    query = \"SELECT b FROM t WHERE a = 1\"\n    for row in db.execute(\"EXPLAIN QUERY PLAN \" + query):\n        print(row[-1])\n\nplan()\ndb.execute(\"CREATE INDEX t_a ON t (a)\")\nplan()",
  "caption_md": "`SCAN` reads every row. `SEARCH … USING INDEX` goes straight to the ones it needs." }
```

**The kind of a block, and code in a sentence** (app/core/codekind.js). Every block of code or output is drawn by its kind: `python` (coloured), `printed` (what the computer printed: grey, no Python colours, no Copy), `error` (the same, its last line marked red), `session` (`>>>` or `$` lines with what came back: the prompt is dim and Copy gives only what was typed), `shell` (commands to type) and `file` (csv, json, toml, sql, html, JavaScript or plain text, with its name on top; JavaScript and HTTP are coloured: write `"lang": "js"` or `"lang": "http"` on the block, or ```` ```js ```` in markdown). A `text` or `bash` block's kind is read from its text, its caption and the block above; where that reads it wrongly, say it: `"kind": "printed"` on the block (and `"name": "week.csv"` for a file). In markdown the word after ``` does the same: ```` ```output ````, ```` ```error ````, ```` ```session ````, ```` ```csv week.csv ````. In a sentence, `code` is coloured when it reads as Python (`len(week)`, `for`) and stays a plain chip when it does not (`report.py`, `NameError`, `2 h 25 min`). To overrule, put a mark straight after the closing tick: `` `2 h 25 min`<!--text--> `` or `` `day`<!--py--> ``. Check a new lesson by looking at it.

**Showing whitespace** (`show_whitespace` on a `code` block or a code cell): the leading spaces of a line are drawn, a faint dot per space with a dashed guide just left of column 0, so one stray space shows in the real code and the learner can copy it unchanged (the text is the code's own spaces; Copy gives the code as written). Use it where the spaces are the point (an indentation error, a stray space before a line), instead of a second copy of the code with `▏` or `·` typed in.

```json
{ "type": "code", "lang": "python", "code": "total = 0\n total = total + 450\nprint(total)", "show_whitespace": [2],
  "caption_md": "Line 2 starts with one space, so Python stops with an IndentationError." }
```

- On a `code` block: `true` draws every line's leading spaces; a list draws only those lines (from 1), and each must start with spaces. The bar says "dots mark spaces".
- On a code cell: `true` only (the learner's lines move as they type); the editor marks leading spaces on every line, new ones too.
- A course file whose lessons use it needs app 0.3.1.

**A collapsed code block** (`collapsed: true` with a `summary` on a `code` block): for a long block the learner may not need to read again, such as "Your report.py so far" at the start of a lesson or the file before and after an edit at the end of a sitting. It shows one line, the summary and how many lines the code has ("report.py so far · 10 lines"), and opens on a click; Fold in its bar closes it again. The lesson remembers that the learner opened it (with the rest of their place in the lesson, while the code stays the same), and **Show the whole lesson** shows it open. A caption still shows under a folded block.

```json
{ "type": "code", "lang": "python", "code": "…the whole file…", "collapsed": true, "summary": "report.py so far",
  "caption_md": "Your file from the last lesson." }
```

- `summary` is one line of at most 60 characters and does not count lines (the app adds "· 10 lines"). A summary without `collapsed: true` is refused; so is `collapsed` without a summary.
- Fold only what the learner has seen before or will not act on now. Code the screen asks about stays open.
- A course file whose lessons use it needs app 0.3.1.

**A render** shows a lesson screen by screen, as a learner on a laptop meets it: `node tools/render-lesson.mjs --content <courses repo> --course <course> --topic <topic> --out <dir>`. `slices/<topic>-NN.jpg` are the screens in their order, each as it opens and, where something is asked or a picture goes step by step, once more afterwards; `<topic>-1440.png` and `<topic>-1280.png` show them all on one sheet; `<topic>-text.txt` has the words and each picture's steps. `--look code` and `--night` show the other look and the night.

**A review render** (the same with `--review`) adds, behind a screen, a page with what the learner only sees once he acts, for a reader who checks the lesson without answering it. Each thing stands in a dashed box headed `REVIEW · <WHAT> (<when the learner sees it>)`:

| Box | What it shows |
|---|---|
| `CHECKLIST`, `MODEL ANSWER` | an open turn's `rubric` and `model_md` ("write it, then check it yourself") |
| `FOLLOW-UP QUESTION`, `FOLLOW-UP MODEL ANSWER` | an open turn's `pushback`: asked only after the learner submits |
| `WHAT EACH FAULT REVEALS` | each fault of a fault picture: where it is, its outcome and `md`, the messages drawn faded |
| `PAUSE QUESTION`, `PAUSE NOTE` | a stepped picture's pauses: the step Next stops before, a guess or marked |
| `SKIP OFFER` | the button's label, its quick check with the answer, and the screen passing it jumps to |
| `ANSWER AND FEEDBACK` | every turn's right answer, each choice's `why_md`, `common_wrong`, `explain_md`: shown after the learner checks (a guess or recall: no marks) |
| `TASK FEEDBACK`, `CODE CELL HELP` | a widget task's `aha_md`; a code cell's hints, solution and success note |

The files are named `<topic>-review-…`, so a review render never writes over a plain one.

**A stepped picture** (a `flow`, `sequence` or `memory` diagram): `start: 1` opens it at that step with Back and Next instead of the final state. `pauses` (1–3, each `before` a later step) stop Next to ask: a `turn` (marked), a `turn` with `guess: true` (a pick or slider, never marked), or a **note** with no question, `{ "before": n, "note_md": "…" }`: Next stops once and shows the note, and the next Next goes on.

**Which box stands where.** Values are placed by where the arrows to them start. When the order says something (a parent class above its child, the child above the object), give `spec.order`, the object ids from top to bottom: `"order": ["invoice", "retainer", "r"]`. Objects you leave out follow. An object's small type word over its box (TUPLE, OBJECT) can be left out with `"hide_type": true` on that object, in every step where it appears.

The control counts what the picture steps through: **Step** n of N for a memory picture, Message for a sequence, Arrow for a flow, and its button says Next step (Next message, Next arrow); a pause shows "Before step n". A memory picture counts steps, not lines: a line that takes two steps (`x = x + 1`: work out the right side, then move the arrow) is two, so a three-line program can have four steps and no sentence needs to explain the count. In the lesson text, name the button as it is (**Next step**), and refer to code by its line numbers as usual.

```json
{ "type": "diagram", "id": "dg-miss-then-hit", "kind": "sequence", "title": "A miss, then a hit", "alt": "…", "start": 1,
  "pauses": [{ "before": 2, "guess": true, "turn": { "type": "turn", "id": "tn-what-cache-says", "form": "pick", "…": "…" } },
             { "before": 6, "note_md": "The copy is kept now. The next reader asks for the same product: watch where the answer comes from." }],
  "spec": { "participants": [ … ], "messages": [ … ] } }
```

**Memory pictures: functions and call frames.** An object of `type: "function"` is the function `def` made; its `fields` can point at what it keeps (a default list). A call's frame is a frame with an `id` (`{ "id": "c1", "name": "add_note", "vars": [ … ] }`): give each call its own id. A frame present in one step and gone in the next is drawn as a dashed outline for one step, so the learner sees the call end.

```json
"objects": [{ "id": "fn", "type": "function", "label": "add_note", "fields": [{ "name": "default notes", "ref": "d" }] }, { "id": "d", "type": "list", "label": "['printer jam']" }],
"frames": [{ "name": "global", "vars": [{ "name": "add_note", "ref": "fn" }] }, { "id": "c1", "name": "add_note", "vars": [{ "name": "note", "value": "\"printer jam\"" }, { "name": "notes", "ref": "d" }] }]
```

**Named points on a chart or a plot.** A `chart` diagram's `spec.annotations` (at most 8) mark a data point by name: `{ "series": "Average read time", "x": 90, "label": "at 90%" }` (or `"x": "start"` / `"end"`). The chart looks up the value and prints it with the label ("at 90%: 3 ms"); with no `label` it prints only the value. A free spot is `{ "x", "y", "label" }` and needs a label. A slider `plot` widget takes `params.points` (at most 6): `{ "curve": "recall", "x": "end", "label": "at 64 probes" }` (`x` a number, `"start"` or `"end"`), labelled with the curve's value at the current sliders, so the number moves as the learner slides.

**Charts** (`kind: "chart"`, `spec.type` `bar`, `line` or `area`). Every bar carries its value, so don't repeat the figures in an annotation. All of these fields are optional:

| Field | Meaning |
|---|---|
| `markers: [{ "y" or "x", "label" }]` | 1 to 4 dashed lines with their names: a limit, a target, a ceiling. `y` is a level; `x` a moment, only on a line chart with a number axis |
| `stacked: true` | bar chart: the series are parts of one bar (no annotations, no `before`) |
| `total`, `rest` | with `stacked`: the whole, and the name of what is left open (`"total": 43.8, "rest": "Left for three days"`) |
| `scale: "log"` | a log value axis. Times given in `ns`, `µs`, `ms` or `s` are said in the unit that suits each value (100 ns, 150 µs, 0.5 ms) |
| `lying: true` | bar chart: the bars lie down (long names, many bars) |
| `series[].before: true` | pale, beside today's bar, and says "was 2.4". The first `before` goes with the first other series. Keep it first in the list, so the legend reads before, after |
| `annotations[].opens: "answered"` | one marked bar waits for the screen's question (an empty place with "?") |
| block `"opens": "answered"` | the whole chart waits: "shown after your guess" |

A line may have 100 points, a chart 4 series and 12 categories. `validate` says when the values do not fit ("set lying: true, or show fewer bars"). A limit is always a marker, never a bar. Two quantities in different units are two charts.

```json
{ "type": "bar", "x": { "label": "Plan", "categories": ["12: rounded down", "13: rounded up"] },
  "y": { "label": "Share of the limit", "unit": "%", "min": 0, "max": 100 },
  "series": [{ "label": "One server lost", "values": [82, 75] }],
  "markers": [{ "y": 70, "label": "ceiling: 70%" }] }
```

**Whole steps along x.** Where x counts whole things (servers, users), give `params.x.step` (`1`): the line across the graph then stops only on them. Without it, it moves in small steps of the range.

**A marker on a plot.** A slider `plot` widget takes `params.markers` (at most 4): a dashed line at a fixed place, with its label. `{ "x": 330, "label": "330 s worst case" }` is a vertical line (`x` in the x range), `{ "y": 50, "label": "half the caches" }` a horizontal one (`y` in the y range); give one of the two, and a label of 1–6 words. A marker stays put as the sliders move, so it names the place the learner steers the curve towards, and the gate reports a marker off the axes, with no label or with both `x` and `y`. An app of 0.3.1 or older draws the plot without its markers (the course file does not need a newer app), so write the lesson to read without them (say the number in the text too).

```json
{ "type": "visual", "id": "v-failover-window", "widget": "plot", "…": "…",
  "params": { "x": { "label": "Seconds after the failure", "min": 0, "max": 700 }, "y": { "min": 0, "max": 100 }, "sliders": [ … ], "curves": [ … ],
    "markers": [{ "x": 330, "label": "330 s worst case" }] } }
```

**Traceback** (`kind: "traceback"`): a real Python 3.12 traceback, drawn exactly, each entry tied to its line in the numbered source beside it (the entry tag sits in the gutter, never over the code). `text` is the traceback as Python printed it (markers `^` and `~` included); `sources` holds 1–3 files `{ file, code, first? }` named as the traceback names them. `labels` (≤ 6) put gutter letters beside `"header"`, an entry (by number) or `"error"`. `ask` is a pick the learner answers by tapping: `targets` maps each option to `header`, `error`, `entry:<n>` or `line:<file>:<n>`.

```json
{ "type": "diagram", "id": "dg-sales-traceback", "kind": "traceback", "title": "The weekly report stops", "alt": "…",
  "spec": { "text": "Traceback (most recent call last):\n  File \"sales.py\", line 19, in <module>\n …\nValueError: invalid literal for int() with base 10: ''",
    "sources": [{ "file": "sales.py", "code": "…" }],
    "labels": [{ "part": "header", "text": "A" }, { "part": 3, "text": "D" }, { "part": "error", "text": "E" }],
    "ask": { "turn": { "type": "turn", "id": "tn-where-stopped", "form": "pick", "prompt_md": "Where was Python when it stopped?", "spec": { "options": [ … ] }, "explain_md": "…" },
             "targets": { "a": "entry:1", "b": "entry:2", "c": "entry:3" } } } }
```

**A picture of the course's own** (`kind: "image"`): a drawing or screenshot the app shows as it is. `spec.src` is a file under `atlas/assets/` in the course repository (or `app/assets/` for a picture that ships with the app), with `credit`, `licence` and its `width` and `height` in px.

```json
{ "type": "diagram", "id": "dg-vscode-window", "kind": "image", "title": "The VS Code window: three places", "alt": "…",
  "caption_md": "Look for these three places in your own VS Code window.",
  "spec": { "src": "atlas/assets/py-running-python-vscode-window.svg", "credit": "Drawn for Adhyayan", "licence": "CC0", "width": 760, "height": 440 } }
```

- The course file (`adhy pack export`, `adhy publish`) carries every `atlas/assets/` file a placed lesson shows, and only those; installing the course puts them in the learner's library, where the app serves them. Give each a name no other course uses (start it with the lesson id): pictures are shared by name, and a course whose picture another installed course shows with different bytes is refused.
- A picture is a `.png`, `.jpg`, `.webp` or `.svg` file of at most 2 MB, named with letters, digits, `-`, `_` and `.` (sub-folders are fine). An SVG only draws: no `<script>`, event handler (`onload=`…), `<foreignObject>`, embedded page, DOCTYPE, or link or `url()` to another file or site (`#id` references and `data:image/…` are fine).
- **An SVG takes the look's colours when it writes them as variables** (or as `currentColor`), so it belongs to House and Code, by day and night. Put your own colours in `<style>:root { … }` for the file opened by itself; inside the app they are not used, and these names are: `--ink` (words, lines), `--soft` (quieter words), `--line` (quiet lines and box edges), `--paper` (the ground; a full-size background `<rect fill="var(--paper)">` is left clear), `--panel` (a box), `--hot` or `--accent` (what to look at) with `--hotbg` (its wash), `--ok` / `--okbg`, `--bad` (what went wrong), `--blue` / `--bluebg`, `--s1` to `--s4` (things compared), `--bar`, `--all`, `--dot`, `--shade`. A colour written as `#…` stays as written in both looks, a cream sheet included. A picture wider than its panel is shrunk, so keep letters at 12 px or more at about 660 px wide (a `viewBox` of 800 wants 15 px type).
- `adhy validate` lists a missing, oversized or unsafe picture as a picture problem (the G1 `diagram` row also reports a missing or oversized one), and `adhy pack export` refuses the course until it is fixed. `tools/render-lesson.mjs` fails (exit 1) when a picture does not load.

**Faults on a sequence** (`spec.faults`): places in the exchange where the learner puts a crash, a slow step or a cut link; each place's outcome and explanation are yours. `outcomes`: 2–4 outcome words in a fixed order; `ok`: the outcome with no fault (adds a No fault choice); `predict: true` asks the learner for the outcome before it shows; `start`: the place the fault is in at first. Each of 2–6 `points`: `{ id, kind: crash | slow | cut, after (the message it falls after, 0 for before the first), at (crash or slow: the participant) or between (cut: two participants), label (≤ 50 characters), outcome, md, skip?: [messages that never happen with the fault here, drawn faded] }`.

```json
"faults": { "prompt_md": "Only the fault shown goes wrong; the next attempt always works. How many books get printed?",
  "outcomes": ["no book", "one book", "two books"], "ok": "one book", "predict": true,
  "points": [{ "id": "a-slow", "kind": "slow", "at": "wa", "after": 4, "label": "A is slow", "outcome": "two books", "md": "A was slower than its lease, so the queue handed #8812 to another worker, and then A sent the files too." },
             { "id": "ack-lost", "kind": "cut", "between": ["wa", "q"], "after": 6, "label": "The ack is lost", "outcome": "two books", "skip": [7, 8], "md": "To the queue a lost ack looks just like a crash: it hands the job out again." }] }
```

**The generic widgets with settings of their own** (`visual` blocks as in §0; for each: what it is for, its params, its task vars; `lanes` and `rows` may ask nothing: `"tasks": []` and `"goal_md": ""`):

- `queue-sim`: jobs arriving at a peak rate, workers starting them, the backlog over time. Params: `profile: [{ until, rate }]`, `arrivals` (after the peak), `workers` and `job_s` (each a number or a slider `{ value, min, max, step, label? }`), `horizon`, and optional `origin`, `y_max`, `peak_word`, `peak_label`, `last_label`, `x_label`, `y_label`, `answer` (a "This is my answer" button). Two optional bounds: `limit`, how many jobs may wait (a job that comes when the queue is that long is refused and counted, the line stays flat at the limit, and `wait_last` is then the wait of the last job let in), and `cap`, how many jobs a second the next step accepts (jobs start at the lower of `workers ÷ job_s` and `cap`; more workers than that leave the line as it was and are shown waiting). A number fixes a bound, `{ value, min, max, step, label? }` gives the learner a slider; a bound needs the app release that has it (an older app ignores it). Vars with `limit`: `limit`, `refused` (jobs turned away by the end of the chart); with `cap`: `cap`, `held` (jobs a second the workers could start and the cap stops). `origin` is the one time zero for the axis, the marks on the curve and the "no jobs waiting" readout: `"peak_end"` (the axis counts from the end of the peak, so a 390 s wait is drawn at 390, not 450), `"start"`, or a number of seconds from the start; left out, the axis counts from the start and the readouts from the end of the peak. Set `x_label` to say what the axis counts. Task vars: `workers`, `job_s`, `arrivals`, `drain`, `backlog_end`, `wait_last`, `clears_after` (0 never builds up, −1 never), `grows`, `stays`, `answered`.
- `near-cells`: a small map with about 400 places and a dot the learner drags (or moves with the arrow keys), with a circle round it. Places are given, missed, looked at but too far, or not looked at. `around` is the switch "the squares around", `size` the side of a square, `split` the switch "split crowded squares" (a square with more than `capacity` places splits into four, never below 250 m). Only the controls listed in `controls` appear; the dot can always be moved. When the nearest place is under 100 m away (200 m if it is missed), a round glass in a corner of the map shows the ground round the dot large, so a place just over a line is seen. A place or the dot on a line belongs to the square above or to the right. The tool states no rule: the lesson does. Params: `places: [[x, y]]` in km (at most 600), `start`, `controls`, and optional `width`, `height`, `radius`, `sizes`, `size`, `capacity`, `around`, `split`. Task vars: `around`, `split` (0/1), `size` (km), `cells_asked`, `looked`, `near` (inside the circle), `found` (inside it and given), `missed` (near − found), `nearest_lost` (1: the nearest place of all is not in an asked square), `own_side` (km, the square the dot is in), `sizes_tried`, `moved`. The four tasks of a lesson on it: `nearest_lost == 1`; `around == 1` and `missed == 0`; `sizes_tried >= 5`; `split == 1` and `own_side >= 2`.
- `hash-ring`: servers and keys on a ring; switching a server on or off shows which keys move. Params: `size`, `servers: [{ id, label?, pos }]`, `spare?` (servers the learner can switch on), `keys: [{ id, label?, pos }]`. A server may stand at several places: `points: [pos, …]` in place of `pos` (up to 24 each, 80 on the ring); its switch takes all of them off or puts them on, and each of its pieces takes its colour and letter. A server's share of the ring (by length, not by keys) is shown as a bar with its percent, and where it started once that differs. `copies?` (2 to 5) keeps each key on the next that many different servers: choosing a key numbers them on the ring, crosses out the further points passed over, and names them in order. Keys can always be chosen (click, or Tab and Enter). `compare_mod?` (shows what hash mod N would move). Task vars: `servers`, `moved`, `moved_pct`, `mod_moved`, `max_load`, `added`, `removed`, `busiest` (the largest share, a whole percent), `chosen_key` (the chosen key's `id`, `""` before; a task says `{ "var": "chosen_key", "op": "==", "value": "k7" }`). `points` and `copies` need the app release that has them: an older app cannot draw such a ring.
- `lanes`: one clock from left to right and a line for each party: a TTL, a lease, a queue or a timeout is a length, a race is an overlap. One set of lanes to a lesson, and it may grow (a second set that tells the first one again is wrong: stand the first `beside`). Times are numbers with `unit` (`ms`, `s`, `min`, `h`, `days`), or with `clock: true` times of day (`"09:42"`, `"09:42:30"`). `unit` may also be a word for something counted (`"term"`): the clock then names each stretch in its middle ("term 1" from 1 to 2). Params: `from`, `to`; `lanes` (1 to 8: `{ label, bars?, moments? }`); a bar `{ from, to, label?, tone?, step?, opens? }`, a moment `{ at, label?, tone?, step?, opens? }`, tone `watch` (look here), `compared`, `grey`, `wrong` or `wait` (hatched: waiting). `lines` (dashed, through every lane: `{ at, label? }`), `bands` (a shaded stretch across all lanes: `{ from, to, label? }`), `spans` (a measured length with its own ticks: `{ from, to, label?, lane? }`; in a label `{length}` says the length, and a span without a label says only that), `axis_label?` (instead of the unit over the lane names). Three ways to move, use one: **step** (`step: 1…30` on bars, moments, lines; `steps: [sentence, …]` is said at each step), **sets** (2 to 4 `{ label, lanes?, lines?, bands?, spans?, says? }`, a switch; a set may have lanes of its own, such as six connections against one, and then `lanes` outside the sets may be left out; lanes that are the same keep their places; `says` shows once every step is walked), or **probe** (`{ label?, lane?, start, from?, to?, every?, says: [{ from, to, md }] }`, one movable time: a question, a crash, the end of a copy; any `from`/`to`/`at` may be `"probe"`; the sentences must cover every time it can reach). One lane alone is drawn larger. A moment with the probe's own label shows no name. Names go inside a bar, after it or above it by themselves; three or more slivers laid end to end share one list of names; bars that share a time stand one under the other. `opens: "answered"` on a bar, moment, line or set (or on the whole block) keeps it back until the screen's question is answered (a moment's dot stays, its name waits). Task vars: `at` (with a probe: a number; a clock time is its seconds since midnight), `set` (0 the first), `sets_seen`, `step`. "In words" under the picture is made from the same data.
- `quorum-boxes`: copies of one value; the learner taps which copies got a save and which a read asks, sees what the read hears, and a board counts the different choices tried for each pair of sizes. It states no rule. Params: `copies` (3 to 5 names), `old`, `new`, `saved?` and `asked?` (how it starts, default none), `save_label?`, `ask_label?`, `hears_label?`. Task vars: `saved`, `asked` (how many copies), `hears_new`, `hears_old` (0 or 1), `tried` (different choices tried at the present pair of sizes; a read that asks nobody is not one, the starting choice is), `missed` (1 if one of those heard only the old value). A task that must not be met by the start, or by saving to nobody, says so in its conditions.
- `shard-boxes`: chips (accounts, slots, words) in boxes (shards, machines, buckets), and a switch between named rules. On a switch the chips slide to their new boxes; a chip's colour says where it stood under the **first** rule, so what stays together and what is scattered show at a glance. A question lights its chips and draws a line from "the program" to every box asked, and a sentence says how many; tapping a chip asks for that one. It states no rule. Params: `boxes` (2 to 8 names, or `{ id, label }`), `chips` (1 to 24: a name, or `{ id, label?, note?, size? }`; `note` is a second line such as a customer's name, `size` a load, given to every chip or none), `rules` (2 to 6: `{ id?, label, how?, holds: { box: [chips] }, without? }`; every chip stands in exactly one box; `without` lists the boxes that do not exist under that rule, such as a sixth shard not yet added; the first rule is the start), `questions?` (at most 6: `{ id, label, chips, every? }`; `every: true` asks all boxes, for a question that names no key, and only then may `chips` be empty), `box_word?` ("shard"), `chip_word?` ("account"), `unit?` and `limit?` (with sizes: each box shows its total, and one over the limit is marked), `count_moves?` (says how many chips stand elsewhere than under the first rule, and circles them). Task vars: `rule` (the rule's `id`), `question` and `chip` (`""` when none), `asked` (boxes asked, 0 before), `boxes` (boxes there), `asked_all`, `alone` (1 if the asked boxes hold nothing but the chips asked for), `tried` (rules under which the present question has been shown), `seen` (rules shown), `moved`, `most` (the most chips, or the largest load, in one box), `over` (boxes over the limit). `shard-boxes` needs the app release that has it. A moved customer: give the second rule one more box and leave it `without` in the first. Fixed slots: `box_word: "machine"`, `chip_word: "slot"`, `count_moves: true`, the new machine `without` in the first rule.
- `rows`: records in an order, one under another or (`lie`) side by side as places, in up to four lists. The lesson's buttons read (what is touched is lit and counted), walk one row at a time, put rows in or take them out, move a named line, or fill places. After two reads that have a `tag`, a record returned by both says `twice` and one passed over says `not seen`. It states no rule. Params: `lists` (1 to 4: `{ id?, label?, columns?, sorted_by?, places?, rows }`), `marks?` (`{ id, list?, after?, label, holds: "place"|"row" }`, a line under the row `after`, or above the first; "place" stays after so many records, "row" after that row), `acts?` (at most 8), and for all lists `columns?`, `sorted_by?`, `places?` (number the records), `lie?`, `first?` (with `lie`: the number of the first place, 0 by default, 1 for places one counts), `row_word?` ("row"). Row: `{ id, cells: [1 to 4], count? (one line stands for n records), more? (records not shown), tone? (watch, compared, grey, wrong), full? }`; at most 24 rows, those put in included. Act: `{ id, label, do, say?, done? (already happened: no button), needs? (an act or a pick), pick? (of the acts that share it only one is pressed) }` and by `do`: `read` `{ list?, skip+take | after (a mark or row)+take | find: { column: value or [values] } | rows: [ids], tag?, keep? }`; `walk` `{ list?, to?, keep? }` with `keep: { n, largest|smallest: column, if?: { column: value }, label }`; `insert` `{ list?, at? ("top", "end" or a row id: before it), rows (each may name its own `list` and `say`), one_by_one? }`; `remove` `{ row }`; `move` `{ mark, after?, mark_label? (what the line says once there) }`; `fill` `{ rows }`. A `find` that names the first `sorted_by` column jumps to where it begins and reads one past the end. `opens: "answered"` on an act puts its button to sleep until the screen's question is answered or skipped; on a row it shows "?" until then. Task vars: `last`, `looked`, `found`, `empty`, `twice`, `missed`, `rows`, `did_<act>`. `rows` needs the app release that has it. Trial blocks: `linux/in/mac/rows/blocks.json` in the authoring folder.


```json
{ "type": "visual", "id": "v-dns-copy", "widget": "lanes", "title": "One answer, kept for 300 s", "goal_md": "Drag the line to when a laptop asks.", "alt": "A clock from 09:41 to 09:49. The resolver keeps a copy from 09:42 to 09:47.", "tasks": [],
  "params": { "from": "09:41", "to": "09:49", "clock": true,
    "lanes": [{ "label": "Resolver's copy", "bars": [{ "from": "09:42", "to": "09:47", "label": "copy kept: TTL 300 s", "tone": "watch" }], "moments": [{ "at": "09:42", "label": "walks the chain" }] }],
    "lines": [{ "at": "09:47", "label": "the copy runs out" }],
    "probe": { "label": "a laptop asks", "lane": "Resolver's copy", "start": "09:44", "from": "09:42", "to": "09:49", "every": 10,
      "says": [{ "from": "09:42", "to": "09:47", "md": "**Answered from the copy.** No walk." }, { "from": "09:47", "to": "09:49", "md": "**The copy has run out.**" }] } } }
```

```json
{ "type": "visual", "id": "v-copies", "widget": "quorum-boxes", "title": "Three copies of Nia’s page", "goal_md": "Tap the copies and watch what the tablet hears.", "alt": "Three copies of a page number, with keys to choose which got the save and which the read asks.",
  "params": { "copies": ["A", "B", "C"], "old": "40", "new": "72", "saved": ["A", "B"], "asked": ["A"], "hears_label": "The tablet hears" },
  "tasks": [{ "id": "t1", "prompt": "Make the tablet hear only 40, with two copies saved.", "when": { "all": [{ "var": "saved", "op": "==", "value": 2 }, { "var": "hears_old", "op": "==", "value": 1 }, { "var": "hears_new", "op": "==", "value": 0 }] }, "aha_md": "The one copy without the save was the one asked." }] }
```

```json
{ "type": "visual", "id": "v-three-rules", "widget": "shard-boxes", "title": "The same ten accounts, three rules", "goal_md": "Switch the rule and watch each account move to its shard. Then ask for some accounts.", "alt": "Ten accounts, 101 to 110, as chips in six boxes, the shards. A switch places them by range, by a hash or with a directory, and questions show how many shards are asked.",
  "params": { "boxes": ["1", "2", "3", "4", "5", "6"],
    "chips": ["101", "102", "103", "104", {"id": "105", "note": "Harbour"}, "106", "107", "108", "109", "110"],
    "rules": [
      {"id": "range", "label": "By range", "how": "Runs of neighbouring numbers, two accounts to a shard.", "without": ["6"], "holds": {"1": ["101", "102"], "2": ["103", "104"], "3": ["105", "106"], "4": ["107", "108"], "5": ["109", "110"]}},
      {"id": "hash", "label": "By hash", "how": "A sum on the account number picks the shard. (These results are made up.)", "without": ["6"], "holds": {"1": ["102", "108"], "2": ["104", "106"], "3": ["101", "110"], "4": ["105", "109"], "5": ["103", "107"]}},
      {"id": "directory", "label": "With a directory", "how": "A list says where each account is. Harbour has been moved to a new shard 6.", "holds": {"1": ["101", "106"], "2": ["103", "108"], "3": ["102"], "4": ["107", "110"], "5": ["104", "109"], "6": ["105"]}} ],
    "questions": [{"id": "span", "label": "Accounts 101 to 104", "chips": ["101", "102", "103", "104"]}, {"id": "harbour", "label": "Harbour’s lines", "chips": ["105"]}] },
  "tasks": [
    {"id": "t-span", "prompt": "Ask for **accounts 101 to 104** under all three rules. Which asks the fewest shards?", "when": {"all": [{"var": "question", "op": "==", "value": "span"}, {"var": "tried", "op": ">=", "value": 3}]}, "aha_md": "By range they are neighbours, so 2 shards answer. The hash and this directory scatter them over 4."},
    {"id": "t-harbour", "prompt": "Ask for **Harbour’s lines** and find the rule where Harbour shares its shard with nobody.", "when": {"all": [{"var": "question", "op": "==", "value": "harbour"}, {"var": "alone", "op": "==", "value": 1}]}, "aha_md": "Only the directory can promise that: you choose the line, the sum does not."} ] }
```

```json
{ "type": "visual", "id": "v-hash-ring", "widget": "hash-ring", "title": "Add a cache server", "goal_md": "Switch server **D** on and watch which keys move.", "alt": "…",
  "params": { "size": 360, "compare_mod": true, "servers": [{ "id": "a", "label": "A", "pos": 40 }, { "id": "b", "label": "B", "pos": 160 }, { "id": "c", "label": "C", "pos": 280 }],
              "spare": [{ "id": "d", "label": "D", "pos": 220 }], "keys": [{ "id": "k1", "label": "u1", "pos": 12 }, …] },
  "tasks": [{ "id": "t1", "prompt": "Switch server D on. How many keys move?", "when": { "all": [{ "var": "added", "op": "==", "value": 1 }] }, "aha_md": "Only the keys between B and D move." }] }
```

Any lesson can be seen in the app at `?dev=1#/dev/desk/<topic>/<screen>`; `app/core/demo-pictures.js` and `app/core/demo-lesson.js` hold complete, gate-passing examples.

---

**A practice interview with a clock** (`round`, screen lessons only). The learner speaks aloud at a table with paper; the app is the interviewer. It takes the whole window. Each card arrives at its minute with a movement and a soft sound, the learner says when a step begins (space) and when the first box stands (B), and the app keeps the minutes. The same block can be read as a conversation instead: every card, no clock. The sample is the news feed:

```json
{ "type": "round", "id": "rd-news-feed", "title": "News feed", "minutes": 45,
  "steps": [["Questions", 5], ["Numbers", 5], ["Calls and records", 5], ["The drawing", 10], ["The deep part", 15], ["The end", 5]],
  "deep": "The deep part",
  "cards": [
    { "at": 0, "md": "Perch is an app in which people follow one another and post a few lines, often with a photo. When you open it, you see the newest posts of the people you follow. That page is called the feed. Design it.\n\nYou have 45 minutes. What do you want to know?" },
    { "at": 4, "md": "Here is what I can tell you. What isn't there, decide yourself, and say it aloud.",
      "blocks": [
        { "type": "table", "head": ["", "What I know"],
          "rows": [
            ["People", "50 million accounts. 10 million open the app on a day, about 8 times each"],
            ["Follows", "everybody follows 200 others on average, and has 200 followers on average"],
            ["Posts", "5 million a day, up to 1 KB of text, every second one with a photo"],
            ["Evenings", "three times as busy as the average"],
            ["Order", "newest first, nothing clever"],
            ["On opening", "the first 20 posts, within half a second"],
            ["How fresh?", "a few seconds late is fine"],
            ["Not today", "comments, likes, messages, search, advertising"] ] },
        { "type": "table", "head": ["One machine", "What we plan for it"],
          "rows": [
            ["Database", "3,500 queries a second, 1.4 TB"],
            ["Keeps everything in memory", "100,000 small reads or writes a second at its limit; we plan for 70,000"] ] } ] },
    { "at": 20, "md": "Somebody who sat here before you said: \"Keep nothing ready. When a person opens the app, ask the database for the newest posts of everybody they follow.\" Would you do that here? And how do you know?" },
    { "at": 29, "md": "One of our authors has 30 million followers. She has just posted a photo of her breakfast. What happens in your design?" },
    { "at": 36, "md": "Somebody posts a photo of their child's birthday. On the table lies an invitation, and one can read their address on it. After a minute they see it and delete the post. An hour later a friend rings: \"I can still see it.\" Where could it be coming from? And what do you change?" } ] }
```

| Field of `round` | | |
|---|---|---|
| `type` | required | `"round"` |
| `id` | required | `rd-…`, unique in the lesson. The learner's rounds are kept under it, so never change it |
| `title` | optional | a short name, shown on the block and in the room. Give one when the lesson holds several rounds |
| `minutes` | required | a whole number from 5 to 120 (15, 20, 30, 45) |
| `steps` | optional | 2 to 8 of `[name, planned minutes]`, different names (up to 40 characters), adding up to `minutes`. Leave it out for a short prompt: then there is no *next step* button and no step bar afterwards |
| `deep` | optional | the name of the step that is the deep part, spelled as in `steps` |
| `from` | optional | who speaks, where it is not the interviewer (`"Kaya"`, up to 60 characters). The card's heading, *Read it as a conversation* and the review use it |
| `cards` | required | 1 to 12, in order of their minutes |
| `cards[].from` | optional | who speaks on this card, where it is somebody else than `from` says: `{ "at": 0, "from": "Dr Moll", "md": "…" }` |
| `cards[].at` | required | a whole minute. The first card is at 0, each later one is later, the last is before `minutes` |
| `cards[].md` | required | only what is said (by the interviewer, or `from`), in Markdown (a string or a list of paragraphs) |
| `cards[].blocks` | optional | up to 3 tables: `{ "type": "table", "title"?: "…", "head"?: ["…"], "rows": [["…"]] }`, every cell a string |

The first card that has a table counts as the facts card. Once it has arrived, the learner gets it back with one key (F) for the rest of the round. A card is read from an arm's length while talking, so keep it short. The news feed's two tables fill a laptop window; a longer card scrolls. Don't write "Interviewer:", "go to the next screen" or "set an alarm": the page and the app do that. On a screen whose only block is a round, with words and a `turn` of its own, the words stay on the left, the question takes the right, and the round is one line over it. Nothing on the page says how many cards there are or when they come, so the screen's own words shouldn't either. A lesson can hold several rounds, on one screen or on several; each is kept by its own `id`.

**What came of it** (`round-review`), on the round's screen or a later one. First the learner alone against the plan:

```json
{"type": "round-review", "id": "rr-feed-own", "of": "rd-news-feed", "show": ["steps", "first-box", "cards"], "ask": 12}
```

Then, on a later screen, the same beside other people:

```json
{ "type": "round-review", "id": "rr-feed-others", "of": "rd-news-feed", "show": ["steps", "first-box"],
  "others": [
    ["Dov", [3, 2, 13, 14, 13, 0], {"box": 1, "deep": 32}],
    ["Lotte", [4, 12, 5, 10, 14, 0], {"box": 21, "deep": 31}],
    ["Noor", [4, 5, 5, 11, 16, 4], {"box": 14, "deep": 25}] ] }
```

| Field of `round-review` | | |
|---|---|---|
| `type` | required | `"round-review"` |
| `of` | required | the `id` of a round on this screen or an earlier one of the same lesson |
| `id` | optional | `rr-…` |
| `title` | optional | a short heading over the review |
| `show` | optional | any of `"steps"` (bars, table of minutes, *what were you in at minute 12?*), `"first-box"` (minute of the first box and of the deep part), `"cards"` (which step each card fell into). All three without it |
| `ask` | optional | the minute the review asks about, from 1 to `minutes` − 1; 12 without it. Where an earlier review of the same round has asked *what were you deciding there?*, a later one asks only if it has `ask` |
| `others` | optional | up to 4 of `[name, [minutes, one per step], {"box"?: minute, "deep"?: minute}]`. 0 for a step never reached. Only for a round with steps |

Other people appear only in a block that names them. A second run of the same round stands beside the first, each with its date. A *first box* never marked is left out. Where a pause has moved a card, the review says where it falls in a recording left running. No step is ever called long or late. Without a run the block says so and shows the plan and the others.

**A unit with no test.** When the mock interviews are the test, the unit file says `"test": false`. No test is planned, shown or promised, and lint L7 (a sealed pool for each idea), L16 (two forms) and the Referee's form rows ask nothing of it. Everything else still holds: a worked example and practice for every idea.

## 0c. The end of a unit: the last session with the teacher

A unit test goes lesson by lesson in course order: a few questions, then something the learner writes. Two fields say how, and both are optional:

- `"unit_test": "write" | "read"` in `topic.json`. `write`: the lesson teaches a skill, so it ends in one thing to write or mend. `read`: it is an understanding, so it ends in questions only, and that is complete. Without it, a lesson in `code` mode that has a task ends in writing.
- `"pick": true` on a sealed item (forms A and B): this is what the paper asks. Up to 2 questions before a task, 3 for a `read` lesson; one code item per form is the task (`use` `test` or `lab-check`, both serve). Without picks the app takes one question per idea the task does not cover, harder ones first.

A picked question must never show or give away the lesson's writing task. Pick what catches a belief the lesson names; keep "What does this print?" where it catches a real false belief, and prefer a decision or a spot where it does not. `tools/apply-picks.mjs` puts an author's choices into the content without changing anything else in the files. `est_seconds` is what the learner is told before the start, so guess it for a slow reader, the reading of the task included. A unit whose work happens on the learner's own computer asks them to decide and diagnose, never to pretend in the browser.

Passing: a writing lesson passes when its task passes every check and at most one question is wrong; an understanding lesson when at most one is wrong (none of two). A lesson's second try uses form B's task, and form B's questions.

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

**Unit numbers.** The app numbers a unit by its position in the course (`course.json` `stages[].units`, in order, from 1): the course page, the unit page, the outline and lesson labels such as `2.1` all agree. The number in a unit's id is only a name, so `sd-u0a-find-the-server` and `sd-u0b-talk-to-the-server`, the first two units, show as Unit 1 and Unit 2. To renumber, reorder `units`; never rename a unit id for it.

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

**The first sentence of `solution_md` names the idea** ("A negative index counts from the end."). After a test, the result page shows that sentence after "Look at:", on its own, so it must make sense without the question's own numbers. There is no separate field for it.

- **Kinds:** `mcq` (exactly one correct), `multi` (≥ 1 correct), `numeric` (`value`, `tolerance`, optional `unit`), `order` (`sequence` lists every option id), `short` (rubric + `pass`). A predict-the-output item is an `mcq` or `numeric` with a `code` snippet. A typed text answer (`predict_output` with a string `value`) is compared as one string (outer and repeated spaces do not count): where more than one way of typing it is right, list the others in `answer.accept` (`{"value": "pip install -e .", "tolerance": 0, "accept": ["python -m pip install -e ."]}`).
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

**A project of words goes step by step** when both texts are cut at the same headings. In `prompt_md` each step begins a paragraph with `**Step N. Title**` or `**Part N. Title**`, numbers rising; `answer_md` has a paragraph beginning with the same word and number (`**Step 1. Title**` or `**Step 1: …**`) for **every** step, in the same order. The learner then writes under one step and compares with that step's answer only, so:
- each step's answer must make sense to somebody who has seen none of the later steps, and give nothing of them away;
- what stands before the first answer heading is shown only at the end, with the whole answer (never put a needed fact or drawing there);
- what stands before the first step in `prompt_md` is "What you know", one press away from every step;
- a paragraph after the last step that begins `**If you …` is an extra: it is shown at the end;
- `checklist` comes at the end.

Where one step has no answer of its own (`**Steps 1 to 3**` does not count) the project stays one page with one answer, and `validate` says which steps as a note.

**The last page** (`closing_md` on a unit's `capstone`, optional): a few words for the end of a course. It opens as a page of its own once the learner has finished the project **and** seen its good answer (pressing Finish with the answer open turns to it), and the finished project page keeps a link to it. No question, nothing to press but the way back. Begin with one bold line, which becomes the page's heading; write it warm and short. Put it here and not at the end of `answer_md`, which people open halfway through.

```json
"capstone": { "prompt_md": "…", "uses": ["…"], "answer_md": "…",
  "closing_md": "**You can stop here.**\n\nThe first program you wrote here added up numbers that you typed into it. …" }
```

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
