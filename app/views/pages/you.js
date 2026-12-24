// "You": what is his, on one page with five parts: his courses, how far he is, his notes and doubts, his problem list, and
// the settings. The five doors stand at the top in every look (the House: five small rooms, the one he is in lit; Code:
// the open tabs of the editor); app/css/places.css lays the page out, app/looks/<look>/places.css draws it.
import { html, useRef, Md, relTime } from '../../lib.js';
import { useStore, emit, now, todayIndex } from '../../store.js';
import { levelFor } from '../../core/rules.js';
import { activeDays, dailyStreak, practiceWeeks } from '../../core/streak.js';
import { dateOf, shortDate } from '../../core/cal.js';
import { evidenceState } from '../../core/evidence.js';
import { startedCourses, nextFor } from '../../learner.js';
import { usePages, World, Guide } from '../../looks/pages.js';
import { storyFor } from '../../looks/data.js';
import { useLight } from '../../looks/theme.js';
import { Panel } from '../../looks/kit.js';
import { Ic } from '../../looks/icons.js';
import { nextLine } from './next-words.js';
import { opener } from './parts.js';
import { Settings } from '../settings.js';
import { SheetsPage } from '../sheets.js';
import { EmptyState } from '../kit.js';

const RECEIPT = { review: 'Remembered', quiz: 'Quick check', redeem: 'Solved it alone', practiced: 'Topic practised', proof: 'Passed a lesson in a test', retained: 'Still remembered a week later', project: 'Project finished' };
export const plainReceipt = (r) => RECEIPT[r.kind] || 'Practice';
const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

const DOORS = [['courses', 'My courses'], ['progress', 'Progress'], ['notes', 'Notes and doubts'], ['problems', 'Problem list'], ['settings', 'Settings']];

export function YouPage({ tab, sub }) {
  const { voice } = usePages();
  const th = useLight();
  const root = useRef();
  const at = DOORS.some(([id]) => id === tab) ? tab : 'courses';
  return html`<div class="pg-page pg-you" data-long data-testid="you" ref=${root}>
    <${World} of="ground" th=${th} />
    <header class="pg-top"><h1>You</h1><p class="pg-lead">${voice.you[at]}</p></header>
    <nav class="pg-doors" aria-label="You">${DOORS.map(([id, label]) => html`<a class="pg-door" key=${id} href=${`#/you/${id}`} data-is=${id === at ? 'here' : 'todo'} aria-current=${id === at ? 'page' : undefined} data-door=${id}>
      <${World} of="corner" which=${id} lit=${id === at} th=${th} /><span class="pg-doorname">${label}</span></a>`)}</nav>
    <section class="pg-tab" data-tab=${at} data-testid=${`you-${at}`} aria-label=${DOORS.find(([id]) => id === at)[1]}>
      ${at === 'courses' && html`<${MyCourses} th=${th} voice=${voice} />`}
      ${at === 'progress' && html`<${Progress} />`}
      ${at === 'notes' && html`<${NotesAndDoubts} />`}
      ${at === 'problems' && html`<${SheetsPage} tab=${sub || 'problems'} base="#/you/problems" />`}
      ${at === 'settings' && html`<${Settings} />`}
    </section>
    <${Guide} root=${root} deps=${[at, th]} />
  </div>`;
}

// How far, as a line that fills. n of total.
const Line = ({ n, total }) => html`<i class="pg-line" aria-hidden="true" style=${`--far:${total ? n / total : 0}`}></i>`;

// ── his courses: each with its own drawing, and what is next in it ──
function MyCourses({ th, voice }) {
  const { content, derived } = useStore();
  const ids = startedCourses();
  if (!ids.length) return html`<${Panel} class="pg-empty"><${EmptyState} title="No courses yet" action=${html`<a class="lk-key lit" href="#/">Find a course <${Ic} n="right" /></a>`}>Pick one on Home, or describe what you want to learn.</${EmptyState}></${Panel}>`;
  return html`<ul class="pg-mine">${ids.map((id, i) => {
    const { story, n } = storyFor(content, derived, id), open = opener(id);
    return html`<li key=${id}><${Panel} as="article" class="pg-owned" data-course=${id} data-testid="my-course">
      <div class="pg-owned-front"><${World} of="course" id=${id} story=${story} th=${th} /></div>
      <div class="pg-owned-say">
        <h2 data-content>${story.title}</h2>
        <p class="pg-owned-far">${story.lit} of ${plural(story.total, 'lesson')} done</p>
        <${Line} n=${story.lit} total=${story.total} />
        <p class="pg-owned-next" data-content>${nextLine(n)}</p>
        <div class="pg-go"><a class=${`lk-key ${i === 0 ? 'lit' : ''}`} data-testid="go-on" href=${n.href} onClick=${open(n.href)}>Continue <${Ic} n="right" /></a>${i === 0 && html`<i class="lk-perch" data-perch></i>`}
          <a class="lk-word" href=${`#/c/${id}`} onClick=${open(`#/c/${id}`)}>${voice.wholeCourse}</a></div>
      </div></${Panel}></li>`;
  })}</ul>
  <p class="pg-ways"><a class="lk-word" data-testid="learn-new" href="#/explore"><${Ic} n="find" />Learn something new</a></p>`;
}

// ── how far he is ──
function topicTitle(derived, id) {
  for (const m of Object.values(derived.models)) if (m.info[id]) return m.info[id].title;
  return null;
}

function kcStatement(derived, kc) {
  for (const m of Object.values(derived.models)) for (const info of Object.values(m.info)) { const i = info.kcs.indexOf(kc); if (i >= 0) return info.kcStatements[i]; }
  return null;
}

function missed(events) {
  const by = {};
  for (const e of events) {
    if (!['graded', 'answer'].includes(e.type) || e.correct == null || !(e.kcs || []).length) continue;
    if (!e.correct) { const m = (by[e.kcs[0]] ||= { kc: e.kcs[0], topic: e.topic, count: 0 }); m.count++; m.last = e.ts ?? e.t; m.clean = 0; }
    else for (const k of e.kcs) if (by[k]) by[k].clean++;
  }
  return Object.values(by).filter((m) => m.clean < 2).sort((a, b) => b.last - a.last);
}

// What he can show for his work: lessons studied, tests passed, recall due, lessons still remembered.
export function learningTotals(derived, ids, dueOf = () => 0) {
  let studied = 0, passed = 0, remembered = 0, due = 0;
  for (const id of ids) {
    const m = derived.models[id];
    for (const t of Object.keys(m.info)) {
      const st = evidenceState(derived.E, t, m.info[t]);
      if (st !== 'new') studied++;
      if (['proven', 'partial', 'retained'].includes(st)) passed++;
      if (st === 'retained') remembered++;
    }
    due += dueOf(id);
  }
  return { studied, passed, remembered, due };
}

const Figure = ({ n, name, says, is = 'todo', href, testid }) => html`<${href ? 'a' : 'div'} class="pg-figure" data-is=${is} href=${href || undefined} data-testid=${testid}><b class="pg-figure-n">${n.toLocaleString()}</b><span class="pg-figure-name">${name}</span><small>${says}</small></${href ? 'a' : 'div'}>`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKS = 26;
// The days he practised, half a year of them: a window lit in the House, a filled square in Code.
function Days({ events, today, streak, plain }) {
  const { columns, months, practised } = practiceWeeks(events, today, WEEKS);
  const shown = months.map((m, i) => ({ ...m, wide: (months[i + 1]?.at ?? WEEKS) - m.at })).filter((m) => m.wide >= 2);
  return html`<${Panel} class="pg-days-panel" data-testid="practice-days">
    <h2>Days you practised</h2>
    <p class="pg-days-says">${practised ? `${plural(practised, 'day')} in the last half year` : 'The first day you answer a question or run a task is marked here'}${!plain && streak.days > 0 ? html` · <b>${plural(streak.days, 'day')} in a row</b>` : ''}.${plain ? '' : ' One missed day a week does not break the row.'}</p>
    <div class="pg-days" role="img" aria-label=${`A calendar of the last ${WEEKS} weeks: you practised on ${plural(practised, 'day')}.`} style=${`--weeks:${WEEKS}`}>
      ${shown.map((m) => html`<small class="pg-month" key=${m.month} style=${`grid-column:${m.at + 1} / span ${m.wide}`}>${MONTHS[+m.month.slice(5) - 1]}</small>`)}
      ${columns.flatMap((c, w) => c.map((d, k) => html`<i class="pg-day" key=${d.day} data-is=${d.is} data-today=${d.today ? '' : undefined} data-date=${dateOf(d.day)} title=${d.is === 'ahead' ? undefined : `${shortDate(d.day)}: ${d.n ? plural(d.n, 'answer') : 'nothing'}`} style=${`grid-area:${k + 2}/${w + 1}`}></i>`))}
    </div>
  </${Panel}>`;
}

const LEARNED = ['learning', 'practiced', 'partial', 'proven', 'retained', 'kept', 'claimed'];
const RUNGS = [['Learned', LEARNED], ['Practised', ['practiced', 'partial', 'proven', 'retained']], ['Passed in a test', ['proven', 'partial', 'retained']], ['Kept a week later', ['retained']]];

const dayLabel = (t, today) => { const d = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }); };


function Progress() {
  const { derived, state, content } = useStore();
  const plain = !!state.settings.plain;
  const lv = levelFor(derived.xp);
  const today = todayIndex();
  const streak = dailyStreak(activeDays(state.events), today);
  const ids = startedCourses();
  const nexts = Object.fromEntries(ids.map((id) => [id, nextFor(id)]));
  const tot = learningTotals(derived, ids, (id) => nexts[id].plan.items.find((x) => x.kind === 'review')?.kcs.length || 0);
  const ledger = [...derived.ledger].reverse().slice(0, 30);
  const days = [];
  for (const r of ledger) { const d = dayLabel(r.t, now()); if (!days.length || days[days.length - 1].d !== d) days.push({ d, rows: [] }); days[days.length - 1].rows.push(r); }
  const mistakes = missed(state.events).slice(0, 12);
  const label = (m) => kcStatement(derived, m.kc) || content.kc?.[m.kc]?.statement || topicTitle(derived, m.topic) || 'a recent question';
  return html`<div class="pg-progress-page">
    <${Days} events=${state.events} today=${today} streak=${streak} plain=${plain} />
    <div class="pg-figures" data-testid="you-hero">
      <${Figure} testid="stat-studied" n=${tot.studied} name="Studied" says="lessons you have started" />
      <${Figure} testid="stat-passed" n=${tot.passed} name="Tests passed" says="lessons proven in a test" is=${tot.passed ? 'done' : 'todo'} />
      <${Figure} testid="stat-due" n=${tot.due} name="Recall due" says=${tot.due ? 'quick questions today' : 'nothing due today'} is=${tot.due ? 'due' : 'todo'} href=${tot.due ? '#/review' : null} />
      <${Figure} testid="stat-remembered" n=${tot.remembered} name="Remembered" says="lessons still there a week later" is=${tot.remembered ? 'done' : 'todo'} />
    </div>
    ${ids.map((id) => {
      const m = derived.models[id];
      const st = Object.keys(m.info).map((t) => evidenceState(derived.E, t, m.info[t]));
      const total = nexts[id].path.total;
      return html`<${Panel} key=${id} class="pg-how-far" data-course=${id}>
        <h2 data-content>${m.title}</h2>
        <ul class="pg-rungs">${RUNGS.map(([name, xs]) => { const c = st.filter((x) => xs.includes(x)).length; return html`<li key=${name}><span>${name}</span><${Line} n=${c} total=${total} /><b>${c}</b></li>`; })}</ul>
        <a class="lk-word" href=${`#/c/${id}`} onClick=${opener(id)(`#/c/${id}`)}>All ${total} lessons</a></${Panel}>`;
    })}
    <${Panel} class="pg-again"><h2>Mistakes to revisit</h2>${mistakes.length
      ? html`<ul class="pg-missed">${mistakes.map((m) => html`<li key=${m.kc}><span data-content><${Md} src=${label(m)} inline /></span><small>${m.count > 1 ? `${m.count} times · ` : ''}${relTime(m.last, now())}</small></li>`)}</ul>`
      : html`<p class="pg-quiet">Nothing here. A question you miss stands here until you get it right twice.</p>`}</${Panel}>
    ${!plain && html`<${Panel} class="pg-xp" data-testid="xp-section"><h2>Level ${lv.level}</h2>
      <p class="pg-days-says"><b>${derived.xp.toLocaleString()} XP</b>, ${(lv.span - lv.into).toLocaleString()} to the next level. Only checked work earns it: answers, tests, recall.</p>
      <${Line} n=${lv.into} total=${lv.span} />
      ${days.length > 0 && html`<div class="pg-receipts">${days.map((g) => html`<h3 key=${g.d}>${g.d}</h3><ul>${g.rows.map((r, i) => html`<li key=${i}><b>+${r.xp}</b><span>${plainReceipt(r)}${r.topic && topicTitle(derived, r.topic) ? html` · <span data-content>${topicTitle(derived, r.topic)}</span>` : ''}</span><small>${relTime(r.t, now())}</small></li>`)}</ul>`)}</div>`}
    </${Panel}>`}
  </div>`;
}

// ── what he wrote and what he asked: papers on a board in the House, comments in Code ──
function NotesAndDoubts() {
  const { derived, state, now: t } = useStore();
  const doubts = [...derived.doubts].reverse();
  const notes = Object.entries(state.notes).filter(([, n]) => n.text).sort((a, b) => b[1].t - a[1].t);
  return html`<div class="pg-board">
    <section aria-label="Notes"><h2>Notes</h2>${notes.length ? html`<ul class="pg-papers">${notes.map(([key, n]) => html`<li class="pg-paper" key=${key}><div data-content><${Md} src=${n.text} /></div><small>${n.title ? html`<span data-content>${n.title}</span> · ` : ''}${relTime(n.t, t)}</small></li>`)}</ul>`
      : html`<p class="pg-quiet">Mark any sentence in a lesson and choose Note, and it is kept here.</p>`}</section>
    <section aria-label="Doubts"><h2>Doubts</h2>${doubts.length ? html`<ul class="pg-papers">${doubts.map((d) => html`<li class="pg-paper" key=${d.id} data-kind="doubt" data-is=${d.status === 'open' ? 'open' : 'done'}>
      <b data-content>${d.text || 'Explain the highlighted text'}</b>
      ${d.ctx?.selection && html`<blockquote data-content>${d.ctx.selection}</blockquote>`}
      <details><summary>Diya’s answer</summary><div data-content><${Md} src=${d.answer || '_No answer yet._'} />${(d.turns || []).map((x, i) => html`<p key=${i}><b>You asked further:</b> ${x.q}</p><${Md} src=${x.a || '_No answer yet._'} />`)}</div></details>
      <small>${d.ctx?.beatTitle || d.ctx?.section ? html`<span data-content>${d.ctx.beatTitle || d.ctx.section}</span> · ` : ''}${relTime(d.t, t)} · ${d.status === 'open' ? 'open' : 'clear now'}</small>
      ${d.status === 'open' && html`<button type="button" class="lk-key lk-quiet pg-clear" onClick=${() => emit('doubt_resolve', { doubt: d.id, by: 'self', topic: d.topic })}><${Ic} n="tick" />It is clear now</button>`}</li>`)}</ul>`
      : html`<p class="pg-quiet">Stuck on something? Use Ask Diya in any lesson. Every question you ask is kept here.</p>`}</section>
  </div>`;
}
