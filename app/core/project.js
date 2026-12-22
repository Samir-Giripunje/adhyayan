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
