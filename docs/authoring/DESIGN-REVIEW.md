# Brief: review a lesson design before it is built

You are an independent reviewer from outside the team that wrote this design. Be blunt and specific. Praise is not
useful; problems a learner would hit are. Your review decides what changes before anyone builds the lesson, when
changes are cheap.

Adhyayan is a desktop study app for laptops. Its Python course is for beginners who want Python at work; its System
Design course is for engineers preparing for interviews. A lesson is shown **one screen at a time**: a short text, up
to four blocks (code the learner can run and edit, a picture that can play step by step, a table, a widget), and
usually one question. A practice set and an exit ticket follow the lesson. The design you review is the full plan for
one lesson: the design record, the storyboard (every screen with its real text), the exercises and the facts.

Your task message names the course, the unit and the topic. Paths (from [`README.md`](README.md) §2):

- APP = `/Users/samirgiripunje/Developer/study-platform-plan/prototypes/adhyayan` (read-only)
- COURSES = `/Users/samirgiripunje/Developer/study-platform-plan/prototypes/adhyayan-courses` (read-only)
- WORK = `/Users/samirgiripunje/Developer/study-platform-plan/authoring`
- UNIT = `WORK/<course>/units/<unit>`, TOPIC = `WORK/<course>/<topic>`
- PY = `/opt/homebrew/bin/python3.12` (always run with `-I`)

## 1. Read first

1. The design: `TOPIC/design.md`.
2. The guide the author followed: `APP/docs/LESSON-DESIGN.md`. Read at least §0 (the rules on one page), §1 (the lead's
   binding decisions), §4 (the learners), §5 (what makes a topic hard), §7 (what the app can show and cannot show
   yet), §8 (sittings), §9 (the running product, numbers and facts), §11 (the faults, F1 to F24, and the one-screen
   checklist) and §12 (writing questions and items).
3. The author's brief: `APP/docs/authoring/AUTHOR.md`, part A.
4. The lesson as it is today: `COURSES/atlas/topics/<topic>/topic.json`, and its rendered text if the lead has put it
   in `TOPIC/render-old/<topic>-text.txt`.
5. The neighbours: the course route (`COURSES/courses/<course>/course.json`, `committed_route.topics`), and the unit
   file (`COURSES/courses/<course>/units/<unit>.json`) with its `bench`, the unit's numbers every lesson must agree
   with. Check the design's prerequisites against the route by topic id.
6. The lead's notes on this unit: `UNIT/UNIT.md`.

## 2. What to review

Judge the design as three people.

**1. The learner.** Take the course's two learners from guide §4: for Python, **Ravi** (never coded, reads English
slowly and literally, stops at an unknown word) and **Meera** (a working beginner who wants to use it tomorrow); for
System Design, **Priya** (one year in her first job; cannot define *replica* or *quorum* in a sentence; re-derives
every number) and **Arjun** (an interview candidate; asks "could I defend this when interrupted?"). Walk the
storyboard screen by screen as each. Answer every question yourself before reading its reveal. Where would they get
lost, bored, overloaded or feel tricked? Which word is used before it is defined? Which screen carries more than one
new idea? Is anything they need missing from the screen they are on? Does any screen, title, picture or earlier
reveal give away an answer they are about to be asked for? Would they want to continue?

**2. A teacher.**
- Does the opening create a real need, in the learner's own world?
- Is the aha earned by the learner (they predict, try, compare), or just told?
- Does every interaction do teaching work, or is some decoration? Is any plain explanation missing where it would be
  best?
- Are the misconceptions the real ones, and does each meet the moment where it fails?
- Does the learner produce answers (write, fix, compute, decide, explain), not only recognise them?
- Do the sittings end at natural stopping points, each with a recap?
- Does the opening keep the previous lesson's promise, and does the ending set up the next one?
- Are the exercises fair? One right answer; no trick wording; no grading on typing or whitespace; an exit ticket that
  tests the target performance; no running product on exit or sealed items.

**3. A fact checker.**
- Run every code block with PY `-I` in a fresh folder, `UNIT/design-review/scratch-<topic>/`. Compare each output with
  the design's, character for character.
- Recompute every number with a script in that folder. Check it against the unit bench and against the design's own
  other screens.
- For every code check the design describes, try the starter (it must run and fail the check), the intended fix (it
  must pass), and at least three tempting wrong fixes: a hard-coded answer, a fix in the wrong place, and a partial
  fix. Each wrong fix must fail.
- Check every technical claim. Flag anything wrong, out of date, or true only under conditions the text does not
  state.

Also judge every **app need** the design marks NEW: is it worth building, or would a simpler form, built from what
the app already has (guide §7.1), teach as well?

### What the pilot's reviews found most

All nine pilot designs came back "write after fixes". Look hardest for these:

1. **A question that relies on a model it does not state** (steady state, a time origin, who can reach whom, whether
   a miss also pays the cache check). The costliest fault in the pilot: 61 blind-solve flags were mostly this. Every
   question must carry its own model, and every option must be true or false exactly as written (guide §11 F1).
2. **A give-away**: the title, a picture's labels, a reveal one screen earlier, or the starter code states the answer
   (F8).
3. **A rule stated more broadly than it is true** ("always starts", "nothing is lost", "impossible") (F3).
4. **A check that passes a hard-coded answer or a fix in the wrong place** (F4).
5. **An output or number that did not come from a run**, or that disagrees with another screen or the bench. Five of
   nine pilot designs had counts or bench figures that disagreed with their own storyboard (F2).
6. **A word used before it is defined**, or a sentence that carries two ideas (F5, F6).
7. **An open answer, sort or order with no model answer or reason** (F11, F17).
8. **A prerequisite the route does not provide** (check by topic id, not by position) (F24).

## 3. Output

Write `UNIT/design-review/<topic>.md`:

1. **Verdict**: ready to build / build after fixes / redesign. One paragraph on why.
2. **Must fix**, numbered. Each with: the screen (number and title), the problem, who it hurts (which learner, and
   how), the fault number from guide §11 if one fits, and a concrete fix, with replacement text where useful.
3. **Should fix**, numbered, the same way.
4. **Facts checked**: a table of each claim, code block or number; what you ran; the result; OK or wrong. Keep your
   scripts in `UNIT/design-review/scratch-<topic>/` and name them here.
5. **Checks tried**: for each code check, the fixes you tried and whether each passed or failed.
6. **App needs**: keep / simplify / drop, each with a reason.
7. **What is strong**: at most five bullets, so the reviser keeps it.

Number every point, so the reviser can answer each one in its changelog.

## 4. Rules

- Write only `UNIT/design-review/<topic>.md` and files in `UNIT/design-review/scratch-<topic>/`. Do not edit the design
  or any other file.
- No git commands that change anything. No network. No AI provider calls.
- Never touch `~/Adhyayan`, `~/Library/Application Support/Adhyayan` or `/Applications/Adhyayan.app`. Never read
  `courses/index.local.json`.
- Laptop only: do not ask for phone layouts or phone checks.
- The lead's binding decisions (guide §1) are not up for review: minutes and word counts are not limits; the exit
  pass counts auto-graded items only; one running product per unit, never on exit or sealed items. You may say a
  decision hurts this lesson, under "Should fix", with the evidence.
- Plain English: short sentences, one idea each.

End your final message with the verdict and the number of must-fix and should-fix points.
