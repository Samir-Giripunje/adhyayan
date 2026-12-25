# Two looks, one set of parts

The learner can switch the whole app between **House** (design 5, "light at night") and **Code** (design 3, "the program
made visible"). There is one page, written once. Each look has its own complete sheet. No part asks which look is on.

    app/core/run-record.js   one run, written down: what each line did, what it printed, how it ended
    app/core/move.js         the learner's next move, and which steps are ticked
    app/core/said.js         the sentence over the result
    app/views/desk/          the lesson page. page.js: one stop at a time, its address · screen.js: one screen, its facts and
                             what stands on the right · words.js: every block · question.js: every form of question ·
                             program.js (editor.js) and use-program.js: the file · result.js, match.js: what came, beside what
                             should · prompt.js: >>> · picture.js: pictures and their steps · tabs.js: folder and tabs ·
                             stage.js: the guide, the light, the room left over
    app/looks/kit.js         the small parts everything is made of: Surface, Key, Mark, Name, Beads, Scene
    app/css/desk.css         only what must hold for the desk to work, in any look: no colour, no letter size
    app/css/look-house.css, look-code.css      the same names for colours and sizes, with each look's values
    app/looks/house/desk.css, code/desk.css    the drawing of every part, complete, one sheet per look
    app/looks/house/desk.js, code/desk.js      what a sheet cannot do: a look's own words, Diya's places, the loop's arc

Every lesson of every course has this page, and so have practice, tests and results. Any lesson can be opened by its topic
alone: `?dev=1#/dev/desk/<topic>/<screen>`.

See it: `npm start`, then `?dev=1#/dev/desk/8` ("Break it") and `#/dev/desk/14` (the endless loop). Other programs to
try are in `app/views/desk/trials.js`: `#/dev/desk/8/long`, `/deep`, `/quote`, `/flood`, `/wrap`, `/asks`.

## The six promises

1. **A part is named by what it means**: `d-said`, never `d-red-box`. One look may draw it as paper, the other as a strip.
2. **Every fact stands on its element**: `data-is="stop"`, `data-done`, `data-lit`. A sheet reads facts, never words.
3. **Small parts are neighbours; what holds them has no drawing.** So one look can set in a row what the other stacks.
4. **Every surface has an empty niche behind it** (`Niche` in kit.js). House lays Diya's light there; Code makes strips of it.
5. **Only what is marked `data-extra` may be left out by a look.** Everything else is shown in both.
6. **Words that belong to a look's own world come from its `voice`.** All other words are the lesson's or the page's.

## A new kind of block, in three steps

Say a lesson has `{ "type": "keyfact", "md": "…" }`. Until it is made, its words stand in a dashed frame, so nothing is lost.

1. **Write the part** in `app/views/desk/words.js` and add it to `BLOCKS`:

       const KeyFact = ({ block }) => html`<aside class="d-block d-keyfact"><${Md} src=${block.md} /></aside>`;

2. **Draw it twice**, once in each look's `desk.css`, with that look's tokens. Ask what the thing is in that world: in the
   House it may be a note pinned to the wall, in Code a line with an amber edge. Do not copy one drawing and change its
   colours: that is a repaint, not a look. Each sheet begins with a list of what it leaves out, and why.
3. **Put one in `tests/fixtures/desk/topic.json`** and run `node --test tests/smoke/desk.test.js` (about fifteen seconds).

The guard takes the name off every part for a moment. When nothing that can be seen changes, nobody has drawn it, and the
test says `.d-keyfact is not drawn`. It also checks that both looks say the same, that Run and the result stay on the page,
that one key at most is lit and can be clicked, and that after an error the line and Python's last line are in view. A part
that only holds others goes into `PLAIN` at the top of the test. Then look at it yourself, at full size, by day and night:
the guard knows that something is drawn, not that it is beautiful.

## Rules that are easy to break

- **Ask the record, not the editor.** The text may have changed since the run. Marks belong to the text that ran; they go
  in the same step as an edit, and come back if the text does.
- **Python may be far ahead of the page.** It can have printed 5,000 lines while line 40 is being shown. Before you say that
  it waits or was paused, ask `caughtUp(play)`.
- **A new place for the guide** is `data-place="…"` on the part, a case in `move()`, and one line in `stand` in
  `house/desk.js`. The lit key, Diya and the bead all follow `move()`, so they can never disagree.
- **His next move may be behind another tab** (a picture stands in front, and the step says Run). screen.js then lights that
  tab instead of the key; nothing else is lit.
- **Pictures** come from `app/core/diagram.js` and `app/views/diagram.js`; each look's `lesson.css` draws their parts (`.dg-*`,
  `.tb-*`, `.d-mem-*`) under `.d-drawing`. A new kind of picture is drawn there, twice.
- **What is drawn stands on the stage.** A picture, a chart, a tool, a table on the desk: in Code that is the editor's
  ground, from edge to edge and dark by day too, in House the panel. The list of these places is in `tokens.css` and
  `look-code.css` (a test keeps them alike), and every role is worked out again there. So a new drawing or tool needs no
  colour of its own in either look, if it stands in `.d-drawing` or `.d-tool-stage` and is written in roles: `--stage` the
  ground, `--ink` `--ink-2` `--ink-3` words, `--panel` a box, `--line-2` its edge, `--is-now` what is being looked at,
  `--is-past` what has been, `--is-rest` what only stands by, `--is-wrong`, `--is-limit` (a dashed line), and `--series-1` to `-4` for
  what is compared. Never write a rule there for `[data-time="day"]`: in Code the stage has no day.
- **A rule for all looks in `desk.css` loses against a longer one.** `.d-page :is(…)` counts as its longest part. Measure
  that yours holds.
- **What stands beside a line of code** goes through `beside()` in `editor.js`: it scrolls with the text and is measured
  again when lines wrap. A sheet never works out where a line is.
- **The program has the same height before and after a run**, so Stop stands where Run was.
- `@keyframes` have no look of their own: begin their names with `house-` or `code-`.
