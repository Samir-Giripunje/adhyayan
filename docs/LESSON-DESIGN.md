# Lesson design: the Adhyayan lesson playbook

Status: definitive guide, 2026-12-09, written after the 13-lesson pilot. It replaces the draft of 2026-12-08. Every
new or redesigned lesson follows it. The briefs that put it to work are in [`docs/authoring/`](authoring/README.md).
The JSON shape of a screen lesson is in [`AUTHORING.md`](../AUTHORING.md) §0b and in the author skill
(`desk/.agents/skills/adhy-author/SKILL.md`, "Screen lessons"). This guide says *what to teach and how*; those say
*how to write it down*.

Who reads this: the author (Sonnet 5.5 or Opus 5.5) who designs and builds a lesson, the outside design reviewer, the
reviser, and the lead. Read it in full before your first topic. After that, re-read §11 (faults), §12 (items) and
§14 (exemplars) before each topic.

A word on words. A **screen** is one page of a lesson; the learner sees one at a time. A **turn** is something the
learner does on a screen (pick, type, sort, write). A **guess** is a turn that is never marked. A **reveal**
(`after_md`) is the text shown after the turn is answered. A **then-turn** is a second turn on the same screen. A
**sitting** is a part of a long lesson the learner can do in one go. The **bench** is the unit's running product and
its numbers. **KC** means knowledge component: one thing the learner must know or do.

## Contents

0. The rules on one page
1. Lead decisions (binding)
2. Why this guide exists
3. Principles
4. The learners
5. What makes a topic hard
6. Formats
7. What the app can show
8. Length, sittings and stopping points
9. The running product, numbers and facts
10. The design record and the storyboard
11. Faults to prevent: the checklist
12. Writing questions and items
13. What works: patterns to reuse
14. Exemplars: one lesson per format
15. How lessons get made
16. The pilot: what was done and what it showed
- Appendix A. Errors fixed in the old lessons (done)
- Appendix B. Route gaps and the scale-phase backlog
- Appendix C. Still open after the pilot

---

## 0. The rules on one page

If you remember nothing else, remember these. Each one is explained, with its pilot evidence, later in the guide.

0. **Teach first; a lesson is not a quiz.** A good teacher explains, with examples and pictures, in connected prose.
   A question appears only where it teaches: a real prediction, practising a procedure just shown, or producing
   something. No busywork. Rules 1 to 12 say how to write a question *well*; they never mean every screen needs one.
   (§1 decision 12)

1. **Every question carries its own model.** If an answer depends on an assumption (steady state, a time origin,
   who can reach whom, "ignore X"), the question says it in one clause. Every option is true or false exactly as
   written. (§11 F1)
2. **Every output is copied from a real run, and every number is computed by a script.** Never type an output or a
   number from memory. (§11 F2, §9)
3. **Define every new word on the screen where it first appears**, in one plain sentence, beside the word. (§11 F5)
4. **One new idea per screen, one idea per sentence**, and at most two new words or symbols per screen. (§11 F6)
5. **Everything the learner needs to answer is on the screen; nothing on the screen gives the answer away.** (§11 F7,
   F8)
6. **Guess only where two natural ideas compete.** Say "no marks". The reveal names the natural guess and why it is
   natural, before it explains. (§11 F9)
7. **Every open answer, sort and order gets a model answer or a reason.** The learner must be able to tell whether
   they were right. (§11 F11, F17)
8. **Code checks test the skill, not one output.** They run on more than one data set; a hard-coded answer and a fix
   in the wrong place must fail. (§11 F4)
9. **Every rule comes with its "because"**, and is stated only as broadly as it is true. (§11 F3, F14)
10. **The learner's own world is the picture**, and one running product carries the unit. (§13)
11. **A lesson longer than about 20 minutes gets sittings** of about 15 to 25 minutes, each with a named stopping
    point, a sitting recap and a "Last time" card. (§8)
12. **The learner produces.** Python learners write and fix code; System Design learners compute, decide and say it.
    (§3)

---

## 1. Lead decisions (binding)

These were decided by the lead during and after the pilot. They override anything else in this guide or in older
briefs.

1. **Learner first.** The goal is deep understanding, enjoyment and wanting to continue. There is no single template.
   Each topic picks the format that teaches it best. Interaction goes only where it teaches; plain explanation where
   that is best.
2. **Minutes and word counts are not limits.** Never cut a screen that teaches to fit a number. Length is still a
   cost to the learner: add a screen only when it teaches. A long lesson gets sittings of about 15 to 25 minutes, each
   ending at a named stopping point with a sitting recap (an ask, 1 to 3 points (up to 6 when needed), a pitfall), and each later sitting
   opens with a "Last time" card.
3. **Exit tickets.** The pass counts auto-graded items only. Open "explain" items may sit on the exit ticket
   unscored, and always come with a model answer. (The app does this since app batch 5 item 10: such an item is shown
   as "for your interview practice" with its model answer open, and the pass needs the auto-graded items only. See §12.2.)
4. **One running product per unit.** The unit bench is the source of its numbers. The running product may appear in
   the lesson and in practice items. It never appears in exit-ticket items or sealed forms (those use a fresh
   product, so they test transfer).
5. **Laptop only.** Design for 1440 x 900 and 1280 x 800. No phone layouts, phone checks or phone screenshots.
6. **Real runs, computed numbers.** Every output is copied from a real run of Python 3.12
   (`/opt/homebrew/bin/python3.12 -I`). Every number is computed by a script.
7. **Cross-topic effects are written down and applied together.** A change that touches another topic (a forward
   pointer, a moved prerequisite, a bench sentence, a glossary entry) is recorded and ships in the same commit as the
   lesson that causes it.
8. **The lead reviews every design before writing, and every lesson after.**
9. **Exit items may reach level 3, big topics may have 4 to 6 KCs, Go deeper may have up to 5 sections, and a topic
   may require up to 5 topics** (app batch 4, items 8, 12, 18).
10. **Python: virtual environments come before pip.** pip then installs into the learner's own environment.
11. **Honest motivation.** Never credit a tool with something it does not do (for example, a class does not catch a
    misspelled field). Never write "impossible"; write the risk and the model behind it.

12. **Teach first; a lesson is not a quiz** (lead, 2026-12-10). The first rewrite pass came out correct but felt like
    one exercise after another: a question on nearly every screen (py-strings: 27 questions on 17 screens), about 60
    words of explanation between them, and prose written as a list of short facts. That is the shallow first pass
    again in a new form. From now on:
    - **The backbone is a good teacher explaining.** Connected prose that builds the idea: why it exists, how it works,
      a worked example, what goes wrong and why. Use as many words as the idea needs. Most screens teach; a screen does
      not need a question.
    - **A question must earn its place.** Ask only where the learner must commit before the explanation lands (two
      natural ideas really compete), must practise a procedure they have just seen worked, or must produce something
      (write or fix code, decide, estimate, say a design). Checking understanding after every paragraph belongs in the
      practice set, not the lesson.
    - **No busywork.** Never ask the learner to repeat what the screen just said, to count by hand what a tool just
      counted, to copy a number from the line above, or to answer a question that does not move the idea forward.
    - **Write like a person teaching, not a form.** Plain words for Ravi, but sentences that connect ("because", "so",
      "but", "which means") and vary in length. One idea per paragraph, not one fact per sentence.
    - **A shape signal, not a quota:** if more than about half the screens carry a question, or marked questions sit on
      three screens in a row, the design must say why each one teaches. Reviewers treat a lesson that feels like a quiz
      as must-fix, however correct it is. The checklist is `authoring/LEARNING-LENS.md`.
---

## 2. Why this guide exists

The Python and System Design courses were first written to one template: a situation and a guess, a 40-word answer,
3 to 5 short steps, a recap. Every lesson came out correct, calm and thin. Five reviews of 27 old lessons (two
simulated beginners for Python, a simulated interview candidate for System Design, a learning designer, and a survey
of how strong teachers present these topics) found the same faults:

1. **One shape for every topic.** All 27 lessons had 200 to 330 words, whatever the topic.
2. **Reasons hidden, conclusions stated.** The "why" sat in a collapsed Go deeper section.
3. **Learners recognised; they rarely produced.** About 230 Python practice items held one "write code" item.
4. **Some lessons crammed three levels into one; others never showed why the idea exists.**
5. **Lessons did not connect.** Every lesson started a new example; nothing was built across lessons.
6. **Interaction was uniform and sometimes hollow** (sliders for exact answers, a guess on every lesson).
7. **The checks that would have caught this never ran.**

The root cause: an expert explaining a topic leaves out most of the decisions they make, and a template with word caps
makes it worse. The fix, proven by the pilot (§16): a **design step for each topic** before writing, a **set of
formats** chosen by what makes the topic hard, and **learner review of the rendered lesson** before it ships.

---

## 3. Principles

1. **Design each topic on its own.** Start from what makes *this* topic hard for *this* learner, then choose the
   format. Never start from a template, and never start from the old lesson's shape.
2. **Different courses, different scaffolding.** Python beginners get full explanation, worked examples and small
   steps first, then gradually less help. Interview candidates get the problem first, denser steps and a way to skip
   what they know (the *expertise reversal effect*: help that a beginner needs slows down someone who already knows).
3. **Problem before solution** for every "why does this exist" topic. The learner hits the problem with what they
   already know; the mechanism arrives as the fix; then its new costs.
4. **Reasons in the main path.** The main path explains *why*, not only *what*. Go deeper holds true extras, never the
   reason the lesson needs.
5. **Name the wrong model, then break it** at the exact moment it fails, kindly.
6. **Learners produce.** Python learners write, run and fix code in most lessons (read, then change, then write:
   the PRIMM order: Predict, Run, Investigate, Modify, Make). System Design learners compute, decide, say their answer
   in their own words, and handle a "what changes if…" push.
7. **Interaction only where it teaches.** Use it when the idea is a committed prediction, a process over time, how one
   quantity responds to another, or a procedure to practise. Otherwise write a clear explanation with a static
   picture. A lesson with little interaction is fine when that teaches best (py-float-precision is a clear
   explanation of six screens). Every interactive piece has a question, one or two controls, a starting state that
   already shows something, text that says what to notice, and a check after.
8. **No decoration.** Stories, characters and pictures stay only when they carry the idea. Fun comes from a real
   puzzle, real stakes and visible progress.
9. **One idea per screen, and as many screens as the topic needs.** Length follows difficulty. Split long lessons
   into sittings rather than cut what teaches.
10. **Lessons form a journey.** One running product per unit, recall of earlier ideas at the start, spiral returns at
    greater depth, and case studies visibly built from earlier lessons. End each lesson with a promise the next one
    keeps.
11. **Exercises test what the lesson promised.** Write the exit ticket first, from the target performance.
12. **Plain words, and kindness to the beginner.** Short sentences, one idea each. No idioms ("bare", "in good
    company", "by habit", "sneakier"). Programmer words get a plain gloss the first time ("raises" → "gives an
    error"; "in place" → "changes the list itself"). After a wrong answer: one kind line, the reason, and a small next
    step. After every big idea, a small win.
13. **Test with learners.** Every lesson is read, as rendered, by simulated learners before it ships. Their questions
    are bug reports. Their praise tells you what to keep.

---

## 4. The learners

Design for a person, not an average. The pilot used four simulated learners. Their needs were different enough that
a lesson must be checked as each of them (§15, step 3 and step 4). All quotes are from the pilot reports
(`authoring/pilot/panel/*/reports/`, `authoring/pilot/panel2/*/reports/`).

### 4.1 Python: a beginner who wants Python at work

**Ravi** (the hardest reader; design for him first). 35, runs a small shop, never wrote code, wants Python for his
stock lists. English is not his first language: he reads it, but slowly. He reads words literally. He stops at a word
he does not know. "If I feel stupid, I usually stop."

What Ravi needs:
- **Plain words, short sentences, no idioms.** He almost stopped at "floating point" (in the old lessons, a Ravi
  reader thought of a boat for "float"). He did not know "edges", "clinic", "sound", "sneakier", "by habit",
  "short-lived". Gloss the English word as well as the Python word. Tell him which words he may skip ("You can skip
  the words *literal* and *base 10*" "was a gift").
- **Every new word beside its plain meaning, every time, in the lesson that teaches it**: "remainder (what is left
  over)". "One idea per sentence is easier for me."
- **A picture from his own world before a paragraph.** "I remember pictures, not paragraphs." The bags of sweets for
  `//` and `%` "carried the whole lesson".
- **At most two new words or symbols per screen.** New symbols (`>`, `:.2f`, `==`, `lambda`) each get a plain
  sentence. "Four new facts in one text block is too heavy."
- **Everything on the screen he is looking at.** He sees one screen at a time. "'The order card is on the screen
  above' does not work when I see one screen at a time."
- **A warning before a trap built on something he may have forgotten** (`sort()` gives back `None`; `.get` with a
  default hides a typo).
- **A follow-up after every question, order questions included,** and a model answer after every written answer (he
  asked for one after py-init-attributes' and py-virtual-environments' written questions).
- **A silent-failure rule in a box of its own**: "I need that rule stated as a rule, not inside a sentence."
- **Feedback that does not over-claim**: "I did not feel I predicted it. I picked from three choices."
- **No author's notes in the steps**: a "not yet checked" note made him "worry the steps may be wrong".
- **Kind reveals.** "Many wrong answers - but each one had a follow-up that fixed me, and I never felt stupid, only
  caught."
- **A break in the middle of a 25-minute lesson.** "The lesson itself says 'Good place for a break' in the middle,
  which I am thankful for."

**Meera** (the working beginner). 29, works in operations, fluent English, learns after work so she can build her
reports faster. She judges a lesson by whether she can use it tomorrow.

What Meera needs:
- **One report that grows across lessons.** "Having the report from screen 1 back in the editor makes this feel like
  finishing a job." "Reusing `total` from the earlier header makes the change small enough to remember."
- **To prove she can do it herself before the break**: "Give me a tiny grid repair to type … I'd like to prove I can
  make two separate rows myself." And to run other people's scripts: "I need to be able to run other people's
  scripts."
- **Scoped promises.** She noticed "Always starts" was too broad and asked "Nothing of yours is lost" — what about
  packages I added?
- **A reason to choose** (class or dict: "one concrete reason"), and feedback that says what her choice means.
- **Units in output** ("add 'min'") and checks she can use at work: "Seeing `1090.0` bigger than every input gave me
  a quick check I can actually use at work."
- **Natural stopping points.** "Twenty-five minutes with no named stopping point would make me leave after the first
  fix."
- **No repeats of what she has just traced.** "I've just done that twice." She would rather two half-screens were
  merged than "another full screen just to enter either half of an answer I'd already worked out".

### 4.2 System Design: an engineer preparing for interviews

**Arjun** (the interview candidate). An engineer with six weeks to interviews. Has shipped REST services on
PostgreSQL and used some Redis. He judges every screen by one test: "could I defend this when interrupted and asked
for a number?"

What Arjun needs:
- **Numbers he can defend.** Every estimate states its assumptions and a boundary check (exactly 99%; 74 versus 75
  workers; 12 characters fail, 13 pass).
- **The hard follow-up and a decision to defend**, not another forward calculation. "I'd start skipping ahead if the
  next lesson kept asking me to multiply by the same miss fraction."
- **Guarantees separated from best effort** ("which guarantee it, which soften it?"), and promises scoped (at-least-once
  within retention and retry limits).
- **The interview sentence**, and the expert's answer to compare after his own. "I like having to join the numbers
  into sentences."
- **No paperwork between decisions**: no tall record cards, no predictable cards ("The middle practice cards start to
  feel predictable"), no definitions repeated before the design.
- **Promises tightened before he defends them**, and the inputs of every number: "I'd lose trust if I were expected to
  defend the restart timing without its inputs."

**Priya** (the junior developer). 23, one year in her first job, writes API endpoints; seniors decide the
architecture. She knows the names of earlier topics but "could not define *replica*, *partition* or *quorum* in a
sentence". She reads carefully and re-derives every number.

What Priya needs:
- **A glossary line** for the few words she cannot define, at the top or at first use.
- **One idea per sentence.** "This sentence carries three ideas and I read it twice." She used "dense", "three ideas"
  or "one idea" 26 times in three reports.
- **Numbers that agree everywhere.** She hand-checked 62⁶, 31%, 65.5%, 1.45x and 5x. "That consistency is a big part
  of why I trusted this lesson."
- **The load-bearing claim shown**, not waved away ("how is beyond this lesson" was what she could not reason about).
- **To type the second case herself**, and to see a model answer for every open answer. "Right now I often cannot
  tell whether I was right."
- **Pictures of chains and races**, words instead of e-notation (`5.18e-8`), and a pinned strip of running numbers.
- **Discovery.** On CAP's "Two worlds": "I discovered the impossibility instead of recognising it."
- **Permission to be bad first**: "I liked being allowed to be bad at this first." An unmarked opening answer, compared
  with her final one, relaxed her.
- **Two formulas side by side** when two quantities are easy to confuse (this job's wait, and the time until the line
  is empty).

### 4.3 What made every learner continue, and what would make them stop

Every learner, in every report of both rounds, said they would continue (one "maybe", py-float-precision, Ravi round
1). The pilot lost no one; where it failed, it lost *comfort*.

**They continued because:** the next topic is needed for their own work (stock list, report, interviews); the screens
were short; there was a small win after each idea; a wrong guess was fixed without blame; the lesson ended with a
promise the next lesson keeps (Meera: "I finish expecting to add `tabulate`"; Arjun: "The recap gives me a reason to
continue").

**They said they would stop at:** "a screen with only long text, or a word I do not know that is not explained, or
'the screen above' when I cannot look above" (Ravi); new code like `f"{total:.2f}"` with no explanation; a four-line
select-all over code; an order question with no follow-up; an open answer with no check; "a run of formula screens
without the shop story" (Priya); repeated definitions before a design to defend, and "paperwork between decisions"
(Arjun).

### 4.4 Designing for both learners of a course

- **Python:** write for Ravi's reading and Meera's purpose. If Ravi can read it and Meera can use it, it works.
- **System Design:** write for Priya's understanding and Arjun's defence. Every term defined for Priya; every number
  and decision defensible for Arjun. Offer a skip check ("Know hit ratios? Check and skip ahead") where Arjun would
  be bored by what Priya needs.

---

## 5. What makes a topic hard

The design names the main kind of difficulty. It picks the format. Most topics combine two kinds; the second may
shape one or two screens.

| Kind | What makes it hard | Examples |
|---|---|---|
| **A. Hidden state** | The learner must picture runtime state the code does not show | variables, aliasing, scope, functions, loops, init and attributes, generators, closures |
| **B. Precise rules with edge cases** | Small exact rules where intuition misleads | numbers and division, if/elif order, range stop, truthiness, KeyError, quorum R + W > N |
| **C. Tools outside the editor** | Happens in a terminal or across windows; invisible and environmental | running Python, virtual environments, pip, project layout |
| **D. Diagnosis** | Reading an unfamiliar artefact under stress, from symptom to cause | tracebacks, debugging, failure reviews, outages |
| **E. Process over time** | Who talks to whom, in what order, and what happens when a part fails | DNS, HTTP, cache-aside, load balancers, queues, replication, partitions |
| **F. Quantitative model** | A small formula with a surprising shape | Little's law, hit ratio, availability, backlog, keys moved, estimation |
| **G. Judgement and trade-off** | No single right answer; choose per context and name the cost | CAP, SQL vs NoSQL, sync vs async replication, composition vs inheritance |
| **H. Synthesis and open design** | Combine many parts into a design and narrate it | case studies, scale to millions, mocks |
| **I. Fluency** | Must become fast and automatic | estimation arithmetic, precedence, string methods, f-strings, slicing |
| **J. Families and vocabulary** | Members that sound alike | status codes, DNS records, exception types, NoSQL store types |
| **K. Why it exists** | The mechanism only makes sense once the problem is felt | classes, functions, venvs, caches, load balancers, queues, idempotency |

**Pilot evidence on difficulty.** Topics of kinds G and H, and topics whose items rest on a numeric or protocol model
(E, F), drew by far the most blind-solve flags: sd-cap-theorem 15 of 41 answerable items, sd-message-queues 12 of 51,
sd-case-url-shortener 9 of 47, against 0 in four Python lessons of kind A. Floats (B, with hidden binary storage) drew
9. These are the topics where the model must be stated hardest, and where Opus authors (§15) earn their cost.

---

## 6. Formats

Formats are arcs with a signature move, not templates. A lesson may chain two (sd-cap-theorem is a design walkthrough
whose middle sitting is contrasting cases). The app checks each format's screen range, its number of sittings and
its signature (`app/core/screens.js`, `FORMATS`). The exemplar column points at §14.

| Format (`format`) | For kinds | Arc and signature move | Screens / sittings | Pilot exemplar |
|---|---|---|---|---|
| Predict and step (`predict-step`) | A | Code beside a memory or sequence picture that opens at step 1 and stops before the key line: "which arrow changes?". Ends with a variant the learner predicts unaided | 6–14 / 2 | py-mutability-aliasing, py-hidden-sharing |
| Tinker lab (`tinker-lab`) | B, I | Small runnable cells with a goal and a check; rules found by experiment, then named; then short predictions with one gotcha | 5–14 / 2 | py-numbers, py-whole-division |
| Before, pain, after (`before-pain-after`) | K | Do the job the hard way until it breaks; "what would you add?"; the mechanism; its bill | 6–16 / 2 | py-classes-objects |
| Diagnosis clinic (`diagnosis-clinic`) | D | A real broken artefact first; pick where to look; hypothesis, check, fix, run; cause and symptom move further apart each round | 6–14 / 2 | py-reading-tracebacks, py-init-attributes |
| Do-along terminal (`do-along-terminal`) | C | Real commands per system with the expected output beside each; a check on the learner's own machine | 6–16 / 2 | py-virtual-environments |
| Model explorer (`model-explorer`) | F | Predict the shape; a widget with one to three controls; a goal; one estimate by hand ending in "so we need…" | 6–14 / 2 | none pure; see sd-cache-basics screens 9–11, sd-message-queues screen 12 |
| Protocol stepper with faults (`protocol-stepper`) | E | A sequence picture that plays message by message; predict the next; switch a fault on; predict again | 6–16 / 2 | sd-message-queues |
| Contrasting cases and decisions (`contrasting-cases`) | G | Options through the same scenario side by side, each with its cost; short decision cards with the deciding factor; a one-sentence answer | 5–14 / 2 | none pure; see sd-cap-theorem sitting 2 |
| Design walkthrough (`design-walkthrough`) | H (and G, F at depth) | Requirements, numbers, API, data, baseline, then deep dives forced by a named bottleneck or failure; the learner decides first; numbers carry forward; ends by saying the design against a rubric | 8–32 / 3 | sd-case-url-shortener, sd-cap-theorem, sd-cache-basics |
| Fluency drill (`fluency-drill`) | I | One short explanation, then reps with immediate feedback; spaced repeats later | 4–12 / 1 | none yet |
| Family map (`family-map`) | J | The sorting rule first; one card per member in one layout; mixed "which one is this?" with near-miss pairs | 5–14 / 1 | none yet |
| Edge sweep (`edge-sweep`) | B | One precise rule and why it holds, then 6 to 10 predictions from obvious to surprising | 5–12 / 1 | none yet |
| Clear explanation (`clear-explanation`) | any, when interaction adds little | Well-written prose with a static picture or table, one worked example, checks only where they help (none is fine) | 2–6 / 1 | py-float-precision |

Layers over any format: an **interviewer or incident frame** for System Design (an interviewer's question or a real
failure opens the lesson; the learner says the answer at the end), and a **work frame** for Python (a step of the
learner's report).

**Choosing.** Name the main kind (§5). Take its format. Then ask: "does the obvious alternative teach this better?"
and write the answer in the design record. In the pilot, sd-cache-basics moved from model explorer to design walkthrough because
its design needed about 19 turns and a model explorer allows at most 14 screens (a cap decided the format: say so in
the design and ask the lead if the cap, not the teaching, is choosing). py-virtual-environments was rebuilt as a real
do-along after the panel ("Do this now" on screens 4–11).

**Formats with no pilot exemplar** (fluency drill, family map, edge sweep, and a pure model explorer or contrasting
cases lesson): the first lesson of each gets an Opus author and the full two-round panel (§15).

---

## 7. What the app can show

This is what a screen lesson can use today (app at commit `85c626a`). The shapes and caps are in AUTHORING.md §0b and
the author skill. AUTHORING.md §0b lists `then` and `sitting` among a screen's fields, but does not yet show a
then-turn's shape or a sitting's `recap` (ask, points, pitfall); the author skill ("Screen lessons") does.
`app/core/demo-screens.js` is a complete, gate-passing example of every piece. See any lesson, or a draft of
one, in the app: `?dev=1#/dev/desk/<topic>/<screen>`, in both looks, by day and by night.

### 7.1 The pieces

**The lesson.** `format` and `screens`, plus `recall` (1–3 warm-up questions on earlier topics, before screen 1,
never marked, skippable), `recap` (the lesson's closing card: an ask, 2–3 points (up to 6 when needed), a pitfall), `deeper` (up to 5
collapsed Go deeper sections), `glossary`, `misconceptions`, `anticipated_doubts`, `visual_fit`.

**A screen** has a title, text (`md`, as long as the idea needs), up to ten blocks, and a turn only when one teaches (§1 decision 12).
- `guess: true` makes the turn a **guess**: a pick or a slider, never marked.
- `after_md` is the **reveal**, shown once the turn is answered or the guess is locked.
- `then` is a **then-turn**: a second turn that opens under the first once that is answered, with its own reveal.
  Use it to apply the rule just checked to a new case (py-whole-division screen 4: full hours, then minutes left;
  sd-cap-theorem screen 16: merge likes, then type the count). Nothing shown before it may give its answer away.
- `layout: "wide"` gives a picture or code cell the full width (up to 1,100 px); `layout: "columns"` puts two or more
  blocks side by side.
- `skip` is a **"you know this"** check: pass it and jump ahead (at least two screens, same sitting).
- `sitting` on a screen starts a new sitting: a title, a short `recap_md` for the "Last time" card, and a `recap` (ask,
  1–3 points, up to 6 when needed, pitfall) shown at the end of that sitting.
- `introduces`: at most two new terms per screen, each with a glossary entry.

**Turn forms.**

| Form | What the learner does | Use it for |
|---|---|---|
| `pick` | Chooses one (or several, `multi`) option; each option has its own feedback | Most checks; guesses |
| `number` | A slider, or **typed** (`typed: true`) with a unit, tolerance or one-sided bound, and feedback for common wrong values | Any value where producing it is the skill (typed); estimates (slider) |
| `fill` | Fills 1–3 blanks, from options or **typed** | A formula, a term, a short line |
| `sort` | Puts 4–8 items into 2–3 buckets | Guarantee or mitigation; which lines change the list |
| `order` | Puts 3–6 items in order | A procedure, a chain of calls |
| `output` | Says what code prints | Tracing |
| `open` | Writes a few sentences; then ticks a 3–5 point rubric against a model answer; optional `pushback` (the interviewer's follow-up) and a second answer | Saying a design, explaining a choice |

`carry: "<label>"` on a turn keeps the learner's answer; a `carried` block on a later screen shows it again, and the
"Last time" card shows them all.

**Blocks.**
- `code` (read-only code or output) and **`code_cell`** (Python the learner edits and runs in the browser, Python
  3.12 via Pyodide): a goal, locked lines, a check (`output`, or `tests`, run on the shown data and on 2–6 variants),
  hints, a solution, a success line. `readonly: true` makes a runnable example; `raises` names the error a cell is
  meant to end with.
- **Pictures** (`diagram`): `flow`, `architecture`, `sequence`, `chart`, `memory` (names and values, with arrows;
  labelled "Names", "Values" and "your script"), `traceback` (a real traceback beside its numbered source, with gutter
  labels and "tap the line" questions), and `image` (a local file under `atlas/assets/` or `app/assets/`, with credit
  and licence). `start: 1` opens a flow, sequence or memory picture at step 1 with Back and Next; `pauses` (1–3) stop
  Next to ask a question, take a guess, or show a note.
- **Faults on a sequence** (`spec.faults`): the learner places a crash, a slow step or a cut link, predicts the
  outcome, then sees it play.
- **Widgets** (`visual`): the generic set (`calc`, `plot`, `flow`, `trace-table`, `array`, `tree`, `compare`,
  `graph`, `matrix`, `timeline`) plus `queue-sim` (arrivals, workers, backlog over time, with an optional bound on the queue and on what the next step takes), `hash-ring` (keys on a ring; several points a server, shares of the ring, copies), `quorum-boxes` (which copies got a
  save and which a read asks) `shard-boxes` (accounts on shards under named rules, which slide between them, with the shards each question asks) and `near-cells` (a map where a search by squares finds or misses places). Each has
  tasks that start false and can be reached.
- `compare` (a table of at most 4 columns and 8 rows), `callout` (tip, note, warning), `worked_example` (steps the
  learner finishes), `systems` (tabs per operating system: Mac, Linux, Command Prompt, PowerShell; opens on the
  learner's system), `carried`.

### 7.2 Caps that still apply

There is no total word cap, no step count and no minute cap. The numbers below only catch accidents. They are not targets, and
they are never a reason to leave out an explanation: say what the idea needs, and split a screen when it holds two ideas.

| Piece | Cap |
|---|---|
| Screen title | 10 words |
| Screen text (`md`) | 300 words. Most screens need 100 to 180. Split a screen when it holds two ideas, not to pass a number |
| Reveal (`after_md`, `then.after_md`) | 250 words |
| Blocks per screen | 6 |
| New terms per screen (`introduces`) | 2 |
| Pick option | 50 words; feedback (`why_md`) 70: say why it is wrong and what is true instead; explanation (`explain_md`) 80 |
| Turn prompt | 80 words (open answer: 120; its model answer 300; rubric 3–5 points of 40 words) |
| Callout | 300 words; caption 50 words |
| Compare table | 4 columns, 8 rows, 20 words a cell |
| Code cell | 30 lines of 60 characters (the learner's own file, `mine`: 200 lines of 79, 60 lines of output, 8 tests); goal and success 80 words; 1–4 hints of 60 words |
| Picture | 9 boxes, 10 arrows, labels of 4 words; a stepped picture at most 8 steps |
| Sitting | 3–16 screens; title 8 words; "Last time" text 100 words; recap 1–6 points |
| Go deeper | 8 sections of 400 words |
| Recall | 1–3 questions |
| KCs | big topic 4–6 (the architect's record takes up to 6 too) |
| Exit ticket | standard 3–5 items, big 4–6, micro 2; level 1–3 |

A sitting longer than about 25 minutes gives a warning (lint L24), not a failure. The format's screen range and
sitting count are the usual shape, not caps (app batch 5 items 9 and 13): a lesson outside them gets a warning (the
Referee's `format` and `sittings` rows say so in their detail, and L24 warns), and only a runaway lesson is refused
(more than 60 screens or 8 sittings). Never cut a screen that teaches to fit a range: add a sitting instead.

### 7.3 What app batch 5 changed (and what the app still cannot do)

These were the open items of `authoring/APP-FIXES-5.md`; all are built (branch `lesson-features-5`). Check the app log
for the merge before relying on one in a lesson the real app will read.

- **Order questions** show a hint ("Drag or use the arrows to put them in order."), a drag handle and arrows on every
  row, and slot numbers only after the first move, so the starting order does not read as an answer (item 5). Still give
  every order question a follow-up that says why the order is right.
- **"Show all"** lists every step of a stepped picture (every message of a sequence) and each pause's question or note
  under it (items 6, 12).
- **Charts and plots label named points** with their value: a chart's `annotations` (at most 8) and a plot's `points`
  (at most 6) (item 2). Write the number that matters into the question as well, so the label confirms it.
- **Carried answers** show one line each; the latest are open and longer earlier ones fold (item 1).
- **`hide_record: true`** on the first screen of a later sitting keeps the "Last time" record out of the card until the
  learner has answered that screen's turn: use it before a "rebuild from memory" screen (item 3).
- **Compare tables take 8 rows** (item 7), on screens and in flow steps.
- **The queue simulator takes one time origin** (`origin`: `"peak_end"`, `"start"` or a number of seconds) for the axis,
  the marks and the readouts (item 11). Say in `x_label` what the axis counts.
- **The traceback viewer** puts the entry tag in a gutter beside the code (item 8).
- **Exit tickets pass on the auto-graded items only** (item 10). See §12.2.
- **Screen counts and sittings per format are warnings** (items 9 and 13). A case study splits into sittings of about
  25 minutes (§8).
- **Error carets** in a code cell sit under the right column even when the failing line is the last and has no final
  newline (item 15).

### 7.4 What the panel taught about the app's own words

Labels are lesson text too. The memory picture's FRAMES / OBJECTS / global stopped two beginners; they now read
"Names", "Values" and "your script" (app commit `5004106`). When an app label or button name is not plain, raise it
with the lead rather than explaining it in every lesson.

---

## 8. Length, sittings and stopping points

**Length follows the topic.** Pilot lessons run from 6 screens (py-float-precision, 11 minutes) to 32 screens
(sd-case-url-shortener, 107 minutes). The 13 redesigned lessons have 211 screens where the old ones had 53 steps;
learners called the long ones "survivable" because of their sittings, not because they were short.

**Rules.**
1. **Add a screen only when it teaches.** A screen that repeats what the learner has just done twice is a cost
   (Meera: "I've just done that twice").
2. **Plan sittings in the design.** A lesson longer than about 20 minutes gets sittings of about 15 to 25 minutes.
   Name each sitting by what it achieves ("Fix the average"; "Why a cut forces a choice"), not "Part 2".
3. **End each sitting at a natural stopping point**, after a small win (a fixed script, a decision made).
4. **Close each sitting but the last with a sitting recap**: an ask the learner answers in their head, 1 to 3 points,
   one pitfall. The lesson's own recap closes the last sitting.
5. **Open each later sitting with a "Last time" card** (`recap_md`, at most 60 words): the facts the next screens
   need, not the same points again. For a case study, put the running numbers here (sd-case-url-shortener's second
   sitting opens with "Numbers so far: creates 19 a second, 58 at peak; redirects 1,930 a second, 5,800 at peak; 3
   billion links, 1.5 TB…").
6. **Never cut a screen that teaches to save minutes.** If a lesson is too long for the format's sitting cap, split
   the sittings differently, move a true extra to Go deeper, or ask the lead (splitting a topic is a lead decision).
7. **Check the minutes.** `readingMinutes` in `app/core/lesson.js` estimates each sitting; lint L24 warns over about
   25 minutes. Read the warning; then judge.

**Pilot evidence.** Meera: "Twenty-five minutes with no named stopping point would make me leave after the first
fix." Priya, on the 62-minute CAP lesson in three sittings: it "kept me from being tired; … never heavy". Priya on the
URL case: "The three sittings and the 'Good place to stop / pause' markers are what make it survivable", and also
"107 minutes is a lot": its sittings run 33, 31 and 40 minutes because the format allows only three (accepted by the
lead until app item 13).

---

## 9. The running product, numbers and facts

### 9.1 One running product per unit

Each unit has one running product, defined in its unit file's `bench` (`courses/<course>/units/<unit>.json`). The
bench is the single source of its numbers. Pilot benches: **Fernly** (a plant shop's product pages; cache unit),
**Printly** (a photo-book printing site; messaging unit), the **hotel-booking site** (consistency unit), **Hopl** (the
URL shortener case), and for Python the learner's **sales and invoice report**, which grows across units.

- Introduce the product once, on its first screen, in one or two sentences (what it sells; why the problem exists).
- Numbers inside a unit carry from lesson to lesson and must agree with the bench. If a lesson needs a new number,
  it is added to the bench (a cross-topic effect, §9.4), not invented on a screen.
- **The running product may appear in the lesson and practice items. Never in exit-ticket items or sealed forms**:
  those use a fresh product, so they test transfer. (The gate row `running-example` checks it.)
- Python's work frame: the learner's own report script. Each lesson adds to it or is visibly a tool it will need.
  Start a cell from the learner's last finished script where you can (Meera: "Reusing `total` from the earlier header
  makes the change small enough to remember"). Never let a starter silently change what the learner already got
  right (the py-whole-division starter once turned the average from `/` into `//`).

### 9.2 Every output from a real run

- Run every code block, every output and every traceback with `/opt/homebrew/bin/python3.12 -I` in a fresh folder,
  and copy the output exactly: long floats (`3.3333333333333335`), caret markers (`^^^^`, `~~~`) and line numbers
  included.
- The build source asserts it: the helper runs the code and fails the build if the lesson's text differs
  (`shows(code, expected)` in `authoring/pilot/writing/py-numbers/common.py`; `traceback_of()` in
  `authoring/pilot/writing/py-reading-tracebacks/build_common.py` runs each script in the app's harness and on the
  command line and asserts the tracebacks match).
- Terminal output (venv, pip) is captured from a real terminal on this Mac. Linux output comes from a container.
  Windows output must come from a Windows machine; until it is captured, the tab says "not yet captured on this
  system" or is held back (lead decision, venv v2).
- **Why:** the design reviewers ran every block and found typed outputs wrong in 7 of 9 designs: caret spans of 17
  where Python printed 20, `200 / 60` shown as `3.33`, a plot readout wrong for 5 and 10 workers.

### 9.3 Every number computed

- Every number the lesson or an item shows comes from a script in the build source (`numbers.py`, `nums.py`,
  `check.py`). Numeric item keys are computed from the item's own `derivation`, and every `common_wrong` value is
  checked to lie outside the tolerance (`numeric()` in `authoring/pilot/writing/sd-case-url-shortener/build.py`).
  stock-check reruns each derivation.
- Assert that the number in the text equals the number the script computed; do not copy it by hand from one file to
  another.
- Cross-check a model two ways when you can (sd-message-queues' `numbers.py` computes each backlog in closed form
  and by a step simulation; they agree on every row).
- **Why:** Priya re-derived every number and trusted the lessons because they agreed. A wrong key (URL P4's shortest
  safe length: 11, not as keyed) and a wrong mock claim (7 random characters "unguessable": at 100 million guesses a
  day that finds about 340,000 links) were only caught because someone recomputed.

### 9.4 Facts and claims

- Claim only what is true as stated. Prefer the smaller true claim (§11 F3).
- Name the model behind any risk or capacity number ("13 random characters keep the expected finds under one per
  thousand years; 12 would not", never "impossible to guess").
- Check prerequisites against the real course route (`courses/<course>/course.json`, `committed_route.topics`), by
  topic id, not by position number (positions shift when a topic is split).
- Never cite a source you have not read. Sources go in the registry only with fetched content (the CAP sources stay
  in Go deeper text).

### 9.5 Cross-topic effects

A lesson often changes other topics: a forward pointer ("comparing decimal amounts gets its own lesson after
f-strings"), a moved prerequisite (14 topics used `//` without requiring py-whole-division), a bench sentence (the
hotel site replaced the old consistency bench), a glossary term moving (`frame` moved to py-variable-scope), an
item in another topic that now contradicts the lesson (py-variables set-3 said `b = a` "copied the value"), or a
mock that teaches the opposite (sd-mock-url-shortener's 7 characters).

- The author writes each one in `cross-topic.md` as a structured edit: target file, exact old text, exact new text,
  reason. Never edit another topic.
- The lead (or an integrator) applies all of a unit's notes together, with a script that asserts each old text occurs
  exactly once, then runs `lesson-apply --check` on **every** topic of the course (in the pilot, `validate` missed a
  G6 failure that only the full `--check` found).
- They ship in the same commit as the lesson that causes them.

---

## 10. The design record and the storyboard

Before any lesson is built, the author writes a design file
(`authoring/<course>/<topic>/design.md`). The outside reviewer reads it; the author revises it to `design.v2.md`;
the lead adds a "Lead decisions" section; only then is the lesson built. The best model to copy is
`authoring/pilot/review/design/py-reading-tracebacks.v2.md` (shortest, every field filled, every question with
per-option feedback). For an interview topic, also read `sd-cap-theorem.v2.md` (the "Who can talk" convention, fair
decision cards) and `sd-message-queues.v2.md` (the delivery contract stated once at the top; a complete widget spec).

### 10.1 The design record (fields)

1. **Learner and starting point.** What the learner already knows (prerequisites by topic id, checked against the
   route), the state of the running product, and what they probably believe.
2. **Target performance.** What the learner can *do* afterwards, as a task. The exit ticket tests exactly this.
3. **Core difficulty.** The one thing that makes it hard; the main and second kind (§5).
4. **Misconceptions.** One to three wrong models, each with the moment it fails ("where it fails" column).
5. **The aha.** The single moment the model clicks and which screen causes it.
6. **Format** (§6) and why it beats the obvious alternative.
7. **Central picture.** What the learner should see in their head afterwards; static, stepped or manipulated.
8. **Opening.** The puzzle, pain, incident or prediction that creates the need, checked so it does not give the answer
   away.
9. **The model, stated once.** Every assumption the lesson's numbers and questions rest on, in plain words, at the top
   (sd-message-queues v2: "The lesson's two contracts, stated once here so every screen agrees with them": delivery,
   order, rate model). Every question that needs part of it repeats that part in one clause.
10. **New words.** A table: each new term, the screen where it first appears, and its plain sentence.
11. **Sittings plan.** Screens per sitting, each sitting's title, its stopping point, its recap and its "Last time"
    card.
12. **Scope.** In the main path; in Go deeper; deferred to another topic (with a forward pointer); left out on
    purpose.
13. **Continuity.** Recall questions, what the running product gains, what the next topic picks up (the promise),
    review prompts for later.
14. **Exercise plan.** The mix (write, fix, predict, decide, explain, estimate), near and far transfer, items from
    earlier topics, and what the exit ticket checks (written first).
15. **App needs.** Which existing pieces it uses; anything it needs that does not exist, with a fallback built from
    existing pieces.
16. **Laptop layout check.** What fits 1280 x 800 without sideways scrolling; what needs `wide` or `columns`.
17. **Cross-topic effects** it will cause (§9.5).

### 10.2 The storyboard

Screen by screen, in order. For each screen:
- its **purpose** (one line) and its **title** (states the point, not the topic);
- the **words as a real draft**, as the learner will read them (not a summary), so the depth is visible;
- the **picture, table, code or widget**, specified concretely: for a stepped picture, a table of its steps and where
  it pauses; for a widget, its controls, starting state and tasks; for a code cell, the starter, the locked lines,
  the variants, the intended fix, and the tempting wrong fixes that must fail;
- what the **learner does**: the exact question, every option with its feedback, the key, the reveal;
- **after it**: what the learner now holds.

Then: the exercises (the plan, 6 to 10 practice items written out in full, and the exit ticket), the KC check (are the
topic's KCs right for this design?), the facts (every claim checked, every code block run, outputs copied), and open
questions for the reviewer and the lead.

**What made storyboards useful to the pilot's writers:** real draft text; exact questions with per-option feedback;
pictures given as step tables; checks that name their inputs, the intended fix and the wrong fixes; a fallback for
every new app piece; an "after it" line per screen.

**What design records must stop doing:** phone checks (phones are out of scope; 8 of 9 pilot designs still carried
one); stale counts and cross-references (5 of 9 designs had screen numbers or bench figures that disagreed with their
own storyboard); applying every reviewer caveat to the learner text (the v2 designs grew 1.5 to 2 times; put the
precision in the question's model clause or in Go deeper).

---

## 11. Faults to prevent: the checklist

This list merges the design reviews' checklist (old §13) with everything the blind solve and the two panels found
(`authoring/pilot/panel2/PATTERNS.md`, verified against the original reports). It is **ranked by harm**: how likely the
fault makes a careful learner get a wrong answer for a good reason, lose trust in the lesson, or stop. Check every
design against it before review, and every lesson before the lead's review. Each fault has a **rule**, the
**because**, and a **pilot example** (the fault, then the fix that was applied).

Where a quote says "R1" or "R2" it is from panel round 1 or 2. Screen numbers in the pilot examples are those of the
version the learner read; find the screen in the current lesson by its title.

### F1. A question relies on a model it does not state

**Rule.** Every question about a number, a rate, an order, an outcome or "is it true" carries its own model in one
clause: steady state, the starting backlog, the time origin, who can reach whom, who calls whom, which protocol, what
to ignore and what still happens. Every option is true or false *exactly as written*. Ask "could a careful learner
answer 'it depends' or 'cannot tell'?" If yes, the question is missing its model.

**Because.** A careful learner who notices the gap gets it wrong for a good reason, and the best learners notice most.
This was the pilot's most common fault by far: 61 blind-solve flags (System Design 41 of about 177 items: cache 5, CAP
15, URL 9, queues 12; Python 20 of 244: float 9, venv 8), and a must-fix of this kind in the design reviews of every
topic checked. "Most flags say the question assumes a model it does not state … or claims more than is true"
(`panel/sd/BLIND-REVIEW.md`).

**Pilot examples.**
- A queue question did not say when time starts: "25 s after arrival and 75 s after burst start describe the same
  event" (`panel/sd/blind/FLAGS.md`). Fix: state the time origin in the item, and say "at most 60 seconds", not "under".
- sd-message-queues' final brief left open whether a 20-second relay delay still applied, so the answer could be 75
  or 90 workers. Arjun R2: "The final prompt becomes ambiguous." Fix: "Assume the relay keeps up, so the queue gets the
  whole 60 s."
- sd-cache-basics: did misses also pay the cache check? Fix, from the reviewer: "For this exercise, every cache check
  takes 0.5 ms. Each miss adds one 10 ms database read. Ignore fill time, retries and queueing."
- sd-cap-theorem "Mumbai is slow": "was room 214 booked?" had no time at which it was judged; both learners said
  neither option fitted. Fix: "In the end, once Mumbai has done whatever it was going to do, was room 214 booked for
  B-77?", and each outcome says "What happened: … What Delhi knew at 2 seconds: …".
- Where the model is long, state it once at the top of a run of questions, and let each question repeat only the part
  it needs: sd-cap-theorem's "Who can talk: Delhi ✕ Mumbai · each region ↔ its own guests ✓" line on every scenario.

### F2. An output, number or fact that did not come from a run or a script

**Rule.** Copy every output from a real run (Python 3.12, `-I`), markers and long digits included. Compute every
number with a script and assert the text matches it. Recompute every answer key from the item's stated model. Check
every fact you did not compute against a source you have read (§9).

**Because.** A wrong output or key teaches the wrong thing with full authority, and a learner who re-derives it (Priya
did, every time) stops trusting the whole lesson. The design reviewers found typed outputs or numbers wrong in 7 of 9
designs.

**Pilot examples.**
- py-reading-tracebacks' design showed 17 carets where Python prints 20, and 55 where it prints 53. Fix: tracebacks
  are produced by the build (`traceback_of()`), never typed.
- py-numbers showed `200 / 60` as exactly `3.33`. Fix: the real `3.3333333333333335` in the output block, and "about
  3.33" in words.
- sd-case-url-shortener's practice key for the shortest safe code length was wrong ("P4's shortest length is 11, since
  10 gives 2.18 expected hits per year"). Fix: keys computed from the derivation; the item shows the failing length
  next to the passing one.
- sd-mock-url-shortener called 7 random characters "unguessable"; at 100 million guesses a day that finds about
  340,000 links. It contradicted the new lesson (13 characters for private links) in about 18 places. Fix: one stated
  guessing model, every place recomputed.
- sd-cache-basics' design had an impossible example: a 90% minute inside an exactly-98% five-minute window forces the
  other four minutes to 100%. Fix: five equal minutes, one at 90% and four at 99%, giving 97.2%.

### F3. A rule stated more broadly than it is true

**Rule.** Say the true rule at the size the learner needs. If the plain rule would be false in a common case, say the
smaller true thing in the main path and put the exception in Go deeper. Never "always", "never", "impossible",
"instantly", "every" unless it is. Scope every promise ("within its retention and retry limits"; "for the prices in this
report").

**Because.** A learner builds on the rule. When it breaks later they lose the rule *and* trust in the lesson. Interview
learners get caught out by exactly these overclaims. The design reviews raised this in all 9 designs; the blind solve
flagged 8 venv items and a CAP option for it.

**Pilot examples.**
- py-mutability-aliasing's design said "`name = ...` only moves a name". False for `result = amounts.sort()`, which
  changes the list and then points the name at `None`. Fix: "right side first, then the name".
- py-virtual-environments: "deactivate restores the previous Python". Fix: "returns the window to the Python it used
  before activating".
- sd-cap-theorem test-a6: "Waiting for that confirmation buys consistency". Fix: narrowed until true as written
  ("is the price of letting the other site's reads see the write").
- py-float-precision set-4: "works for any two-decimal prices". Fix: narrowed to the prices in the item.
- py-numbers' design: "Python works left to right". True only within one level (`*` and `/`, or `+` and `-`); powers
  group right to left.

### F4. A check that does not test the skill

**Rule.** A code check runs the learner's code on the data shown **and** on 2 to 6 variants, against the reference
solution. Lock the given-data lines. A hard-coded answer, a fix in the wrong place and a partial fix must fail. Before
shipping, run the intended fix, the equivalent fixes and at least three tempting wrong fixes, and keep that list in the
build source (`mutant_cases.py`). Starters must run (no comment-only bodies) and must fail the check. Numeric
tolerances are one-sided where the question is a minimum or a maximum.

**Because.** A check that passes the wrong thing tells the learner they have the skill when they do not: the worst
kind of false success. All 5 Python design reviews found one.

**Pilot examples.**
- py-numbers: "Make it show 450.0" admitted `print(450.0)`. Fix: the check reruns on other months; `print(450.0)`,
  numbers typed in, the bracket in the wrong place and `// 3` all fail (`authoring/pilot/writing/py-numbers/mutant_cases.py`).
- py-classes-objects: a function hard-coded to 495 for Billing passed. Fix: four tickets, two teams, an extra set and
  an empty list.
- py-reading-tracebacks Case B: the input was already sorted, so deleting the sort passed. Fix: shuffled input, two
  more orders.
- py-mutability-aliasing and py-classes-objects starters with comment-only function bodies raised
  `IndentationError`. Fix: runnable placeholders (`return figures  # replace this line`).
- sd-cache-basics: a symmetric tolerance let 1.45 pass while it also had special wrong-answer feedback. Fix: a
  one-sided band.

### F5. A word used before it is defined

**Rule.** The first time a new word appears, one plain sentence beside it defines it, on that screen: not in the
reveal, not in Go deeper, not three screens later. Gloss idioms and English words too ("a quarter" → "15 minutes").
Repeat the plain meaning beside the word wherever it is taught or tested in that lesson ("remainder (what is left
over)"). Check each term against the route: if an earlier lesson taught it, add a one-line pointer anyway ("the key
function from the lambdas lesson: a one-line function").

**Because.** For Ravi an unknown word is a stop sign: "If I meet a word I do not know, I stop." For Priya it makes the
rest of the screen unreadable. It happened in all 13 pilot lessons.

**Pilot examples.**
- py-numbers: "floating point" came one line before the plain word. Fix: "A number written with a decimal point … is a
  **float**: a decimal number", before "floating point".
- py-reading-tracebacks: "I do not know lambda. The text says 'the key function given to sorted', but it never says
  what a lambda is" (Ravi R1). Lambdas were in fact taught earlier; the fix still added the one-line pointer.
- sd-cap-theorem: "I still could not define *replica*, *partition* or *quorum* in a sentence" (Priya R1). Fix:
  "replica" defined at first use ("a full copy of the data at another site"). Partition and quorum still rely on
  first-use definitions (Appendix C).
- The memory picture's labels FRAMES, OBJECTS and "global" stopped both beginners. Fix (app): "Names", "Values",
  "your script".
- Other words that stopped someone: "edges", "clinic", "sound", "short-lived", "by habit", "sneakier", "Homebrew",
  `export VIRTUAL_ENV`, `>` in `pip freeze > requirements.txt`, "two clocks" before it was explained.

### F6. Too many new things at once

**Rule.** One new idea per screen. One idea per sentence. At most two new words or symbols per screen (Ravi's limit).
No sentence that carries two designs or two tasks. If a screen needs two code scripts compared, show one, ask, then
show the other (a then-turn or a second screen).

**Because.** Overload tires Ravi and makes Priya reread; it was the third costliest fault, in at least 11 of 13
lessons. Priya wrote "dense", "three ideas" or "one idea" 26 times. Ravi: "Four new facts in one text block is too
heavy."

**Pilot examples.**
- py-whole-division screen 2 had four new symbols in one block. Fix: two screens, "Full bags: whole-number division"
  and "What is left over: the remainder". Ravi R2: "Four new facts in one text block became one idea per screen."
- py-float-precision mixed showing, comparing and converting money. Fix: one screen per job (format it; round both
  before comparing; round to cents).
- py-hidden-sharing asked a select-all over four code lines. Fix: two one-line questions (a then-turn). Ravi R2: "Two
  small questions instead of one big select-all."
- sd-cap-theorem's "CA" screen held "why CA assumes no partition" and "latency versus consistency" in one paragraph.
  Fix: two blocks.
- py-mutability-aliasing screen 4 put two scripts side by side; Ravi chose the same wrong answer in both rounds ("my
  biggest problem now"). Fix after R2: show script A, answer, then script B.

### F7. The support arrives after the question that needs it

**Rule.** Before each question, ask: "what must the learner already hold to answer this?" Put it on the same screen: the
rule, a one-line reminder, the reference card, the code itself. A trap that rests on something easy to forget gets a
one-line reminder first, and the question then applies it to a *new* case (so the reminder does not give the answer
away). Check every prerequisite against the route (`committed_route.topics`) by topic id.

**Because.** A learner who fails for lack of a rule that comes later learns nothing from the failure and feels
stupid. Six lessons had it.

**Pilot examples.**
- py-virtual-environments: "I got screens 9 and 11 wrong because the rule came after them" (Ravi R1). Fix: "The rule
  for every window" now comes before the questions that use it.
- py-numbers: "'The order card is on the screen above' does not work when I see one screen at a time" (Ravi R1). Fix:
  the order card is repeated on each screen that uses it. Ravi R2: "No more 'the screen above' that I cannot see."
- py-mutability-aliasing: Ravi forgot that `sort()` gives back `None` and "felt silly". Fix: a screen "A reminder from
  *Lists*", then a different question that applies it.
- py-virtual-environments' design opened with a recall about pip, which comes later in the course. Fix: venv moved
  before pip, and the recall changed.

### F8. A give-away

**Rule.** Nothing visible when a question is asked answers it: not the screen text, the heading, an option's wording,
an earlier reveal, a picture's current state, or a caption. A stepped picture stops *before* the step the learner
predicts. The `reveal` gate catches literal give-aways (the right option's text, a typed answer in the screen text);
you must catch the rest.

**Because.** A question whose answer is on the screen teaches nothing and wastes the learner's one chance to commit.
Four design reviews named one explicitly (classes, mutability, tracebacks, cache).

**Pilot examples.**
- py-reading-tracebacks: "At step 8 the picture already shows `amount → ""`" (design review). Fix: the picture plays to
  the crash and pauses before linking boxes to entries; then it asks which boxes Python will list.
- sd-cache-basics: "Screen 0 gives away the operation that Screen 1 is supposed to elicit." Fix: the opening became
  the prediction itself.
- py-numbers: "The heading gives away which operation to do first" (Meera R1). Fix: titles name the task, not the
  answer.
- sd-cap-theorem: a caption gave away screen 12's answer (caught by the gate). Fix: caption moved to the reveal.

### F9. A guess that tricks rather than catches

**Rule.** Use a guess only where two natural ideas compete. Say "Guess first: there are no marks." The reveal opens
by naming the natural guess and why it is natural, then explains. Never build the trap on something not yet taught or
easily forgotten (warn first: F7). Decide for each trap: is the surprise the *point* (keep it, kindly) or an untaught
fact (warn)? Feedback says what the choice means, and never over-claims ("you predicted it" when the learner picked one
of three).

**Because.** For Ravi, feeling stupid is the stop trigger. Caught-but-fair builds trust ("This was the screen where I
felt tricked, but in a fair way"); tricked-unfairly breaks it ("I picked 'a KeyError' and felt tricked").

**Pilot examples.**
- py-numbers screen 6 became an unmarked guess with a no-blame reveal: "If you picked `450 + 510`, you read the line
  from left to right, the way you read a sentence. Many calculators work that way too … It is the natural reading."
- py-classes-objects: `.get` with a default silently hid a typo, and Ravi had not been warned that `.get` can do that.
  Fix: a warning first.
- py-classes-objects screen 10: Ravi: "I did not feel I predicted it. I picked from three choices." Meera wanted
  feedback "that names what my choice means".

### F10. Two defensible answers, or grading a judgement as a fact

**Rule.** A marked question has one defensible answer under its stated model. If two are defensible, either add the
requirement that decides it ("best given a stated requirement"), ask "which must you do" instead of "which helps", or
make it an open trade-off with a rubric. When a variant adds a rule, rewrite the base rule to match. A choice with a
sound reason is accepted.

**Because.** A learner marked wrong for a sound answer learns that the lesson is arbitrary. The only two real
disagreements in the System Design blind solve were this fault.

**Pilot examples.**
- sd-cap-theorem exit-7: the prompt kept "a debit is final when two sites have stored it" while asking how much a site
  may approve alone, so the solver reasoned "nothing". Fix: the prompt now says Finance also lets a cut-off site approve debits on its own, recorded and
  reconciled when the link returns, and asks how much.
- py-init-attributes set-23: "which line is the bug" had two answers (where it starts, where it shows). Fix: "The
  error is reported on line 7. Which line do you change to fix it?"
- sd-cap-theorem's seven decision cards: several had no single best answer. Fix: each card states the requirement
  that decides it, and shows a "Deciding factor" line; the wishlist card is an open trade-off with a rubric.

### F11. An open answer, a sort or a select-all with no model to check against

**Rule.** After every open answer, show a short model answer and a 3 to 5 point rubric. After every sort or
select-all, say for each item where it goes and why (for a design sort: which options *guarantee* the property and
which only *soften* the risk). The same holds on the exit ticket.

**Because.** A learner who cannot tell whether they were right cannot learn from the task. "Right now I often cannot
tell whether I was right" (Priya R1). Ravi asked for the model answer after py-init-attributes screen 12 and
py-virtual-environments screen 16; Priya and Arjun after three URL screens.

**Pilot examples.**
- sd-case-url-shortener screen 7 now shows "YOUR API / The expert's API" side by side. sd-cap-theorem's wishlist card
  gives a rubric: "a strong answer picks one choice, says what the guest sees on each side of the cut and after it,
  and names the cost."
- Still open: URL screens 22, 27, 30 and the guarantee-or-mitigation sort (Appendix C). Priya: "The lesson never
  confirms which selections were right."

### F12. The learner recognises instead of producing

**Rule.** Where producing the answer is the skill, the learner produces it: types the number (typed turn), writes the
line (code cell), says the design (open turn), decides before the expert's move is shown. Use a pick for recognising
and for a guess, not for the main skill.

**Because.** Recognising an expert's answer feels like understanding and does not transfer. The URL design review's
headline: "the candidate mostly recognizes the expert's design".

**Pilot examples.**
- sd-case-url-shortener was rebuilt as propose, defend, check against the requirements, then see the expert's move.
- sd-cap-theorem: Priya asked to type the second latency case; round 2 made it a typed then-turn ("explained and typed
  by me").
- sd-message-queues' two-clocks pick became an open answer again in the revision (the old cap had forced the pick).

### F13. A number without its assumptions, with false precision, or in notation the learner cannot read

**Rule.** Say what each number assumes. Round to what is true ("about 3.33", "below budget after about a second").
Write results in words and units, not `5.18e-8`. Label illustrative figures as illustrative.

**Because.** A precise number invites a defence; Arjun could not defend one without its inputs ("I'd lose trust if I
were expected to defend the restart timing without its inputs").

**Pilot examples.**
- sd-cache-basics' cold-start chart said "about 1.1s" with no per-key rates. Arjun R2: it "makes an unsupported level
  of precision more prominent". Fix: the inputs stated on the card ("2,000 best sellers get 80% of the 6,000 reads/s
  …"), the marker reads "below budget after about a second", and 1.1 s with its formula moved to Go deeper.
- py-float-precision: "'1 price in 20' made me wonder which prices they counted" (Meera R1).
- sd-case-url-shortener's calculator still shows e-notation (Appendix C).

### F14. A rule without its reason

**Rule.** Every "do X" carries a one-clause "because" (or, in design lessons, "the bill is…").

**Because.** A rule without a reason is memorised and cannot be transferred or defended.

**Pilot examples.**
- "I did not know about 429 + `Retry-After`; I only learned it from the expert table … with no sentence saying *why*"
  (Priya R1). Fix: a callout "Why 429 with Retry-After": 429 says "too many requests"; Retry-After tells a
  well-behaved client when to try again, so it does not hammer.
- "'store an id, never the raw key' — I do not know why" (Priya R1). Fix: "Store the account's id, never the key
  itself: a leaked table then leaks no keys." (Priya R2: fixed.)

### F15. A picture or label that needs jargon, or does not stand alone

**Rule.** Labels use the learner's words. Every picture has a plain one-sentence caption that says what it shows.
Chart ends are labelled with the value the learner is asked about. A question asked inside a picture must make sense
in the text too.

**Because.** A picture that needs decoding adds load instead of removing it. "I could follow the arrow even while
wondering what 'FRAMES' and 'global' meant" (Meera R1).

**Pilot examples.**
- py-whole-division's bag chart now says under it: "2 full bags of 60 sweets, and 15 sweets left over. `//` counts the
  full bags: 2."
- sd-cap-theorem's sort label "Answers about room 214" fought Priya ("'a claim about the room' would be clearer").
  Still open.

### F16. Text that points at something the learner cannot see

**Rule.** No "see above", "as you saw earlier", "don't scroll up yet", "you'll see this again". The learner sees one
screen at a time, and a reviewer sees them all at once; the text must work in both. Repeat the small card or rule, or
point at the "Last time" card. Point forward in words, never by screen number ("Two screens from now, you'll fix it"
is fine).

**Because.** A pointer to the invisible either fails or sends the learner hunting. Four lessons had one.

**Pilot examples.**
- sd-case-url-shortener: "'Don't scroll up yet.' In the show-all view I already can see everything above" (Priya R1).
  Fix: "Rebuild from memory" points at the "Last time" card.
- py-numbers' order card "on the screen above" (F7).

### F17. An order question with no follow-up

**Rule.** Every order question has a reveal that gives the right order and why each step goes where it does. Every
match and sort, too.

**Because.** The app numbers the items in their starting order (app item 5), and Ravi read the numbers as the answer:
"I put line 10 first because it was labelled 1." Then: "I got it wrong and there was no correction; this is the second
time."

**Pilot example.** py-pip's opening had an order question with no follow-up. Fix: a reveal with the order and
reasons.

### F18. Long, with no place to stop

**Rule.** After about 15 to 25 minutes, a named stopping point, a sitting recap, and a "Last time" card when the
learner returns (§8).

**Because.** Learners stop for the evening, not for good, but only if the lesson tells them where. Six lessons drew
this note. Meera: "Twenty-five minutes with no named stopping point would make me leave after the first fix."

**Pilot example.** sd-cap-theorem in three sittings (62 minutes): Priya: "kept me from being tired". sd-case-url-shortener
adds a "Good place to pause" note inside its 40-minute third sitting.

### F19. Setup reprinted on every screen; paperwork between decisions

**Rule.** State shared setup once at the start of a run of cards ("Next: six cards, one operation each, all with the
same setup"). Each card then opens with one short line ("Same cut as before (Delhi ✕ Mumbai; home region Mumbai).")
and shows only what changed. Reprint a reference card only where a question is answered against it, and highlight the
row that matters. Use `carried` blocks only where the learner builds on that answer now.

**Because.** Repeated wrappers make learners skim, and they then miss what changed. Priya R2 on the CAP cards: "Four
good ideas wearing the same wrapper." On the URL requirements card: "By the fourth time I stopped reading it." Arjun:
"paperwork between decisions".

**Contrast.** A repeat that the question needs is good: Ravi on the repeated order card: "That is good for me (I need
the repeat)."

### F20. Prose where a picture would do; arithmetic the learner has already mastered

**Rule.** If the text describes a chain, a timeline, a race or a split in a paragraph, draw it (a sequence, a flow, a
compare table, a two-column timeline). If the learner has done the same calculation twice, change the next task to the
decision the numbers support.

**Because.** "Length itself is not the problem; repeated prose where a picture would do is" (Priya R2). "I'd start
skipping ahead if the next lesson kept asking me to multiply by the same miss fraction" (Arjun R1).

**Pilot examples.**
- sd-cache-basics: the holiday arithmetic became "Fernly's holiday peak: choose a plan", a decision with a consequence
  (Arjun R2: fixed).
- sd-case-url-shortener: the edit race became a four-line timeline (Priya R2: "Exactly the four-line timeline I asked
  for"). The fix chain is still a list, not a growing picture (Appendix C).
- py-float-precision: a 17-digit table became a three-row "just above / exactly / just below" table.

### F21. A reveal that buries the rule

**Rule.** The reveal opens with the one rule or the interview sentence, then the detail. For a wrong pick, its
feedback says what that choice would mean.

**Because.** The learner reads the first line of a reveal and skims the rest. Priya R1: "put the interview line ('at
least once, so be idempotent') first and the details after."

### F22. The example or the model changes in the middle

**Rule.** One running product per unit, one time origin per lesson, one design per question. If a reveal or a later
screen changes the design, its first line says so ("A new design, replacing home regions").

**Because.** The learner assumes continuity and carries the old setting into the new question.

**Pilot examples.**
- sd-message-queues' chart counted from the start of the sale while its readouts counted from its end: "the x-axis
  counts from sale start and the readouts count after the sale" (Arjun R1). Fix: one origin stated in words, and the
  worked "t = 60 + 390 = 450" (partly fixed; app item 11 would let the widget use one origin).
- sd-cap-theorem: a merge reveal explained a different merge design without saying so. Fix: both triangle captions say
  "A new design, replacing home regions".

### F23. Caveats, scaffolding or production notes in the learner's text

**Rule.** The reviewer's precision goes into one plain sentence where it matters (often the question's model clause)
and into Go deeper, never as a wall of caveats on the main path. Never leave an author's note in learner text ("not
yet checked against screenshots", "not yet captured on this system" without telling the learner what to do).

**Because.** A wall of caveats overloads (F6); an author's note makes the learner doubt the steps. Ravi, on
py-virtual-environments' notes: "now I worry the steps may be wrong." Meera: "felt like a production note in the middle
of my steps."

### F24. A promise or a neighbour the lesson breaks

**Rule.** The lesson keeps the promise the previous lesson made, and makes one the next lesson keeps. Every cross-topic
effect is written down and ships with the lesson (§9.5). New teaching never contradicts an earlier lesson or a later
mock without fixing it.

**Because.** A broken promise costs trust at the moment a learner chooses whether to continue.

**Pilot examples.**
- py-virtual-environments promised to add `tabulate` to the report; py-pip's old opening delivered `requests`. Meera:
  "I finish expecting to add `tabulate`." Fix: py-pip's opening rewritten around `tabulate`.
- sd-mock-url-shortener taught 7 characters as unguessable after the lesson taught 13 (F2). Fixed in the same
  revision.
- py-variables set-3 said `b = a` "copied the value", contradicting aliasing. Fixed in the integration pass.

### The checklist (one screen at a time)

Run this for every screen of the storyboard and again on the rendered lesson:

1. Does the question state the model it needs? Is every option true or false exactly as written? (F1, F10)
2. Is every output from a run and every number from the build source's script? (F2, F13)
3. Is every rule true as stated, with its "because"? (F3, F14)
4. Does each code check fail the hard-coded answer, the wrong place and the partial fix? Does the starter run? (F4)
5. Is every new word defined right here, in plain words? At most two new words or symbols? (F5, F6)
6. One idea on this screen and in each sentence? (F6)
7. Is everything needed to answer on this screen, and nothing that answers it? (F7, F8)
8. Is this guess a real competition between two natural ideas? Does the reveal name the natural guess, kindly? (F9)
9. Can the learner tell whether they were right (model, rubric, reasons per item, order explained)? (F11, F17)
10. Does the learner produce the main skill, not only recognise it? (F12)
11. Is every label plain and every picture captioned? Does any text point at something not on this screen? (F15, F16)
12. Is the setup said once? Does anything repeat what the learner has just done? (F19, F20)
13. Does the reveal open with the rule? (F21)
14. Same product, same time origin, same design as the last screen, or does the first line say it changed? (F22)
15. Is there any caveat wall or author's note in the learner's text? (F23)
16. Is this a good place to stop? If 15–25 minutes have passed, is there a sitting break? (F18)

---

## 12. Writing questions and items

A topic has three kinds of question: **turns** inside the lesson (never scored), the **practice set** (`items.json`,
`use: "set"`), and the **exit ticket** (`use: "exit"`, the items listed in the topic's `exit_ticket`). Sealed forms
(`sealed/A.json`, `B.json`, `transfer.json`, `use: "test"` or `"transfer"`) are held back for tests. The item format is
in AUTHORING.md §4 and the setter skill (`desk/.agents/skills/adhy-setter/SKILL.md`).

### 12.1 Turns inside the lesson

- A turn needs the idea just taught, applied to a new case; never repeat a sentence back.
- Show the code a question is about inside the question's screen; put each option on its own line.
- Wrong options are things a learner would really think. Each option's feedback says what that choice implies.
- Multiple-answer picks say "select all that apply" and are kept short (one line each, at most four).
- Use a **typed** number or blank where producing the value is the skill; a slider only for estimates and explorers.
  Typed answers are graded on the idea: accept small differences of spacing, quotes and units (`accept`, tolerance),
  give a skeleton where the format is not the point (`<class '___'>`), and never ask for a long literal
  (`0.30000000000000004`).
- Use a then-turn for the second case of the same idea (Priya wanted to "type the second case").
- Every guess says "no marks"; every reveal names the natural guess (F9).
- Every open turn has a 3 to 5 point rubric and a model answer; an interview open turn may add a `pushback`.

### 12.2 The exit ticket

- **Write it first**, from the target performance. It tests what the lesson promised, at levels 1 to 3, and checks
  explanation or writing where the target needs it (py-numbers' first exit only repeated the opening; it now includes
  writing code).
- **Each item stands alone**: no "the traceback above", no reference to a lesson screen. Put the script and its output
  in the item's own `context_md` (py-reading-tracebacks exit-7).
- **No running product.** Exit and sealed items use a fresh product, so they test transfer (lead decision 4).
- **Counts:** standard 3 to 5 items, big 4 to 6, micro 2.
- **The pass counts auto-graded items only.** An open "explain" item (class `judged`, with a rubric and a model answer
  in `solution_md`) may sit on the exit ticket unscored, for interview practice. The app shows it as "for your interview
  practice" with the model answer open, never scores it and pays no XP for it (app batch 5 item 10); the pass is every
  auto-graded item right, and a ticket of open items only passes once attempted. Three pilot lessons carry one each
  (sd-message-queues exit-9, sd-cap-theorem exit-8, sd-case-url-shortener exit-5). Keep most of a ticket auto-graded.
- An exit item must not leak another's answer (py-reading-tracebacks' E2 revealed the whole fix before E3).

### 12.3 The practice set and sealed forms

- Mix the kinds of thinking: write, fix, predict, decide, explain, estimate. Python: most sets include writing or
  fixing a small function on work data, run against tests in the browser. System Design: estimates that end in a
  decision, "what changes if…" follow-ups, case items whose wrong options are credible designs with a stated cost,
  and open answers graded against a rubric (assumption, mechanism, constraint, failure, trade-off).
- Include spaced items from earlier topics, and near and far transfer.
- Exact transcription of output only where the format is the objective.
- Check the checks: an item nearly everyone gets right first time is not testing the core difficulty; one nearly
  everyone fails points at a missing step.

### 12.4 Item-writing rules from the blind solve

Each rule comes from a real flag. Most are F1 or F3 at item level.

| # | Fault | Rule | Pilot item |
|---|---|---|---|
| I1 | An exact prediction depends on a value the learner was never given | Give the stored value in the item, then ask what the code does with it: "`0.58 * 100` is stored as `57.99999999999999`. What does `int(0.58 * 100)` show?" | py-float-precision set-1, set-7, set-10, exit-1, test-a1, a2, b1, b2 |
| I2 | The item points at material not in it | An exit or sealed item stands alone; put the output in `context_md` | py-reading-tracebacks exit-7 |
| I3 | "Which line is the bug" has two answers | Ask "which line do you change to fix it?" | py-init-attributes set-23 |
| I4 | An option broader than true | Narrow it until it is true as written | 8 venv items; cap test-a6 d |
| I5 | A universal claim in the stem | Narrow to the case in the item, or "prices up to N" | py-float-precision set-4 |
| I6 | A rate that only holds at steady state | Say "at steady state" or "opens spread evenly over its lifetime" | URL set-15, exit-1, test-a8 |
| I7 | The queue model is missing | "Start with no backlog. Arrivals evenly spread. Constant capacity." Say "at most 60 seconds", not "under". Ask for the increase or the total, not either | queues set-10, 11, 13, test-a3, test-b3, exit-4 (12 flags) |
| I8 | The cache model is missing | "Misses also pay the 0.5 ms check"; define p99 as the 99th of 100 sorted reads; "storing a copy takes no time but still happens" | cache set-8, set-15, set-18, exit-4-b |
| I9 | Two options both defensible, or a variant rule contradicts the base rule | When a variant adds a rule, rewrite the base rule. Ask "which must you do", not "which help". Or grade it as a trade-off with a rubric | cap exit-7, test-a9 b; URL set-11; venv exit-4 c |
| I10 | One reply offered as proof of a system-wide property | Ask about this request only; say what happened in between | cap test-a10, test-b10 |
| I11 | Topology or protocol unstated | Say who can reach whom and how decisions are made ("assume the majority elects a leader and commits") | cap test-b7, b8, exit-4, set-14 |
| I12 | "When may it…" has several valid answers | Ask for the earliest point, and state the step already committed | queues set-13 |
| I13 | The success criterion is ambiguous | Ask what the check must demonstrate ("that activation changed the interpreter") | venv exit-4 |
| I14 | Idempotency or durability assumed silently | Say "writes are idempotent" or "within retention and retry limits" | queues exit-4, set-9, set-26 |
| I15 | A prerequisite seems missing | Check the route before changing the item; the topic may teach it earlier | py-numbers test-a1 (`type()` is taught in py-variables: no change) |

From the design reviews, at item level:

- **The item asks one thing and keys another** ("where the error occurs" keyed to the line that causes it). Use a
  two-part item: where it failed, then what caused it.
- **A starter or example silently changes the learner's earlier work** (the average turned from `/` to `//`). New
  teaching never replaces what the learner already got right.
- **Exact stdout grading of whitespace on a fixed script.** Check the reusable operation and the returned value
  (`every_variant` tests against `ref`), not spacing.

### 12.5 Code items and code cells

- The starter runs, fails the check, and is at most 20 lines of 60 characters. Lock the given data and every line the
  learner must not change; leave at least one line free.
- `check.variants` swap other values into the locked lines, so typing in the printed answer fails. Use
  `every_variant: true` tests with `ref` to check values, not printed text.
- Name the file the traceback should show (`file: "invoice.py"`), not `<your code>`.
- Work with code somebody else wrote (a library, a module, the file a program reads) goes in `given` files (AUTHORING.md),
  not in locked lines of the learner's editor: the editor then holds only what is theirs.
- Debug starters must not raise at module level when the point is a function's bug; hold the functions only.
- In the build source, keep the list of fixes for each cell and code item, each marked pass or fail, and run it on
  every build (`authoring/pilot/writing/py-numbers/mutants.py` and `mutant_cases.py`).

### 12.6 Numeric items

- The key is computed from the item's `derivation` by the build source; stock-check reruns it.
- `common_wrong` values (at most 4) each lie outside the tolerance and each get their own reason.
- One-sided bounds (`at_least`, `at_most`) for minimums and maximums; `factor` for estimates.
- The unit is part of the answer ("40 ms" reads as 40 ms; the app parses units).

### 12.7 Self-solve before the blind solve

Before handing a unit to the blind solver, the author reads each item **alone**, as the solver will see it (no lesson,
no key, no other item), and answers it from its own text. For each: could a careful expert say "it depends"? Is any
option true in a way the key calls false? Does it point at anything outside itself? Fix what you find. The blind
solve then finds what you missed, not what you could have caught.

---

## 13. What works: patterns to reuse

These are what learners praised, verified against the reports. Each comes with the place to see it in the current
lessons (topic, screen number and title). Use them when they fit the topic; never as decoration.

**W1. Pick first, no marks, and a reveal that names the natural guess.** The learner commits, is caught, and is not
blamed. *See:* py-numbers screen 6 "Why 1090: which part went first?" (the reveal begins "If you picked `450 + 510`, you
read the line from left to right … It is the natural reading."); sd-cap-theorem screen 5 "Two worlds" (Priya: "I felt a
small delight: the theorem was now obvious and not a memorised line"); sd-cache-basics screens 1–2, where a nine-point
change in hit ratio turns into a tenfold change in database reads (Priya: "Best sentence of Part 1").

**W2. The learner's own world as the picture, kept for the next idea.** *See:* py-whole-division screens 2–3 (135
sweets in bags of 60, the same picture for `//` and then `%`; Ravi: "This is my favourite screen of all five lessons";
R2: "the 135 sweets picture carried the whole lesson"); py-mutability-aliasing screen 3 "Two names, one list" (the stock
book with two workers; Ravi: "This is perfect for me. I have a stock book"); py-hidden-sharing screen 11 "The default
list is made once" (the sticky note on the shop counter; "I know that sticky note").

**W3. One running product whose result the learner can use.** *See:* the Python report: py-numbers screen 12 "Add the
total to your header", py-whole-division screen 9 "Your header in hours and minutes" (Meera: "Reusing `total` from the
earlier header makes the change small enough to remember"); System Design: Fernly, Printly, the hotel, Hopl.

**W4. Step-through pictures and "break it" widgets where the learner commits before the reveal.** *See:*
sd-message-queues screen 3 "Break it: put the fault somewhere" (Priya: "The fault did not move; the promise did.");
sd-case-url-shortener screen 9 "The create path, step by step" ("the best screen in part 1") and screen 25 "Break the
click pipeline" ("Excellent widget"); py-reading-tracebacks screen 4 "Play the report up to the crash"; py-hidden-sharing
screen 2 "A list holds arrows" (Ravi: "the clearest explanation of the whole lesson").

**W5. A status line that restates the situation on every screen.** *See:* sd-cap-theorem screen 3 onward: "**Who can
talk:** Delhi ✕ Mumbai · each region ↔ its own guests ✓" (Priya: "the best teaching device in the lesson").

**W6. A side-by-side table that settles a confusion.** *See:* py-whole-division screen 3 "Three questions, one
division" (Ravi R2: "the clearest summary I have seen in this course"); sd-cap-theorem screen 17 "The deciding
question, applied once" (the merge table; Priya R2: "the best summary screen so far"); sd-case-url-shortener screen 7
"Your API" (your API beside the expert's); py-hidden-sharing screen 7 "The fix: a new row on each pass" (before and
after, from real runs); py-mutability-aliasing screen 5 (Meera: "The side-by-side end pictures fixed my answer").

**W7. The fix chain with a bill on every link.** *See:* sd-case-url-shortener screen 29 "Break it: the bill of your
fix": "**Each fix has a bill:** a cache, because 5,800 redirects outgrow one node. Bill: if it goes down, they all land
on the store …" (Priya: "the signature passage of the whole lesson").

**W8. Numbers that agree everywhere and can be checked by hand.** Offer rounded anchors and say so: "Use 10⁵ seconds a
day, or work exactly" (sd-case-url-shortener screen 4; Priya: "a kindness"). *See also* screens 13–17 (code length:
run out? guess? start gently with a million guesses a day, then find the shortest safe length; Priya: "This is my
favourite screen" for screen 15).

**W9. A wrong result the learner can test at work.** *See:* py-numbers screen 1 "The daily average that is too big"
(Meera: "Seeing `1090.0` bigger than every input gave me a quick check I can actually use at work").

**W10. Sittings with a "Last time" card and a short recap.** *See:* sd-cap-theorem's three sittings and their recaps;
py-mutability-aliasing's two sittings ("Two names, one list"; "A function gets your list").

**W11. Say it out loud, then check it against a rubric and levels.** *See:* sd-case-url-shortener screen 32 "Say it;
check it" (a viable alternative and "Levels: mid-level, senior, staff"; Priya R2: "excellent"); sd-message-queues
screen 16 and sd-cache-basics screen 20 "Say it to the interviewer" (Arjun: "I like having to join the numbers into
sentences").

**W12. Typed, not told.** *See:* sd-cap-theorem screen 26 "How long does a booking wait?" (a typed number, then a typed
second case); py-whole-division screen 4 "Your turn: 200 minutes".

**W13. Write a small real thing at the end.** *See:* py-init-attributes screen 12 "Write one from scratch" (Ravi: "I
was proud of this. This was the best screen for me"; Meera: "I smiled at the change to a support team's workload");
py-classes-objects screen 14 "Write the class".

**W14. Diagnosis moves and a card to keep.** *See:* py-reading-tracebacks screen 6 "Is line 10 the mistake?" ("When the
line that failed looks right, the value is the suspect"; Ravi: "the most useful sentence in the lesson. I wrote it in my
notebook") and screen 13 "Back to Monday, and a card to keep".

**W15. Run it on the real machine.** *See:* py-virtual-environments screen 8 "The path is the proof" (Ravi: "This is the
main thing I learned"; "That made the idea real for me").

**W16. A promise the next lesson keeps.** *See:* py-init-attributes screen 13 "What's next: ask each invoice";
py-virtual-environments screen 15 "Leave it ready for the next lesson"; sd-cache-basics screen 21 "Next: where caches
go, then cache-aside".

**W17. Normalising, kind language.** *See:* py-float-precision screen 3 ("You don't need to fight this"; Ravi: "that
sentence relaxed me"); py-hidden-sharing screen 1 ("That is not your mistake"); "Guess first: there are no marks."

**W18. Permission to skip a word.** *See:* py-reading-tracebacks screen 2 ("You can skip the words *literal* and *base
10*"; Ravi: "was a gift").

**W19. Rebuild from memory.** *See:* sd-case-url-shortener screen 22 "Rebuild your design from memory" (Priya:
"excellent; more lessons should do it").

**W20. Allowed to be bad first.** An unmarked opening answer that the learner compares with their final one. *See:*
sd-cap-theorem screen 1 "The interviewer's question" and screen 29 "Your two answers, and one more question";
sd-case-url-shortener screen 1 (Priya: "I liked being allowed to be bad at this first").

**W21. A reminder from an earlier lesson, then a new case.** *See:* py-mutability-aliasing screen 6 "A reminder from
Lists"; py-hidden-sharing screen 9 "Two reminders before the new part".

**W22. The honest promise.** *See:* sd-case-url-shortener screen 17 "One character fewer, ten times the guesses"
(Priya: "'impossible to guess' is the wrong promise. The honest one is a risk target").

**W23. A decision with a deciding factor.** *See:* sd-cap-theorem screens 18–24, each card ending "**Deciding
factor:** …"; sd-cache-basics screen 13 "Fernly's holiday peak: choose a plan".

---

## 14. Exemplars: one lesson per format

Open the lesson in the app or render it (`tools/render-lesson.mjs`), and read its build source in
`authoring/pilot/writing/<topic>/`. Copy the move, not the topic. "Don't copy" lists what learners or the lead still
found wrong.

| Format | Exemplar | Copy this | Don't copy |
|---|---|---|---|
| Tinker lab | **py-numbers** (12 screens, 2 sittings); **py-whole-division** (10 screens) | An opening bug the learner can test at work (screen 1); runnable cells with locked data and variant checks (screen 8 "Fix the average"); a guess with a kind reveal (screen 6); one picture reused for two signs (whole-division screens 2–3); then-turns for the second case (whole-division screen 4); the learner's report grows at the end (screen 12) | A long last part of several prediction screens in a row; the trap on screen 6 without a warning is still debated (Appendix C) |
| Clear explanation | **py-float-precision** (6 screens) | One problem ("The lost cent"), one reason in plain words (a third never ends in decimal, so 0.1 never ends in binary), then one screen per job; normalising language | A heavy last screen (a write-and-run plus a six-item sort: "the closest I came to stopping", Ravi R2). Split it |
| Predict and step | **py-mutability-aliasing** (14 screens, 2 sittings); **py-hidden-sharing** (14, 2) | Memory pictures that open at step 1 and pause before the line people get wrong (screen 2); the stock-book picture (screen 3); before/after from real runs; reminders from earlier lessons (screen 6); a code fix with a check at the end of each sitting | Two scripts side by side in one question (mutability screen 4) |
| Before, pain, after | **py-classes-objects** (14 screens) | The pain first: the report breaks with a dict built by hand (screens 1–2); "What would you add?" (screen 3); the learner finishes a builder before the class arrives (screen 4); the class as the built-in way (screen 7); the learner writes the class (screen 14) | Crediting the class with catching mistakes it does not catch (lead decision); `self` used before it is explained |
| Diagnosis clinic | **py-reading-tracebacks** (14 screens, 2 sittings); **py-init-attributes** (13, 2) | A real traceback beside its numbered source (screen 1); "the last line, then the last entry" (screens 2–3); the stepped memory picture of open calls (screen 4); "Is line 10 the mistake?" (screen 6); three cases where cause and symptom move apart; a card to keep (screen 13); one case alone at the end (screen 14) | A screen that repeats a trace just done (Meera: "I've just done that twice") |
| Do-along terminal | **py-virtual-environments** (16 screens, 2 sittings) | System tabs with real captures; "Do this now" on each command screen; a check whose output is the proof (screen 8 "The path is the proof"); the rule before the questions that use it (screen 11); a promise to the next lesson (screen 15) | Author notes in the learner's text ("not yet captured", "not checked against screenshots") without telling the learner what to do; an open answer with no model (screen 16; fixed since) |
| Protocol stepper | **sd-message-queues** (16 screens, 2 sittings) | The life of one job as a stepped sequence with pauses (screen 2); the fault panel with "predict before you see" (screen 3); the rule after the learner has felt it (screen 5); the two clocks named and compared (screen 10); the queue simulator with a goal (screen 12); the interviewer's push that exposes the dual write (screen 14) | Two time origins (chart from the sale start, readouts from its end) |
| Design walkthrough (case study) | **sd-case-url-shortener** (32 screens, 3 sittings) | Learner proposes first, then sees the expert's move; numbers carried forward (`carried`); "Numbers so far" in the "Last time" card; break-it rounds with a bill on every fix (screens 25–29); a changed requirement (screen 30); "Say it; check it" with levels (screen 32) | Sittings of 33, 31 and 40 minutes (split further once the app allows); 14 open answers, several with no model; tall carried cards repeated "paperwork between decisions"; the requirements card reprinted |
| Design walkthrough (trade-off, with contrasting cases inside) | **sd-cap-theorem** (29 screens, 3 sittings) | The "Who can talk" status line (W5); the cut as a stepped picture with pauses (screen 3); "Two worlds" (screen 5); exact plain definitions of C and A in the main path (screens 8–9); decision cards with a deciding factor (screens 18–24); the opening answer compared with the final one (screens 1, 29) | Four cards in the same wrapper with predictable answers (compress them, add a harder card); a dense "CA and PACELC" paragraph (now split) |
| Design walkthrough (numbers) | **sd-cache-basics** (21 screens, 3 sittings) | "Count in misses" (screens 1–4); the interviewer's question with a typed answer; the plot explorer with a goal (screen 10); a decision with a consequence (screen 13 holiday plan); the bill of the cache (screen 14); the restart (screen 15); "Say it to the interviewer" (screen 20) | A precise marker ("about 1.1 s") without its inputs |
| Model explorer | none pure | Use sd-cache-basics screens 9–11 (guess, explore, then the rule "one more nine for every tenfold rise") and sd-message-queues screen 12 (find the fewest workers) | — |
| Contrasting cases | none pure | Use sd-cap-theorem sitting 2 (two designs through the same cut, then cards) | — |
| Fluency drill, family map, edge sweep | none yet | The first lesson of each gets an Opus author and the full two-round panel; its design names which patterns above it uses | — |

**Build sources to copy.** The best model is `authoring/pilot/writing/py-numbers/`: `common.py` (run-and-assert
helpers `run`, `shows`, `value` and item builders), one `lesson_<topic>.py` and one `items_<topic>.py` per topic, one
`build.py` that writes every file, and `mutants.py` with `mutant_cases.py` (wrong fixes for every check). Borrow
`numeric()` and `run.sh` from `sd-case-url-shortener/` (keys computed from derivations; build, install, validate in one
script) and `traceback_of()` from `py-reading-tracebacks/build_common.py`. Do not copy their weak spots: absolute
scratch paths, reading the built `topic.json` as an input, `est_min` typed by hand, and wrong-fix runs kept outside
the build. `docs/authoring/AUTHOR.md` gives the layout to use.

---

## 15. How lessons get made

The briefs for each role, the commands and the folder layout are in [`docs/authoring/README.md`](authoring/README.md).
This section says what happens and why.

### 15.1 The pipeline

Work goes **unit by unit, in course order**, so each lesson is written knowing what the learner has just done, and so
cross-topic effects and the bench settle once per unit.

| Step | Who | Model | Output (in `authoring/<course>/…`) |
|---|---|---|---|
| 0. Unit start | Lead | — | Unit folder; route order and prerequisites checked; bench read; a worktree of the courses repo for the unit; one author per topic, and its model |
| 1. Design | Author | Sonnet 5.5, high effort (Opus 5.5 for the hard kinds, §15.2) | `<topic>/design.md`: design record + storyboard + exercises + facts (§10) |
| — | Lead | — | Reads every design before review; sends back what is off-course |
| 2. Outside design review | Reviewer from another provider | Codex gpt-6.2-sol | `units/<unit>/design-review/<topic>.md`: verdict, must fix, should fix, facts checked (every code block run) |
| — | Author, then lead | as step 1 | `<topic>/design.v2.md` with a changelog line per review point; then the lead's "Lead decisions" section. No build before it. |
| 3. Build | Author | as step 1 | Build source in `<topic>/`; topic files in the unit worktree; validate, check, stock-check, wrong-fix runs; render; per-screen self-review as each persona; `REPORT.md`; `cross-topic.md` |
| 4a. Blind solve | Solver from another provider | Codex gpt-6.2-sol | `units/<unit>/blind/`: answers, flags; the lead grades against the keys and writes `BLIND-REVIEW.md` (a decision per flag) |
| 4b. Learner panel | Simulated learners from other providers | OpenCode / Codex personas | `units/<unit>/panel/reports/<persona>.md`: one read of the unit in course order, by **both** personas of the course |
| 5. Revise | Author | as step 1 | Rebuilt lesson; `REVISION.md` answers every panel note and every blind-solve decision |
| — | Lead | — | Reviews every lesson; applies the unit's cross-topic notes together; runs the full checks; commits to the courses repo; publishes the unit |

**The full two-round panel** (a second read of the revised lesson, with a "compared with last time" section) is
kept for the hardest topics: kinds G and H (trade-offs, case studies, mocks), the first lesson of a format with no
exemplar (fluency drill, family map, edge sweep, pure model explorer, pure contrasting cases), and any lesson where a
learner in round 1 says "maybe" or "stop".

### 15.2 Which model writes which topic

- **Sonnet 5.5 at high effort** authors most topics.
- **Opus 5.5 at high effort** authors topics of kinds G and H (CAP-like trade-offs, case studies, mocks), the first
  lesson of each format that has no pilot exemplar, and does lead-level synthesis (a unit's integration pass, a
  panel synthesis like `authoring/pilot/panel2/PATTERNS.md`).
- **Because:** the blind solve flagged sd-cap-theorem on 15 of 41 items, sd-message-queues on 12 of 51 and
  sd-case-url-shortener on 9 of 47, against 0 for four Python lessons of kind A. Unstated models are the costliest
  fault (§11 F1), and they cluster in these topics.
- Reviewers, solvers and panel learners always come from **another provider** than the author, so they do not share
  its blind spots.

### 15.3 What the pilot changed in the pipeline, and why

The pipeline above is the lead's plan, refined by the pilot's evidence:

1. **Both personas of a course read every unit**, not one. Ravi finds undefined words and kindness faults; Meera finds
   what is useless at work; Priya finds density and undefined terms; Arjun finds numbers and decisions he cannot
   defend. In round 2 only Ravi read Python, and five revised Python lessons were never re-read by anyone.
2. **The lead's decisions go into the design file before the build.** Only 4 of 9 pilot designs recorded them, and
   writers then had to guess.
3. **The author self-solves every item before the blind solve.** Read each item alone, as the solver will, and answer
   it from its own text (`docs/authoring/AUTHOR.md` part C, step C3). The blind solve found 61 flags, almost all "the question
   assumes a model it does not state": cheap to prevent at the source.
4. **The build source is the only truth.** Never hand-edit a built file, and never read the built `topic.json` as an
   input to the next build. In the pilot, a rebuild silently dropped a `requires` edge the lead had added to the built
   file, and an integration edit made `items.py` drift from `items.json`.
5. **Cross-topic notes are structured edits** (target, old text, new text, reason), applied once per unit by script,
   then `lesson-apply --check` runs on every topic of the course.
6. **App caps are settled before a unit starts.** In the pilot, old caps forced cuts in about 7 of 13 lessons
   (sd-cap-theorem went 30 designed screens → 24 written → 29 restored), and one format choice was made by a screen
   cap. If a design needs more than its format allows, the lead decides before the build (Appendix C lists the open
   app items).
7. **Panel learners get the course order right.** The pilot's first Python brief put the string topics after
   py-float-precision; Ravi's "I would stop at `f"{total:.2f}"`" and "`==` is new" were the brief's fault. The panel
   brief now takes the order from the route file.
8. **The panel reads what a learner sees.** "Show all" hides pause questions and shows record cards as "Not answered
   yet". The panel brief says so, and a script lists the pause questions as text (`docs/authoring/PANEL.md` §2).
9. **One unit worktree, atomic builds.** Parallel writers in one worktree broke each other's validate runs. Builds write
   each file whole; a validate failure in another author's topic is re-run, not "fixed".
10. **The blind solve sees options shuffled, the way the app shows them.** The pilot's authors put the right
   option first in 110 of 171 one-answer items, and the pilot's blind files kept the authored order. The app shuffles
   options for learners, so this never reached a learner, but it let a solver guess. The script in
   `docs/authoring/BLIND-SOLVE.md` shuffles and relabels, and a grader accepts every answer shape (14 of the pilot's
   Python "mismatches" were only a table answered in another format).

### 15.4 The gates every lesson passes before the lead's review

- `node tools/lesson-apply.mjs --atlas <worktree>/atlas --topic <topic> --check`: every deterministic gate (G0 shape,
  G1 rows, G6 diagrams, Python runs of every code cell, solution and variant).
- `ADHY_ROOT=<worktree> ADHY_PYTHON=/opt/homebrew/bin/python3.12 node tools/adhy.mjs validate --course <course>`:
  target `blocking lints: 0 · schema errors: 0 · G1 failures: 0` (L24 sitting warnings are read and judged).
- `ADHY_ROOT=<worktree> node tools/stock-check.mjs <worktree>/atlas/topics/<topic>`: items run as the app runs them;
  derivations reproduce the keys.
- The build source's own asserts: every output, every number, every wrong fix.
- `node tools/render-lesson.mjs --content <worktree> --course <course> --topic <topic> --out <dir>`: every screen as a
  picture, before and after the answer, one sheet at 1440 and one at 1280, the text, and a clean console. The author
  looks at every screen. Add `--review` for the learner panel: model answers, follow-up questions, fault reveals, pause
  questions, skip offers and each turn's feedback stand on a page behind their screen (AUTHORING "A review render").

---

## 16. The pilot: what was done and what it showed

**What.** 13 lessons redesigned from scratch as screen lessons, plus the opening of py-pip, between 2026-12-07 and
2026-12-09:

- Python (9): py-numbers, py-whole-division and py-float-precision (one old lesson split in three),
  py-mutability-aliasing and py-hidden-sharing (one split in two), py-classes-objects, py-init-attributes,
  py-reading-tracebacks, py-virtual-environments.
- System Design (4): sd-cache-basics, sd-message-queues, sd-cap-theorem, sd-case-url-shortener.

**How.** Three designers wrote nine design files; an outside reviewer (Codex gpt-6.2-sol) reviewed each and ran every
code block; revisers wrote v2 designs; writers built the lessons and items from build scripts; an integration pass
applied cross-topic notes; a blind solve (Codex) answered every item without keys; a learner panel (Ravi, Meera, Arjun,
Priya on other providers) read the rendered lessons in course order; revisers fixed what they found; a second
integration pass; a second panel round (Ravi, Arjun, Priya, 9 lessons) with "compared with last time"; a last round of
fixes. Every step's brief, design, review, report and build source is archived in
`/Users/samirgiripunje/Developer/study-platform-plan/authoring/pilot/`.

**What changed** (`authoring/pilot/panel2/digest.json`):

| | Old lessons | Redesigned |
|---|---|---|
| Steps or screens | 53 steps (10 old lessons) | 211 screens (13 lessons), in 26 sittings |
| Questions the learner answers in the lesson | 33 | 210 (pick 145, typed or slider number 22, fill 10, sort 6, open 26, order 1), plus runnable code cells |
| Estimated minutes, same lessons | 190 | 441 (499 for all 13) |
| Exit items, same lessons | 33 | 43 |

**What it showed.**
- **Every learner would continue**, in every report of both rounds (one "maybe" in round 1, float precision). Typical
  verdicts: Ravi, round 2: "Many wrong answers - but each one had a follow-up that fixed me, and I never felt stupid,
  only caught." Priya: "I discovered the impossibility instead of recognising it."
- **Design review:** all 9 designs came back "write after fixes", each with must-fixes: unstated models, give-aways,
  rules broader than true, checks that passed hard-coded answers, outputs not from a real run.
- **Blind solve:** Python 188 of 189 machine-gradable items matched the key (the one miss was the solver's slip); System
  Design 157 of 159 (both misses were our wording). But 61 items were flagged (Python 20 of 244, System Design 41 of
  about 177): almost all assumed a model they did not state, or claimed more than was true.
- **The costliest faults** were (1) questions that rely on a model they never state, (2) words used before they are
  defined, (3) too many new things in one screen or sentence. **What worked** was the learner's own world as the
  picture, one idea per screen, picking before being told, kind reveals, and one running product.
- **Length** went up about 2.3 times. Learners did not object to length; they objected to screens that did not earn
  their place, and asked for stopping points, which sittings gave them.

The courses repo holds the result: commits `b1ca1bb` and `8ab61f3` (the lessons), `d5cdde6`, `e35e983` and `5528f8f`
(revisions after round 1), `b883f6e` (integration), `da2b87b` (round-2 fixes), `3bda6b3` (rebuilt with the app's
then-turns and sitting recaps).

---

## Appendix A. Errors fixed in the old lessons (done)

The reviews of the old lessons found these errors; all were fixed in courses `e070b26` and after. Kept here as
examples of rules stated more broadly than true.

- py-variables: "`y = x` copies 4" contradicted aliasing. One rule: assignment gives the name the same object.
- py-if-elif-else: "An if needs a condition, so it needs `==`" (any condition works).
- py-numbers: "`//` drops the part after the decimal point" (it rounds down: `-7 // 2` is `-4`).
- py-mutability-aliasing set-4: the solution said `c[:]` where the code said `a[:]`.
- py-classes-objects set-10: the right option described the wrong line.
- sd-load-balancers: a virtual IP does not move "instantly"; several DNS records are not dependable failover.
- sd-case-url-shortener: "impossible to guess" became a risk target tied to code length; counting every click needs
  more than a 302 with no-store.
- sd-cache-aside set-9, sd-message-queues set-9, sd-estimation-method, sd-consistent-hashing (adding one server to N
  moves about 1/(N+1) of the keys; removing one moves about 1/N), sd-availability-series-parallel set-12 (a standby is
  "enough" only if it can take the load in time).

## Appendix B. Route gaps and the scale-phase backlog

**Gaps in the System Design route found by the pilot designers** (decide per gap: add a topic, fold it into one, or
reorder): the outbox pattern (taught inside sd-message-queues now), dead-letter queues, hot keys and cache stampedes,
Bloom filters, the rate-limiter case study. The CDN lesson uses "hit ratio" before sd-cache-basics introduces it.

**Done:** the Booleans lesson's float pointer is now a forward pointer to py-float-precision (integration pass 1).

**Backlog the lead recorded for the scale phase** (`authoring/pilot/panel/REVISION-NOTES.md`): Unit 12's bench and
capstone move onto the invoice report (as Unit 8's did); py-pyproject reuses the venv routine and the report project;
py-pip gets its full redesign (only its opening was rewritten; its KCs and items still use `requests`); a try-it for
py-hidden-sharing; sd-quorum is rewritten with a design to defend and a small picture; after the architect KC cap is
raised to 6 (app batch 5 item 14), rerun `authoring/pilot/writing/integration-2-sd/arch.py` so the CAP, queues and URL
records get their new KCs.

## Appendix C. Still open after the pilot

**Fixed after round 2 but never re-read by a learner:** all round-2 fixes (FIXES-R2-*.md), and the round-1 revisions
of py-classes-objects, py-init-attributes, py-reading-tracebacks and py-virtual-environments (Meera's lessons; Python's
round 2 had only Ravi, on five topics). Include them in the first Python unit panel that reaches them.

**Flagged and not fixed** (fix when the unit is reopened; they are also good examples of §11 faults):
1. Model answers for written and sorting screens in sd-case-url-shortener (screens 22, 27, 30) and a reason for each
   item in the guarantee-or-mitigation sort (§11 F11).
2. Priya's sort label "Answers about room 214"; e-notation readouts (`5.18e-8`, `3.21e-6`) on the URL calculator
   (§11 F13); the failure chain as a growing picture, not a list (§11 F20).
3. A glossary line for partition, quorum and home region (only "replica" was added) (§11 F5). (The reason for "store
   an id, never the raw key" was added before round 2; Priya confirmed it.)
4. Arjun: zoom the cold-start chart into the first seconds; scope at-least-once to broker retention and retry limits;
   say what the early-reply variant does with retries.
5. Arjun, CAP: the middle decision cards are predictable; compress them and add a harder card (bounded overspend,
   stranded capacity).
6. Ravi: a warning before py-numbers screen 6 ("careful: Python does not always work left to right") — decide whether
   the trap is the point (keep, with the kind reveal it now has) or an untaught fact (warn); py-float-precision's last
   screen is heavy (a write-and-run plus a six-item sort); a "you will fix this soon" cue for "shallow copy".
7. Length: sd-case-url-shortener is 107 minutes in 3 sittings (33/31/40). App item 13 now lets it split into more
   sittings of about 25 minutes: do it when the lesson is reopened.

**App batch 5** (`authoring/APP-FIXES-5.md`), built on branch `lesson-features-5` (report: `authoring/APP-BUILD-5-REPORT.md`); not yet re-read by a learner: compact
carried cards (1); labelled chart points (2); hide the record before a "rebuild from memory" screen (3); a clearer
order question (5); pause questions and sequence steps visible in "show all" (6, 12); 8-row compare tables (7);
traceback entry tag (8); per-format screen caps as warnings (9); exit pass on auto-graded items only (10); one time
origin for the queue simulator (11); more sittings for design walkthroughs and case studies (13); architect KC cap 6
(14); error carets on a last line with no final newline (15). The `arch.py` rerun for item 14 (outside this repo, and
it calls a model) is still to do.
