// The only place the looks touch the store: it gathers one course's story from real progress (app/core/house.js) and
// the addresses the story's places open. Views of every look draw from this.
import { useMemo } from '../lib.js';
import { useStore } from '../store.js';
import { nextFor, useRecordPlan, metKcs } from '../learner.js';
import { courseStory } from '../core/house.js';
import { projectState } from '../core/project.js';
import { unitTest } from '../core/next.js';

export function storyFor(content, derived, courseId) {
  const n = nextFor(courseId);
  const E = derived.E;
  const c = content.courses.courses[courseId];
  const review = n.plan.items.find((x) => x.kind === 'review') || null;
  const names = Object.fromEntries(c.course.stages.map((s) => [s.id, s.title]));
  const story = courseStory({
    model: n.model, E, path: n.path, next: n, title: c.course.title, names,
    review: review ? { count: review.kcs.length } : null,
    project: (u) => projectState(E, courseId, u),
    test: (u) => unitTest(n.model, E, u),
  });
  return { story, n, E, course: c, courseId };
}

export function useCourseStory(courseId) {
  const { content, derived } = useStore();
  const view = useMemo(() => storyFor(content, derived, courseId), [content, derived, courseId, new Date().toDateString()]);
  useRecordPlan(courseId, view.n);
  return view;
}

// Where each row of a unit leads. A place that "what's next" points at opens that very step.
export function unitLinks(view, unit) {
  const { story, n, courseId, E } = view;
  const at = story.current && story.current.unit === unit.id ? story.current : null;
  const here = (spot, fallback) => (at?.spot === spot ? n.href : fallback);
  const met = unit.lessons.filter((l) => metKcs(n.model, E, l.id).length);
  return {
    lesson: (l) => (l.unwritten ? `#/c/${courseId}` : at?.spot === 'lesson' && at.id === l.id ? n.href : `#/c/${courseId}/t/${l.id}`),
    practice: here('practice', met.length ? `#/practice/topic/${courseId}/${met[met.length - 1].id}` : null),
    project: `#/c/${courseId}/u/${unit.id}/project`,
    test: here('test', `#/c/${courseId}`),
    activity: (a) => `#/c/${courseId}/a/${a.id}`,
  };
}

// The learner's own files the pages know of, and where each is written and run: tally.py in the project of the first
// unit that has one; report.py in the latest lesson he has reached whose screens hold it in an editor (a lesson he
// stands in that only talks about the file, such as taking it outside the app, does not count), else what is next.
export const OWN_FILES = ['report.py', 'tally.py'];

const holds = (topic, name) => (topic?.screens || []).some((sc) => (sc.blocks || []).some((b) => b?.type === 'code_cell' && b.file === name));

export function fileHref(view, name, topics = {}) {
  const { story, n, courseId } = view;
  if (name === 'tally.py') { const u = story.units.find((x) => x.project); if (u) return `#/c/${courseId}/u/${u.id}/project`; }
  const s = story.stands;
  let last = null;
  for (const u of story.units) for (const l of u.lessons) {
    const reached = l.lamp > 0 || (s?.spot === 'lesson' && s.id === l.id);
    if (reached && !l.unwritten && holds(topics[l.id], name)) last = [u, l];
  }
  return last ? unitLinks(view, last[0]).lesson(last[1]) : n.href;
}
