# Brief: author one lesson (design, build, self-review)

You redesign one Adhyayan topic from scratch as a **screen lesson**: first the design record and storyboard, then (after
the outside review and the lead's decisions) the lesson and its items, built from a build source you keep, then a
careful self-review as each learner. You own the teaching quality of this topic. The lead reviews your design before
you build, and your lesson after.

Adhyayan is a desktop study app for laptops (Electron + Preact). Its Python course is for beginners who want Python at
work; its System Design course is for engineers preparing for interviews. A lesson is shown **one screen at a time**;
after it come a practice set and an exit ticket.

Your task message names: the course (`python` or `system-design`), the unit, the topic, and which part to do now (A:
design, or B and C: build and self-review). Paths below use the names in [`README.md`](README.md) §2:
APP (the app repo, read-only), COURSES (the content repo, read-only), WORK, PILOT, UNIT, WT (the unit worktree: you
write your topic's files here), TOPIC (your working folder), PY (`/opt/homebrew/bin/python3.12`, always with `-I`).

## 0. Read first

Read these before you write anything. Read the guide in full for your first topic; for later topics, re-read the parts
named in bold.

1. **The guide**: `APP/docs/LESSON-DESIGN.md`. In full the first time. Before every topic: **§0, §1, §4, §11, §12, §13,
   §14**.
2. **The format reference**: `APP/AUTHORING.md` §0b (screen lessons: the JSON shape, the formats, every block and
   turn, with examples) and the "Screen lessons" section of `APP/desk/.agents/skills/adhy-author/SKILL.md` (it also
   documents `then` turns and sitting recaps). A complete, gate-passing lesson that uses every piece:
   `APP/app/core/demo-screens.js`. Item format: `APP/AUTHORING.md` §4 and `APP/desk/.agents/skills/adhy-setter/SKILL.md`.
3. **The exemplars** for your format (guide §14): open the exemplar's `COURSES/atlas/topics/<exemplar>/topic.json`,
   render it (README §4), and read its build source in `PILOT/writing/<exemplar>/`.
4. **A model design file**: `PILOT/review/design/py-reading-tracebacks.v2.md`. For System Design, also
   `PILOT/review/design/sd-cap-theorem.v2.md` and `sd-message-queues.v2.md`.
5. **Your topic as it is now**: `COURSES/atlas/topics/<topic>/topic.json` (its `kcs`, `requires`, `introduces`, `uses`,
   `glossary`, `misconceptions`, the old lesson), `items.json`, `sealed/`, `held-out.json`. Render the old lesson
   (README §4, "render the OLD lesson"). If `PILOT/review/text/<topic>.md` exists, read it and what the old-lesson
   reviews in `PILOT/review/reports/` say about your topic.
6. **Its neighbours**: the route (`COURSES/courses/<course>/course.json`, `committed_route.topics`); the unit file
   (`COURSES/courses/<course>/units/<unit>.json`) and its `bench`; the KCs, titles and last screen of the two topics
   before yours and the two after. If a neighbour has already been redesigned, read its `WORK/<course>/<topic>/design.v2.md`
   too: your opening must keep its promise, and your ending must set up the next one.
7. **The lead's notes**: `UNIT/UNIT.md`.

---

## Part A. The design

Write `TOPIC/design.md`. It is the brief the build follows, so write it so that someone else could build the lesson
from it alone. Plan for 1 to 3 working sessions; a design is long (the pilot's ran 6,500 to 17,000 words) because it
holds the real learner-facing text.

### A1. Find the difficulty

- What is the one thing that makes this topic hard for *this* learner? Name the main kind of difficulty and the second
  (guide §5).
- What does the learner probably believe? Write one to three misconceptions, each with the exact moment it fails.
- What must the learner already hold? List the prerequisites **by topic id**, and check each against the route. Do not
  trust position numbers (a split moves them). If a word or tool the lesson needs is taught later, change the lesson,
  not the learner.

### A2. Write the exit ticket first

Write the target performance as a task ("Given a traceback whose last line looks right, find the line to change and
fix it"). Then write the exit ticket items that test exactly that (guide §12.2). Every screen you design must lead
there.

### A3. Choose the format

Take the format for the main kind (guide §6). Then write down why it beats the obvious alternative. If the format's
screen range or sitting count, rather than the teaching, is pushing your choice, say so in "Open questions" for the
lead.

### A4. State the model once

At the top of the design, write every assumption the lesson's numbers and questions rest on, in plain words (how
`sd-message-queues.v2.md` opens with "the lesson's two contracts, stated once"). Every question that depends on part
of it will repeat that part in one clause (guide §11 F1). For System Design, the numbers come from the unit bench; if
you need a number the bench does not have, add it to the bench through `cross-topic.md`, and say so.

### A5. Plan the sittings

Estimate minutes per screen as you go (reading at about 200 words a minute, plus about a minute per picture, a minute
and a half per code cell, half a minute per question and three minutes per open answer: the app's own estimate). A
lesson over about 20 minutes gets sittings of about 15 to 25 minutes, each ending at a natural stopping point, each
named by what it achieves, each but the last with a sitting recap, each later one with a "Last time" card (guide §8).

### A6. The storyboard

Screen by screen, in order. For **every** screen give:

- **Purpose** (one line) and **title** (at most 10 words; it states the point, not the topic; a task title never gives
  the answer away).
- **The words as a real draft**, exactly as the learner will read them. Not a summary.
- **New words** on this screen (at most two), each with its plain sentence beside it.
- **The block(s)**, concretely:
  - a stepped picture: a table of its steps (what changes at each), where it opens, where it pauses and what it asks;
  - a widget: its controls, starting state, readouts and tasks;
  - a code cell: the starter (it runs, and fails the check), the locked lines, the variants, the intended fix, the
    equivalent fixes that must pass and at least three tempting wrong fixes that must fail (hard-coded answer, fix in
    the wrong place, partial fix);
  - a table: its rows;
  - commands: one variant per system (Mac, Linux, Command Prompt, PowerShell) and the real captured output.
- **What the learner does**: the exact question, every option with its feedback (what that choice means), the key,
  and the reveal. Mark guesses ("Guess first: there are no marks"). The reveal of a guess opens by naming the natural
  guess and why it is natural.
- **After it**: what the learner now holds.
- Anything the app cannot do yet: mark it NEW and give the fallback built from what exists (guide §7). Prefer what
  exists.

Use the patterns that fit your topic (guide §13), and avoid every fault in §11.

### A7. Exercises

The plan (the mix of write, fix, predict, decide, explain, estimate; near and far transfer; spaced items from earlier
topics), then 6 to 10 practice items written out in full (stem, options or task, key, feedback, hints), then the exit
ticket. Each item states its own model (guide §12.4). No running product on the exit ticket or sealed items.

### A8. Facts

Run every code block with PY `-I` in `TOPIC/runs-design/`, and paste outputs from the runs. Compute every number with a
script and keep it there. Check every claim; prefer the smaller true claim. List what you checked.

### A9. Self-check the design

Walk the storyboard with the one-screen checklist (guide §11, end) as each learner of the course (Python: Ravi, then
Meera; System Design: Priya, then Arjun; guide §4). Fix what you find before you hand it in.

### A10. The design file

```
# Design: <topic> — <title>
Author, model, date. Course, unit, learners. Unit bench. How numbers and outputs were verified (scripts, folders).

## The model, stated once
## 1. Design record
   1 Learner and starting point · 2 Target performance · 3 Core difficulty (kinds) · 4 Misconceptions (with where each
   fails) · 5 The aha · 6 Format and why · 7 Central picture · 8 Opening · 9 New words (table: term, screen, plain
   sentence) · 10 Sittings plan · 11 Scope (main / Go deeper / deferred / left out) · 12 Continuity (recall, product,
   promise to the next topic) · 13 Exercise plan · 14 App needs and fallbacks · 15 Laptop layout · 16 Cross-topic effects
## 2. Storyboard
   ### Sitting 1 — <title>
   #### Screen 1 — <title>
   ...
   Recap, Go deeper sections
## 3. Exercises (plan, practice items, exit ticket)
## 4. KC check (are the KCs right for this design? proposed wording)
## 5. Facts (each claim, each run, each number)
## 6. Open questions (for the reviewer and the lead)
```

No phone checks. Keep counts and cross-references right (5 of 9 pilot designs had screen numbers or bench figures that
disagreed with their own storyboard).

**Stop after Part A.** The lead reads it, the outside reviewer reviews it, you revise it (REVISER.md part 1), and the
lead adds "Lead decisions". Build only from `design.v2.md` with that section.

---

## Part B. The build

You turn `TOPIC/design.v2.md` into the real files, exactly and well. Do not redesign. Where the design is unclear or
impossible in the app, choose what serves the learner best, and record it in `REPORT.md`.

### B1. The build source

Every word of the lesson and every item lives in a build source in `TOPIC/src/`. The topic files in WT are **outputs**:
never edit them by hand, and never read them back as inputs (in the pilot, a rebuild that read the built file silently
dropped a prerequisite the lead had added, and a hand edit made the items drift from their source). Python is the
usual language; Node is fine.

```
TOPIC/src/
  common.py      helpers: run code and assert its output; build turns, options, blocks and items
  meta.py        topic metadata: id, title, size, version, kcs, requires, introduces, uses, glossary,
                 misconceptions, anticipated_doubts, depth_threads, sources (copied once from the old topic.json)
  numbers.py     every number the lesson and the items show, computed (and cross-checked where you can)
  lesson.py      recall, screens, recap, deeper: the learner-facing text, with each output asserted where it is shown
  items.py       practice items, exit ticket, sealed forms A, B (and transfer), held-out tests
  fixes.py       for every code cell and code item: the fixes to try, each marked pass or fail
  build.py       writes out.json and runs.txt; fails on any assert
  make.sh        build → finalise into WT → checks (B4); stops at the first failure
TOPIC/orig/      a frozen copy of the old topic.json, items.json, sealed/ (read-only: for ids you keep)
TOPIC/runs/      runs.txt: every snippet run and its output, written by the build
```

Rules:
- **One source of truth.** A number is computed in `numbers.py` and imported where it is shown; never copied by hand.
- **Every output asserted.** The helper runs the code with PY `-I` and fails the build if the text the lesson shows is
  different. A minimal helper (from `PILOT/writing/py-numbers/common.py`):

  ```python
  import os, subprocess
  PY = os.environ.get('PY', '/opt/homebrew/bin/python3.12')
  RUNLOG = []
  def run(code):
      p = subprocess.run([PY, '-I', '-c', code], capture_output=True, text=True, timeout=20)
      out = p.stdout + (p.stderr.strip().splitlines()[-1] + '\n' if p.returncode else '')
      RUNLOG.append((code, out))
      return out
  def shows(code, expected):
      got = run(code).rstrip('\n')
      assert got == expected, f'\n--- code\n{code}\n--- expected\n{expected!r}\n--- got\n{got!r}'
      return expected
  ```

  For tracebacks, run the script as a file with its real name and assert the whole traceback, markers included; the
  model is `traceback_of()` in `PILOT/writing/py-reading-tracebacks/build_common.py`, which also checks the app's
  harness prints the same.
- **Every numeric key computed** from the item's own derivation, and every `common_wrong` value asserted to lie outside
  the tolerance (the model: `numeric()` in `PILOT/writing/sd-case-url-shortener/build.py`).
- **Every check tried with wrong fixes.** `fixes.py` lists, for each cell and code item, the starter (must fail), the
  intended fix and equivalent fixes (must pass), and at least three tempting wrong fixes (must fail). The build runs
  them the way the app grades them (the model: `PILOT/writing/py-numbers/mutants.py` and `mutant_cases.py`).
- **Terminal output** (venv, pip, shell): capture it from a real terminal on this Mac, in a scratch folder (pip only
  inside a scratch virtual environment). Linux: a container. Windows: only from a Windows machine; until then the
  variant says it is not yet captured, and tells the learner what to look for instead. Never leave an author's note in
  learner text.
- **No absolute scratch paths.** Paths come from arguments or environment variables (`APP`, `WT`, `TOPIC`).
- **Write whole files.** Write to a temporary file, then rename, so another author's validate never reads half a file.
- **est_min and parts are computed, never typed.** `build.py` writes one `out.json` (`{topic, items, sealed: {A, B,
  transfer}, held}`); this finaliser, kept as `src/finalise.mjs`, sets `est_min` to the app's own reading time plus
  exit-ticket time (what lint L19 checks a screen lesson against) and derives `parts`, then writes each file whole.
  (`PILOT/writing/build/finalise.mjs` is the pilot's version; it used a fixed exit time per size.)

  ```js
  // node finalise.mjs <APP> <out.json> <topic dir>
  // out.json: { topic, items, sealed: { A, B, transfer? }, held? }. Sets est_min (reading + exit minutes, as lint L19
  // computes it) and parts (derived, never hand-written), then writes each file whole (temp file, then rename).
  import { mkdirSync, writeFileSync, renameSync, readFileSync } from 'node:fs';
  import { dirname, join } from 'node:path';
  const [APP, outPath, dir] = process.argv.slice(2);
  if (!APP || !outPath || !dir) { console.error('usage: node finalise.mjs <APP> <out.json> <topic dir>'); process.exit(2); }
  const { screenParts } = await import(`${APP}/app/core/screens.js`);
  const { readingMinutes, exitMinutes } = await import(`${APP}/app/core/lesson.js`);
  const o = JSON.parse(readFileSync(outPath, 'utf8'));
  const t = o.topic;
  delete t.parts;
  t.est_min = readingMinutes(t) + exitMinutes(t);
  t.parts = screenParts(t);
  const put = (p, d) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(`${p}.tmp`, JSON.stringify(d, null, 2) + '\n'); renameSync(`${p}.tmp`, p); };
  put(join(dir, 'topic.json'), t);
  put(join(dir, 'items.json'), o.items);
  for (const [k, v] of Object.entries(o.sealed || {})) put(join(dir, 'sealed', `${k}.json`), v);
  if (o.held && Object.keys(o.held).length) put(join(dir, 'held-out.json'), o.held);
  console.log(`${t.id}: est_min ${t.est_min} (reading ${readingMinutes(t)}), ${t.screens.length} screens`);
  ```

### B2. The topic file

- A screen lesson: `format`, `screens`, and `recall`, `recap`, `deeper` as designed. Never `hook`, `answer`, `flow`,
  `example`, `how`, `check` or `parts` (parts are derived).
- Keep the topic's metadata right for the new lesson: `id`, `title`, `size`, `version` (bump it once for this
  redesign, and note it for the lead: `course.json` must match), `kcs` (rewritten to the design's KC check; a big topic
  may have 4 to 6), `requires` (up to 5, each needed), `introduces` (each introduced on exactly one screen, each with
  a glossary entry), `uses`, `glossary`, `misconceptions`, `anticipated_doubts` (2 to 4), `depth_threads`, `sources`
  (only ones you have read), `exit_ticket`, `status: "drafted"`, `provenance`.
- Ids are stable: a screen is `s-<slug of its title>`; keep the id of any screen, turn, misconception or doubt you keep
  from the old lesson (tutor notes are anchored to them).
- Laptop only: `layout: "wide"` for pictures and code cells that need the width; `layout: "columns"` for side by side.

### B3. The items

- `items.json`: the practice set (`use: "set"`) and the exit ticket (`use: "exit"`, listed in the topic's
  `exit_ticket`). `sealed/A.json`, `sealed/B.json` (`use: "test"`), `sealed/transfer.json`, and `held-out.json` as the
  old topic had them.
- Include the design's sample items and exit ticket. Keep, rewrite or retire every old item so none contradicts the
  new lesson or tests what it no longer teaches. List each decision in `REPORT.md`.
- Every rule in guide §12 applies. The ones the pilot broke most: the item states its model (§12.4); each item stands
  alone; options true as written; no running product on exit or sealed items; code checks fail hard-coded and
  wrong-place fixes; keys computed.

### B4. Check until clean

From APP (README §4 has the exact commands):

1. `make.sh` runs the build (every assert, every wrong fix) and finalises into WT.
2. `node tools/lesson-apply.mjs --atlas WT/atlas --topic <topic> --check`: every gate passes.
3. `ADHY_ROOT=WT ADHY_PYTHON=PY node tools/adhy.mjs validate --course <course>`: no blocking lints, no schema errors, no
   G1 failures for your topic. Read every L24 (long sitting) warning and judge it. If a failure is in another
   author's topic, run it again; do not touch their files.
4. `ADHY_ROOT=WT ADHY_PYTHON=PY node tools/stock-check.mjs WT/atlas/topics/<topic>`: items run as the app runs them.
5. `node tools/render-lesson.mjs --content WT --course <course> --topic <topic> --out TOPIC/render`: the console file
   says "no errors".

Common gate failures in the pilot, and the fix: a reveal gate failure (the right option's text, or a typed answer,
appears in the screen text: reword or move it to `after_md`); a caption over 30 words; a turn prompt over 40 words; a
compare table over 8 rows (split it); a stepped picture over 8 steps; a code line over 60 characters; a print-only
starter that passes the check (give it a named line to fix); a text fence that draws (use a picture or a table).

---

## Part C. The self-review

Do this on the **rendered** lesson (`TOPIC/render/<topic>-text.txt` and both screenshots), not on your source. Fix,
rebuild and re-render until it is clean.

### C1. Screen by screen, as each learner

Take the course's two learners (guide §4): Python, **Ravi** then **Meera**; System Design, **Priya** then **Arjun**.
For every screen, as the first learner, then as the second:

1. Read only what is on this screen. Answer the question **before** reading the reveal, and write your answer down.
2. Note every word you would not know, every sentence that carries two ideas, anything you need that is not on this
   screen, and anything on it that gives the answer away.
3. Read the reveal. Did it fix a wrong answer without blame? Could you tell whether you were right?
4. Run the one-screen checklist (guide §11, the 16 points).
5. Look at the screen at 1280 x 800: does it fit without sideways scrolling? Is any picture label unreadable?

Record each finding and its fix in `REPORT.md` ("Self-review"). Expect to find several per sitting: in the pilot, every
lesson that reached a learner still had words used before they were defined.

### C2. The whole lesson

- Read only the screen titles, in order: does each state one point, and do they build the idea?
- Sittings: each 15 to 25 minutes (the L24 warning shows the app's estimate), each ending at a natural stopping point,
  each with its recap and "Last time" card.
- One product, one time origin, one model throughout; the numbers agree with the bench and with each other.
- The opening keeps the previous lesson's promise; the ending makes one the next lesson keeps.
- Can the learner do the target performance at the end? Try the exit ticket as the learner.

### C3. Self-solve every item

Read each item **alone**, as the blind solver will see it (no lesson, no key, no other item), and answer it from its
own text (guide §12.7). Could a careful expert say "it depends"? Is any option true in a way the key calls false? Does
it point at anything outside itself? Fix what you find.

### C4. The report

Write `TOPIC/REPORT.md`:
- the files written (WT paths and the build source);
- the format, the screen count per sitting, and the minutes per sitting;
- every place you departed from `design.v2.md`, and why;
- the check results (lesson-apply, validate, stock-check, the wrong-fix runs, the console);
- the render paths;
- items added, rewritten and retired (with ids);
- the self-review findings and fixes (C1 to C3);
- anything you are unsure of, for the lead.

### C5. Cross-topic effects

Write `TOPIC/cross-topic.md`: every change another topic, a unit file, a bench or the course needs because of your
lesson. One entry each:

```
## <target file, e.g. atlas/topics/py-booleans/topic.json, screen s-why-not-equals>
Reason: <one line>
Old text (exact, occurs once): <...>
New text: <...>
```

Typical entries: a forward or backward pointer; a prerequisite added to another topic's `requires`; a bench sentence;
a glossary term that moves (`introduces` in one topic, `uses` in another); an item in another topic that now
contradicts your lesson; a mock or case study that teaches the opposite. Never edit another topic yourself; the lead
applies all of a unit's notes together.

---

## Rules

- Write only in TOPIC and in your own topic folder in WT (`WT/atlas/topics/<topic>/`). Never edit other topics, unit or
  course files, APP, PILOT or COURSES' main checkout.
- No git commands that change anything. No AI provider calls. No network except what a capture needs (pip inside a
  scratch virtual environment).
- Never touch `~/Adhyayan`, `~/Library/Application Support/Adhyayan` or `/Applications/Adhyayan.app`. Never read
  `courses/index.local.json`.
- No servers on ports 5432, 8000, 8031, 8080, 8090, 8741, 8765, 8766 (the render tool picks its own port).
- Plain English in everything you write, learner text above all.

## Report back

Your final message: the files you wrote; for a design, three lines on the format and why; for a build, the screen
count per sitting, the check results, the render path, and anything you need decided.
