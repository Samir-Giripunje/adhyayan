// Before and after a test on the desk: what it asks, lesson by lesson; a part handed in; and what came of the whole: his
// work, lesson by lesson, with a way back to what did not hold, and every answer to look at again. No number out of a
// number. How a lesson is judged is app/views/unitresult.js.
import { html, Md } from '../../lib.js';
import { todayIndex, getContent } from '../../store.js';
import { Mark } from '../../looks/kit.js';
import { gradeItem, emptyResponse } from '../../core/items.js';
import { retestOf, secondTryOf } from '../../core/obligations.js';
import { whenWords } from '../../core/unittest.js';
import { sameSaid } from '../../core/cell.js';
import { readError, ranTooLong } from '../../core/errors.js';
import { solutionParts, sameProgram, besideOf } from '../../core/task.js';
import { go } from '../../learner.js';
import { openTutor, setCtx } from '../tutor.js';
import { lessonGroups, verdictWords, answersOf, checksOf, lookAt } from '../../core/unit-result.js';
import { Block } from './words.js';
import { ItemForm } from './form.js';
import { Ending } from './ending.js';
import { few } from './paper.js';

const to = (courseId, words, href, testid, before) => ({ words, href, testid, onClick: (e) => { e.preventDefault(); before?.(); go(courseId, href); } });
const nameOf = (model, uid) => model.units[uid]?.title.split(':')[0];
const python = (code) => html`<${Block} block=${{ type: 'code', lang: 'python', kind: 'python', code: String(code).trimEnd() }} />`;
const placeOf = (model, p, uid) => ({ name: p === 'unit' ? `${nameOf(model, uid)}, unit test` : p === 'lab-check' ? 'Second try' : 'A few new questions' });

// ── before it ── The lessons it asks about stand on the desk; nothing begins until he presses the key.
export function DeskIntro({ ob, topics, minutes, what, second, title, lead, practise, unit, courseId, model, onStart }) {
  return html`<${Ending} courseId=${courseId} topicId=${topics[0].id} place=${placeOf(model, ob.kind, unit)} testid="paper-intro" facts=${{ 'data-done': null }}
    kicker=${ob.kind === 'unit' ? 'The end of the unit' : second ? 'Second try' : 'One more go'} title=${title.split(':')[0]}
    says=${[lead, second && html`<p data-testid="practise-first">Write one practice task from this lesson first: writing is a different skill from reading, and one warm-up makes this go much easier. <a class="d-link" href=${practise} onClick=${(e) => { e.preventDefault(); go(courseId, practise); }}>Practise one task</a></p>`,
      html`<p data-testid="intro-time">About ${few(minutes, 'minute').toLowerCase()}, reading slowly. There is no clock: stop in the middle whenever you like, and come back. What you have done is kept, and you can change any answer until you hand it in.</p>`,
      html`<p class="d-soft">There are no hints here, and Diya waits until you have handed it in.</p>`]}
    onward=${{ words: second ? 'Start now' : 'Start', onClick: onStart, testid: 'start-paper' }} others=${[to(courseId, 'Not now', unit ? `#/c/${courseId}/u/${unit}` : '#/')]}
    name=${topics.length === 1 ? 'What it asks' : `${few(topics.length, 'lesson')}, in the order you learned them`} answers=${topics.map((t, i) => ({ id: t.id, no: { n: i + 1 }, title: `${model.info[t.id].title}${t.extra ? ' (extra)' : ''}`, say: what(t) }))} />`;
}

// ── one answer, opened ──
function Question({ item, value, graded, seed }) {
  const { code } = besideOf(item);
  return html`<div class="d-one-answer" data-testid="answer"><p class="d-one-said"><${Mark} is=${graded?.blank ? 'wait' : graded?.correct ? 'ok' : 'ne'} /><b>${graded?.blank ? 'Left empty' : graded?.correct ? 'Right' : 'Not right'}</b></p>
    <${Md} class="d-block" src=${item.prompt_md} />${code && !item.prompt_md.includes(code.trim()) && python(code)}
    <${ItemForm} item=${item} profiles=${getContent().courses.profiles} v=${value ?? emptyResponse(item)} set=${null} res=${value != null ? gradeItem(item, value) : { correct: false }} seed=${seed} />
    ${item.solution_md && html`<h4 class="d-block-name">Why</h4><${Md} class="d-block" src=${item.solution_md} />`}</div>`;
}

const stopWords = (e) => (ranTooLong(e) ? 'The program never finished, so it was stopped.' : `Python stopped${e.line ? ` at line ${e.line}` : ''}: ${e.type}: ${e.message}`);
// A task that would come again unchanged keeps its answer to itself.
function Task({ item, code, record, ok }) {
  const none = code == null || String(code).trim() === String(item.code).trim();
  const stop = record?.error && (record.stop || readError(record.error));
  const ours = ok ? solutionParts(item) : null;
  return html`<div class="d-one-answer" data-testid="answer"><p class="d-one-said"><${Mark} is=${none ? 'wait' : ok ? 'ok' : 'ne'} /><b>${ok ? 'Right, with other values too' : none ? 'Not written' : 'Not there yet'}</b></p>
    <${Md} class="d-block" src=${item.prompt_md} />
    ${!none && html`<h4 class="d-block-name">Your program</h4>${python(code)}`}
    ${record?.error && html`<p class="d-block">${stop ? stopWords(stop) : record.error}</p>`}
    ${!record?.error && record?.checks && !ok && html`<ul class="d-checks">${record.checks.map((c, i) => html`<li key=${i} data-is=${c.passed ? 'ok' : 'ne'}><${Mark} is=${c.passed ? 'ok' : 'ne'} /><p><${Md} inline src=${c.name} /></p>
      ${!c.passed && (c.raised || c.said || c.why) && html`<p class="d-case-say"><span>${c.raised ? stopWords(c.raised) : html`${c.said && !sameSaid(c.said, c.why) && html`${c.said} `}${c.why && html`<${Md} inline src=${c.why} />`}`}</span></p>`}</li>`)}</ul>`}
    ${ours && (sameProgram(ours.code, code) ? html`<${Md} class="d-block" src=${ours.says} />` : html`<h4 class="d-block-name">One way to write it</h4>${ours.code && python(ours.code)}<${Md} class="d-block" src=${ours.says} />`)}</div>`;
}

// ── what came of it ──
const SAY = { write: 'You can write this.', know: 'You understand this.', next: 'You can read this. Writing it is next.', back: 'Worth reading once more.' };
export function DeskResult({ p, model, courseId, E, lookup, way, others, seen }) {
  const groups = lessonGroups(p, model, E, lookup);
  const day = todayIndex();
  const asked = groups.flatMap((g) => g.items);
  const uid = p.meta?.unit;
  const place = placeOf(model, p.kind, uid);
  const topicId = p.manifest.topics[0].id;
  if (asked.length && asked.every((x) => p.graded[x.id]?.blank) && p.kind === 'unit' && uid) {
    return html`<${Ending} courseId=${courseId} topicId=${topicId} place=${place} title="Nothing was answered yet." says=${[html`<p data-testid="takeaway">So nothing was counted. The test is here when you are ready.</p>`]} facts=${{ 'data-done': null }}
      onward=${to(courseId, 'Take the test', `#/test/start/${encodeURIComponent(`unit:${uid}`)}`, 'take-test', seen)} others=${[to(courseId, 'Not now', `#/next/${courseId}`, 'result-next', seen)]}
      scene=${{ steps: groups.map((g) => ({ key: g.id, title: g.title })) }} />`;
  }
  const answers = answersOf(p);
  const records = checksOf(p);
  const words = verdictWords(groups, asked.some((x) => !p.graded[x.id]?.correct));
  const lesson = (id) => `#/c/${courseId}/t/${id}`;
  const start = (ob) => `#/test/start/${encodeURIComponent(ob.id)}`;
  // what did not hold, with the way back to it
  const visits = groups.filter((g) => g.group === 'back' || g.group === 'next' || g.owed > 0).map((g) => {
    if (g.group === 'next') {
      const s = secondTryOf(model, E, g.id, day);
      return { title: g.title, say: `${g.look} ${s ? `You get a second try with a new task ${whenWords(s.dueDay, day)}, or now. Write one practice task first.` : ''}`, ...to(courseId, 'Practise one task', `#/practice/one/${courseId}/${g.id}`), more: s ? [to(courseId, 'Try it now', start(s), 'try-now')] : [] };
    }
    if (g.group === 'back') {
      const q = retestOf(model, E, g.id, day);
      return { title: g.title, say: `${g.note ? `${g.note} ` : ''}${g.look}`, ...to(courseId, 'Open the lesson', lesson(g.id)), more: q ? [to(courseId, 'Answer new questions', start(q), 'ask-again')] : [] };
    }
    return { title: g.title, say: g.look, ...to(courseId, 'Try it again', `#/analysis/${p.attempt}/retry/${g.id}`), more: [to(courseId, 'Open the lesson', lesson(g.id))] };
  });
  const row = (g) => ({ id: g.id, topic: g.id, testid: 'result-lesson', is: g.group === 'back' || g.owed ? 'ne' : g.group === 'next' ? 'wait' : 'ok', title: `${g.title}${g.extra ? ' (extra)' : ''}`, say: `${SAY[g.group]}${g.group === 'write' || g.group === 'know' ? ` ${g.note || ''}` : ''}`,
    more: () => g.items.map((it) => (it.class === 'code' ? html`<${Task} key=${it.id} item=${it} code=${answers[it.id]} record=${records[it.id]} ok=${!!p.graded[it.id]?.correct} />` : html`<${Question} key=${it.id} item=${it} value=${answers[it.id]} graded=${p.graded[it.id]} seed=${p.attempt} />`)) });
  const flags = p.flags || [];
  const all = p.parts.flatMap((x) => x.items);
  const ask = (f) => { setCtx({ topic: lookup[f.item]?.topic, section: 'A test question', item: f.item, check: false, beat: null, beatTitle: '' }); openTutor({ text: `I left a note on a test question: ${f.note || f.reason}. ` }); };
  return html`<${Ending} courseId=${courseId} topicId=${topicId} place=${place} title=${words.head} says=${[html`<p data-testid="takeaway">${words.line.replace('Below is', 'Here is')}</p>`]}
    visits=${visits} onward=${way} others=${others} answers=${groups.map(row)} name=${`Your answers, lesson by lesson`}>
    ${flags.length > 0 && html`<p class="d-block" data-testid="your-notes">You left ${few(flags.length, 'note').toLowerCase()}. Ask Diya about ${flags.map((f, i) => html`${i ? ', ' : ''}<button type="button" class="d-link" onClick=${() => ask(f)}>question ${all.indexOf(f.item) + 1}</button>`)}.</p>`}
  </${Ending}>`;
}

// ── a part handed in, more to come ──
export function DeskPartDone({ p, model, lookup, partNo, courseId, way }) {
  const records = checksOf(p);
  const tasks = (p.parts[partNo]?.items || []).filter((id) => lookup[id]?.class === 'code');
  const left = p.manifest.topics.filter((t) => !p.parts.some((x) => x.topics.includes(t.id)));
  const row = (id) => { const rec = records[id]; return { id, is: !rec ? 'wait' : rec.correct ? 'ok' : 'ne', title: model.info[lookup[id].topic].title, say: !rec ? 'Not written.' : rec.correct ? 'Your program is right, with other values too.' : `Not there yet. ${lookAt(lookup[id], rec)}` }; };
  return html`<${Ending} courseId=${courseId} topicId=${p.manifest.topics[0].id} place=${placeOf(model, p.kind, p.meta?.unit)} kicker="Part handed in" title="Saved." facts=${{ 'data-done': null }}
    says=${[html`<p data-testid="takeaway">This is a good place to stop, if you like: nothing runs out. Still to come: ${left.map((t) => model.info[t.id].title).join(', ')}.</p>`]}
    onward=${{ words: 'Go on now', href: `#/test/${p.attempt}`, testid: 'carry-on' }} others=${way ? [to(courseId, way.label, way.href, 'result-next')] : []}
    answers=${tasks.map(row)} name="What your programs did" scene=${{ steps: p.manifest.topics.map((t) => ({ key: t.id, title: model.info[t.id].title })) }} />`;
}
