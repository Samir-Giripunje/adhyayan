// The parts the pages share, in every look: the one next thing, what else he may do today, his files, the list of all
// units. Each part says what it means (pg-…) and carries its facts as attributes; how it looks is in each look's sheet
// (app/looks/<look>/pages.css), and the words that belong to a look's world come from its voice.
import { html, useState, useEffect, useRef, cx } from '../../lib.js';
import { go } from '../../learner.js';
import { useStore } from '../../store.js';
import { whereLine } from '../../core/house.js';
import { OWN_FILES, fileHref, lessonPlace, peekOf } from '../../looks/data.js';
import { Beads } from '../../looks/rows.js';
import { pyLines } from '../../core/codehtml.js';
import { lastRun, lastLines } from './ran.js';
import { nextLine, nextButton } from '../home.js';
import { useLessons, stateOf } from '../generate.js';
import { useChange, BuildingLine } from '../change.js';
import { ownFile } from '../../files.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';

export const opener = (courseId) => (h) => (e) => { e.preventDefault(); go(courseId, h); };

// The lessons of the unit he is in, one mark each: done, here, or still to come.
export function Steps({ unit, at }) {
  if (!unit?.lessons.length) return null;
  return html`<div class="lk-wicks pg-steps" aria-hidden="true">${unit.lessons.map((l, i) => html`<i key=${l.id} class=${cx(l.id === at ? 'here' : l.lamp === 1 && 'on')} data-is=${l.id === at ? 'here' : l.lamp === 1 ? 'done' : l.lamp === 0.5 ? 'half' : 'todo'}><span class="pg-step" data-extra data-n=${i + 1}>${l.title}</span></i>`)}</div>`;
}

// What is next, with one lit key: the only one on the page. kind: start · next · resume · where · done
export function NextCard({ view, voice, files = [], runs }) {
  const { story, n, courseId } = view;
  const { content } = useStore();
  const topics = content.courses.atlas.topics;
  const lessons = useLessons(n.unwritten ? courseId : null);
  const change = useChange(courseId);
  const state = stateOf(lessons, n.upcoming);
  const unit = story.byId[story.current?.unit] || story.here;
  const href = n.unwritten && !n.practice ? `#/next/${courseId}` : n.href;
  const open = opener(courseId);
  const normal = n.item && !n.unwritten && !(n.finished && !['activity', 'project'].includes(n.item.kind));
  const lessonAt = story.current?.spot === 'lesson' ? unit?.lessons.find((l) => l.id === story.current.id) : null;
  const kind = !normal ? (story.finished ? 'done' : 'where') : n.copy.resume || lessonAt?.lamp === 0.5 ? 'resume' : story.started ? 'next' : 'start';
  const where = [n.finished ? '' : whereLine(story, story.current), n.finished ? 'All topics done' : `Topic ${n.path.position} of ${n.path.total}`].filter(Boolean).join(' · ');
  const done = unit ? unit.lessons.filter((l) => l.lamp === 1).length : 0;
  // "Next: " is read aloud and found by the tests, but not shown: the kicker above already says it, in the look's words.
  return html`<${Panel} as="article" class="pg-next continue-card" data-testid="continue-card" data-course=${courseId} data-is=${kind} data-vt-scope>
    <small class="pg-kicker">${voice.kicker(kind)}</small>
    <h2 data-testid="next-line">${normal ? html`<span class="pg-unseen">Next: </span>${n.copy.title}${n.copy.min ? html`<span class="pg-min"> · ${n.copy.min} min</span>` : ''}` : nextLine(n, state)}</h2>
    <p class="pg-where">${where}</p>
    <${Ahead} view=${view} topics=${topics} />
    <${BuildingLine} change=${change} />
    ${unit?.lessons.length > 0 && html`<div class="pg-progress"><${Steps} unit=${unit} at=${lessonAt?.id} /><small class="pg-of" data-extra>${done} of ${unit.lessons.length}</small></div>`}
    <div class="pg-go">
      <a class="lk-key lit" data-testid="continue" href=${href} onClick=${open(href)}>${nextButton(n)} <${Ic} n="right" /></a>
      <i class="lk-perch" data-perch></i>
      <${LessonOf} view=${view} topics=${topics} />
      ${unit && html`<a class="lk-word pg-into" href=${`#/c/${courseId}/u/${unit.id}`} onClick=${open(`#/c/${courseId}/u/${unit.id}`)}>${voice.intoUnit(unit)}</a>`}
    </div>
    ${n.copy?.note && html`<p class="pg-note" data-testid="next-why">${n.copy.note}</p>`}
    <${Peek} view=${view} files=${files} topics=${topics} runs=${runs} />
  </${Panel}>`;
}

// The lesson that is next, when it is one: its topic and where he stands in it ({ at, n }: screen at of n).
function nextLesson(view, topics) {
  const t = view.n.item?.kind === 'learn' && !view.n.unwritten ? topics[view.n.item.topic] : null;
  const n = t?.screens?.length || 0;
  if (!n) return null;
  const place = lessonPlace(view.courseId, t);
  return { topic: t, n, at: Math.min(place?.at || 1, n) };
}

// The next two or three screens of that lesson, the one he opens first marked "next".
function Ahead({ view, topics }) {
  const l = nextLesson(view, topics);
  if (!l) return null;
  const shown = l.topic.screens.slice(l.at - 1, l.at + 2);
  return html`<ol class="pg-screens" data-extra aria-label="The next screens of this lesson">${shown.map((sc, k) => html`<li key=${k} data-is=${k === 0 ? 'next' : 'todo'}>
    <span class="pg-sn">${l.at + k}</span><span class="pg-st">${sc.title || `Screen ${l.at + k}`}</span>${k === 0 && html`<small>next</small>`}</li>`)}</ol>`;
}

// How far he is in that lesson, beside the key: a bead a screen, "7 of 15".
function LessonOf({ view, topics }) {
  const l = nextLesson(view, topics);
  if (!l || l.at < 2) return null;
  return html`<span class="pg-lesson-of" data-extra><${Beads} at=${l.at} n=${l.n} /><span>${l.at} of ${l.n}</span></span>`;
}

// The dark side of the card: the file the next thing works on, its last whole lines in colour, and, when he has run it as
// it stands, the names it left with their values. Only what is real: no run, no names. (data.js peekOf says which file.)
const PEEK_LINES = 6;
function Peek({ view, files, topics, runs }) {
  const p = peekOf(view, files, topics);
  if (!p) return null;
  const lines = lastLines(p.text, PEEK_LINES);
  const total = lines.at(-1)?.n || 0;
  const lit = pyLines(p.text.replace(/\s+$/, ''));
  const ran = p.from !== 'start' && (runs?.runs[p.name]?.run?.code === p.text ? runs.runs[p.name].run : lastRun(p.name, p.text));
  const names = ran?.how === 'done' ? ran.names.filter((x) => x.repr.length <= 24).slice(0, 4) : [];
  const about = p.from === 'start' ? 'as this lesson starts it' : p.from === 'so-far' ? 'your program so far' : 'the file of this lesson';
  return html`<figure class="pg-peek" data-extra data-from=${p.from} aria-label=${`${p.name}, ${about}`}>
    <figcaption><b>${p.name}</b><span>${about}${total > lines.length ? ` · last ${lines.length} of ${total} lines` : ''}</span></figcaption>
    <ol class="pg-peek-code" start=${lines[0]?.n || 1}>${lines.map((l) => html`<li key=${l.n} value=${l.n}><code class="cm-s-read" dangerouslySetInnerHTML=${{ __html: lit[l.n - 1] || ' ' }}></code></li>`)}</ol>
    ${names.length > 0 ? html`<dl class="pg-names" aria-label=${`The names it left when you ran it ${when(ran.at)}`}>${names.map((x) => html`<div key=${x.name}><dt>${x.name}</dt><dd data-type=${x.type}>${x.repr}</dd></div>`)}</dl>
      <small class="pg-peek-note">Its names after your run ${when(ran.at)}</small>`
      : p.from !== 'start' && html`<small class="pg-peek-note">${ran ? 'It did not run to its end, so there are no names to show.' : 'Run it to see its names and their values here.'}</small>`}
  </figure>`;
}

// When a run was: "just now", "today at 14:05", "yesterday", "on Thursday", "on 3 March".
export function when(at) {
  const d = new Date(at), now = new Date();
  const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  if (now - d < 120e3) return 'just now';
  if (days === 0) return `today at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'yesterday';
  if (days < 7) return `on ${d.toLocaleDateString('en-GB', { weekday: 'long' })}`;
  return `on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

// His own files, each leading to the place where it is written and run. The first lines are a look's to show or not.
export function useOwnFiles(courseId) {
  const [files, setFiles] = useState([]);
  useEffect(() => { let live = true; Promise.all(OWN_FILES.map(async (name) => ({ name, text: await ownFile(name) }))).then((x) => live && setFiles(x.filter((f) => f.text != null))); return () => { live = false; }; }, [courseId]);
  return files;
}

const linesOf = (text) => text.replace(/\n$/, '').split('\n');

const FILE_LINES = 4;
// His files, each a small card: its name leads to where it is written and run; Run runs it here as the lesson page does,
// and the card shows what it printed last, or else its first whole lines in colour.
export function Files({ view, files, voice, runs }) {
  const open = opener(view.courseId);
  const { content } = useStore();
  const topics = content.courses.atlas.topics;
  if (!files.length) return null;
  return html`<section class="pg-files" data-testid="own-files" aria-label="Your files">
    <h2 class="pg-files-head">${voice.files}</h2>
    <ul>${files.map((f) => { const href = fileHref(view, f.name, topics), lines = linesOf(f.text).filter((l) => l.trim()).length; const r = runs?.runs[f.name]; return html`<li key=${f.name} class="pg-file" data-file=${f.name} data-lines=${lines}>
      <a class="lk-file" href=${href} onClick=${open(href)} aria-label=${`Open ${f.name}, where you write and run it`}><${Ic} n="file" /><b>${f.name}</b></a>
      <small class="pg-file-says" data-extra>${voice.fileSays(f.name, lines, view)}</small>
      ${lines > 0 && runs && html`<button type="button" class="lk-key pg-run" data-extra data-testid=${`run-${f.name}`} aria-label=${r?.running ? `Stop ${f.name}` : `Run ${f.name}`} onClick=${() => (r?.running ? runs.stop(f.name) : runs.run(f.name, f.text))}><${Ic} n=${r?.running ? 'close' : 'play'} />${r?.running ? 'Stop' : 'Run'}</button>`}
      ${lines > 0 && html`<${FileOut} file=${f} state=${r} />`}
    </li>`; })}</ul>
  </section>`;
}

// What a file card shows under its name: the run going on, what it printed last (while the file is as it ran), or else
// its first whole lines in colour.
function FileOut({ file, state }) {
  const ran = state?.run?.code === file.text ? state.run : lastRun(file.name, file.text);
  if (state?.running) return html`<div class="pg-file-out" data-extra data-is="running" aria-live="polite"><small>Running ${file.name}…</small></div>`;
  if (ran) {
    const rows = ran.rows.slice(-FILE_LINES);
    const said = ran.asked ? 'It waits for your typing; run it in its lesson to answer.'
      : ran.how === 'error' ? `It stopped with ${ran.error || 'an error'} when you ran it ${when(ran.at)}.`
        : ran.how !== 'done' ? `It was stopped when you ran it ${when(ran.at)}.`
          : ran.printed ? `It printed ${ran.printed === 1 ? 'one line' : `${ran.printed} lines`} when you ran it ${when(ran.at)}${ran.printed > rows.length ? `; the last ${rows.length}:` : ':'}` : `It ran ${when(ran.at)} and printed nothing.`;
    return html`<div class="pg-file-out" data-extra data-is="printed" aria-live="polite"><small>${said}</small>
      ${rows.length > 0 && html`<pre class="pg-file-printed">${rows.map((r, k) => html`<span key=${k} data-is=${r.err ? 'error' : 'out'}>${r.text || ' '}</span>`)}</pre>`}</div>`;
  }
  const lit = pyLines(file.text.replace(/\s+$/, ''));
  const first = lit.slice(0, FILE_LINES);
  return html`<div class="pg-file-out" data-extra data-is="lines"><small>${lit.length > first.length ? `Its first ${first.length} of ${lit.length} lines` : 'All of it'}${state === undefined ? '. Run it to see what it prints.' : ''}</small>
    <ol class="pg-file-code">${first.map((h, k) => html`<li key=${k}><code class="cm-s-read" dangerouslySetInnerHTML=${{ __html: h || ' ' }}></code></li>`)}</ol></div>`;
}

// What he may also do today, beside what is next: the recall that is due, a project left open, his files, the ways on.
export function Also({ view, voice, files, runs }) {
  const { story, n, courseId } = view;
  const review = n.item?.kind !== 'review' ? story.review : null;
  const waiting = story.units.filter((u) => u.done && u.project && u.project.state !== 'done' && !(n.item?.kind === 'project' && n.item.ref === u.id)).pop();
  const open = opener(courseId);
  return html`<div class="pg-also">
    ${review && html`<a class="lk-word pg-recall" data-testid="recall-due" href="#/review"><${Ic} n="star" />${review.count} recall question${review.count === 1 ? '' : 's'} due today</a>`}
    ${waiting && html`<p class="pg-waiting" data-testid="project-open">Not done yet: the project <a href=${`#/c/${courseId}/u/${waiting.id}/project`} onClick=${open(`#/c/${courseId}/u/${waiting.id}/project`)}>${waiting.project.title}</a>.</p>`}
    <${Files} view=${view} files=${files} voice=${voice} runs=${runs} />
    <p class="pg-ways"><a class="lk-word" href=${`#/c/${courseId}`} onClick=${open(`#/c/${courseId}`)}>View path</a><a class="lk-word" href="#/street">Your courses</a></p>
  </div>`;
}

// The list of all units, by stage, each with how far the learner is. Escape or a click beside it closes it.
export function AllUnits({ view, onClose }) {
  const { story, courseId } = view;
  const ref = useRef();
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    ref.current?.querySelector('button')?.focus();
    return () => window.removeEventListener('keydown', k);
  }, []);
  return html`<div class="pg-all" role="dialog" aria-modal="true" aria-label=${`All ${story.units.length} units`} data-testid="all-units-list" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="lk-panel"><div class="lk-face" ref=${ref}>
      <div class="lk-head"><b>All ${story.units.length} units</b><a class="lk-word" href=${`#/c/${courseId}`} onClick=${(e) => { e.preventDefault(); go(courseId, `#/c/${courseId}`); }}>The whole course, step by step</a><button type="button" class="lk-iconkey" aria-label="Close" onClick=${onClose}><${Ic} n="close" /></button></div>
      <div class="pg-cols lk-scroll">${story.stages.map((s) => html`<section key=${s.id}><h3>${s.title || `Part ${s.n}`}</h3><ul>${s.units.map((u) => html`<li key=${u.id} data-is=${u.done ? 'done' : u.lit || u.half ? 'begun' : 'todo'}><button type="button" data-unit=${u.id} onClick=${() => { onClose(); go(courseId, `#/c/${courseId}/u/${u.id}`); }}><span>${u.n}</span><span>${u.title}</span><span>${u.lit ? `${u.lit} of ${u.total}` : `${u.total} ${u.total === 1 ? 'lesson' : 'lessons'}`}</span></button></li>`)}</ul></section>`)}</div>
    </div></div>
  </div>`;
}
