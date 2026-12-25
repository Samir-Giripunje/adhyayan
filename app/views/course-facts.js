// What can be said of a course in one line or two before it is begun: its short name, how it ends, how long it is, what it
// holds. Used by its place on the street and by its first page.
import { withDepth } from '../core/diffs.js';
import { hoursFor } from '../core/estimate.js';
import { handsOnCount, writtenLessons } from '../core/steps.js';

export const shortTitle = (title) => title.split(':')[0].trim();
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export const goalLineOf = (course) => (course.outcomes.length ? `By the end, you can ${lower(course.outcomes[course.outcomes.length - 1].text).replace(/\.+$/, '')}.` : course.goal.text);

export function briefGoal(course) {
  const last = course.outcomes[course.outcomes.length - 1]?.text;
  return last ? `By the end, you can ${lower(last.split(/:\s| via | — /)[0].trim())}.` : goalLineOf(course);
}
// What a course holds, by step type, so catalogue cards can be compared: lessons, practice questions, hands-on tasks
// (Try its and Lab exercises, respecting the course's practice profile: core/steps.js handsOnCount) and unit tests.
export function courseCounts(content, courseId, route, course) {
  const c = content.courses.courses[courseId];
  const items = content.courses.atlas.items;
  const practice = route.reduce((a, t) => a + (items[t] || []).filter((x) => x.kind !== 'code').length, 0);
  const handsOn = handsOnCount(c);
  const tests = new Set(route.map((t) => course.placements[t]?.unit).filter((u) => u && c?.units?.[u]?.test !== false)).size;
  const projects = [...new Set(route.map((t) => course.placements[t]?.unit).filter(Boolean))].filter((u) => c?.units?.[u]?.capstone?.prompt_md).length;
  return { lessons: route.length, practice, projects, handsOn, tests };
}

export function cardFacts(src, atlas) {
  const { course, architect } = src;
  const depth = course.goal.depth;
  const { ids: route, hours: lessonTime } = writtenLessons(atlas, withDepth(course, depth).committed_route.topics);
  const stubs = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  const first = route[0];
  const lesson = first && atlas[first];
  return {
    title: shortTitle(course.title),
    goal: briefGoal(course),
    topics: route.length,
    hours: lessonTime ?? hoursFor(src, depth),
    lessonTime: lessonTime != null,
    first: first ? { id: first, title: stubs[first]?.title || lesson?.title || first, ready: !!lesson && lesson.status !== 'stub' } : null,
  };
}
