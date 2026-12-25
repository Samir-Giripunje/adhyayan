// What Code brings to the pages (app/looks/pages.js): the program made visible. The course is a program of numbered
// lines, one per unit, grouped by stage like the blocks of a script; a unit is its lines with his report.py growing
// beside them; a finished lesson is a listing that ran to its last line, with the names he now knows. There is no guide:
// the lit key and the lime line are enough. Every fact drawn here comes from the story (app/core/house.js) or the course
// (its units' outcomes, a lesson's screens and glossary); nothing is made up.
import { html, Md, useEffect, useRef } from '../../lib.js';
import { go } from '../../learner.js';
import { numberWord, cap } from '../../core/house.js';
import { pyLines } from '../../core/codehtml.js';
import { deskLayout } from '../../core/desk-layout.js';
import { lastRun } from '../../views/pages/ran.js';
import { Lines, Printed } from './made.js';
import { useCourseStory } from '../data.js';

const two = (n) => String(n).padStart(2, '0');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const stateOf = (u, here) => (u.id === here ? 'here' : u.done ? 'done' : u.lit || u.half ? 'begun' : 'todo');
const hereOf = (story) => story.stands?.unit || story.here?.id;
const into = (courseId, u) => (e) => { e.preventDefault(); go(courseId, `#/c/${courseId}/u/${u.id}`); };

// One unit as a line of the program: its number, a dot on the rail, its title, and how far he is in it.
function UnitLine({ view, u, here, hrefOf }) {
  const is = stateOf(u, here);
  return html`<li class="cd-line" data-is=${is} key=${u.id}>
    <a href=${hrefOf ? hrefOf(u) : `#/c/${view.courseId}/u/${u.id}`} onClick=${hrefOf ? undefined : into(view.courseId, u)} aria-current=${is === 'here' ? 'step' : undefined}>
      <span class="cd-ln">${two(u.n)}</span><i class="cd-dot" aria-hidden="true"></i>
      <span class="cd-title">${u.title}</span>
      ${u.done ? html`<span class="cd-state" data-is="done"><i class="cd-tick" aria-hidden="true"></i>done</span>`
        : u.lit || u.half || is === 'here' ? html`<span class="cd-state" data-is="begun"><span class="cd-beads" aria-hidden="true">${u.lessons.map((l) => html`<i key=${l.id} data-is=${l.lamp === 1 ? 'done' : l.lamp === 0.5 ? 'half' : 'todo'}></i>`)}</span>${u.lit} of ${u.total}</span>`
        : html`<span class="cd-state">${plural(u.total, 'lesson')}</span>`}
    </a></li>`;
}

// The course as a program: each stage a block with its comment and its exam, each unit a numbered line. only: the units
// to show (a window round one unit); the rest is said in one line.
function Program({ view, only, hrefOf }) {
  const { story } = view;
  const here = hereOf(story);
  const N = story.stages.length;
  return html`<div class="cd-prog">${story.stages.map((s) => {
    const units = only ? s.units.filter((u) => only.includes(u)) : s.units;
    if (!units.length) return null;
    const is = s.passed ? 'done' : s.units.some((u) => u.id === here) ? 'here' : s.units.some((u) => u.lit || u.half) ? 'begun' : 'todo';
    return html`<section class="cd-stage" data-is=${is} key=${s.id} aria-label=${`Stage ${s.n} of ${N}${s.title ? `: ${s.title}` : ''}`}>
      <p class="cd-stage-head"><span class="cd-sn">${s.n}</span><span><span class="cd-com"># stage ${s.n} of ${N} · ${numberWord(s.units.length)} ${s.units.length === 1 ? 'unit' : 'units'}</span>${s.title && html`<b>${s.title}</b>`}</span></p>
      <ol>${units.map((u) => html`<${UnitLine} key=${u.id} view=${view} u=${u} here=${here} hrefOf=${hrefOf} />`)}</ol>
      ${(!only || units.at(-1) === s.units.at(-1)) && html`<p class="cd-exam" data-is=${s.passed ? 'done' : 'todo'}><i class="cd-flag" aria-hidden="true"></i>Stage ${s.n} exam${s.passed ? html`<span class="cd-state" data-is="done"><i class="cd-tick" aria-hidden="true"></i>passed</span>` : ''}</p>`}
    </section>`;
  })}</div>`;
}

// Home: the whole course, "the way through".
// hrefOf: where a unit leads while the course is not his yet (its first lesson as a sample; nowhere when none is written).
function HomeWorld({ view, hrefOf }) {
  const { story } = view;
  const here = story.byId[hereOf(story)];
  const where = story.finished ? 'Every unit ran to the end.' : story.started && here ? `You are in unit ${here.n}.` : 'You start at the first line.';
  return html`<section class="cd-way" aria-label="The way through">
    <header><h2>The way through</h2><p>${plural(story.units.length, 'unit')} in ${plural(story.stages.length, 'stage')}, each ending with an exam. ${where}</p></header>
    <${Program} view=${view} hrefOf=${hrefOf} />
  </section>`;
}

// His report.py, as it stands now, line by line; the lessons of the unit still to come are dim lines under it.
function Grows({ unit, file }) {
  const lines = file.replace(/\n$/, '').split('\n');
  const ahead = unit.lessons.filter((l) => l.lamp < 1).length;
  return html`<section class="cd-panel cd-grows" aria-label="Your report.py">
    <header><h2>Your report.py grows</h2><p>The file as it stands now, ${plural(lines.length, 'line')}. ${ahead ? `The ${numberWord(ahead)} ${ahead === 1 ? 'lesson' : 'lessons'} still to come in this unit may add to it.` : 'Every lesson of this unit has run.'}</p></header>
    <ol class="cd-code">${pyLines(lines.join('\n')).map((l, k) => html`<li key=${k}><code class="cm-s-read" dangerouslySetInnerHTML=${{ __html: l || ' ' }}></code></li>`)}
      ${Array.from({ length: Math.min(ahead, 6) }, (_, k) => html`<li key=${`a${k}`} class="cd-ahead" data-extra aria-hidden="true"><i style=${`width:${[62, 40, 74, 52, 66, 46][k]}%`}></i></li>`)}</ol>
    <footer><i class="cd-file" aria-hidden="true"></i>reports/report.py<span>yours</span></footer>
  </section>`;
}

// A unit: what the unit is for, his file, and where the unit stands in the program.
function UnitWorld({ view, unit, file }) {
  const { story } = view;
  const i = story.units.indexOf(unit);
  const near = story.units.slice(Math.max(0, i - 2), i + 3);
  return html`<div class="cd-aside">
    ${file != null && html`<${Grows} unit=${unit} file=${file} />`}
    <section class="cd-panel cd-near" aria-label="Where this unit stands in the course">
      <header><h2>In the program</h2></header>
      <${Program} view=${view} only=${near} />
    </section>
  </div>`;
}

// A finished lesson: its screens as a listing that ran to the end, what he made, and the names he now knows.
function FinishedWorld({ view, unit, topicId, topic, say, file }) {
  const screens = (topic ? deskLayout(topic)?.steps || [] : []).map((s) => s.title).filter(Boolean);
  const names = (topic?.glossary || []).filter((g) => g.term && g.md);
  const which = say.extra ? 'the extra lesson' : `lesson ${say.i + 1}`;
  const ran = file != null ? lastRun('report.py', file) : null; // what it printed, when the file is as it ran
  const upTo = say.lit ? screens.length : 0;
  return html`
    <section class="cd-ran" aria-label=${`The screens of ${which}`} data-is=${say.lit ? 'done' : say.half ? 'half' : 'todo'}>
      ${screens.length > 0 && html`<ol>${screens.map((t, k) => html`<li key=${k} data-is=${k < upTo ? 'done' : 'todo'}><span class="cd-ln">${k + 1}</span><span class="cd-title">${t}</span>${k < upTo && html`<i class="cd-tick" aria-hidden="true"></i>`}</li>`)}
        <li class="cd-end" data-is=${say.lit ? 'done' : 'todo'}><span class="cd-ln"></span><span>${say.lit ? `end of ${which}` : `${which} has not reached its end`}</span></li></ol>`}
    </section>
    <div class="cd-right">
    ${file != null && html`<section class="cd-panel cd-made" aria-label="What you made">
      <header><h2><i class="cd-file" aria-hidden="true"></i>What you made</h2><span>report.py · yours</span></header>
      <${Lines} text=${file} />
      ${ran && html`<${Printed} ran=${ran} />`}
    </section>`}
    ${names.length > 0 && html`<section class="cd-panel cd-names" aria-label="Names you now know">
      <header><h2>Names you now know</h2></header>
      <dl>${names.map((g) => html`<div key=${g.term}><dt><code>${g.term}</code></dt><dd><${Md} src=${g.md} inline /></dd></div>`)}</dl>
    </section>`}
    </div>`;
}

// The street has no sky: the courses stand on the plain ground of the page.
const StreetWorld = () => null;

// A course on the street: the opening lines of its program, and how many more.
function CourseWorld({ id, story }) {
  const shown = story.units.slice(0, 5);
  const here = hereOf(story);
  return html`<div class="cd-course" aria-hidden="true">
    <p class="cd-com"># ${story.title}</p>
    <ol>${shown.map((u) => html`<li key=${u.id} data-is=${story.started ? stateOf(u, here) : 'todo'}><span class="cd-ln">${two(u.n)}</span><i class="cd-dot"></i><span class="cd-title">${u.title}</span></li>`)}</ol>
    ${story.units.length > shown.length && html`<p class="cd-com">… ${story.units.length - shown.length} more units</p>`}
  </div>`;
}

// The outline of the program: its stages, and a line for each unit; the one under his eyes is marked.
function PlanWorld({ view, seen, onUnit }) {
  const { story } = view, here = hereOf(story), list = useRef();
  useEffect(() => { const box = list.current, el = box?.querySelector('[data-seen]'); if (el) box.scrollTop = el.offsetTop - box.clientHeight / 2; }, [seen]);
  return html`<nav class="cd-outline" aria-label="The units of the course" ref=${list}>${story.stages.map((s) => html`<section key=${s.id}><p class="cd-com"># ${s.title || `stage ${s.n}`}</p>
    ${s.units.map((u) => html`<button type="button" key=${u.id} data-content data-unit=${u.id} data-is=${stateOf(u, here)} data-seen=${seen === u.id ? '' : undefined} onClick=${() => onUnit(u)}><span class="cd-ln">${two(u.n)}</span><i class="cd-dot" aria-hidden="true"></i><span class="cd-title">${u.title}</span></button>`)}</section>`)}</nav>`;
}

// What a unit is for, as the note under a definition says it.
const Q = '"'.repeat(3);
function DocWorld({ view, unit }) {
  const about = view.course?.units?.[unit.id]?.outcome;
  return about ? html`<span class="cd-doc"><i>${Q}</i>By its end you can <${Md} src=${about[0].toLowerCase() + about.slice(1)} inline /><i>${Q}</i></span>` : null;
}

// Where a step stands in the program, over the panel that tells about it.
const SignWorld = ({ unit }) => html`<p class="cd-com cd-sign"># unit ${two(unit.n)} · ${unit.title}</p>`;

// The sign on each tab of "You", as an editor gives one to each kind of file.
const TAB = { courses: '{ }', progress: 'fx', notes: '#', problems: '[ ]', settings: '=' };
const CornerWorld = ({ which }) => html`<span class="cd-tabsign" aria-hidden="true">${TAB[which]}</span>`;

// A course as the head of its program: what is known of it, one name after another, each with its value.
const HEAD = { open: 'on this computer', here: 'on this computer, not begun', away: 'not on this computer yet', making: 'being written now' };
function PlotWorld({ title, kind, lessons, hours, size, story }) {
  const at = story?.started && story.byId[hereOf(story)];
  const lines = [['course', title, 'string'], ['lessons', lessons, 'number'], ['hours', hours, 'number'], ['size', size, 'string'],
    kind === 'open' ? ['done', story?.lit ?? 0, 'number'] : null, at ? ['unit', at.title, 'string'] : story ? ['begins', story.units[0]?.title, 'string'] : null].filter((l) => l && l[1] != null);
  return html`<div class="cd-plot"><p class="cd-com"># ${HEAD[kind]}</p>
    <ol>${lines.map(([k, v, t], i) => html`<li key=${k} data-content><span class="cd-ln">${i + 1}</span><span class="cd-assign"><span class="cd-vn">${k}</span><i> = </i><span data-is=${t}>${t === 'string' ? `"${v}"` : v}</span></span></li>`)}
      ${kind === 'making' && [58, 74, 40].map((w, i) => html`<li key=${w} class="cd-ahead" aria-hidden="true"><span class="cd-ln">${lines.length + i + 1}</span><i style=${`width:${w}%`}></i></li>`)}</ol></div>`;
}

// The name of a course at the head of its row, as a list of installed packages writes it.
const SpineWorld = ({ id, version }) => html`<span class="cd-spine" aria-hidden="true"><i>${id}</i>==${version}</span>`;

export const worlds = { home: HomeWorld, unit: UnitWorld, finished: FinishedWorld, street: StreetWorld, course: CourseWorld, ground: StreetWorld, plan: PlanWorld, room: DocWorld, sign: SignWorld, corner: CornerWorld, plot: PlotWorld, spine: SpineWorld };
export const Guide = null;

// The sign of the app: a listing whose first line runs.
export const Mark = () => html`<svg class="brand-mark" viewBox="0 0 26 26" fill="none" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle class="bm-dot" cx="7.200" cy="8.200" r="2.300" /><path class="bm-now" d="M12.500 8.200h7" /><path class="bm-line" d="M6.600 13.200h9.500M6.600 18.200h7" /></svg>`;

// The unit's line in the program, between the one before and the one after: it has run.
export function Passed({ courseId, unitId }) {
  const { story } = useCourseStory(courseId);
  const i = story.units.findIndex((u) => u.id === unitId);
  return html`<div class="cd-course"><ol>${story.units.slice(Math.max(0, i - 1), i + 2).map((u) => html`<li key=${u.id} data-is=${u.id === unitId ? 'here' : u.done ? 'done' : 'todo'}><span class="cd-ln">${two(u.n)}</span><i class="cd-dot"></i><span class="cd-title">${u.title}</span></li>`)}</ol></div>`;
}

const KICKER = { resume: 'Pick up where you stopped', next: 'Next', start: 'Start here', where: 'Where you are', done: 'The whole program ran' };

export const voice = {
  lead: (story) => {
    const u = story.byId[hereOf(story)];
    if (story.finished) return `${story.title} · all ${story.units.length} units ran to the end`;
    if (!story.started) return `${story.title} · ${story.units.length} units, and nothing has run yet`;
    return `${story.title} · unit ${u ? u.n : 1} of ${story.units.length}`;
  },
  kicker: (kind) => KICKER[kind],
  intoUnit: (unit) => `Open unit ${unit.n}`,
  files: 'Your programs',
  wholeCourse: 'The whole listing',
  you: {
    courses: 'Your programs, and the line each one stopped at.',
    progress: 'The days you ran something, and what still holds.',
    notes: 'Your comments, and the questions you asked.',
    problems: 'Coding problems: name the pattern, solve it, run it again later.',
    settings: 'How the app runs for you.',
  },
  fileSays: (name, lines) => (lines ? `yours · ${plural(lines, 'line')}` : 'yours · empty'),
  home: (view) => view.story.title,
  short: () => false,
  unitLead: (unit) => {
    const p = unit.project ? (unit.project.state === 'done' ? ' The project is done.' : ' The project waits for you.') : '';
    if (unit.done) return `All ${unit.total} lessons ran.${p}`;
    if (unit.lit || unit.half) return `${unit.lit} of ${plural(unit.total, 'lesson')} done${unit.half ? `, ${numberWord(unit.half)} half way` : ''}.${p}`;
    return `${cap(numberWord(unit.total))} ${unit.total === 1 ? 'lesson' : 'lessons'}, then practice${unit.project ? (unit.test === 'none' ? ' and a project' : ', a project') : ''}${unit.test === 'none' ? '' : ' and a test'}. Nothing here has run yet.`;
  },
  away: (here) => `You are reading ahead. You stand in unit ${here.n}, ${here.title}.`,
  awayKey: 'Back to where you are',
  testNote: 'Questions on all the lessons. Take it when you feel ready; you can take it again.',
  finished: (say, unit) => {
    if (say.extra) return { which: `Extra lesson in unit ${unit.n}`, title: [say.lit ? 'An extra lesson ran to the end.' : 'An extra lesson, not run yet.'], after: say.after };
    const n = say.i + 1;
    const last = unit.lit === unit.total;
    return {
      which: `Lesson ${n} of ${unit.total} in unit ${unit.n}`,
      title: [say.lit ? `Lesson ${n} ran to the end.` : say.half ? `Lesson ${n} ran half way.` : `Lesson ${n} has not run yet.`],
      after: say.lit ? `. ${last ? `That was the last lesson of unit ${unit.n}.` : `${unit.lit} of the ${unit.total} lessons in unit ${unit.n} are done.`}${say.points.length ? ' What you can do now:' : ''}` : say.half ? '. Its practice finishes it.' : '. Read the lesson to run it.',
    };
  },
  goIn: 'Open',
  explore: 'Every course is a program, a line for each unit. Get one, and it is ready to start on this computer.',
  library: 'The courses on this computer, and which of them has a newer version.',
  back: 'Home',
  planName: 'The outline of the program',
  courseLead: (story, left) => (!story.started ? `${plural(story.units.length, 'unit')}, ${plural(story.total, 'lesson')}. Nothing has run yet.` : story.finished ? `All ${story.total} lessons ran.` : `${story.lit} of ${plural(story.total, 'lesson')} done.${left ? ` The rest takes about ${left}.` : ''}`),
};
