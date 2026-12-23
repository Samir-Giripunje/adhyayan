// A unit's final project (the unit file's `capstone`): the piece the learner makes alone, after the unit's last lesson
// and before its unit test. Pure. The answer is kept in the drafts (saved to the files, never cleared by the app); the
// events say it is finished (`project.finish`) or set aside for later (`project.later`).
import { unitTest, topicDone } from './next.js';

export const projectKey = (courseId, unitId) => `project:${courseId}:${unitId}`;

export function projectState(E, courseId, unitId) {
  const p = E.projects?.[`${courseId}/${unitId}`];
  return p?.done ? 'done' : p?.later ? 'later' : 'todo';
}

// The project "Next" offers: the first unit whose lessons are all read, whose project is neither finished nor set aside
// and whose unit test hasn't been taken, as long as the learner has not moved on into a later unit. Nothing waits for it.
export function dueProject(model, E) {
  const read = (id) => { const tp = E.topics[id]; return !!tp && (tp.lessonDay != null || tp.studiedDay != null || !!tp.claim || topicDone(E, id, model.info[id])); };
  const touched = (id) => { const tp = E.topics[id]; return !!tp && (tp.lessonDay != null || tp.beats.size > 0 || tp.studiedDay != null); };
  for (let i = 0; i < model.unitOrder.length; i++) {
    const u = model.unitOrder[i];
    const unit = model.units[u];
    // at least one lesson really read: a learner who skipped ahead by claiming a unit is not sent back to its project
    if (!unit?.project || !unit.route.length || !unit.route.every(read) || !unit.route.some(touched)) continue;
    // a project is about its unit: while most of the unit is still being written, it is not pushed
    if ((model.waiting || []).filter((id) => model.info[id]?.unit === u).length > unit.route.length) continue;
    if (projectState(E, model.id, u) !== 'todo' || unitTest(model, E, u) !== 'todo') continue;
    if (model.unitOrder.slice(i + 1).some((x) => model.units[x].route.some(touched))) continue;
    return u;
  }
  return null;
}

// ── the end of a unit is one path: its last lesson, the mixed practice (if it has one), the project, a night, the test ──
const lessonsDone = (model, E, uid) => { const route = model.units[uid]?.route || []; return route.length > 0 && route.every((id) => topicDone(E, id, model.info[id])); };
export const mixedSat = (model, E, uid) => Object.values(E.sets).some((s) => s.halfway && s.status === 'submitted' && s.manifest.scope.topics.some((t) => model.info[t.id]?.unit === uid));
// (nothing to mix is not a step: the same rule the plan uses)
export const mixable = (model, uid) => { const u = model.units[uid]; return !!u.halfwayAfter && u.route.slice(0, u.halfwayAfter).some((id) => !model.info[id]?.stock || model.info[id].stock.set > model.info[id].stock.code); };

// What comes between a unit's lessons and its test, for a unit whose lessons are all done; null otherwise.
// `mixed`: its mixed practice is still to do. `project`: null, or how its project stands. `extra`: a lesson of the
// unit that is not on the route and was never opened.
export function unitEnd(model, E, uid) {
  const unit = model.units[uid];
  if (!unit || !lessonsDone(model, E, uid)) return null;
  const extra = (unit.topics || []).find((id) => !unit.route.includes(id) && model.info[id]?.stocked && !E.topics[id]?.beats.size) || null;
  return { mixed: mixable(model, uid) && !mixedSat(model, E, uid), project: unit.project ? projectState(E, model.id, uid) : null, extra };
}

// The mixed practice "Next" offers once a unit's lessons are done: the latest such unit, and only before its test.
export function dueMixed(model, E) {
  for (let i = model.unitOrder.length - 1; i >= 0; i--) {
    const u = model.unitOrder[i];
    if (!model.units[u].route.some((id) => E.topics[id]?.beats.size)) continue;
    return unitEnd(model, E, u)?.mixed && unitTest(model, E, u) === 'todo' ? u : null;
  }
  return null;
}

// Projects whose lessons are all done and that are not finished: they stay in sight until done.
export const openProjects = (model, E) => model.unitOrder.filter((u) => model.units[u].project && lessonsDone(model, E, u) && projectState(E, model.id, u) !== 'done');

// A project put off with "Later" is still the unit's: the box that says where the unit stands names it.
export const putOff = (model, E, courseId, uid) => projectState(E, courseId, uid) === 'later' && openProjects(model, E).includes(uid);

// What the learner will have at the end, and how long it takes, both in the project's own words.
export function projectPitch(capstone, unitTitle = '') {
  const { title, task } = projectText(capstone, unitTitle);
  const sentences = String(task).split(/\n\s*\n/)[0].replace(/\s+/g, ' ').match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g)?.map((x) => x.trim()) || [];
  const long = sentences.find((x) => /\b(takes|about)\b.*\b(hours?|minutes?)\b/i.test(x)) || '';
  const starts = [/^At the end/, /^Now\b/, /^This (unit’s |unit's )?project/, /^(Build|Write|Make|Design|Plan)\b/];
  const what = starts.map((re) => sentences.find((x) => re.test(x))).find(Boolean) || sentences.find((x) => x !== long) || '';
  return { title, what, long: long === what ? '' : long };
}

// A project may carry `closing_md`: a last page, read once the project is finished and the good answer has been seen.
// Where a project has no good answer and no checklist there is nothing to see first.
export const answerSeen = (capstone, work) => !!work?.open || (!capstone?.answer_md && !(capstone?.checklist || []).length);
export const closingHref = (courseId, unitId) => `#/c/${courseId}/u/${unitId}/project/last`;
// Its bold first line is the page's heading.
export function closingText(capstone) {
  const md = String(capstone?.closing_md || '').trim();
  const bold = BOLD_LINE.exec(md);
  return { title: bold?.[1] || '', body: bold ? md.slice(bold[0].length).replace(/^\n+/, '') : md };
}

// The title: the file's own, else a bold first line of the task, else the unit's name.
const BOLD_LINE = /^\s*\*\*([^*\n]{2,80})\*\*\s*(?:\n|$)/;
// Without a unit name (lists on the path) a project with no title of its own is just "Your project".
export function projectText(capstone, unitTitle = '') {
  const md = String(capstone?.prompt_md || '');
  const bold = BOLD_LINE.exec(md);
  return { title: capstone?.title || bold?.[1] || (unitTitle ? `Your project: ${unitTitle}` : 'Your project'), task: bold ? md.slice(bold[0].length).replace(/^\n+/, '') : md };
}

// A program to write: the unit teaches code, or the task itself asks for a script or an editor.
// modes: the mode of every lesson of the course. A programming course (a quarter or more of it code) makes code projects;
// elsewhere only a task that names a Python file or an editor is one.
export const isCodeProject = (capstone, modes = []) => (modes.length > 0 && modes.filter((m) => m === 'code').length * 4 >= modes.length) || /VS Code|[\w-]\.py\b/.test(capstone?.prompt_md || '');

// Where the work happens, one plain line. A code project is done in the learner's own editor, which the task may name.
export function projectWhere(capstone, code) {
  if (!code) return 'Plan and write your answer here. Take your time: it is saved as you type.';
  const editor = /VS Code/.test(capstone?.prompt_md || '') ? 'VS Code' : 'your own editor';
  return `You do this one on your own computer, in ${editor}. Paste your program or your notes here; it is saved as you type.`;
}
