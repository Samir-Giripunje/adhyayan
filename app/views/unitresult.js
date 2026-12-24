// What a learner is told at the end of a unit: their work, lesson by lesson, in three groups (and one for a lesson that
// is an understanding), with the way on beside each, and every answer to look at afterwards. No score out of a number.
import { html, useState, Md, cx, Icon } from '../lib.js';
import { todayIndex, getContent } from '../store.js';
import { topicOnDesk } from './desk/frame.js';
import { DeskResult, DeskPartDone } from './desk/paper-end.js';
import { writes } from '../core/evidence.js';
import { retestOf, secondTryOf } from '../core/obligations.js';
import { gradeItem, emptyResponse, unopened } from '../core/items.js';
import { whenWords } from '../core/unittest.js';
import { go } from '../learner.js';
import { ItemBody } from './items.js';
import { CodeBox, shownKind } from './code.js';
import { ticked } from './ui.js';
import { Button, Card } from './kit.js';
import { sameSaid } from '../core/cell.js';
import { readError, ranTooLong } from '../core/errors.js';
import { StopSays } from './cell.js';

const firstSentence = (md) => {
  const text = String(md || '').split(/\n\s*\n/)[0].trim();
  const m = /^(.*?[.!?])(\s+(?=[A-Z`*]))/s.exec(text);
  return (m ? m[1] : text).slice(0, 320);
};

export const answersOf = (p) => Object.assign({}, ...Object.entries(p.meta || {}).filter(([k]) => /^part\d+$/.test(k)).map(([, v]) => v.answers || {}));
export const checksOf = (p) => Object.assign({}, ...Object.entries(p.meta || {}).filter(([k]) => /^part\d+$/.test(k)).map(([, v]) => v.checks || {}));

// What one wrong answer or one unpassed task has to say for itself: one sentence on what to look at.
export function lookAt(item, record) {
  if (item.class === 'code') {
    const bad = record?.checks?.find((c) => !c.passed);
    const stop = record?.stop || readError(record?.error);
    if (stop) return ranTooLong(stop) ? 'The program never finished, so it was stopped. Is there a loop that never ends?' : `The program stopped${stop.line ? ` on line ${stop.line}` : ''}: ${stop.type}: ${stop.message}`;
    if (bad?.raised) return `The program stopped while it was being checked${bad.raised.line ? `, on line ${bad.raised.line}` : ''}: ${bad.raised.type}: ${bad.raised.message}`;
    return bad ? firstSentence(bad.why || bad.name) : '';
  }
  const own = item.kind === 'single' || item.kind === 'multi' ? item.options?.find((o) => o.correct)?.why_md : null;
  return firstSentence(unopened(item.solution_md || item.explain_md || own));
}

// The group of each lesson a paper asked about, from what was answered and what has been shown before.
export function lessonGroups(p, model, E, lookup) {
  const records = checksOf(p);
  return p.manifest.topics.filter((t) => t.qualification === 'concept' || t.qualification === 'code').map((t) => {
    const info = model.info[t.id], tp = E.topics[t.id] || { proof: {} };
    const r = p.results?.[t.id] || {};
    const reading = r.reading?.pass ?? null;
    const writing = t.qualification === 'code' ? r.pass ?? false : r.writing?.pass ?? null;
    const hasWritten = !!(tp.proof.code != null || tp.labPassedDay != null || writing);
    const skill = writes(info) && (t.writes || t.qualification === 'code' || hasWritten);
    let group, note = null;
    if (reading === false) { group = 'back'; if (writing) note = 'You can write it; one idea is still shaky.'; }
    // "You can read this" is only said of questions answered right, here or before
    else if (writing === false) group = r.reading?.wrong || (reading === null && !tp.proof.concept) ? 'back' : 'next';
    else if (skill && hasWritten) group = 'write';
    else if (skill) group = 'next';
    else group = 'know';
    const items = t.items.map((id) => lookup[id]).filter(Boolean);
    // a writing task that failed says more about what to mend than a reading question, so it is named first
    const wrong = items.filter((x) => !p.graded[x.id]?.correct);
    const miss = wrong.find((x) => x.class === 'code' && (records[x.id]?.error || records[x.id]?.checks?.some((c) => !c.passed))) || wrong[0];
    // the task decides the group, so a question missed beside it is said on the row, until it has been put right
    const owed = group === 'write' || group === 'know' ? wrong.filter((x) => x.class !== 'code' && p.graded[x.id] && !p.reviewPass?.[x.id] && !p.voided?.has(x.id)) : [];
    if (owed.length) note = owed.length === 1 ? 'One question to look at.' : `${owed.length} questions to look at.`;
    const named = group === 'next' || group === 'back' ? miss : owed[0];
    const look = named ? lookAt(named, records[named.id]) : '';
    return { id: t.id, title: info.title, extra: !!t.extra, group, note, look, owed: owed.length, items };
  });
}

export const GROUPS = [
  { key: 'write', title: 'You can write this' },
  { key: 'know', title: 'You understand this' },
  { key: 'next', title: 'You can read this; writing it is next' },
  { key: 'back', title: 'Go back to this' },
];

// `missed`: something was answered wrong, even where the lesson as a whole held.
export function verdictWords(groups, missed = false) {
  const keys = new Set(groups.map((g) => g.group));
  if (!keys.has('next') && !keys.has('back')) return missed ? { head: groups.length > 1 ? 'Most of it held.' : 'You have it.', line: 'What you missed is under “Your answers”, with why. The unit comes back once in a while, so that it stays.' }
    : { head: groups.length > 1 ? 'This unit is yours.' : 'You have it.', line: 'Everything held. It comes back once in a while, so that it stays.' };
  if (keys.has('write') || keys.has('know')) return { head: keys.has('back') ? 'Much of it is yours.' : 'Most of it is yours.', line: keys.has('back') ? 'Below is what to go back to, and how.' : 'What is left is writing, and there is a clear way there.' };
  return { head: 'Here is where to go next.', line: 'Nothing is lost: each lesson below has its own way on.' };
}

export function UnitResult(props) {
  return topicOnDesk(getContent().courses.courses[props.courseId], props.p.manifest.topics[0]?.id) ? html`<${DeskResult} ...${props} />` : html`<${ResultOnPage} ...${props} />`;
}
function ResultOnPage({ p, model, courseId, E, lookup, title, next, more, seen }) {
  const attempt = p.attempt;
  const groups = lessonGroups(p, model, E, lookup);
  const day = todayIndex();
  const asked = groups.flatMap((g) => g.items);
  // a unit test only opened: one way on, to take it, and no list of lessons to go back to
  const uid = p.meta?.unit;
  const blank = !!asked.length && asked.every((x) => p.graded[x.id]?.blank) && p.kind === 'unit' && !!uid;
  if (blank) {
    const take = `#/test/start/${encodeURIComponent(`unit:${uid}`)}`;
    return html`<div class="page v2-page narrow result-page unit-result" data-testid="result">
      <p class="kicker">${title}</p>
      <h1 class="display" data-testid="score">Nothing was answered yet.</h1>
      <p class="lede takeaway" data-testid="takeaway">Nothing was counted. The test is here when you are ready.</p>
      <div class="cta-row"><${Button} variant="primary" size="lg" data-testid="take-test" href=${take} onClick=${(e) => { e.preventDefault(); seen?.(); go(courseId, take); }}>Take the test</${Button}></div>
      <div class="cta-row"><${Button} variant="quiet" data-testid="result-next" href=${`#/next/${courseId}`} onClick=${(e) => { e.preventDefault(); seen?.(); go(courseId, `#/next/${courseId}`); }}>Not now</${Button}></div>
    </div>`;
  }
  const words = verdictWords(groups, asked.some((x) => !p.graded[x.id]?.correct));
  const lessonHref = (id) => `#/c/${courseId}/t/${id}`;
  const open = (href) => (e) => { e.preventDefault(); go(courseId, href); };
  const second = (id) => secondTryOf(model, E, id, day);
  const again = (id) => retestOf(model, E, id, day);
  const row = (g) => {
    const s = g.group === 'next' ? second(g.id) : null;
    const q = g.group === 'back' ? again(g.id) : null;
    const practise = `#/practice/one/${courseId}/${g.id}`;
    return html`<li key=${g.id} class="ur-row" data-testid="result-lesson" data-group=${g.group} data-topic=${g.id}>
      <p class="ur-title"><a href=${lessonHref(g.id)} onClick=${open(lessonHref(g.id))}><b>${g.title}</b></a>${g.extra ? html` <span class="small muted">(extra)</span>` : ''}</p>
      ${g.note && html`<p class="ur-note">${g.note}</p>`}
      ${g.look && html`<div class="small ur-look" data-content><span class="muted">Look at: </span><${Md} src=${g.look} inline /></div>`}
      ${g.owed > 0 && html`<div class="ur-way small"><span class="ur-links"><a data-testid="retry-one" href=${`#/analysis/${attempt}/retry/${g.id}`} onClick=${open(`#/analysis/${attempt}/retry/${g.id}`)}>${g.owed === 1 ? 'Try the same question again' : 'Try the same questions again'}</a></span></div>`}
      ${g.group === 'next' && s && html`<div class="ur-way small" data-testid="way-second">
        <span class="ur-links"><a href=${practise} onClick=${open(practise)}>Practise one task</a> <a data-testid="try-now" href=${`#/test/start/${encodeURIComponent(s.id)}`} onClick=${open(`#/test/start/${encodeURIComponent(s.id)}`)}>Try it now</a></span></div>`}
      ${g.group === 'back' && html`<div class="ur-way small" data-testid="way-back"><span class="muted">Reread the lesson, then answer a few new questions (not the ones you just saw).</span>
        <span class="ur-links"><a href=${lessonHref(g.id)} onClick=${open(lessonHref(g.id))}>Open the lesson</a>${q ? html` <a data-testid="ask-again" href=${`#/test/start/${encodeURIComponent(q.id)}`} onClick=${open(`#/test/start/${encodeURIComponent(q.id)}`)}>Answer new questions now</a>` : ''}</span></div>`}
    </li>`;
  };
  return html`<div class="page v2-page narrow result-page unit-result" data-testid="result">
    <p class="kicker">${title}</p>
    <h1 class="display" data-testid="score">${words.head}</h1>
    <p class="lede takeaway" data-testid="takeaway">${words.line}</p>
    ${GROUPS.map((gr) => {
      const rows = groups.filter((g) => g.group === gr.key);
      // the second try is said once for the group, not beside every lesson
      const s = gr.key === 'next' ? rows.map((g) => second(g.id)).find(Boolean) : null;
      return rows.length > 0 && html`<section key=${gr.key} class=${cx('ur-group', `g-${gr.key}`)} data-testid=${`group-${gr.key}`}><h2>${gr.title}</h2>
        ${s && html`<p class="small muted ur-how" data-testid="second-how">A second try, with a new task, is in your plan ${whenWords(s.dueDay, day)}. Write one practice task first: writing is a different skill from reading.</p>`}
        <ul>${rows.map(row)}</ul></section>`;
    })}
    <div class="cta-row">${next}</div>
    <${Answers} p=${p} groups=${groups} />
    ${more}
  </div>`;
}

// Every question and task, with what they answered and why it is so. A task that would come again unchanged keeps its
// answer to itself.
function Answers({ p, groups }) {
  const answers = answersOf(p);
  const records = checksOf(p);
  const [openId, setOpen] = useState(null);
  return html`<section class="ur-answers" data-testid="answers"><h2>Your answers</h2>
    <p class="small muted">Open a lesson to see what you answered and why it is so.</p>
    ${groups.map((g) => html`<div key=${g.id}><${Button} variant="ghost" size="sm" data-testid="answers-lesson" aria-expanded=${openId === g.id} onClick=${() => setOpen(openId === g.id ? null : g.id)}><${Icon} name=${openId === g.id ? 'up' : 'down'} size=${13} /> ${g.title}</${Button}>
      ${openId === g.id && g.items.map((it) => html`<${Card} key=${it.id} as="article" variant="flat" class="ur-answer" data-testid="answer">
        ${it.class === 'code' ? html`<${TaskAnswer} item=${it} code=${answers[it.id]} record=${records[it.id]} ok=${!!p.graded[it.id]?.correct} />`
          : html`<${QuestionAnswer} item=${it} value=${answers[it.id]} graded=${p.graded[it.id]} seed=${p.attempt} />`}
      </${Card}>`)}</div>`)}
  </section>`;
}

function QuestionAnswer({ item, value, graded, seed }) {
  const res = value != null ? gradeItem(item, value) : null;
  const v = value ?? emptyResponse(item);
  return html`<p class="small"><b>${graded?.blank ? 'Left blank' : graded?.correct ? 'Right' : 'Not quite'}</b></p>
    <div class="q item-card bare embedded"><${ItemBody} item=${item} value=${v} set=${() => {}} result=${res || { correct: false }} locked seed=${seed} labelCtx=${{ paperKind: 'unit', ctx: 'paper' }} /></div>
    ${item.solution_md && html`<div class="solution small" data-content><p class="fl-label">Why</p><${Md} src=${item.solution_md} /></div>`}`;
}

function TaskAnswer({ item, code, record, ok }) {
  return html`<p class="small"><b>${ok ? 'Passed every check' : code == null || String(code).trim() === String(item.code).trim() ? 'Not written' : 'Not there yet'}</b></p>
    <div data-content><${Md} src=${item.prompt_md} class="q-prompt" /></div>
    ${code != null && html`<${CodeBox} class="q-code" bar=${false} code=${String(code)} kind=${{ kind: 'python' }} />`}
    ${record?.error && ((record.stop || readError(record.error))
      ? (ranTooLong(record.stop || readError(record.error)) ? html`<p class="small">The program never finished, so it was stopped.</p>` : html`<${StopSays} error=${record.stop || readError(record.error)} code=${String(code ?? '')} />`)
      : html`<p class="bad-text small">${record.error}</p>`)}
    ${/* a program that stopped is told by its error alone: advice for other mistakes would mislead */ ''}
    ${!record?.error && record?.checks && html`<ul class="ct-checks">${record.checks.map((c) => html`<li class=${c.passed ? 'ok' : 'bad'}><p class="ct-name"><${Icon} name=${c.passed ? 'check' : 'x'} size=${14} /> <span>${ticked(c.name)}</span></p>${!c.passed && c.raised && html`<div class="ct-why"><${StopSays} error=${c.raised} code=${String(code ?? '')} /></div>`}${!c.passed && (c.said || c.why) && html`<div class="ct-why">${c.said && !sameSaid(c.said, c.why) && html`<p class="ct-said">${c.said}</p>`}${c.why && html`<${Md} src=${c.why} />`}</div>`}</li>`)}</ul>`}
    ${ok && item.solution_md && html`<div class="solution small" data-content><p class="fl-label">One way to do it</p><${Md} src=${item.solution_md} /></div>`}`;
}

// A part handed in, more to come: what the checks found on what they wrote, and that stopping here is normal.
export function PartDone(props) {
  return topicOnDesk(getContent().courses.courses[props.courseId], props.p.manifest.topics[0]?.id) ? html`<${DeskPartDone} ...${props} />` : html`<${PartDoneOnPage} ...${props} />`;
}
function PartDoneOnPage({ p, model, lookup, partNo, courseId, next }) {
  const records = checksOf(p);
  const part = p.parts[partNo];
  const tasks = (part?.items || []).filter((id) => lookup[id]?.class === 'code');
  const left = p.manifest.topics.filter((t) => !p.parts.some((x) => x.topics.includes(t.id)));
  return html`<div class="page v2-page narrow result-page" data-testid="result">
    <p class="kicker">Part handed in</p>
    <h1 class="display" data-testid="score">Saved.</h1>
    <p class="lede takeaway" data-testid="takeaway">Stopping here is a good place: nothing runs out. Still to come: ${left.map((t) => model.info[t.id].title).join(', ')}.</p>
    ${tasks.length > 0 && html`<section class="ur-found" data-testid="found"><h2>What the checks found in your code</h2>${tasks.map((id) => { const it = lookup[id], rec = records[id]; return html`<div key=${id} class="ur-row"><p class="ur-title"><b>${model.info[it.topic].title}</b> <span class="muted">· ${rec ? (rec.correct ? 'every check passes, on other data too' : 'not there yet') : 'not written'}</span></p>
      ${rec && !rec.correct && html`<div class="small ur-look" data-content><span class="muted">Look at: </span><${Md} src=${lookAt(it, rec)} inline /></div>`}</div>`; })}</section>`}
    <div class="cta-row"><${Button} variant="primary" size="lg" data-testid="carry-on" href=${`#/test/${p.attempt}`}>Carry on now</${Button}>${next}</div>
  </div>`;
}
