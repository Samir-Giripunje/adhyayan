---
name: adhy-sections
description: Author and set whole course-level sections (courses/<c>/sections/<s>.json, schemas/section.json) — question banks of past papers and asked-before questions, timed mock exams, case studies and projects — and read papers the learner attaches into a question bank. Use for `adhy section write` (cases, projects) and for the paper import inside `adhy change propose` (extract). Never writes files; the deterministic code validates, maps, de-duplicates and stores.
context: fork
---

# adhy-sections

A course is a path of lessons. A **section** is a whole block that sits on that path, usually at the end: "Previous year questions and sample papers", "Timed mock exams", "Asked in interviews", "Case studies", "Projects". Each kind is one schema (`schemas/section.json`), one renderer on the course path, and the guideline below. Learners see them in plain words: no engine terms.

## Kinds and their guidelines

| kind | holds | guideline |
|---|---|---|
| `question-bank` | past papers, sample papers, questions asked in interviews, grouped into sets (`paper`, `set`, `interview`) | Every question keeps its own words from the source, is mapped to 1–3 lessons of the course, has its answer key and, when the source explains it, a short explanation. Papers are taken one question at a time in the runner, as a timed test or as practice. Questions feed the lesson's "Asked before" list, extra practice on that lesson, and the mocks. |
| `mock-exam` | full timed papers | Assembled by code from the course's banks and its own practice questions: `questions`, `minutes` and `pass_pct` follow the real exam where one exists (for example CLF-C02: 65 questions in 90 minutes), else about 1.5 minutes per question. No model call. |
| `case-study` | real situations reasoned through with the whole course | See mode `cases`. |
| `projects` | real tasks for tool and skill courses | See mode `projects`. |

Defaults by archetype (`app/core/sections.js`, `ARCHETYPE_SECTIONS`): an exam syllabus gets a final "Previous year questions and sample papers" bank and timed mocks; an interview target gets "Asked in interviews" and mock interviews; a tool course gets projects; a concept or field course gets mixed practice and case studies. Existing courses get them through "Change this course".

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

3–5 real tasks a learner of this course would do at work, each using several lessons. `brief_md` ≤ 80 words: the situation and the goal. `steps`: 3–8 plain imperative steps. `done_when`: 2–4 checks the learner can verify themselves. `topics`: the lesson ids it uses. `minutes`: honest time for a learner at the end of the course (30–240). No invented company names: say "a small online shop", not a brand.

## Mode `cases` → `{ cases: [{ id, title, brief_md, topics, questions, minutes }] }`

3–5 case studies: a real-world situation (≤ 120 words) and 3–5 open questions that make the learner choose and justify with the course's ideas. `topics`: the lesson ids involved. `minutes`: 15–45.

Plain words throughout: never "tier", "KC", "stub", "critic", "evidence", "sealed", "forecast", "rung".
