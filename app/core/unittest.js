// Where a learner stands with a unit's test, from the same evidence the plan uses: what is still to do, or when it
// opens. Pure. The words are here too, so that every screen says the same thing.
import { nextStudyDay, weekday } from './cal.js';
import { papersFor, unitReady, unitObligation, stuckDay } from './obligations.js';

const claimed = (tp) => !!tp?.claim && tp.claim.audit !== 'unclaimed';
// every screen of the lesson has been gone through
export const lessonRead = (info, tp) => !!tp && (info.beats.length ? info.beats.every((b) => tp.beats.has(b.id)) : tp.studiedDay != null);

// What one lesson still needs before it counts as done: null, 'unwritten', 'lesson', 'practice' (none yet), 'again'
// (practised, not well enough yet) or 'shaky' (practised twice: it no longer holds the test back, and is not in it).
export function topicNeed(model, E, id) {
  const tp = E.topics[id], info = model.info[id];
  if (!info || claimed(tp) || tp?.practicedDay != null) return null;
  if (info.status === 'stub') return 'unwritten';
  if (stuckDay(tp) != null) return 'shaky';
  if (tp?.setDays.length) return 'again';
  return lessonRead(info, tp) ? 'practice' : 'lesson';
}

// status: 'taken' · 'started' (attempt) · 'later' (a part is done; the rest comes in the plan) · 'missing' (missing: [{ id, need }]) · 'due' (the plan has it now) ·
// 'early' (ready; the plan has it on day `due`) · 'none' (nothing to test: the learner said they know the unit).
export function unitTestState(model, E, uid, day) {
  const u = model.units[uid];
  const papers = papersFor(E, `unit:${uid}`);
  if (papers.some((p) => p.status === 'done')) return { status: 'taken' };
  const open = papers.find((p) => p.status === 'open');
  // a long test is sat in parts: with no part begun and not handed in, the next one comes in the plan
  if (open) return { status: open.parts.some((x) => x.startedDay != null && x.submittedDay == null) || !open.parts.length ? 'started' : 'later', attempt: open.attempt };
  if (!u?.route.length) return { status: 'none' };
  const needs = u.route.map((id) => ({ id, need: topicNeed(model, E, id) })).filter((x) => x.need);
  const missing = needs.filter((x) => x.need !== 'shaky');
  const shaky = needs.filter((x) => x.need === 'shaky').map((x) => x.id);
  if (missing.length) return { status: 'missing', missing, shaky };
  const ready = unitReady(model, E, uid);
  if (ready == null) return { status: 'none' };
  const due = nextStudyDay(ready, model.budget.study);
  const ob = unitObligation(model, E, uid, due);
  // the test asks only about lessons done well: with none, one of the shaky ones has to get there first
  if (!ob) return shaky.length ? { status: 'missing', missing: shaky.map((id) => ({ id, need: 'again' })), shaky: [] } : { status: 'none' };
  return { status: due <= day ? 'due' : 'early', due, shaky, ob };
}

export const NEED_WORDS = { unwritten: 'not written yet', lesson: 'finish the lesson', practice: 'do its practice', again: 'practise it once more', shaky: 'practise it once more' };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const whenWords = (due, day) => (due - day <= 1 ? 'tomorrow' : due - day < 7 ? `on ${DAYS[weekday(due)]}` : `in ${due - day} days`);

// The few words beside the test on the map and the outline.
export function testShort(s, day) {
  switch (s.status) {
    case 'missing': return `${s.missing.length} lesson${s.missing.length === 1 ? '' : 's'} to do first`;
    case 'early': return `Opens ${whenWords(s.due, day)} · or take it now`;
    case 'due': return 'Ready: you can take it';
    case 'started': return 'Started · carry on';
    case 'later': return 'Part done · the rest comes in your plan';
    case 'taken': return 'Taken';
    default: return 'Nothing to take';
  }
}

// The sentence the drawer and the project say.
export function testLine(s, day) {
  switch (s.status) {
    case 'missing': return `Not open yet. It opens the day after ${s.missing.length === 1 ? 'the last lesson below is' : `these ${s.missing.length} lessons are`} done.`;
    case 'early': return `Every lesson is done. Your plan has the test ${whenWords(s.due, day)}, so that a night lies between. Ahead of your plan? You can take it now, and it counts.`;
    case 'due': return 'Every lesson is done: you can take it now.';
    case 'started': return 'You have started it. Carry on where you left off.';
    case 'later': return 'You have done part of it. The rest comes in your plan on another day.';
    case 'taken': return 'You have taken it.';
    default: return 'You said you know this unit, so there is no test to take.';
  }
}

// Beside a lesson that has been worked on and is not done: what there is to show for it, and what is left.
export function lessonNote(model, E, id) {
  const tp = E.topics[id];
  switch (topicNeed(model, E, id)) {
    case 'practice': return 'Read · practice still to do';
    case 'again': return 'Practised · not done yet';
    case 'shaky': return 'Practised twice · still shaky';
    case 'lesson': return tp && (tp.lessonDay != null || tp.beats.size) ? 'Started' : null;
    default: return null;
  }
}

// A practice's score as it was on the first go, and what became of the misses since: the count keeps one base.
// answers: the set's own, exits: the quick-check slots of its topics; open: what is still not right.
export function firstGo(answers, exits, open) {
  const right = answers.filter((a) => a.correct).length + exits.filter((x) => x.correct && x.items.length <= 1).length;
  const total = answers.length + exits.length;
  const missed = total - right;
  return { right, total, missed, mended: Math.max(0, missed - open), open };
}

export function firstGoLine({ missed, mended, open }, shaky = '') {
  if (!missed) return '';
  if (!open) return missed === 1 ? 'You have since put the one you missed right.' : `You have since put all ${missed} you missed right.`;
  const lead = mended ? `You have since put ${mended} of the ${missed} you missed right. ${open} still to go.` : `${missed} to go back to.`;
  return `${lead} Retry ${open === 1 ? 'it' : 'them'} now, while it's fresh${shaky ? `, to help ${shaky} stick` : ''}.`;
}
