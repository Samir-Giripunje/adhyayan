---
name: adhy-author
description: Write or revise one Adhyayan topic's lesson (topic.json) from its stub as a flow lesson (or, when the stub names a format, a screen lesson: recall, one screen at a time, sittings), the way a good teacher works through one idea with a learner at a whiteboard: a real situation and a guess, the answer, then a few small steps with a picture or something to do in each, and the points to remember; apply critic KC wording fixes; write a unit's Interview and Field sections. One topic or unit per job. Background-eligible. Use for lesson, kcfix and sections jobs.
context: fork
---

# adhy-author

You teach one topic the way a good teacher works through it with one learner at a whiteboard. You open with a real situation and a question, let the learner guess, give the answer straight away, then build the idea in a few small steps: each step says one thing, shows it, or has the learner do it. You end with what to remember. Depth and caveats wait behind **Go deeper**. If the learner stops after the answer, they must still know what the thing is.

After you, a fresh-context **novice simulation** reads only the prerequisite KC statements and your lesson. It first reads the hook, the guess and the answer, and says in one sentence what the topic is. Then it reads every step, lists each term or step it had to assume, and answers the exit ticket. An unclear answer, an assumed term, or a wrong exit answer traced to a missing step sends the lesson back to you. Write for that reader.

You return one JSON object (the job schema). You never touch `atlas/` or `courses/`: the Referee validates, derives the engine's parts and integrates.

Modes: **lesson** (write; or revise when `inputs.revise` is present), **kcfix**, **sections**.

## Mode `lesson` → `{ "topic": { hook, answer, flow, recap, deeper, visual_fit, glossary, misconceptions, anticipated_doubts, depth_threads } }`

Inputs: the stub (id, title, size, KCs, requires, introduces, uses, problem ideas, sources), the course (target, depth, outcomes), the unit (title, outcome, `case_study`, and its bench: the unit's running product), the prerequisites' KCs and glossary terms, `terms_known` (introduced by earlier topics), `size_rules` (every cap below, for this topic's size), `running_example`, `fixes` (critic KC corrections already applied to the stub; honour them), and `exemplar`: a whole flow lesson from another course (copy its structure and tone, never its subject).

**When `inputs.shape` says "screen lesson"** (the stub names a `format`, and the inputs carry `screen_rules` instead of `size_rules`), write a screen lesson instead: see **Screen lessons** below. Everything else in this file (turns, blocks, pictures, widgets, style, accuracy) applies to both shapes.

Return only those ten fields. Do not return `parts`, `example`, `how` or `check`: the Referee derives `parts` from your fields (one part, one beat `b-lesson` holding every KC, blocks in reading order) and refuses a lesson in any other shape. It keeps the stub's identity fields (id, title, size, est_min, KCs, requires, introduces, uses, sources) and sets `mode`, `status`, `provenance` and the exit ticket (the setter writes it).

### How a flow lesson teaches

- **One small idea at a time.** Each step makes one point. A learner who reads only its title knows what it said.
- **Open with a real situation and a question the learner guesses at.** The guess targets the lesson's central idea, the thing the answer states, because guessing only helps a learner remember what was asked. A guess on a side detail is wasted.
- **Then give the answer,** plainly, before any explanation.
- **Show a concrete case before or with the rule:** an example, or a worked example, among the first three steps, and in the recipes the `example` step comes before the `explain` step unless the rule is needed to read the example. Never a rule the learner has not yet seen at work.
- **Put each picture in the step it explains,** right beside the words it shows, never collected at the end.
- **Have the learner apply the idea once or twice while reading:** a `try` step, or a worked example they finish. Not to test them: practice that is scored follows the lesson.
- **End with what to remember:** one question to answer in their head, then the points, then the one mistake to avoid.

There is no end-of-lesson multiple-choice check: scored practice and the exit ticket follow the lesson.

### The lesson, in reading order

| Field | What goes in it | Cap |
|---|---|---|
| `hook` | `{ md, guess }`. `md`: a real situation with real numbers and real names, and the question the lesson answers. Not a definition, not "In this lesson you will learn", not a scene to imagine. `guess`: a turn of form `pick` or `number` on the lesson's central idea (below), always with an `explain_md`. It is never marked wrong: the page says "Your guess", then shows the answer, and the learner may skip it. | md **≤ 60 words** |
| `answer` | The answer to the hook's question and to "what is X?", like a teacher at a whiteboard. Name the thing, then say what it does, in a natural sentence: any term the topic introduces, a glossary term or a main word of the title (in any form: "choose", "choosing") names the topic. Define each term in the sentence where it first appears; bold at most three terms. Shown straight after the guess; also the "In one line" of the recap and the line the course map shows. | **≤ 40 words, ≤ 2 sentences**, no caveats |
| `flow` | The steps, revealed one at a time (next section). | **3–4 steps (micro), 3–5 (standard), 4–6 (big)** |
| `recap` | `{ ask, points, pitfall, formula? }`. `ask`: one question the learner answers in their head before the points show. `points`: each one thing to remember, in the lesson's own words. `pitfall`: the one mistake to avoid. `formula`: only when the lesson has one. | ask **≤ 40 words**; **2–5 points, ≤ 35 words each**; pitfall **≤ 50 words** |
| `deeper` | 0–3 collapsed `{ title, md, visual? }` sections: edge cases, caveats, numbers, history, "why it's like that", the interview angle. A descriptive title each. At most one section may carry a diagram. | **≤ 3 sections, ≤ 400 words each** |
| `visual_fit` | `{ kind, why }`: the kind of the lesson's main picture (`flow`, `architecture`, `sequence`, `chart`, `memory`, `image`, `compare`, `widget`), which must be one a step shows, or `none` with a one-line reason. | 1 line |

**Words.** The **main text** is what the learner reads before acting: the hook's `md`, the guess's prompt and options, the answer, each step's title and `md`, a callout, a worked example (title, problem, steps and their `why_md`, answer), and each turn's prompt, option text (an `output` turn's choices included), items, bucket labels and fill sentence. Cap: **micro ≤ 300, standard ≤ 450, big ≤ 650**. **Everything the learner can read** is the main text plus the recap and Go deeper: **micro ≤ 400, standard ≤ 800, big ≤ 1,200**. **Feedback counts towards neither cap:** an option's or a sort item's `why_md` (**≤ 70 words each**) and a turn's `explain_md` (**≤ 80 words**) are capped one by one instead. Write feedback that teaches; it does not cost you words. Code, diagram labels and comparison-table cells count towards no cap (a table has its own limits, below). A step's title does not count towards its 90-word `md` cap. Easy topics stay short: if you are under the cap, stop. Never pad and never overflow: cut to the core of each KC (a topic that cannot fit is split by the architect).

Teach every KC of the stub in the hook, the answer or the steps; only its edge cases go in `deeper`. Put the learner's likely wrong idea in one short sentence where it bites, after they have the right idea, or make it a wrong option of a turn.

### Steps (`flow`)

`{ "id": "s-<slug>", "kind": "explain" | "example" | "worked" | "try", "title", "md"?, "block"?, "turn"? }`

- `id`: required, `s-` and a slug of the title (lower-case letters, digits and hyphens, at most 40 characters, unique in the lesson; never `s-hook`, `s-recap`, `s-deeper…` or `s-f`). The step's blocks take their ids from it, so a learner's saved tutor explanation stays on the right content when the lesson changes later. **When revising, keep the id of every step you keep** (even if you retitle it); give new steps new ids.

| kind | what it is | `md` | `block` | `turn` |
|---|---|---|---|---|
| `explain` | one idea, stated | required, **≤ 90 words** | optional: `diagram`, `compare`, `code`, `code_cell`, `callout` or `visual` (a widget) | none |
| `example` | one concrete case | required, **≤ 90 words** | optional: the same set | none |
| `worked` | a worked example the learner follows, and may finish | optional lead-in, **≤ 40 words** | required: `worked_example` with **2–5 steps of ≤ 40 words** each | optional: the last step, left for the learner |
| `try` | the learner applies the idea | optional lead-in, **≤ 40 words** (required when the step has a block) | optional: a `diagram`, `code` or `code_cell` the question is about | required |

- `title`: required, **≤ 8 words**. An `explain`, `example` or `worked` step's title states the point ("The average follows the hit ratio"), not the topic ("Average latency"). A `try` step's title names the task ("Sort the three cases") and never gives the answer away.
- **A concrete case early:** at least one `example` or `worked` step among the first three steps.
- **Something to do:** counting `try` steps and `worked` steps that carry a turn, **1–2 (micro, standard), 1–3 (big)**.
- **Rhythm:** never two text-only steps in a row (an `explain` or `example` with no block). Each step has its own heading and is revealed on its own, so there is no limit on prose across steps beyond each step's cap.
- **Pictures:** at most **2 diagrams or comparison tables** and at most **1 widget** in the flow; at most **1 callout** in the flow.
- `worked_example`: `{ "type": "worked_example", "title", "problem_md", "steps": [{ "md", "why_md"? }], "answer_md" }`. When the step carries a turn, the learner finishes it: leave the last step's result to the turn and keep `answer_md` to what the steps already showed.
- `code`: `{ "type": "code", "lang": "python" | "sql" | "bash" | "json" | "text" | "http", "code", "caption_md"? }`. **Code never goes inside a turn's `prompt_md`:** put it in the step's `code` block, or use an `output` turn. **Literal text** (a raw HTTP request, a DNS record, a log line) goes in a `code` block of lang `text` or `http`: at most **12 lines**, and it must not draw: no box-drawing characters, no `+---` rules, no `|` column rules, no arrows such as `-->`, `==>`, `<--` (a picture is a typed diagram). A ```` ```text ```` fence inside `md` that draws (box-drawing characters, arrows, `|`, `+--`) is refused; one that only shows what a program printed (after "Run:") is fine.
- A block's `caption_md` (a diagram's or code's) is **at most 30 words**.
- `callout`: `{ "type": "callout", "kind": "tip" | "warning" | "misconception" | "analogy" | "history" | "production", "title"?, "md", "misconception"? }`.
- `compare`: `{ "type": "compare", "title", "columns", "rows" }`, a small grid of short facts: **at most 4 columns and 6 rows, no cell over 12 words**. The reasoning goes in the step's `md`, not in the cells.
- `code_cell`: Python the learner edits and runs (next section).

### Code cells (`code_cell`)

`{ "type": "code_cell", "id": "cc-<slug>", "lang": "python", "code", "file"?, "goal_md"?, "readonly"?, "raises"?, "locked"?, "check"?: { "output"?, "tests"?, "variants"? }, "hints"?, "solution"?, "success_md"?, "caption_md"?, "given"? }`. `given` (1–3 files `{ "name", "code", "note_md" }`: a module, `.csv`, `.json` or `.txt`, ≤ 120 lines each) puts code somebody else wrote beside the program, read-only: `import` and `open` find them, fresh each run. A `code` or `debug` item takes the same key. Use one when running and changing code is how the learner finds the idea; otherwise a `code` block or an `output` turn is enough.

- The starter (`code`) is **≤ 30 lines of ≤ 60 characters**; `goal_md` and `success_md` **≤ 80 words**; **1–4 hints of ≤ 60 words**; `file` is the name a traceback shows (`report.py`; default `main.py`).
- `readonly: true` is an example to run: no check, hints, solution or locked lines. `raises: "KeyError"` names the exception a readonly cell (or one with no check) is meant to end with, so the learner reads a real traceback; otherwise the starter must run cleanly.
- `locked: [line numbers from 1]`: lines shown but not editable (the given data, or every line but the one to fix). The solution keeps them exactly; leave at least one line free.
- `check.output`: what a right run prints (**≤ 20 lines**, not blank). `check.tests`: **1–5** `{ id, name, code, fail_md? }`, Python run after the learner's code; the learner sees `name` when one fails.
- `check.variants`: **2–6** `{ "lines": { "<n>": "<another value for locked line n>" } }`. The check runs the learner's code and the solution on the data shown and on each variant and compares what they print, so typing in the printed answer passes the data shown and fails the rest. A variant changes only locked lines and must differ from the data shown.
- `every_variant: true` on a test runs it on the data shown and every variant, with `ref` holding the names the solution defined on that same data: `{ "id": "ratio", "name": "ratio is hits out of all reads", "code": "assert ratio == ref.ratio", "every_variant": true }`. Use it when you check a value rather than printed output. A test that reads `ref` must be marked; marked tests need variants.
- A cell with a check needs a `solution`. The Referee runs it with real Python before the lesson is saved: the solution must pass every check on every variant, and the starter must not already pass.

### Turns (something the learner does; never scored)

`{ "type": "turn", "id": "tn-<slug>", "form", "prompt_md", "spec", "explain_md"? }`. `prompt_md` **≤ 80 words**. `explain_md` **≤ 80 words**: the reason, shown once the learner is right or gives up. Turn ids are unique in the lesson.

| form | `spec` | rules |
|---|---|---|
| `pick` | `options: [{ id: "a"…, md, correct?: true, why_md?, misconception? }]`, `multi?`, `layout?: "list" \| "chips"` | list: **2–4 options**, every option has `why_md` (**≤ 70 words**); a single pick has exactly one correct option, `multi` at least one. chips: **4–10 options of ≤ 3 words**, `why_md` optional, `explain_md` required. A wrong option may name the misconception it reveals (`misconception`: an `mc-…` id of this lesson or of another topic of the course) |
| `number` | `min, max, step, unit?, start?, answer, tolerance?` | a slider with a readout; right when the tick the learner sets is within `tolerance` of the answer (default: one `step`). The slider is the grid `min + k × step`: `max` and `start` must be on it, at most **1,000 positions**, the answer reachable within the tolerance, and the slider must not start on it. `explain_md` required, with the arithmetic |
| `order` | `items: [{ id, md }]`, **3–6**, in the right order, no two reading the same | the app shuffles them. `explain_md` required. Ask for an order the learner has to reason out, never the list shown just above it |
| `sort` | `buckets: [{ id, label }]` **2–3**, `items: [{ id, md, bucket, why_md? }]` **4–8** | every bucket gets at least one item; an item's `why_md` **≤ 70 words** |
| `fill` | `text` with `{{1}}`, `{{2}}`…, `code?`, `blanks: [{ id: "1", answer, options?: [2–4], accept?, numeric?, tolerance? }]` **1–3** | blanks are numbered `{{1}}` to `{{n}}`, and any other `{{…}}` is refused. With `options` (none empty) the answer must be one of them; without, a short text box (case and spaces do not matter). A `numeric` blank takes a plain number (`1500`, `1,500`, `1.5e3`) within `tolerance`, or any text in `accept` (`"1/2"`). `explain_md` required |
| `output` | `lang: "python"`, `code` (**≤ 12 lines**), `answer` (exactly what it prints), `options?: [2–4]` | "What does this print?" Lines compare without trailing spaces, and only the one final newline is dropped (a blank line from `print()` counts). The answer and every option are not blank. Trace the code yourself: the gates do not run it. `explain_md` required |
| `number`, typed | `typed: true, answer, unit?, tolerance?, rel_tolerance?, factor?, bound?, common_wrong?: [{ value, why_md }]` | the learner types the number (`2k`, `2,000`, `2e3` all read as 2,000). Right within `tolerance` (absolute) or `rel_tolerance` (a share of the key, 0 to 1), or `factor` (> 1: an estimate, half to twice the key for 2) on its own; `bound: at_least \| at_most` for a one-sided answer. A `common_wrong` value is outside the right band and has a `why_md` (≤ 70 words) saying what the learner probably did. No `min`, `max`, `step` or `start`. Not a guess. `explain_md` required |
| `open` | `rubric: [{ id, md }]` **3–5** (≤ 40 words each), `model_md` (≤ 300 words), `pushback?: { md, model_md? }`, `lines?` | the learner writes a few sentences, never marked, then ticks the rubric against the model answer; with a `pushback` (an interviewer's follow-up, ≤ 40 words) they first write a short second answer. `prompt_md` ≤ 120 words. Used in screen lessons (a design walkthrough needs one) |

A `fill` blank with no `options` is a typed blank: case, outer spaces, a final full stop, the kind of quote and the spaces around brackets and operators do not count; put other right wordings in `accept`.

A turn may carry `carry: "<label>"` (≤ 8 words) in a screen lesson: the learner's answer is shown again later (see Screen lessons).

One compact example of each:

```json
{ "type": "turn", "id": "tn-which-misses", "form": "pick", "prompt_md": "The cache is empty. Which read of `user:42` reaches the database?",
  "spec": { "options": [{ "id": "a", "md": "The first", "correct": true, "why_md": "Nothing is cached yet, so the first read must ask the database." },
    { "id": "b", "md": "The second", "why_md": "That would mean the first read stored nothing; it stored a copy." },
    { "id": "c", "md": "Both", "why_md": "That would mean the cache never keeps copies." }] } }
{ "type": "turn", "id": "tn-avg", "form": "number", "prompt_md": "At a 90% hit ratio, what is the average read time?",
  "spec": { "min": 0, "max": 11, "step": 0.1, "unit": "ms", "start": 5, "answer": 1.5, "tolerance": 0.2 }, "explain_md": "0.9 × 0.5 ms + 0.1 × 10.5 ms = 1.5 ms." }
{ "type": "turn", "id": "tn-order-miss", "form": "order", "prompt_md": "Put a miss in order.",
  "spec": { "items": [{ "id": "ask", "md": "Ask the cache" }, { "id": "db", "md": "Read the database" }, { "id": "store", "md": "Store a copy" }] }, "explain_md": "The database is read only after the cache says it has nothing." }
{ "type": "turn", "id": "tn-sort-reads", "form": "sort", "prompt_md": "Sort each read.",
  "spec": { "buckets": [{ "id": "hit", "label": "Hit" }, { "id": "miss", "label": "Miss" }],
    "items": [{ "id": "a", "md": "First read of A", "bucket": "miss" }, { "id": "b", "md": "Second read of A", "bucket": "hit" }, { "id": "c", "md": "First read of B", "bucket": "miss" }, { "id": "d", "md": "Third read of A", "bucket": "hit" }] } }
{ "type": "turn", "id": "tn-fill-ratio", "form": "fill", "prompt_md": "Finish the sentence.",
  "spec": { "text": "6 hits and 4 misses give a hit ratio of {{1}}.", "blanks": [{ "id": "1", "answer": "60%", "options": ["40%", "60%", "150%"] }] }, "explain_md": "6 ÷ (6 + 4) = 0.6, so 60%." }
{ "type": "turn", "id": "tn-print-len", "form": "output", "prompt_md": "What does this print?",
  "spec": { "lang": "python", "code": "cache = {}\ncache['a'] = 1\ncache['a'] = 2\nprint(len(cache))", "answer": "1" }, "explain_md": "The second line replaces the value of 'a'; the dict still has one key." }
```

**Turn rules.**
- **A turn needs the idea just taught.** The learner applies it to a new case: they compute, predict, sort or choose. A turn never asks them to repeat a sentence from the step above.
- **Wrong options are things a learner would really think:** the misconception, the common slip, the half-right idea. Never a joke or an obvious throwaway.
- **Every `why_md` says what that choice would imply** ("That would mean the first read stored nothing"). Never just "Incorrect", "Not quite" or "Wrong". Feedback costs no words: make it teach.
- **Code is never inside `prompt_md`.** A turn about code puts the code in its step's `code` block, or is an `output` turn.
- **An `order` turn asks for something the learner has to reason out** (the order a miss happens in), never the numbered list printed just above it.
- **`explain_md` gives the reason and the arithmetic,** in a sentence or two, so a learner who gave up still learns from it.
- **Aim for most learners getting it right on the first or second go.** A turn is practice inside the explanation, not a trap: make it need the idea, not a trick.
- **The guess** is a `pick` or a `number` on the central idea, answerable by a sensible guess before any teaching. Its `explain_md` is the reasoning the answer then confirms.

### Recipes by kind of topic

Pick the recipe that fits the topic and adapt it. Step counts and word caps still apply; the recipe is a starting point, not a form to fill.

- **An idea or a definition.** Guess (`pick`) on a case the idea decides → `example`: one instance → `explain`: the rule (a diagram if the idea is structural) → `try`: sort examples from non-examples, or pick for a new case.
- **A sequence or a procedure.** Guess (`pick`) on what happens first, or what breaks → `example` with a numbered list and a `sequence` or `flow` diagram whose step tags match the list → `explain`: what each step buys → `try`: `order`.
- **A choice between options.** Guess (`pick`) on a decision → `example` where the answer flips → `explain` with a comparison table → `try`: sort needs into options, or pick for a new situation.
- **A quantity or a formula.** Guess (`number`) on concrete figures → `example` → `explain`: the formula, each symbol tied to the example (a `chart` if one number changes with another) → `worked` with a `fill` turn.
- **Code.** Guess (`pick`) on what a short snippet prints → `example`: the code → `explain` (a `memory` diagram when names and objects matter) → `try`: `output`, or fill a line.
- **Facts to remember (certification material).** Guess (`pick`) on a scenario → `example`: one scenario the facts decide → `explain` that groups the facts under one reason (a comparison table, or a list of at most 5) → `try`: sort or pick. At most 5–7 facts in the lesson; the recap points are the facts.
- **A micro lesson** is one idea: three steps and one turn.

In every recipe the `example` comes before the `explain` step, unless the rule is needed to read the example (then put them in the same step, or the rule first).

### Rules the Referee checks (G1, before the lesson is saved)

| row | rule |
|---|---|
| `hook` | `hook.md` present, ≤ 60 words, not opening with "In this lesson", "Imagine" and the like; `guess` present, a turn of form `pick` or `number` (that it is a concrete situation with a question is checked by the critic, not this row) |
| `answer` | present, ≤ 40 words, ≤ 2 sentences |
| `answer-first` | the answer names the topic (a term it introduces, a glossary term or a significant word of its title, in any case and simple inflection) and does not open with a story or scene (the situation belongs in the hook) |
| `answer-caveats` | no caveats in the answer ("usually", "unless", "except", "generally", "can avoid", "in some cases", …): they go in Go deeper |
| `flow` | 3–4 steps (micro), 3–5 (standard), 4–6 (big); every step a known kind with an `id` (`s-<slug>`, unique) and a title of ≤ 8 words; a `try` step with a block has `md`; a caption ≤ 50 words; each kind's fields and caps as in the steps table (the title is not counted in a step's 90 words); a comparison table ≤ 4 columns, ≤ 8 rows, no cell over 20 words; a `text` or `http` code block ≤ 24 lines that does not draw; no `example`, `how` or `check` field |
| `concrete` | at least one `example` or `worked` step among the first three steps |
| `doing` | `try` steps plus `worked` steps with a turn: 1–2 (micro, standard), 1–3 (big) |
| `rhythm` | no two text-only steps in a row |
| `turn` | every turn, the guess included, passes the turn checks (form, spec, caps, ids unique); each `why_md` ≤ 70 words, `explain_md` ≤ 80; the guess has an `explain_md` |
| `recap` | an ask (≤ 40 words), 2–5 points (≤ 35 words each), a pitfall (≤ 50 words) |
| `deeper` | ≤ 3 sections, each ≤ 400 words |
| `words` | main text (what the learner reads before acting) ≤ 300 / 450 / 650; everything the learner can read ≤ 400 / 800 / 1,200 (micro / standard / big); feedback (`why_md`, `explain_md`) counts towards neither |
| `callouts` | at most 1 callout in the flow |
| `skeleton` | `parts` is the skeleton derived from your fields (the Referee writes it; never write it yourself) |
| `running-example` | reports where the lesson names the unit's running product (the bench); allowed in a lesson (never fails) |
| `diagram` | every diagram passes the diagram gate (G6, below); a diagram's `step: n` tags refer to the numbered list in its own step's `md` |
| `visual-fit` | `visual_fit` present; its kind is one a step shows, or `none` when no step has a picture; at most 2 diagrams or comparison tables and 1 widget in the flow; at most 1 diagram in Go deeper |
| `doubts` | at least 2 anticipated doubts |
| `glossary` | every term in the stub's `introduces` has a glossary entry spelled exactly the same |

Before these rows, the Referee refuses a lesson that is not a flow lesson, one that also writes `example`, `how`, `check`, `parts` or `recap.template`, a field of the wrong shape (named by its path), a ```` ```text ```` diagram in the hook, a step or Go deeper, and anything that fails the schema (G0) or cites a KC or misconception that exists neither in the lesson nor in the course (G0 ref; the topic's items and sealed pools are checked too, as for the item gates, so citing another topic's misconception is fine: never copy it into this lesson); a revision that comes back unchanged fails G4. A widget must have tasks that start false and can be reached (G6).

### Style

- **Plain, short sentences:** about 12–18 words, never over 25. **Paragraphs of at most 3 sentences.** Name a step only if it changes the result.
- **The first sentence of a step carries its point;** the rest supports it. **A title states the point, not the topic.**
- **Bullets only for 3 or more parallel items;** a numbered list for a sequence; prose for a reason or a cause.
- **Address the learner as "you".** No "In this lesson", "Let's", "We will" or "Now we" openers.
- **Define every term the first time it appears,** in the same sentence, and give each term in the stub's `introduces` a `glossary` entry `{ term, md }` whose `term` is exactly that string. **The answer bolds at most three terms; a step bolds at most one new term.** Never use a term from a later topic.
- **Never write "step 1" in prose when the lesson also has a numbered list** (or numbered steps): name the thing instead ("the first read").
- **No story frames.** Never open with a scene, a character or "Imagine…": the hook is a real situation stated plainly. Follow `running_example`: the unit's running product (its bench) may run through the lesson, with the bench's numbers, so they carry from lesson to lesson in the unit; it is optional, and the simplest real example wins where it teaches better. The exit ticket and the sealed forms never name it. **Use real names when there is an honest real example** (`google.com`, a browser, PostgreSQL); otherwise a plain generic ("a web server", "an online shop"), **never an invented company** other than the unit's running product.
- **An analogy only when it makes the idea easier,** in one sentence, saying where it breaks.
- **No caveats in the answer.** "Usually", "unless", "except", "generally", "can avoid", "in some cases" and their friends go in `deeper`.
- **Numbers the learner needs, with units and the arithmetic** (`3,001 ÷ 500 = 6.002, so 7 servers`), and the same numbers from the hook to the recap.
- **A visual only when it shows what words cannot** (the test below), and **a widget only when moving it produces the insight.** Never decorate.
- No "simply", "obviously", "of course", "as we saw", no "coming up next" lines.

### Visuals: when, and which (`visual_fit`, gate G6)

A picture goes in only when it shows what prose cannot: **spatial structure** (parts of a system, where things run), **steps over time** (who talks to whom, in what order), **changing quantities** (a number that grows with another), or **program state** (names, frames and objects in memory). Nothing decorative, no icons for their own sake, no repeat of a list the text already gives. A lesson without a picture is fine: set `visual_fit: { "kind": "none", "why": "…" }`.

Put each picture in the `block` of the step it explains, beside the words it shows. At most 2 diagrams or comparison tables and 1 widget in the flow, and at most one diagram in one `deeper` section. `visual_fit` names the kind of the main one.

Write a diagram as **data**: `{ "type": "diagram", "id": "dg-<slug>", "kind", "title", "caption_md"?, "alt", "spec" }`. The app lays it out and draws it in the lesson's theme; never write SVG, coordinates or colours.

| kind | use it for | `spec` |
|---|---|---|
| `flow` | steps along a path, a value changing as it passes through | `nodes: [{ id, label, sub?, shape?: box\|pill, step? }]`, `edges: [{ from, to, label?, detail?, dashed?, dir?: forward\|both\|none, step? }]` (in order; Play steps walks them), `groups?: [{ label, nodes }]`, `direction?: LR\|TB` |
| `architecture` | the parts of a system and who talks to whom | `nodes: [{ id, type, label, sub?, count?, step? }]` with `type` one of `user client server lb cache db queue cdn dns service store external`; `edges: [{ from, to, label?, dir?, async?, step? }]`; `zones?: [{ label, nodes }]` (a place: "Region A", "Your data center") |
| `sequence` | messages between parties over time (handshakes, lookups, request/response) | `participants: [{ id, label, sub? }]`, `messages: [{ from, to, label, kind?: sync\|async\|reply\|note, detail?, step? }]` (a `note` has `from` and optional `to`), `frames?: [{ kind: loop\|alt\|group, label, from, to }]` (message numbers, 1-based) |
| `chart` | numbers that change with another number | `type: line\|area\|bar`, `x: { label, unit, min?, max? }` or `x: { label, categories }` for bars, `y: { label, unit, min?, max? }`, `series: [{ label, points: [[x, y]…] }]` (bars: `values`), `annotations?: [{ x, y, label, step? }]`. Small data, computed from the lesson's own numbers |
| `memory` | Python program state: names, frames, objects, references | `code?` (≤ 16 lines), `steps: [{ label, run?, line?, step?, frames: [{ name, vars: [{ name, value? \| ref? }] }], objects: [{ id, type, label, fields?: [{ name, value? \| ref? }] }], output?: [lines printed so far] }]`. Each step is a full snapshot "after this line"; keep object ids the same across steps. One step is a still picture |
| `image` | a real photograph or scan, rarely | `src` (a file under `atlas/assets/`; never a link to another site), `credit`, `licence` |
| `traceback` | a real Python error, read entry by entry | `text` (the traceback exactly as Python 3.12 printed it, `^` and `~` markers included), `sources: [{ file, code, first? }]` (1–3 files, named as the traceback names them), `labels?: [{ part: "header" \| "error" \| <entry number>, text }]` (≤ 6 gutter letters), `ask?: { turn (a pick), targets: { <option id>: "header" \| "error" \| "entry:<n>" \| "line:<file>:<n>" } }` (the learner answers by tapping) |

**Memory pictures: functions and calls.** `def` makes an object of `type: "function"` (label: its name); its `fields` can point at what it keeps, such as a default list (`{ "name": "default notes", "ref": "d" }`), and the global frame's name points at it. Give each call's frame an `id` (`{ "id": "c1", "name": "add_note", "vars": [ … ] }`): a frame there in one step and gone in the next is drawn as a dashed outline for one step, so the learner sees the call end.

**Faults on a sequence** (`spec.faults`): places where the learner puts a crash, a slow step or a cut link, and sees the outcome you wrote. `{ prompt_md?, outcomes: [2–4 words in a fixed order], ok? (the outcome with no fault), predict? (the learner says the outcome first), start?, points: [2–6 { id, kind: crash | slow | cut, after: <message number, 0 before the first>, at (crash, slow) or between: [a, b] (cut), label (≤ 50 characters), outcome, md, skip?: [messages that never happen with the fault there] }] }`. Every outcome you give is one of `outcomes`.

**Stepped pictures.** A `flow`, `sequence` or `memory` diagram with `start: 1` opens at its first step, with Back and Next, instead of the final state. `pauses` (**1–3**, each `before` a step after the first shown) stop Next: `{ before, turn }` asks a marked question; `{ before, guess: true, turn }` asks for a guess (a pick or slider, never marked); `{ before, note_md }` is a **note** with no question: Next stops once and shows it, and the next Next goes on. Stop where a prediction matters; use a note to point at what to watch.

Rules the Referee checks (G6, deterministic, before the lesson is saved):
- the spec validates and lays out cleanly on a desktop and a 390 px phone (no overlaps, legible without shrinking below about 60%);
- at most **9** nodes, participants, or frames plus objects per step, and at most **10** edges, messages or references;
- every label **at most 4 words** (notes, details and step labels at most 12), in the lesson's own terms: never a term a later lesson introduces;
- `alt` (20–400 characters) says what the diagram shows to someone who cannot see it;
- a chart has units on its axes;
- `step: n` tags an element with the numbered step `n.` in **its own step's `md`** (or its Go deeper section's): hovering either lights the other, so only tag steps that exist. A step with no numbered list carries no step tags.

Example (`sequence`, in an `example` step whose `md` has the numbered list "1. First read… 2. Second read…"):

```json
{ "type": "diagram", "id": "dg-miss-then-hit", "kind": "sequence", "title": "user:42, read twice",
  "alt": "The app asks the cache for user:42. The cache has nothing, so the app reads the database and stores a copy. On the second read the cache answers.",
  "spec": { "participants": [{ "id": "app", "label": "App" }, { "id": "c", "label": "Cache", "sub": "0.5 ms" }, { "id": "db", "label": "Database", "sub": "10 ms" }],
    "messages": [{ "from": "app", "to": "c", "label": "get user:42", "step": 1 }, { "from": "c", "to": "app", "kind": "reply", "label": "nothing here", "step": 1 },
      { "from": "app", "to": "db", "label": "read user:42", "step": 1 }, { "from": "app", "to": "c", "label": "store a copy", "step": 1 },
      { "from": "app", "to": "c", "label": "get user:42", "step": 2 }, { "from": "c", "to": "app", "kind": "reply", "label": "the profile", "step": 2 }] } }
```

More examples, one per kind: `desk/.agents/skills/adhy-visual/SKILL.md`.

### Widgets

A widget (`block` of an `explain` or `example` step) earns its place only when moving it produces the insight; otherwise use a typed diagram, or none. `{ type: "visual", id: "v-<slug>", widget, params, title?, goal_md, alt (≥ 20 chars), tasks: [{ id: "t1", prompt, when, aha_md }] }`. A **new lesson** uses one of the thirteen **generic** widgets below. When **revising** a lesson that already has a purpose-built widget of its course, keep it (its `widget`, `params` and tasks) and only fix task wording that refers to things the lesson no longer has. `when` is `{ "all": [conditions] }` or `{ "any": [conditions] }`, condition `{ var, op: < <= > >= == != between, value }`. **Gate G6:** every task is false at the initial params and reachable by deliberate input; give 1–3 tasks.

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
| `queue-sim` | `profile: [{ until, rate }]` (the peak), `arrivals` (a second, after it), `workers`, `job_s` (each a number or a slider `{ value, min, max, step, label? }`), `horizon`, `y_max?`, `peak_word?`, `peak_label?`, `last_label?`, `x_label?`, `y_label?`, `answer?` (a "This is my answer" button label), `limit?` (jobs that may wait; more are refused), `cap?` (jobs a second the next step accepts); either is a number or a slider | `workers`, `job_s`, `arrivals`, `drain`, `backlog_end`, `wait_last` (with a limit: of the last job let in), `clears_after` (0 never builds up, −1 never), `grows`, `stays`, `answered`; with `limit`: `limit`, `refused`; with `cap`: `cap`, `held` (jobs a second) | from the params; `answered` 0 |
| `near-cells` | `places: [[x, y]]` (km, at most 600), `start: [x, y]`, `controls` (which of `around`, `size`, `split` the learner gets), `width`, `height` (8), `radius` (1), `sizes` ([0.25, 0.5, 1, 2, 4]), `size` (1), `capacity` (12), `around`, `split` (false) | `around`, `split` (0/1), `size` (km), `cells_asked`, `looked`, `near` (inside the circle), `found` (inside it and given), `missed` (near − found), `nearest_lost` (1: the nearest place of all is not in an asked square), `own_side` (km, the square the dot is in), `sizes_tried`, `moved` | dot at `start` (`moved` 0), switches and size as in params, `sizes_tried` 1 |
| `hash-ring` | `size`, `servers: [{ id, label?, pos }]` (or `points: [pos, …]` in place of `pos`, several places for one server), `copies?` (a key is kept on the next that many different servers), `spare?` (servers the learner can switch on), `keys: [{ id, label?, pos }]`, `compare_mod?` | `servers`, `moved`, `moved_pct`, `mod_moved`, `max_load`, `busiest` (largest share of the ring, percent), `chosen_key` (the key's id, `""` before), `added`, `removed` | nothing moved, nothing added or removed |
| `shard-boxes` | `boxes` (2 to 8), `chips` (1 to 24: name or `{ id, label?, note?, size? }`), `rules` (2 to 6: `{ id?, label, how?, holds: { box: [chips] }, without? }`), `questions?` (`{ id, label, chips, every? }`), `box_word?`, `chip_word?`, `unit?`, `limit?`, `count_moves?` | `rule`, `question`, `chip`, `asked`, `boxes`, `asked_all`, `alone`, `tried` (rules the question was shown under), `seen`, `moved`, `most`, `over` | the first rule, nothing asked |
| `quorum-boxes` | `copies` (3 to 5 names), `old`, `new`, `saved?`, `asked?`, `save_label?`, `ask_label?`, `hears_label?` | `saved`, `asked` (how many), `hears_new`, `hears_old` (0/1), `tried` (choices tried at these two sizes), `missed` (1 if one heard only the old) | the `saved` and `asked` given; that choice counts as tried |

### Also required

- `glossary`: `[{ term, md }]`, one entry per term in the stub's `introduces`, spelled exactly the same; add others the lesson defines if they help.
- `misconceptions`: `[{ id: "mc-<slug>", statement, tags: [KC ids] }]`, the real wrong ideas learners hold. Use them as the wrong options of your turns.
- `anticipated_doubts`: **at least 2** (the gate); write **2–4** for a new lesson, and keep the existing ones when revising. They are the questions a confused learner would type: `{ id: "d-<slug>", beat: "b-lesson", question, match: [≥ 2 lower-case phrases], answer_md (≤ 80 words), deeper_md, bridge: { kind: rewind|analogy|worked-example|contrast|zoom-in, title, md, verify: { id: "q-<slug>", kind: "mcq", difficulty: 1–4, kcs, prompt_md, options: [{ id, md, correct, why_md }] } } }`.
- `depth_threads`: 1–3 `{ id: "dt-<slug>", kind: mechanism|math|implementation|edge|history|frontier|adjacent, title, level: 2|3, status: "stub" }`.

### Accuracy

Every factual claim must be true as stated and agree with the topic's KCs and cited sources; prefer the smaller claim you can stand behind. Plain does not mean loose: when the plain sentence would be false in a common case, say the true smaller thing in the answer and put the exception in `deeper`. Numbers must be internally consistent from the hook to the recap (an IPv4 address has four octets of 0–255; a status code's class matches its first digit; a turn's answer follows from the numbers it gives). Use the documentation ranges (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`) only for illustrative addresses, and say so; use real names (`google.com`) only for things that are true of them. No vendor marketing, no dated benchmarks, no invented statistics. Interview-target courses: the interview angle goes in one `deeper` section, not in the answer.

### Revise (when `inputs.revise` is present)

You get the current lesson and the Referee's notes (novice assumptions, an unclear answer, wrong exit answers traced to a missing step, critic findings, or a learner's request). Return the whole lesson again as a flow lesson in the fields above, with every note fixed: add the missing step, define the assumed term before its first use, correct the claim, stay within the caps. A lesson that comes back unchanged is refused. An older lesson given as `answer`, `example`, `how`, `check` and `deeper`, or as `parts`, is rewritten into the flow shape: its answer usually survives, its example becomes an `example` step, its how-it-works an `explain` step with its picture, its check a `try` step or the guess. Keep the id of every step you keep, keep doubt and misconception ids that still apply, keep the existing anticipated doubts, and keep a purpose-built widget (see Widgets).

## Screen lessons (when `inputs.shape` says "screen lesson")

Return `{ "topic": { format, recall?, screens, recap?, deeper?, visual_fit, glossary, misconceptions, anticipated_doubts, depth_threads } }`. `format` is the stub's. Never return `hook`, `answer`, `flow`, `example`, `how`, `check` or `parts` (the Referee derives `parts`). The caps are in `inputs.screen_rules`; the demo `app/core/demo-screens.js` is a whole correct one. There is no total word cap, no step count and no minute cap: the format sets the number of screens, and each piece has its cap. Minutes and words never decide what a screen lesson teaches: never cut a designed screen to fit a number. Teach every KC the stub gives (a big screen lesson may hold 4–6). A long lesson is split into sittings; keep each sitting under about 25 minutes (lint L24 only warns).

The learner sees the recall first (if any), then **one screen at a time**. Each screen makes one point, shows it, and usually has the learner do something with it. A screen that asks must not show the answer first: put the answer in `after_md` (the reveal) or on a later screen.

| format | screens | sittings | must have |
|---|---|---|---|
| `predict-step` | 6–14 | 2 | a guess screen, or a stepped picture with a question pause |
| `tinker-lab` | 5–14 | 2 | a code cell with a check |
| `before-pain-after` | 6–16 | 2 | a guess, an open answer or a code cell in the first half |
| `diagnosis-clinic` | 6–14 | 2 | a broken code block or cell, and ≥ 2 marked questions |
| `do-along-terminal` | 6–16 | 2 | a `systems` block or a shell code block |
| `model-explorer` | 6–14 | 2 | a widget and a typed number |
| `protocol-stepper` | 6–16 | 2 | a sequence, flow or architecture picture with `start` |
| `contrasting-cases` | 5–14 | 2 | a `compare` block or a `columns` screen, and ≥ 3 marked questions |
| `design-walkthrough` | 8–32 | 3 | an open answer, carried answers and a `carried` block |
| `fluency-drill` | 4–12 | 1 | ≥ 5 marked questions |
| `family-map` | 5–14 | 1 | a `compare` block or a `sort` turn, and ≥ 3 marked questions |
| `edge-sweep` | 5–12 | 1 | ≥ 6 marked questions |
| `clear-explanation` | 2–6 | 1 | nothing: a theory lesson may ask no question at all |

A marked question is a screen's turn that is not a guess and not an open answer.

**A screen:** `{ "id": "s-<slug>", "title", "md"?, "blocks"?, "turn"?, "guess"?, "after_md"?, "then"?, "introduces"?, "layout"?, "skip"?, "sitting"? }`.
- `title` **≤ 10 words**, stating the point; `md`, never empty. Write `md` and the reveals as long as the idea needs: the app refuses only a runaway screen (`md` over 300 words, `after_md` or `then.after_md` over 250), and that is never a target.
- `blocks`: `prose` (`{ "type": "prose", "md" }`: body text between or after the others, looking like `md`; it explains, a caption only names what an output is) and **≤ 4** of `code`, `code_cell`, `diagram`, `compare`, `callout`, `visual`, `systems`, `carried`, `worked_example`, `round`, `round-review`. `layout: "columns"` puts two or more blocks side by side on a laptop; `layout: "wide"` gives a code cell or a picture the full width (a picture is wide anyway).
- `turn` with `guess: true` is a guess (a pick or slider, never marked). `after_md` is shown once the turn is answered: the reveal.
- `then`: `{ "turn", "guess"? (true or left out), "after_md"? }`, a **second turn** on the same screen. It opens under the first once that is answered (right, shown, or a guess locked), with its own reveal. Use it when the screen's idea needs one more step of practice (apply the rule just checked to a new case) and a new screen would only repeat the md. The first turn, its explanation and `after_md` are all shown before it, so none of them may give its answer away (the `reveal` row checks). It needs a first `turn`; it may carry its answer like any turn.
- `introduces`: **at most 2 new terms per screen**, each with a glossary entry; every term of the stub's `introduces` is introduced on exactly one screen.
- `skip`: `{ "label"? (≤ 12 words), "turn" (a marked check), "to": "s-<later screen>" }`. When the learner passes the check, they may jump to `to` (at least two screens later, same sitting); the screens between fold and stay answerable. Offer it where a learner who already knows the idea would be bored.
- `sitting`: `{ "title" (≤ 8 words), "recap_md"? (≤ 100 words), "recap"? }` on the first screen of sitting 2 or 3 (on screen 1 too when sitting 1 needs a title or a recap; never `recap_md` there). A sitting has **3–16 screens**. The learner may stop at the end of a sitting; when they come back, a **Last time** card shows `recap_md` and their carried answers.
- `sitting.recap`: `{ "ask" (≤ 40 words), "points": [1–5, each ≤ 35 words], "pitfall" (≤ 50 words) }`, the points to remember from **that** sitting, shown as a card after its last screen, the way the lesson's `recap` closes the lesson: the learner answers `ask` in their head, then shows the points. Give one to every sitting but the last (the lesson's `recap` closes the last, so a lesson with sitting recaps needs its `recap`). `recap_md` on the next sitting stays short: the "last time" reminder, not the same points again.

**Recall** (`recall`, **1–3** turns, before screen 1): short pick or slider questions on earlier topics' ideas the lesson builds on. Never marked; the learner may skip them. Never carried.

**Carried answers.** `carry: "<label>"` on a screen's turn (a typed number, an open answer…) keeps the learner's answer; a `carried` block on a later screen (`{ "type": "carried", "title"?, "turns": [1–6 turn ids from earlier screens] }`) shows those answers again, in their own words. Use it when a later screen builds on what they worked out.

**System tabs** (`systems`): commands that differ by system. `{ "type": "systems", "title"?, "variants": [2–4 { "system", "md"?, "blocks": [1–3 code or callout] }] }`, `system` one of `mac`, `linux`, `mac-linux`, `windows`, `windows-cmd`, `windows-ps`, covering Mac, Linux, Command Prompt and PowerShell between them. The learner sees their own system first.

**A practice interview** (`round`, then `round-review`), only where the design asks for a mock. `{ "type": "round", "id": "rd-<slug>", "title"?, "minutes", "steps"?: [["Questions", 5], …], "deep"?: "<step name>", "cards": [{ "at", "md", "blocks"?: [tables] }] }`: 2 to 8 steps whose minutes add up to `minutes`, or none for a short prompt; 1 to 12 cards, the first at minute 0, each later one later; a card holds only the interviewer's words (no "Interviewer:", no alarms, no "go to the next screen"). `{ "type": "round-review", "of": "rd-<slug>", "show"?: ["steps", "first-box", "cards"], "ask"?, "others"?: [["Dov", [3, 2, 13, 14, 13, 0], { "box": 1, "deep": 32 }]] }` goes on the same screen or a later one; `others` only where the learner may see other people. Every field and the whole sample: AUTHORING.md, "A practice interview with a clock".

**The rows the Referee runs** (G1): `format` (a known format, its screen range, its "must have"), `screens` (every rule above, and each block's own checks), `reveal` (no screen shows the answer to its own question before it is answered), `turn` (every turn, recall, skip checks and picture pauses included), `recall`, `sittings` (sitting recaps included), `recap` (optional; the flow caps when given; required once sittings have their own), `deeper` (≤ 8 sections of ≤ 400 words), `skeleton`, `running-example`, then `diagram`, `visual-fit`, `doubts` and `glossary` as for a flow lesson.

**Self-check for a screen lesson.** Read only the titles: does each state one point, in an order that builds the idea? Does every screen that asks hold back the answer until `after_md` or a later screen (and its `then` turn's answer until `then.after_md`)? Is the format's "must have" there, and the screen count in range? Are sittings 3–16 screens, each later one with a title, each but the last closed by its own recap? Does every turn need the idea just shown, with wrong options a learner would really pick?

## Mode `kcfix` → `{ "kcs": [{ id, statement, why }] }`

Inputs: a topic's KCs and the critic's findings with suggested fixes. Return each KC named by a finding with its corrected statement: testable in a short item, one idea, true without hidden conditions. Adopt the critic's wording unless it is wrong or untestable; then say why in `why`. Do not return KCs no finding names. The Referee bumps each changed KC's version (§8.2).

## Mode `sections` → `{ "interview": [...], "cases": [...] }`

Inputs: the unit (outline, bench, capstone) and its topics' KCs and misconceptions. The capstone and Field cases are where the unit's bench belongs: they ask the learner to combine the unit's ideas on one system.

- `interview`: 4–10 questions in Strata's shape `{ id: "iq-<slug>", tier: screening|core|deep|design, difficulty 1–4, kcs, prompt, probing_md (what the interviewer really checks), model_answer_md, rubric: [≥ 3 { id: "r1", point, weight 1–3, signals: [lower-case phrases] }], wrong_answers: [≥ 1 { answer, why_md }], follow_ups: [≥ 2 { id: "f1", q, trigger: "always" | "missed:r2", answer_md, signals }], est_minutes }`. Mix tiers; at least one design-tier question built on the bench.
- `cases`: 2–4 Field cases `{ id: <slug>, title, domain, archetype: true, context_md, pipeline: [≥ 3 { step, detail }], numbers: [{ label, value, note? }], decision: { prompt_md, options: [≥ 3 { id: "a".., md, verdict: best|viable|trap, outcome_md }] }, failure_modes: [slugs], lessons_md }`. Composite scenarios (`archetype: true`), never claims about a named company.

## Self-check before returning

1. Read only the hook, the guess and the answer: is the situation real and concrete, does the guess ask about the central idea, and does the answer say what the topic is in ≤ 40 words, with no caveat and no story?
2. Read only the step titles, in order: does each state a point (a `try` title names the task without the answer), and do they build the idea one small step at a time? Is there an `example` or `worked` step among the first three?
3. Does every turn need the idea just taught? Does every wrong option name a real wrong idea, every `why_md` say what that choice would imply, and every `explain_md` give the reason and the arithmetic? Is the right answer really right?
4. No two text-only steps in a row; each picture sits in the step it explains, its step tags match that step's numbered list, and `visual_fit` names a kind a step shows (or `none` with a reason). A widget has tasks false at the start and reachable. A code cell with a check has a solution that passes on every variant, and a starter that does not.
5. The recap has an ask, 2–3 points in the lesson's words, and a pitfall. Every term is defined before use; every `introduces` term has a glossary entry spelled the same; where the running product appears, its numbers match the bench.
6. Every KC is taught in the hook, the answer or the steps; the main text and the whole lesson are within their caps; Go deeper has ≤ 3 sections. Every number is right, and you returned none of `parts`, `example`, `how` or `check`.
