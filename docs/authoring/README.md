# Making lessons: the pipeline, the roles and the commands

This folder holds the briefs for redesigning Adhyayan's lessons at the pilot's standard. Each brief is
self-contained: a fresh agent can follow it with no other context. The design rules themselves are in
[`../LESSON-DESIGN.md`](../LESSON-DESIGN.md) (the guide). Every brief tells its reader which parts of the guide to
read.

| Brief | For | Runs on |
|---|---|---|
| [`AUTHOR.md`](AUTHOR.md) | The author: design record and storyboard, then the build, then the self-review | Sonnet 5.5 at high effort; Opus 5.5 at high effort for the hard kinds (below) |
| [`DESIGN-REVIEW.md`](DESIGN-REVIEW.md) | The outside reviewer of a design, before anything is built | Codex gpt-6.2-sol |
| [`BLIND-SOLVE.md`](BLIND-SOLVE.md) | The solver who answers every item of a unit with the keys removed | Codex gpt-6.2-sol (another provider than the author) |
| [`PANEL.md`](PANEL.md) | The simulated learners who read the rendered lessons | OpenCode / Codex personas (another provider than the author) |
| [`REVISER.md`](REVISER.md) | The author again, revising after the review, the blind solve and the panel | as the author |

## 1. The pipeline

Work goes **unit by unit, in course order**. A unit is one file in `courses/<course>/units/` (for example
`sd-u8-cache-fundamentals`, `py-u11-environments`). Within a unit, topics can be designed and built in parallel, but
the review, the blind solve and the panel run once for the whole unit, in course order.

| Step | Who | What | Output |
|---|---|---|---|
| 0 | Lead | Start the unit: write `UNIT.md`, create the unit worktree, pick an author and a model per topic | `<course>/units/<unit>/UNIT.md` |
| 1 | Author | Design each topic (AUTHOR.md part A) | `<course>/<topic>/design.md` |
| 1b | Lead | Read every design; send back what is off-course | notes in `UNIT.md` |
| 2 | Reviewer | Review each design of the unit (DESIGN-REVIEW.md) | `<course>/units/<unit>/design-review/<topic>.md` |
| 2b | Author, then lead | Revise the design (REVISER.md, part 1); the lead adds "Lead decisions" | `<course>/<topic>/design.v2.md` |
| 3 | Author | Build, validate, render, self-review, self-solve (AUTHOR.md parts B and C) | build source, topic files in the worktree, `REPORT.md`, `cross-topic.md` |
| 4a | Solver | Blind solve of every item in the unit (BLIND-SOLVE.md) | `<course>/units/<unit>/blind/` |
| 4b | Panel | One read of the unit in course order by both personas of the course (PANEL.md) | `<course>/units/<unit>/panel/reports/` |
| 4c | Lead | Grade the blind solve; decide each flag; read the panel; write decisions | `blind/BLIND-REVIEW.md`, `panel/PANEL-NOTES.md` |
| 5 | Author | Revise each lesson (REVISER.md, part 2) | rebuilt lesson, `REVISION.md` |
| 6 | Lead | Review every lesson; apply all cross-topic notes together; run the full checks; commit; publish the unit | commit on the courses repo |

**Second panel round** (PANEL.md, round 2: fresh notes, then "compared with last time") for the hardest topics only:
kinds G and H (trade-offs, case studies, mocks), the first lesson of a format with no pilot exemplar (fluency drill,
family map, edge sweep, a pure model explorer, a pure contrasting-cases lesson), and any lesson where a learner said
"maybe" or "stop" in round 1. Then REVISER.md part 3.

**Which model authors a topic.** Sonnet 5.5 at high effort by default. Opus 5.5 at high effort for kinds G and H, for
the first lesson of a format with no exemplar, and for lead-level synthesis (an integration pass across a unit, a
summary of many panel reports). Reviewers, solvers and panel learners always come from another provider than the
author. (Evidence: guide §15.2.)

## 2. Paths

| Name | Path |
|---|---|
| APP | `/Users/samirgiripunje/Developer/study-platform-plan/prototypes/adhyayan` (the app repo; read-only for authors) |
| COURSES | `/Users/samirgiripunje/Developer/study-platform-plan/prototypes/adhyayan-courses` (the content repo, branch `main`; only the lead commits) |
| WORK | `/Users/samirgiripunje/Developer/study-platform-plan/authoring` (durable working files, outside both repos) |
| PILOT | `WORK/pilot` (the pilot archive: briefs, designs, reviews, reports, build sources; read-only) |
| UNIT | `WORK/<course>/units/<unit>` (`<course>` is `python` or `system-design`) |
| WT | `UNIT/courses` (the unit's worktree of COURSES, branch `unit/<unit>`; authors write topic files here) |
| TOPIC | `WORK/<course>/<topic>` (one topic's design, build source, renders and reports) |
| PY | `/opt/homebrew/bin/python3.12` (always run with `-I`) |

Folder layout:

```
WORK/
  pilot/                          the pilot archive (read-only)
  tmp/                            throwaway renders and checks
  python/  system-design/
    units/<unit>/
      UNIT.md                     lead: topics in order, authors and models, bench notes, unit decisions
      courses/                    the unit worktree (WT)
      design-review/<topic>.md    the outside reviews
      blind/                      keys.json, GRADE.txt, BLIND-REVIEW.md; solve/ (the solver's folder: <topic>.json
                                  with no keys, answers.json, FLAGS.md)
      panel/                      ORDER.md, render/ (text, slices/), pauses/, reports/<persona>[-2].md, PANEL-NOTES.md
      INTEGRATION.md              the cross-topic notes applied, and the checks after
    <topic>/
      design.md  design.v2.md     the design record and storyboard
      src/                        the build source (AUTHOR.md part B)
      runs/                       every snippet run and its output, written by the build
      render/                     the latest render
      REPORT.md  cross-topic.md  REVISION.md
```

Never write into PILOT, into APP, or into COURSES' main checkout. Never touch `~/Adhyayan`,
`~/Library/Application Support/Adhyayan` or `/Applications/Adhyayan.app`. Never read `courses/index.local.json`.

## 3. The lead's steps

**Start a unit.**
1. Read the unit file (`COURSES/courses/<course>/units/<unit>.json`): its topics, its order, its `bench`.
2. Check the route (`COURSES/courses/<course>/course.json`, `committed_route.topics`): what comes before and after.
3. Create the worktree: `git -C COURSES worktree add UNIT/courses -b unit/<unit> main`.
4. Write `UNIT.md`: the topics in order, each topic's main kind of difficulty (guide §5), its author and model, the
   bench facts every lesson must agree with, and any decision already made (a split, a merge, a new prerequisite).
5. Check that the app caps fit the unit (guide §7.2, §7.3). If a topic will need more screens or sittings than its
   format allows, decide before the build.

**Before the build.** Read every `design.v2.md` and its review. Add a `## Lead decisions` section to each: what is
accepted, what is changed, which open questions are answered, and whether an unscored open item may sit on the exit
ticket. No build starts without it.

**After 4a and 4b.** Grade the blind solve (BLIND-SOLVE.md §4) and write `blind/BLIND-REVIEW.md`: a decision per flag
(fix how, or keep and why). Read the panel reports and write `panel/PANEL-NOTES.md`: which notes are lesson faults,
which are review-view artefacts (record cards that look empty in "show all"), which are brief mistakes (course
order), and any decision for the revisers.

**Finish a unit.**
1. Read every `REVISION.md` and look at the renders.
2. Apply every topic's `cross-topic.md` together, with a script that asserts each old text occurs exactly once
   before replacing it (the model is `PILOT/writing/sd-case-url-shortener/apply_cross.py`). Record it in
   `INTEGRATION.md`.
3. Run the full checks on WT (§4): `validate` for the course, and `lesson-apply --check` on **every** topic of the
   course, not only the changed ones.
4. Check topic versions agree with `course.json`.
5. Commit on the unit branch, merge into COURSES `main`, publish the unit, remove the worktree.

## 4. Commands

Run these from APP. Replace `<course>`, `<topic>`, `WT` and `TOPIC` with real paths.

```bash
cd /Users/samirgiripunje/Developer/study-platform-plan/prototypes/adhyayan

# every deterministic gate on one topic (shape, G1 rows, diagrams, every code cell run)
node tools/lesson-apply.mjs --atlas WT/atlas --topic <topic> --check

# the whole course: target "blocking lints: 0 · schema errors: 0 · G1 failures: 0"; read every L24 warning
ADHY_ROOT=WT ADHY_PYTHON=/opt/homebrew/bin/python3.12 node tools/adhy.mjs validate --course <course>

# items run as the app runs them; every derivation reproduces its key
ADHY_ROOT=WT ADHY_PYTHON=/opt/homebrew/bin/python3.12 node tools/stock-check.mjs WT/atlas/topics/<topic>

# render: <topic>-1440.png, <topic>-1280.png, <topic>-text.txt, <topic>-console.txt (every screen opened)
node tools/render-lesson.mjs --content WT --course <course> --topic <topic> --out TOPIC/render
# for a panel, also cut the 1440 page into slices of 1800 px: slices/<topic>-01.jpg …
node tools/render-lesson.mjs --content WT --course <course> --topic <topic> --out UNIT/panel/render --slices 1800

# render the OLD lesson (before you redesign it), from the main checkout
node tools/render-lesson.mjs --content /Users/samirgiripunje/Developer/study-platform-plan/prototypes/adhyayan-courses --course <course> --topic <topic> --out TOPIC/render-old
```

`render-lesson.mjs` starts the app's own static server on a port the system picks (never a fixed port), keeps its
browser profile and app home under the output folder, and makes no AI calls. `--app` defaults to the repo it lives in;
`--content` defaults to `$ADHY_ROOT`.

Four small scripts are printed in full in the briefs: `blind-items.mjs` (removes the keys, BLIND-SOLVE.md §2),
`blind-grade.mjs` (grades the solver's answers, BLIND-SOLVE.md §4), `panel-order.mjs` (the course order from the route)
and `lesson-pauses.mjs` (what "show all" hides), both in PANEL.md §2. Save each once into `WORK/tools/` and reuse it.
The finaliser every build uses (`est_min` and `parts` computed) is in AUTHOR.md B1.

## 5. Rules for every role

- Plain English: short sentences, one idea each, no jargon without a gloss. The guides are read by models and by an
  owner whose first language is not English.
- No AI provider calls from inside a task (the lead launches every agent). No network unless a brief says so.
- No git commands that change anything, except the lead's.
- No servers on ports 5432, 8000, 8031, 8080, 8090, 8741, 8765, 8766. The render tool picks its own free port.
- Every output from a real run of PY with `-I`; every number from a script.
- Laptop only: 1440 x 900 and 1280 x 800. No phone layouts, checks or screenshots.
- Each role writes only its own files (each brief says which).
