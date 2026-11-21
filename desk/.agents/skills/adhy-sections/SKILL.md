---
name: adhy-sections
description: Author and set course activities (courses/<c>/sections/<s>.json; kinds registered in app/kinds/) — question banks of past papers and asked-before questions, timed mock exams, case studies, projects and build tasks — and read papers the learner attaches into a question bank. Use for `adhy section write` (cases, projects, build, tryit) and for the paper import inside `adhy change propose` (extract). Never writes files; the deterministic code validates, maps, de-duplicates and stores.
context: fork
---

# adhy-sections

A course is a path of lessons. An **activity** (stored as a section) is anything else that sits on that path: "Previous year questions and sample papers", "Timed mock exams", "Asked in interviews", "Case studies", "Projects", a build task between two lessons. Each sits at an anchor: the end of the course, or right after a lesson, a unit or a part. Each kind is one module in `app/kinds/` (its schema, renderer, writer, preview, done rule) plus its guideline below. Learners see them in plain words: no engine terms. You fill instances of these kinds; you never invent a new kind (that is a code change).

## Kinds and their guidelines

| kind | holds | guideline |
|---|---|---|
| `question-bank` | past papers, sample papers, questions asked in interviews, grouped into sets (`paper`, `set`, `interview`) | Every question keeps its own words from the source, is mapped to 1–3 lessons of the course, has its answer key and, when the source explains it, a short explanation. Papers are taken one question at a time in the runner, as a timed test or as practice. Questions feed the lesson's "Asked before" list, extra practice on that lesson, and the mocks. |
| `mock-exam` | full timed papers | Assembled by code from the course's banks and its own practice questions: `questions`, `minutes` and `pass_pct` follow the real exam where one exists (for example CLF-C02: 65 questions in 90 minutes), else about 1.5 minutes per question. No model call. |
| `case-study` | real situations reasoned through with the whole course | See mode `cases`. |
| `projects` | real tasks for tool and skill courses | See mode `projects`. The learner ticks each "done when" check. |
| `build-task` | one short task right after a lesson or unit: "implement what you just learned" | See mode `build`. The learner ticks each "done when" check; it counts as done, never as proof of learning. |
| `try-it` | one short hands-on task right after a lesson, practising it and up to 2 lessons before it: `code`, `written` or `design` | See mode `tryit`. Placed by code (`adhy tryit plan`), written with its lesson, always skippable. Code is done when its tests pass; written and design are done once submitted and checked; neither of those two ever counts as proof of learning. |

Defaults by archetype (each kind's `archetypes` in `app/kinds/`, gathered as `ARCHETYPE_SECTIONS` in `app/kinds/index.js`): an exam syllabus gets a final "Previous year questions and sample papers" bank and timed mocks; an interview target gets "Asked in interviews" and mock interviews; a tool course gets projects; a concept or field course gets mixed practice and case studies. Existing courses get them through "Change this course".

## Mode `extract` → `{ title, publisher, year, kind, questions }`

Input: one source the learner attached (`source`: its name, link and whether it is their own file or a public page), its text (`text`, from a PDF, a page or a text file; for an image you read the file you are given), and the course's lessons (`lessons`: id and title).

- Return **every** multiple-choice question in the source, in order, with its number `n` as printed. Skip anything that is not a question (instructions, ads, navigation, answer-sheet headers, "Show me the answer!" buttons).
- `stem_md`: the question exactly as written, in Markdown. Keep code, numbers and names as they are. Do not add or drop words.
- `options`: the choices in printed order, ids `a`, `b`, `c`, … in that order, `md` exactly as written, without the printed letter or number.
- `kind`: `multi` when the question asks for more than one answer ("Choose two."), else `single`.
- `answer`: the option ids the source gives as correct, mapped from its letters or numbers ("Correct Answer: 3" → `c`). `[]` when the source gives no key: never guess one here.
- `explain_md`: when the source explains the answer, a short explanation (≤ 60 words) **in your own words** for a public page, or as written for the learner's own file. Name the right option by its text, never by letter. `null` when the source has none.
- `topics`: 1–3 lesson ids from `lessons` that this question tests, best first. Use only ids from the list.
- `level`: 1–5, how hard the question is for someone who has studied the lessons (1 recall, 3 apply, 5 tricky).
- `title`, `publisher`, `year`: what the source calls itself, who published it, and its year (`null` when not stated). `kind`: `paper` for a past or sample exam paper, `interview` for interview questions, `set` otherwise.

## Mode `projects` → `{ projects: [{ id, title, brief_md, steps, done_when, topics, minutes }] }`

Input: the course (title, aim), the activity's `section` (title, blurb), the course's `lessons`, and `focus` when the activity is about some lessons only (then build on those).

3–5 real tasks a learner of this course would do at work, each using several lessons. `brief_md` ≤ 80 words: the situation and the goal. `steps`: 3–8 plain imperative steps. `done_when`: 2–4 checks the learner can verify themselves. `topics`: the lesson ids it uses. `minutes`: honest time for a learner at the end of the course (30–240). No invented company names: say "a small online shop", not a brand.

## Mode `build` → `{ task: { brief_md, steps, done_when, topics, minutes } }`

Input as for `projects`, plus `focus`: the lessons this task follows (the lesson it sits after, or the unit's lessons). One small, concrete task that makes the learner use exactly those ideas, on their own machine or on paper, in 10–60 minutes. `brief_md` ≤ 60 words: what to build and why it shows the idea. `steps`: 3–6 plain imperative steps, the first one doable right away. `done_when`: 2–4 checks the learner can see for themselves ("the second request is served from the cache", not "you understand caching"). `topics`: the `focus` lesson ids it uses (others only if truly needed). `minutes`: honest time for this learner now (10–60). Use only what earlier lessons taught; no new tools beyond what the course uses. No invented company names.

## Mode `tryit` → `{ title, kcs, minutes, question_md, scenario_md, constraints, estimates, model_md, rubric, exercise }`

Input: the course, the activity's `section`, the course's `lessons`, `focus`, plus `task` (`format`: `code`, `written` or `design`; `minutes`, 10–25; `why`: the plan's one line) and `practises`: the 1–3 lessons this task follows (the lesson it sits after is last), each with its ideas (`kcs`: id and statement). Write **one** task in the given format. Every field is present; fill the ones the format uses and leave the others empty (`""`, `[]`, `exercise: null`).

What makes a good task: it makes the learner **think**, not recall. It uses **at least two** of the listed ideas, across the lessons where it can, and nothing the course has not taught yet. It takes the given minutes for someone who has just read these lessons. Tasks in a unit get harder along the unit: the first applies one idea in a small setting, later ones combine ideas or add a failure or a trade-off. Good shapes: implement it; predict, then verify; find and fix the bug; choose between two designs and defend it with numbers; estimate, then decide. Bad shapes: "define X", "list the types of Y", a question a lesson sentence answers word for word. No invented company or product names: say "a ticket-selling site", "a small online shop". Plain words: never "KC", "rubric" or "tier" in learner text.

- `title`: ≤ 60 characters, says what they will do ("Count calls with a decorator", "Why does every button print quit?").
- `kcs`: 2–4 idea ids from `practises` that the task really exercises (only ids listed there).
- `minutes`: honest, within 10–25.

**`code`** → `exercise`: `{ title, stage, difficulty, brief_md, starter, solution, tests, hints }`. Python 3 standard library only; runs in the browser, so no files, network, threads or `input()`.
- `stage`: `scratch` (write it), `faded` (fill marked gaps), `debug` (the starter has a bug to find) or `build`. `difficulty` 1–4.
- `brief_md` ≤ 120 words: what to write, the function names and signatures, one example call with its result.
- `starter`: code that **runs** (no syntax errors, no `___` blanks) but **fails at least one test**: stubs that `return None` or `pass`, or the bug for `debug`.
- `solution`: a reference that passes **every** test. It is checked: the solution must pass all tests and the starter must fail one, in `python3`, before the task is saved.
- `tests`: 3–6, each `{ id, name, code, hidden, fail_md }`. `code` uses `assert` on the learner's names; tests run after the learner's code in the same namespace. At least one `hidden: true` test for an edge case. `fail_md` says in one sentence what that failure usually means, without giving the code away.
- `hints`: 2–3, from a nudge to nearly the answer.

**`written`** → `question_md`, `model_md`, `rubric`.
- `question_md` ≤ 120 words; prefer predict-then-explain ("What does this print, and why? Then fix it two ways."), explain-a-trade-off or spot-the-mistake. Include any code in a fenced block.
- `model_md`: the answer a strong learner would write, 80–200 words, that addresses **every** rubric point in so many words (it is checked: each point's key words must appear in it).
- `rubric`: 3–5 points `{ id, text }` (`c1`, `c2`, …). Each is one observable thing the answer must say or do ("Predicts that all three print quit"), distinct from the others, checkable from the text alone.

**`design`** → `scenario_md`, `constraints`, `estimates`, `model_md`, `rubric`.
- `scenario_md` ≤ 120 words: a concrete system with numbers (users, requests, sizes, regions, a deadline).
- `constraints`: 2–5 short lines the design must respect.
- `estimates`: 1–3 `{ id, ask, unit }` numbers to work out before designing (`e1`, …), each answerable from the scenario with the course's methods.
- `model_md`: a short outline (bullets): the numbers with their working, the parts and how a request flows, and the main trade-off with its reason; it addresses every rubric point.
- `rubric`: 3–6 points; at least one on the numbers and one on a trade-off or failure.

## Mode `cases` → `{ cases: [{ id, title, brief_md, topics, questions, minutes }] }`

3–5 case studies: a real-world situation (≤ 120 words) and 3–5 open questions that make the learner choose and justify with the course's ideas. `topics`: the lesson ids involved. `minutes`: 15–45.

Plain words throughout: never "tier", "KC", "stub", "critic", "evidence", "sealed", "forecast", "rung".
