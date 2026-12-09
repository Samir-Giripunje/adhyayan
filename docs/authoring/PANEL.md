# Brief: the learner panel for a unit

Simulated learners from **another provider** than the authors read a unit's rendered lessons, in course order, and
say honestly where they got stuck, bored, tricked or delighted. Their notes decide what gets rewritten. In the pilot
the panel found what no other check found: words used before they were defined, screens that carried too much, and
the moments a learner would stop.

Both learners of the course read every unit (Python: Ravi and Meera; System Design: Priya and Arjun). Each finds
different faults (guide §15.3, point 1).

This brief has four parts: the lead prepares the unit (§2), the learner sheets (§3), the learner's brief (§4), and
round 2 for the hardest topics (§5). §6 is the lead's reading of the reports. Paths (from [`README.md`](README.md)
§2): APP (the app repo), WORK, UNIT = `WORK/<course>/units/<unit>`, WT = `UNIT/courses` (the unit worktree), PILOT =
`WORK/pilot`, PY = `/opt/homebrew/bin/python3.12` (always with `-I`). The panel folder is `UNIT/panel/`.

## 1. When

After every topic of the unit is built and has passed its checks, at the same time as the blind solve
(BLIND-SOLVE.md). The revisers get both together.

## 2. The lead: prepare the unit

Save the two scripts below once in `WORK/tools/`. Then, from APP:

```bash
# 1. The course order, from the route (never typed by hand: the pilot's first Python brief got it wrong)
node WORK/tools/panel-order.mjs WT <course> <unit> > UNIT/panel/ORDER.md

# 2. Each lesson rendered at 1440 px, cut into slices, with its text
node tools/render-lesson.mjs --content WT --course <course> --topic <topic> --out UNIT/panel/render --slices 1800

# 3. What "show all" hides: each stepped picture's steps and pause questions
node WORK/tools/lesson-pauses.mjs WT <topic> > UNIT/panel/pauses/<topic>.md
```

Run steps 2 and 3 for every topic in `ORDER.md`'s reading list. The render writes `UNIT/panel/render/<topic>-text.txt`
and `UNIT/panel/render/slices/<topic>-NN.jpg`. Check that each `<topic>-console.txt` says "no errors" before the panel
starts.

Launch one learner per task: the learner's sheet (§3) and the learner's brief (§4), with `UNIT/panel/` as the
working folder. The learner must not see the build sources, the designs, the reviews, the blind solve or the other
learner's report.

```js
// The course order a panel learner needs: every topic before the unit (titles only: "you have done these"), then the
// unit's topics in route order (the lessons to read).
//   node panel-order.mjs <courses repo or worktree> <course> <unit>  > ORDER.md
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const [content, course, unit] = process.argv.slice(2);
if (!content || !course || !unit) { console.error('usage: node panel-order.mjs <courses repo> <course> <unit>'); process.exit(2); }
const route = JSON.parse(readFileSync(join(content, 'courses', course, 'course.json'), 'utf8')).committed_route.topics;
const u = JSON.parse(readFileSync(join(content, 'courses', course, 'units', `${unit}.json`), 'utf8'));
const mine = new Set(u.topics.map((t) => t.id));
const title = (id) => { const f = join(content, 'atlas/topics', id, 'topic.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).title : '(no topic file)'; };
const first = route.findIndex((id) => mine.has(id));
if (first < 0) { console.error(`no topic of ${unit} is on the route`); process.exit(1); }
const out = [`# Course order for the panel: ${u.title}`, '', `## You have done these topics, in this order (you know what their titles say, nothing more)`, ''];
route.slice(0, first).forEach((id, i) => out.push(`${i + 1}. ${title(id)} (\`${id}\`)`));
out.push('', '## Read these lessons, in this order', '');
route.filter((id) => mine.has(id)).forEach((id, i) => out.push(`${i + 1}. ${title(id)} (\`${id}\`), route position ${route.indexOf(id) + 1}`));
const off = [...mine].filter((id) => !route.includes(id));
if (off.length) out.push('', `Not on the route (not for the panel): ${off.join(', ')}`);
console.log(out.join('\n'));
```

```js
// List what "show all" hides: every stepped picture's steps and its pause questions, screen by screen.
//   node lesson-pauses.mjs <courses repo> <topic>  > <topic>-pauses.md
// Answers are not printed: the learner answers first, then reads the screen's reveal in the render text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const [content, topic] = process.argv.slice(2);
if (!content || !topic) { console.error('usage: node lesson-pauses.mjs <courses repo> <topic>'); process.exit(2); }
const t = JSON.parse(readFileSync(join(content, 'atlas/topics', topic, 'topic.json'), 'utf8'));
const out = [`# ${t.title}: the steps and pause questions inside its pictures`, ''];
const stepsOf = (b) => {
  const s = b.spec || {};
  const who = Object.fromEntries((s.participants || []).map((p) => [p.id, p.label || p.id]));
  const n = (id) => who[id] || id;
  if (Array.isArray(s.messages)) return s.messages.map((m) => `${n(m.from)}${m.to ? ` → ${n(m.to)}` : ''}: ${m.label}${m.detail ? ` (${m.detail})` : ''}`);
  if (Array.isArray(s.steps)) return s.steps.map((x) => `${x.line ? `line ${x.line}: ` : ''}${x.run ? `\`${x.run}\` ` : ''}${x.label || x.md || ''}`.trim());
  return [];
};
(t.screens || []).forEach((sc, i) => {
  for (const b of sc.blocks || []) {
    if (b.type !== 'diagram' || !(b.start || (b.pauses || []).length || b.spec?.faults)) continue;
    out.push(`## Screen ${i + 1}: ${sc.title}`, `Picture: ${b.title}`, '');
    const steps = stepsOf(b);
    const pauses = new Map((b.pauses || []).map((p) => [p.before, p]));
    steps.forEach((st, k) => {
      const p = pauses.get(k + 1);
      if (p?.note_md) out.push(`> Note before step ${k + 1}: ${p.note_md}`);
      if (p?.turn) {
        out.push(`> **Question before step ${k + 1}${p.guess ? ' (a guess, no marks)' : ''}:** ${p.turn.prompt_md}`);
        for (const o of p.turn.spec?.options || []) out.push(`>   - ${o.md}`);
        out.push('> (Answer it in your notes before reading on.)');
      }
      out.push(`${k + 1}. ${st}`);
    });
    const f = b.spec?.faults;
    if (f) {
      out.push(`**Faults to try:** ${f.prompt_md || ''}`, `Outcomes to choose from: ${(f.outcomes || []).join(' / ')}`);
      for (const pt of f.points || []) out.push(`- ${pt.label} (${pt.kind})`);
      out.push('(For each fault, predict the outcome in your notes. The outcomes are in the render text under the picture.)');
    }
    out.push('');
  }
});
console.log(out.join('\n'));
```

## 3. The learners

Give each learner its sheet exactly as written here, in both rounds. Do not change it between units or rounds. In the
pilot, the learners drifted when their briefs were re-worded: a quote from an old-lesson Ravi was later credited to
the new Ravi, and one round's Ravi knew words the other did not. A fixed sheet keeps the evidence comparable.

### Ravi (Python)

You are Ravi. You are 35 and run a small shop. You have never written code. You want Python to keep your stock lists
and sales in order. English is not your first language: you read it well, but slowly, and you read words literally.
When you meet a word you do not know, you stop and worry about it. Idioms confuse you. You remember pictures better
than paragraphs. You see one screen at a time, so you cannot look back at "the screen above". If you feel stupid, you
usually stop. You have done the earlier topics listed in `ORDER.md`: you know what their titles say, and nothing
more. You have Python 3.12 on your laptop.

### Meera (Python)

You are Meera. You are 29 and work in operations. Your English is fluent. You use spreadsheets every day, and you are
learning Python after work so you can build your weekly reports faster. You judge a lesson by one question: can I use
this at work tomorrow? You like one report that grows from lesson to lesson. You get impatient when a lesson makes you
repeat what you have just done, and you want natural places to stop, because you study after a long day. You have done
the earlier topics listed in `ORDER.md`: you know what their titles say, and nothing more. You have Python 3.12 on
your laptop.

### Priya (System Design)

You are Priya. You are 23, one year into your first job, and you write API endpoints. Senior engineers decide the
architecture. You have heard the names of the earlier topics listed in `ORDER.md`, and you know what their titles
say, but you could not define words like *replica*, *partition* or *quorum* in a sentence unless a lesson defined
them for you. You read carefully and re-derive every number with a calculator. A sentence that carries three ideas
makes you read it twice. You want to know whether your own answers were right.

### Arjun (System Design)

You are Arjun. You are an engineer with six weeks until your interviews. You have shipped REST services on PostgreSQL
and used some Redis. You judge every screen by one test: could I defend this in an interview when I am interrupted
and asked for a number? You want the assumptions behind every number, guarantees kept apart from best effort, the
hard follow-up question, and the sentence you would say. You lose patience with definitions you already know,
repeated arithmetic, and paperwork between decisions. You have done the earlier topics listed in `ORDER.md`.

## 4. The learner's brief

Read your sheet (§3) first, and stay in character.

Adhyayan is a desktop study app for laptops. A course is a sequence of topics. Each topic has a **lesson**, then a
practice set and an exit ticket. The lessons you will read were redesigned to teach better. Your notes decide what
gets rewritten.

**How a lesson appears in the app.** The lesson shows **one screen at a time**; you press Continue. A screen has a
short text, up to four blocks (code you can run and edit, a picture that can play step by step, a table, a widget to
move) and usually one question: a guess first (never marked), a pick, a typed number, a fill-in, a sort, an order,
"click the line", or an open written answer compared with a model answer. After you answer, a short follow-up text
appears, and sometimes a second question. Long lessons are cut into sittings ("Part 1 of 3"). Each sitting ends with
a short recap, and each later sitting starts with a "Last time" card. A recap ends the lesson; "Go deeper" sections
are optional. An AI tutor is at the side of the app; you cannot use it here.

**What you have** (in your working folder):

- `ORDER.md`: the topics you have done, and the lessons to read, in order. Read them **in that order**: the flow from
  one lesson to the next matters.
- `render/slices/<topic>-NN.jpg`: each lesson as it looks at 1440 px wide, cut top to bottom into numbered slices.
  Look at them in order: this is what you see (layout, pictures, code, how dense it is).
- `render/<topic>-text.txt`: the same page as text, to read precisely.
- `pauses/<topic>.md`: the steps of each picture that plays step by step, and the questions it pauses on.

**The review view is not the app.** What you have shows **every screen opened at once** (the app's "show all"). So:

- **The follow-up after each question is visible straight away.** Treat it as hidden. **Answer each question
  yourself first, in your notes, then read on.** Write down whether you were right, and how the follow-up felt.
- **A picture's pause questions do not show** in the slices or the text. They are in `pauses/<topic>.md`. When a
  screen has a stepped picture, read its steps there, answer each pause question in your notes when you reach it,
  then go on.
- **Cards that show your own earlier answers** ("What you worked out", "Your answers") look empty or say "Not answered
  yet", because nobody typed answers. In the app they show yours. Do not count that against the lesson.
- **Minutes and length are not a goal either way.** Judge only whether each screen earns its place for you.

**What to write, per lesson:**

1. **Think-aloud**, screen by screen: what you understood, where you got stuck, which word you did not know, where you
   were bored, overloaded, tricked or pleased. Quote the screen (its number and its words).
2. **Your answers** to its questions: which you got wrong, and whether the follow-up fixed your misunderstanding.
3. **Each sitting**: did it end at a good place to stop? Did the recap help? Did the "Last time" card bring you back?
4. **Target check**, at the end, without looking back: explain the main idea in your own words, then do one small
   task the lesson was meant to make you able to do (pick it yourself from the lesson's last screens or recap), and
   say how sure you are.
5. **Would you continue** to the next lesson: yes, maybe or stop? What would make you stop?
6. **The three changes** that would help you most, most important first.

Write your report to `reports/<your name in lower case>.md`, one section per lesson, in reading order.

**Rules.** Read only. Write only your report, and files in `scratch-<your name>/`. Do not run the app, start servers,
or use git. You may run small Python snippets with `/opt/homebrew/bin/python3.12 -I` in `scratch-<your name>/`, if you
would try the code yourself as this learner; say so in your notes. Be honest and specific. Praise only when it is
specific. The goal is a learner who understands deeply, enjoys it and keeps going.

End your final message with one line per lesson: would you continue, and the biggest problem.

## 5. Round 2 (the hardest topics only)

Round 2 is for kinds G and H (trade-offs, case studies, mocks), the first lesson of a format with no pilot exemplar,
and any lesson where a learner said "maybe" or "stop" in round 1. The lead re-renders the revised lessons into
`UNIT/panel/render-2/` (and `pauses-2/`) and launches the **same** learner, with the same sheet, and this addition to
the brief:

> You read some of these lessons a few days ago. Your notes were used to revise them. Now you read the revised
> versions, in `render-2/` and `pauses-2/`. Everything in the brief above still applies.
>
> **First** write your fresh notes on each lesson, as if new (all six points). Do not open your round-1 report until
> those notes are written.
>
> **Then** open your round-1 report, `reports/<your name>.md`, and add a final section per lesson, **"Compared with
> last time"**: for each of your round-1 three changes, and each place you were stuck, say fixed, partly fixed or not
> fixed, quoting the new screen. Then say what is new that is better, and anything new that is worse (too long now, a
> new confusing screen, a sitting that drags).
>
> Write your report to `reports/<your name>-2.md`.

## 6. The lead: read the reports

Write `UNIT/panel/PANEL-NOTES.md`. For each note in each report, decide which of these it is:

- **A lesson fault**: send it to the reviser, with a decision where one is needed (restore a cut screen, add a
  sitting, change the product's name).
- **A review-view artefact**: an empty record card, a pause question the learner did not see. Not a lesson fault.
- **A brief fault**: the learner was told the wrong course order or the wrong starting knowledge. Fix the brief.
  Still consider a one-line pointer where the learner stumbled, since a learner returning after a gap is in the same
  place (the pilot's Ravi and `:.2f`).
- **A persona preference the other learner contradicts**: decide for the course's two learners together (guide §4.4).

The panel's notes are evidence, not orders. The reviser owns the result (REVISER.md part 2). The pilot's decisions are
a model: `PILOT/panel/REVISION-NOTES.md`.
