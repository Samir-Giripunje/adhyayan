// One course with its model and its written lessons, as the lesson page reads it.
import { useStore } from '../store.js';
import { courseModel } from '../core/lint.js';

export function useCourse(courseId) {
  const { content } = useStore();
  const c = content.courses?.courses[courseId];
  if (!c) return null;
  const topics = Object.fromEntries(Object.keys(c.course.placements).map((t) => [t, content.courses.atlas.topics[t]]).filter(([, t]) => t));
  const model = courseModel({ course: c.course, architect: c.architect, topics });
  return { ...c, model, atlas: topics, items: content.courses.atlas.items, profiles: content.courses.profiles };
}
