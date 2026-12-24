// What a learner is told at the end of a unit test, worked out: their lessons in groups, what to look at, the headline.
// Pure; drawn by app/views/desk/paper-end.js. tests/core/unit-result.test.js.
import { writes } from './evidence.js';
import { unopened } from './items.js';
import { readError, ranTooLong } from './errors.js';

const firstSentence = (md) => {
  const para = String(md || '').split(/\n\s*\n/)[0].trim();
  // a list is told by its first point, without the number in front
  const text = /^(?:\d+[.)]|[-*])\s/.test(para) ? para.replace(/^(?:\d+[.)]|[-*])\s+/, '').split(/\n\s*(?:\d+[.)]|[-*])\s/)[0] : para;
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
  const held = groups.filter((g) => g.group === 'write' || g.group === 'know').length;
  if (!keys.has('next') && !keys.has('back')) return missed ? { head: groups.length > 1 ? 'Most of it held.' : 'You have it.', line: 'What you missed is under “Your answers”, with why. The unit comes back once in a while, so that it stays.' }
    : { head: groups.length > 1 ? 'This unit is yours.' : 'You have it.', line: 'Everything held. It comes back once in a while, so that it stays.' };
  if (keys.has('write') || keys.has('know')) return { head: !keys.has('back') ? 'Most of it is yours.' : held * 2 >= groups.length ? 'Much of it is yours.' : `${held === 1 ? 'One' : held} of ${groups.length} lessons held.`, line: keys.has('back') ? 'Below is what to go back to, and how.' : 'What is left is writing, and there is a clear way there.' };
  return { head: 'Here is where to go next.', line: 'Nothing is lost: each lesson below has its own way on.' };
}
