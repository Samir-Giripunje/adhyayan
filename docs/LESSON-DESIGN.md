# Lesson design: how Adhyayan teaches each topic

Status: draft, 2026-12-08. It replaces the single flow template for new and revised lessons once the pilot (section 10)
confirms it. The writer guide (`desk/.claude/skills/adhy-author`), the visual guide (`adhy-visual`), the setter guide
(`adhy-setter`), the lesson gates (`app/core/lesson.js`) and the queue follow from it.

## 1. Why this exists

The System Design and Python courses were written to one template: a situation and a guess, a 40-word answer, 3 to 5
steps of at most 90 words, a recap. Every lesson came out correct, calm and thin. Five independent reviews of 27 sample
lessons (a beginner and a struggling beginner whose first language is not English reading Python, an engineer preparing for interviews reading System
Design, a learning-experience designer reading both, and a research survey of how strong teachers present these kinds
of topics; reports in the review pack) agree on what went wrong:

1. **One shape for every topic.** All 27 lessons have 200 to 330 words, 5 to 7 parts and 2 to 4 questions, whether the
   topic is naming rules or generators, status codes or a whole case study.
2. **Reasons are hidden; conclusions are stated.** The explanation that makes an idea click is often in a collapsed
   Go deeper section (why the whole function counts in scope, why a traceback's caller is the real cause, virtual
   nodes, the interview angle in 10 of 13 System Design lessons).
3. **Learners recognise; they rarely produce.** About 230 Python practice items include one "write code" item; no
   lesson has code the learner can edit and run. System Design learners pick from options and never say a design out
   loud or defend it when an assumption changes.
4. **Some lessons cram three levels into one** (numbers, mutability, generators) while others have nothing that shows
   why the idea exists (classes).
5. **Lessons do not connect.** Every lesson starts a new example (dogs, cats, mugs, countdowns). Nothing is built
   across lessons, nothing earlier is recalled, and the case study is four facts, not a design assembled from the
   cache, queue and sharding lessons.
6. **Interaction is uniform and sometimes hollow.** Sliders for exact answers, dropdowns where producing the value is
   the skill, a guess on every lesson whether or not there is a competing belief to surface. None of the ten widgets is
   used in either course, and the best visual the app has (the memory and sequence pictures that play step by step)
   opens in its final state.
7. **The checks that would have caught this never ran.** The beginner-reader simulation and the critic were parked.

The root cause, which the research names: an expert explaining a topic leaves out most of the decisions they make. A
template with word caps makes it worse. The fix is a **design step for each topic** before any writing, a **set of
formats** chosen by what makes the topic hard, and **learner review of the rendered lesson** before it ships.

## 2. Principles

1. **Design each topic on its own.** Start from what makes *this* topic hard for *this* learner, then choose the
   format. Never start from the template.
2. **Different courses, different scaffolding.** Python beginners get full explanation, worked examples and small
   steps first, then gradually less help. Engineers preparing for interviews get the problem first, denser steps and a
   way to skip what they know (the expertise reversal effect).
3. **Problem before solution** for every "why does this exist" topic: let the learner hit the problem with what they
   already know, then the mechanism arrives as the fix, then its new costs.
4. **Reasons in the main path.** The main path explains *why*, not only *what*. Go deeper holds true extras.
5. **Name the wrong model, then break it** at the exact moment it fails.
6. **Learners produce.** Python learners write, run and fix code in most lessons. System Design learners compute,
   decide, and say their answer in their own words, then handle a "what changes if…" follow-up.
7. **Interaction only where it teaches.** Use it when the idea is how one quantity responds to another, a process
   over time, a committed prediction, or a procedure to practise. Otherwise write a clear explanation with a static
   picture. A lesson with no interaction is fine when that teaches best. Every interactive element has a question, one
   or two controls, a starting state that already shows something, text that says what to notice, and a check after.
8. **No decoration.** Stories, characters, humour and pictures stay only when they carry the idea. Fun comes from a
   real puzzle, real stakes and visible progress.
9. **One idea per screen, but as many screens as the topic needs.** Length follows difficulty. Some lessons get
   shorter, some longer, some split into two sittings, some topics merge.
10. **Lessons form a journey.** A running project per course, recall of earlier ideas at the start of a lesson, spiral
    returns at greater depth, and case studies visibly built from earlier lessons.
11. **Exercises test what the lesson promised** (the final check is written first) and mix kinds of thinking.
12. **Plain words, and kindness to the beginner.** Every new word gets one plain sentence where it first appears, and
    a lesson part introduces at most two new words. Programmer idioms ("bare", "raises", "rebinds", "in place",
    "unpacks") are replaced or glossed the first time ("gives an error", "points the name at a new value", "changes
    the list itself"). After a wrong answer: one kind line, the reason, and a small next step that can be done in
    seconds. After every big idea, a small win. (A struggling beginner: "I give up when a lesson makes me feel that the
    problem is me.")
13. **Test with learners.** Every new lesson is read, as rendered, by learner reviewers before it ships, and their
    questions are treated as bug reports.

## 3. What makes a topic hard (kinds of difficulty)

| Kind | What makes it hard | Examples |
|---|---|---|
| **A. Hidden state** | The learner must picture runtime state the code does not show | variables, aliasing, scope, functions (define vs call), loops, init and attributes, generators, closures, iterators |
| **B. Precise rules with edge cases** | Small exact rules where intuition misleads | numbers and division, if/elif order, range stop, truthiness, dictionary KeyError, quorum R + W > N |
| **C. Tools outside the editor** | Happens in a terminal or across windows; invisible and environmental | running Python, virtual environments, pip, project layout |
| **D. Diagnosis** | Reading an unfamiliar artefact under stress, from symptom to cause | tracebacks, debugging, failure-mode reviews, outages |
| **E. Process over time** | Who talks to whom, in what order, and what happens when a part fails | DNS, HTTP, cache-aside, load balancers, queues, replication, partitions |
| **F. Quantitative model** | A small formula with a surprising shape | Little's law, hit ratio, availability in series/parallel, backlog, keys moved, estimation |
| **G. Judgement and trade-off** | No single right answer; choose per context and name the cost | CAP, SQL vs NoSQL, sync vs async replication, push vs pull CDN, composition vs inheritance |
| **H. Synthesis and open design** | Combine many parts into a coherent design and narrate it | case studies, scale to millions, storage design, mocks |
| **I. Fluency** | Must become fast and automatic | estimation arithmetic, precedence, string methods, f-strings, slicing, comprehensions, regex |
| **J. Families and vocabulary** | Members that sound alike | status codes, DNS records, NoSQL store types, exception types, metrics/logs/traces |
| **K. Why it exists** | The mechanism only makes sense once the problem is felt | classes, functions, venvs, caches, load balancers, queues, circuit breakers, idempotency |

Most topics combine two kinds. The design names the main one, which picks the format, and may use the second for one
step.

## 4. Formats

Formats are arcs with a signature move, not templates. A lesson may chain two.

| # | Format | For | Arc and signature move | Not for |
|---|---|---|---|---|
| 1 | **Predict and step** | A | Code beside a memory or sequence picture that starts at step 1. Before key lines it stops: "which arrow changes?", "what prints?". Ends with a variant the learner predicts unaided, then faded pictures (learner draws the arrow, then no picture) | topics with no state |
| 2 | **Tinker lab** | B, I, A after the model | Small editable, runnable cells with a goal and a check ("make this print 2.0, now 2"). Rules found by experiment, then named. Then "evaluate this" chains of 5 to 15 tiny snippets with one gotcha | the first step of a model-heavy topic |
| 3 | **Before, pain, after** | K | The learner does the job the hard way with what they know until it breaks ("track 12 customers in parallel lists, now rename one field"). "What would you add?" Then the mechanism, then its bill | rules and vocabulary |
| 4 | **Diagnosis clinic** | D | Real broken artefact first (script and traceback, alert and graphs). The learner picks where to look; information is revealed when asked; hypothesis, check, fix, run. Cause and symptom move further apart each round | before the learner has the model of the code |
| 5 | **Do-along terminal** | C | A simulated terminal that reacts to the commands, with the expected response beside each command, then a checklist on the learner's own machine with a verification step | concepts |
| 6 | **Model explorer** | F | "Predict the shape", then a calc or plot with one to three controls, then a goal ("set the hit ratio so the database sees under 500 reads/s"), then one estimate by hand ending in "so we need…" | incidental numbers |
| 7 | **Protocol stepper with faults** | E | A sequence or architecture picture that plays message by message; predict the next message; then switch a fault on (cache down, link cut, crash before ack) and predict again | when order does not matter |
| 8 | **Contrasting cases and decisions** | G | Two or three options through the same scenario side by side, each with its cost; then 5 to 8 short scenarios: choose and give a reason, see the expert's deciding factor; end with a one-sentence answer in the learner's words | when one answer is simply correct |
| 9 | **Design walkthrough** | H | Requirements, numbers, API, data, baseline, then deep dives forced by a named bottleneck or failure; the learner decides at each stage before the reveal; the picture grows; numbers carry forward; ends with narrating the design against a rubric and a changed requirement. Two sittings if needed | single mechanisms |
| 10 | **Fluency drill** | I | One short explanation, then timed reps with immediate feedback, then spaced repeats in later lessons | teaching a concept |
| 11 | **Family map** | J | The sorting rule first ("the first digit says whose fault it is"), one card per member in a fixed layout, then mixed "which one is this?" with near-miss pairs; the five members that matter in depth | anything with one member |
| 12 | **Edge sweep** | B | One precise rule and the reason it holds, then 6 to 10 predictions from obvious to surprising; a parameter toy only when the rule is a relation between parameters (quorum) | rules without surprising cases |
| 13 | **Clear explanation** | any, when interaction adds nothing | Well-written prose with a static picture or table, one worked example, one check. Short | anything needing practice to learn |

Layers that apply over formats: an **incident or interviewer frame** for System Design (a real failure or an
interviewer's push opens the lesson and the learner writes the fix or the answer at the end); a **work frame** for
Python (a step of the course project).

## 5. The two courses

**Python (beginners who want Python at work).** Guidance first, then fading. Code is read before it is written, then
modified, then written (Predict, Run, Investigate, Modify, Make). Every lesson ends with the learner running and
changing real code. Examples use office data (rows of a sales export, ticket counts, invoice dates), never foo and
bar. One **course project** grows through the course: a small report script that reads rows, totals them, labels late
items, groups by team, survives a malformed value, and is finally runnable by a colleague. Each lesson either adds to
it or is visibly a tool it will need.

**System Design (engineers preparing for interviews).** Problem first, denser steps, a "you know this" check that lets
a learner skip what they know. Every core mechanism is followed by what breaks and what it costs. Every estimate ends
in a decision. Learners say answers in their own words and handle a follow-up. One **evolving product** carries the
course (its load and requirements grow), and case studies are assembled from the mechanism lessons and name them. The
interview frame (clarify, estimate, API, data, design, deep dive, wrap-up) recurs as reps that grow from a 60-second
request path to full mocks.

**Decided during the pilot (2026-12-08).** System Design uses one running product **per unit** (for example Fernly
for caching, Printly for queues, Hopl for the shortener, a hotel-booking site for consistency), not one product for
the whole course: the numbers carry from lesson to lesson inside a unit, and each case study is its own product. In
Python, **virtual environments come before pip** (pip then installs into the learner's own environment, which also
avoids `externally-managed-environment` on Homebrew Python and recent Ubuntu).

## 6. The design record (before any writing)

A designer fills this for each topic; a reviewer from another model provider checks it; only then is the lesson
written. It lives with the topic as `design.json` and is the writer's brief.

1. **Learner and starting point.** What the learner already knows (prerequisites, the course project's state) and
   what they probably believe.
2. **Target performance.** What the learner can *do* afterwards, as a task. The exit ticket tests exactly this.
3. **Core difficulty.** The one thing that makes it hard. Kind of difficulty (section 3), main and secondary.
4. **Misconceptions.** One to three wrong models, each with the moment it fails.
5. **The aha.** The single moment the model clicks and which step causes it.
6. **Format** (section 4) and why it beats the obvious alternatives.
7. **Central picture.** What the learner should see in their head afterwards, and whether it is static, stepped or
   manipulated.
8. **Opening.** The puzzle, pain, incident or prediction that creates the need, checked so it does not give the
   answer away.
9. **Storyboard.** Screen by screen: its purpose, words (a sketch), picture or widget, what the learner does and what
   they should now understand. Where no interaction is right, say so.
10. **Scope.** In the main path; in Go deeper; deferred to another topic (with a forward pointer); left out on purpose.
    Length follows from this, and splitting or merging the topic is allowed.
11. **Continuity.** Recall questions from earlier topics to open with, what the course project gains, what the next
    topic picks up, review prompts for later.
12. **Exercise plan.** The mix (write, fix, predict, decide, explain, estimate), near and far transfer, items from
    earlier topics, and what the exit ticket checks.
13. **App needs.** Which existing pieces it uses and any it needs that do not exist yet.
14. **Laptop layout check.** What fits a 1280x800 window without scrolling sideways, and what needs a wide picture
    or side-by-side panes. Phones are out of scope (decided 2026-12-08).

## 7. Exercises

- **Python:** most sets include writing or fixing a small function on work data, run against tests in the browser;
  predict-output stays for tracing skills; exact transcription of output only where the format is the objective.
  Spaced items from earlier topics in every set.
- **System Design:** open answers of one to two minutes ("explain to the interviewer why…") graded by the tutor against
  a short rubric (assumption, mechanism, constraint, failure, trade-off) with a model answer to compare; "what changes
  if…" follow-ups; estimates that end in a decision; case items where every wrong option is a credible design with a
  stated cost, not a caricature.
- **Fair questions:** the code a question is about is shown inside the question, never only in an earlier part;
  multiple-answer questions say "select all that apply" and look different from single-answer ones; typed answers are
  graded on the idea, not on punctuation (accept small differences in spaces and quotes, or give a skeleton such as
  `<class '___'>`); no long literals to type (`0.30000000000000004`).
- **Check the checks:** an item nearly everyone gets right first time is not testing the core difficulty; an item
  nearly everyone fails points at a missing step.

## 8. What the app needs

**Exists and should be used far more:** memory and sequence pictures with Play steps; flow and architecture
diagrams; the ten generic widgets (calc, plot, trace-table, timeline, array, graph, compare and others); in-browser
Python (used by practice today); code, debug, case and estimate practice items; the tutor.

**To build, in priority order:**

1. **Runnable, editable code cells in lessons**, with an optional goal and check, reset, and visible output. The
   largest unlock for Python.
2. **Pause-to-predict on stepped pictures**, and pictures that open at step 1.
3. **Typed answers** (numbers with unit and tolerance, typed blanks) where producing the value is the skill; sliders
   only for estimates and explorers.
4. **Open-answer turns graded by the tutor** against a rubric, with a model answer and one follow-up question.
5. **Topic widgets** the generic set does not cover: a circular hash ring, a queue simulation (arrivals, workers,
   backlog), a simulated terminal, a traceback viewer with clickable lines, an availability diagram builder, a design
   canvas that grows from decisions, fault toggles on sequence and architecture pictures.
6. **Variable lesson shape:** formats with different lengths, two-sitting lessons, and per-format gates instead of one
   set of caps.
7. **Course project and recall:** carry the project's state between lessons; recall questions at the start of a
   lesson; spaced items in practice.
8. **UI fixes found by the reviews:** the bottom bar covering the last answer choice; two progress counters that look
   alike ("Part 1 of 7" and "Step 3 of 7"); the type label overlapping a memory picture's contents (`LIS[1, 2, 3]`);
   long code and data blocks must scroll inside their own box with a visible cue; inline code wrapping inside answer chips;
   the "In one line" box repeating the answer; per-option feedback on multi-select questions.

## 9. How lessons get made

1. **Design** (a strong model, one topic per designer): the design record.
2. **Design review** by a model from another provider: is this the best way to teach this topic to this learner? What
   is missing, what should go?
3. **Write** the lesson and its exercises from the record. Gates check the format's own structure, facts and code, not
   one set of word caps.
4. **Render** it in the app (laptop screenshots at 1440x900 and 1280x800, and the text).
5. **Learner panel:** reviewers with the course's personas, on more than one provider, read the rendered lesson in
   course order and write think-aloud notes; the designer revises. Repeat until a persona can do the target
   performance and nothing important is left unexplained.
6. **Blind solve** of the exercises, as today.

## 10. Pilot

Redesign nine topics end to end, one per main format, before changing anything at scale:

| Topic | Kind | Format |
|---|---|---|
| py-mutability-aliasing | A | Predict and step, contrasting cases |
| py-numbers | B, I | Tinker lab (likely split into two lessons) |
| py-classes-objects with py-init-attributes | K, A | Before, pain, after; then predict and step (possibly merged) |
| py-reading-tracebacks | D | Diagnosis clinic |
| py-virtual-environments | C, K | Do-along terminal |
| sd-cache-basics | F | Model explorer |
| sd-message-queues | E, F | Protocol stepper with faults, model explorer |
| sd-cap-theorem | G, E | Contrasting cases and decisions |
| sd-case-url-shortener | H | Design walkthrough |

Success: in the learner panel, each persona can do the target performance, explains the idea in their own words,
does not stall on undefined terms, and would continue. Then the formats and the record are adjusted, the writer and
setter guides and the gates are rewritten, and the courses are redesigned topic by topic through the queue.

## 11. Errors found by the reviews (fixed in the current content, courses `e070b26` and after)

- **py-variables:** the feedback "`y = x` copies 4" contradicts the aliasing lesson ("`b = a` copies nothing"). Teach
  one rule: assignment gives the name the same object.
- **py-if-elif-else:** "An if needs a condition, so it needs `==`" (any condition works: `>=` was just used).
- **py-numbers:** "`//` drops the part after the decimal point" (it rounds down: -3.5 gives -4).
- **py-mutability-aliasing set-4:** the solution says `c[:]` where the code says `a[:]`.
- **py-classes-objects set-10:** the correct option says the last line made `spare` point to a new object, but the
  last line prints.
- **sd-load-balancers:** a virtual IP does not move "instantly" (after detection and failover); several DNS records are
  not a dependable failover.
- **sd-case-url-shortener:** "impossible to guess" should be a risk target tied to code length; counting every click
  needs more than a 302 with no-store (retries, prefetch, bots).
- **sd-cache-aside set-9:** an option says reads "are served" from the database while its own explanation says they
  may fail at 5 times the database's capacity.
- **sd-message-queues set-9:** "reply at once" without saying the order must be durably queued first.
- **sd-estimation-method:** "never changes the power of ten" is too strong near a boundary.
- **sd-consistent-hashing:** adding one server to N moves about 1/(N+1) of the keys; removing one of N moves about
  1/N.
- **sd-availability-series-parallel set-12:** a standby is "enough" only if it can take the load in time.

## 12. Gaps in the route found by the designers

Topics the pilot designs lean on that the committed System Design route does not teach yet: the outbox pattern
(writing to the database and the queue safely), dead-letter queues, hot keys and cache stampedes, Bloom filters, and
the rate-limiter case study (the URL-shortener unit's capstone needs the last two). The CDN lesson uses "hit ratio"
before cache-basics introduces it. Decide for each: add a topic, fold it into an existing one, or reorder.

Also found: the Booleans lesson's Go deeper says "`0.1 + 0.2 == 0.3` is False, as the numbers lesson showed"; once
numbers is split (float precision moves after f-strings), that becomes a forward pointer. Fix it in the commit that
ships the split.

## 13. What the pilot design reviews taught (checklist for every design and every lesson)

All nine pilot designs came back from an outside reviewer as "write after fixes", and the same faults recurred. Check
each one before a design goes to review and again before a lesson ships:

1. **No give-aways.** Nothing on the screen, in an earlier screen's feedback, or in a picture already played shows
   the answer to the question being asked. Pictures stop *before* the step the learner predicts.
2. **Checks test the skill.** A code check runs on more than one input or data set and compares against the
   reference solution; a hard-coded answer, a fix in the wrong place, or a partial solution must fail. Run the
   intended fix and at least one tempting wrong fix before shipping.
3. **Every question can be answered from what is on the screen.** State the model the question assumes (timings,
   who calls whom, which sites can talk) in the question, not three screens earlier.
4. **Rules are stated only as broadly as they are true.** The edge case goes in Go deeper, but the main-path rule
   must not be false ("`name = ...` only moves a name" is false for `result = items.sort()`).
5. **Output is copied from a run.** Never a rounded or remembered stand-in; caret markers and line numbers included.
   Starters must run.
6. **Prerequisites are checked against the course order**, not assumed; split lessons move later topics.
7. **Fair grading.** One defensible answer, or the question is graded openly as a trade-off with a rubric; a choice
   with a sound reason is accepted.
8. **Running numbers agree across the unit** (one running product per unit; its bench file is the source).
9. **Plain words.** A reviewer's precision goes in one plain sentence where it matters and in Go deeper, never as a
   wall of caveats on the main path.
10. **Cross-topic effects** (a forward pointer, a moved prerequisite, a bench sentence) ship in the same commit as
    the lesson that causes them.
