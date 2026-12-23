// The only place the looks touch the store: it gathers one course's story from real progress (app/core/house.js) and
// the addresses the story's places open. Views of every look draw from this.
import { useEffect } from '../lib.js';
import { useStore } from '../store.js';
import { nextFor, useRecordPlan } from '../learner.js';
import { courseStory } from '../core/house.js';
import { projectState } from '../core/project.js';
import { unitTest } from '../core/next.js';
import { metKcs } from '../learner.js';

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
  const view = storyFor(content, derived, courseId);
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

export const useEffectOnce = (f) => useEffect(f, []);
