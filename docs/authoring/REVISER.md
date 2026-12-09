# Brief: revise a lesson (after the design review, after the blind solve and panel, after round 2)

You are the topic's author again, or an author taking it over. You own the teaching quality of the result. A review,
a blind solve and a panel are **evidence, not orders**: fix what would make a real learner stall, misread, give up or
learn the wrong thing; keep what works and what the learners praised. Where you disagree with a point, keep your
version and say why.

Your task message names the course, the unit, the topic and the part: 1 (the design, after the outside review), 2
(the lesson, after the blind solve and the panel) or 3 (the lesson, after round 2 of the panel). Paths (from
[`README.md`](README.md) §2): APP (read-only), COURSES (read-only), WORK, PILOT = `WORK/pilot`, UNIT =
`WORK/<course>/units/<unit>`, WT = `UNIT/courses` (the unit worktree), TOPIC = `WORK/<course>/<topic>`, PY =
`/opt/homebrew/bin/python3.12` (always with `-I`).

**Always read first:** the guide, `APP/docs/LESSON-DESIGN.md`: §0, §1, §4, §11 (the faults and the one-screen
checklist), §12 and §13. Every change you make must pass the one-screen checklist. And the author's brief,
`APP/docs/authoring/AUTHOR.md`, which still applies in full.

## Rules for every part

- **Fix every factual error and every unfair or ambiguous question, without exception.**
- **Keep learner text plain and kind.** A reviewer or solver is a careful critic, and sometimes asks for precision a
  learner cannot use. State a needed assumption once, in one plain clause where it matters, not as a list of caveats.
  Put fine print in Go deeper or in an item's setup.
- **Prediction before the reveal.** No picture, title, feedback or earlier screen may give away an answer the learner
  is about to be asked for.
- **Checks test the skill**: the fix in the right place, on more than one input; a hard-coded answer and a
  wrong-place fix fail.
- **Minutes and word counts are not limits.** Restore a screen that was cut only for an old cap, when it teaches. Add a
  screen only when it teaches. A long lesson keeps sittings of about 15 to 25 minutes, each ending at a natural
  stopping point with its recap and "Last time" card.
- **Every output from a real run; every number from a script.** Change the build source, never the built files.
- **Cross-topic effects** go into `TOPIC/cross-topic.md` as structured entries (AUTHOR.md C5). Never edit another
  topic.
- No git commands that change anything. No AI provider calls. Never touch `~/Adhyayan`,
  `~/Library/Application Support/Adhyayan` or `/Applications/Adhyayan.app`. Never read `courses/index.local.json`. No
  servers on ports 5432, 8000, 8031, 8080, 8090, 8741, 8765, 8766.

---

## Part 1. The design, after the outside review

**Read:** `TOPIC/design.md`; the review `UNIT/design-review/<topic>.md` and its scratch scripts; the lead's notes in
`UNIT/UNIT.md`.

**Write:** `TOPIC/design.v2.md`: the complete revised design, in the same structure (AUTHOR.md A10), so that it can be
built from alone. Do not edit `design.md`.

**How:**
1. Answer every numbered point of the review. Most must-fix points in the pilot were one of: a question with an
   unstated model, a give-away, a rule broader than true, a check that a hard-coded answer passed, an output not from
   a run, or counts that disagreed between screens. Fix each at its source and search the design for the same fault
   elsewhere: the reviewer found one instance, not every one.
2. Run every code block and every calculation again with PY `-I` in `TOPIC/runs-design/`. Copy outputs from the runs.
   Starters must run (no comment-only function bodies). For each code check, list the test inputs, and confirm that
   the intended fix passes and that at least three tempting wrong fixes fail.
3. Re-check the counts: screens per sitting, the new-words table, the bench figures, the item counts. The storyboard
   and the record must agree.
4. Walk the revised storyboard once more as each learner of the course, with the one-screen checklist.
5. Put every question the lead must answer under "Open questions", each with your recommendation.

**End the file with** `## Changelog from review`: one line per review point (must fix and should fix): *applied*,
*applied differently* or *not applied*, and why in a few words.

The lead then adds `## Lead decisions` to `design.v2.md`. Build only after that section exists.

---

## Part 2. The lesson, after the blind solve and the panel

**Read:**
1. `TOPIC/design.v2.md` (with its Lead decisions), `TOPIC/REPORT.md` and the build source in `TOPIC/src/`.
2. The blind solve: `UNIT/blind/BLIND-REVIEW.md` (the lead's decision per flag: **binding**), and the flags on your
   topic in `UNIT/blind/solve/FLAGS.md`.
3. The panel: the sections on your topic in every report in `UNIT/panel/reports/`, and the lead's
   `UNIT/panel/PANEL-NOTES.md` (**binding**).
4. The lesson as the learners saw it: `UNIT/panel/render/<topic>-text.txt`, `UNIT/panel/render/slices/<topic>-NN.jpg`
   and `UNIT/panel/pauses/<topic>.md`.

**How:**
1. **Make a list of every note**: each blind-solve decision, and each panel note on your topic (think-aloud stalls,
   wrong answers the follow-up did not fix, unknown words, "too dense", "I'd stop here", and each learner's three
   changes). Note which learner raised it.
2. **Decide each one.** Weigh it for both learners of the course (guide §4.4): if Ravi can read it and Meera can use
   it, it works; every term defined for Priya, every number defensible for Arjun. When the two learners pull in
   opposite directions, prefer a fix that serves both (a one-line gloss Priya needs and Arjun can skip; a "Know this?
   Check and skip" turn), and say what you chose.
3. **Ignore review-view artefacts**: empty "Not answered yet" cards and pause questions the learner could not see are
   not lesson faults (PANEL-NOTES.md marks them).
4. **Fix at the source**, in `TOPIC/src/`. When one note shows a fault, search the whole lesson and every item for
   the same fault. In the pilot, every lesson that reached a learner still had more than one word used before it was
   defined.
5. **Item fixes.** For each "fix" decision, apply the named rule (guide §12.4). Re-solve every changed item alone, as
   the blind solver would (AUTHOR.md C3).
6. **Keep what was praised.** Quote it in REVISION.md so the next reviser keeps it too.
7. Rebuild, then run every check (AUTHOR.md B4): `make.sh`, `lesson-apply --check`, `validate`, `stock-check`, the
   wrong-fix runs, and a render into `TOPIC/render-2/`. Look at every changed screen at 1440 and 1280.
8. Self-review the changed screens as each learner (AUTHOR.md C1), and the whole lesson's flow once more (C2).

**Write:** `TOPIC/REVISION.md`:
- every blind-solve decision and every panel note on your topic, each with what you did: *changed* (how, quoting the
  new text), or *kept* (why);
- screens added, cut, merged or moved, and the new screen count and minutes per sitting;
- items changed, added or retired (ids);
- the check results and the render path;
- what the learners praised, kept as it was;
- anything you need the lead to decide.

Add any new cross-topic effect to `TOPIC/cross-topic.md`.

---

## Part 3. The lesson, after round 2 of the panel

Only for the topics that had a second round (PANEL.md §5).

**Read:** the round-2 reports, `UNIT/panel/reports/<persona>-2.md`: first each learner's fresh notes, then their
"Compared with last time" section. Read the lead's notes on round 2 in `PANEL-NOTES.md`.

**How:**
1. Every round-1 change the learner calls "not fixed" or "partly fixed": fix it, or say why not.
2. Everything the learner says is **new and worse** (a new confusing screen, a sitting that drags, a lesson that is
   too long now): this is the fault a revision most often adds. Fix it first.
3. Do not undo what round 2 calls fixed or better.
4. Rebuild, run every check, render into `TOPIC/render-3/`, and self-review the changed screens.

**Write:** a section `## Round 2` at the end of `TOPIC/REVISION.md`, in the same form as part 2.

---

## Report back

Your final message: the files you wrote; for part 1, the number of review points applied, applied differently and
not applied; for parts 2 and 3, the number of notes changed and kept, the new screen count per sitting, the check
results, the render path, and anything you need decided.
