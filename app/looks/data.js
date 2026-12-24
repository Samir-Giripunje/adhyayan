// The only place the looks touch the store: it gathers one course's story from real progress (app/core/house.js) and
// the addresses the story's places open. Views of every look draw from this.
import { deskLayout, draftOf, screenKeys } from '../core/desk-layout.js';
import { useMemo } from '../lib.js';
import { useStore, getDraft, todayIndex } from '../store.js';
import { nextFor, useRecordPlan, metKcs, testHrefFor } from '../learner.js';
import { courseStory } from '../core/house.js';
import { projectState } from '../core/project.js';
import { unitTest } from '../core/next.js';
import { unitTestState } from '../core/unittest.js';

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
  return { story, n, E, course: c, courseId, topics: content.courses.atlas.topics };
}

// Where he is inside a lesson, as the lesson page keeps it (app/views/desk/use-lesson.js, the same draft): the screen he
// stands on (1 … n; n + 1 is the recap after the last) of its n screens. Null when he has not opened it.
export function lessonPlace(courseId, topic) {
  const d = getDraft(`screens:${courseId}:${topic?.id}`) || (topic?.flow && draftOf(getDraft(`flow:${courseId}:${topic.id}`), deskLayout(topic)));
  if (!d || typeof d !== 'object') return null;
  const keys = screenKeys(topic);
  const n = keys.length;
  if (!n) return null;
  const i = d.place === 'recap' ? n + 1 : keys.indexOf(d.place) + 1;
  const at = i > 0 ? i : Number.isInteger(d.at) ? Math.min(Math.max(d.at, 1), n + 1) : 1;
  return { at, n };
}

// The course's own line for a lesson in its unit's list (courses/<course>/units/<unit>.json, "line"), or null.
export const lessonLine = (view, unitId, topicId) => view.course?.units?.[unitId]?.topics?.find((t) => t.id === topicId)?.line || null;

export function useCourseStory(courseId) {
  const { content, derived } = useStore();
  const view = useMemo(() => storyFor(content, derived, courseId), [content, derived, courseId, new Date().toDateString()]);
  useRecordPlan(courseId, view.n);
  return view;
}

// The unit a lesson belongs to. An optional one is not among the unit's lessons on his way, and still has its unit.
export const unitOfLesson = ({ story, course }, topicId) => story.units.find((u) => u.lessons.some((l) => l.id === topicId)) || story.units.find((u) => u.id === course?.course.placements[topicId]?.unit) || null;

// Where each row of a unit leads. A place that "what's next" points at opens that very step.
// The address of the page of all lessons with the panel of one step open (step: core/step.js nodeKey).
export const aboutHref = (courseId, step) => `#/c/${courseId}/path/${step}`;

export function unitLinks(view, unit) {
  const { story, n, courseId, E } = view;
  const at = story.current && story.current.unit === unit.id ? story.current : null;
  const here = (spot, fallback) => (at?.spot === spot ? n.href : fallback);
  const met = unit.lessons.filter((l) => metKcs(n.model, E, l.id).length);
  return {
    lesson: (l) => (l.unwritten ? `#/c/${courseId}` : at?.spot === 'lesson' && at.id === l.id ? n.href : `#/c/${courseId}/t/${l.id}`),
    practice: here('practice', met.length ? `#/practice/topic/${courseId}/${met[met.length - 1].id}` : null),
    project: `#/c/${courseId}/u/${unit.id}/project`,
    // one that is ready or begun is opened; any other is told about first, in its panel (views/pages/about.js)
    test: here('test', (['due', 'started'].includes(unitTestState(n.model, E, unit.id, todayIndex()).status) && testHrefFor(n, E, courseId, unit.id)) || aboutHref(courseId, `test:${unit.id}`)),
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

// The file the main card of home shows on its dark side, with how it comes to be there:
//   'mine'   the file the next lesson works on, as it stands in his folder
//   'start'  that file, as the next lesson starts it, when he has not made it yet
//   'so-far' the next thing works on no file (a lesson of theory, a recall, a test): the program he is building, as it
//            stands; report.py first, then tally.py
// null when there is nothing real to show. files: [{ name, text }] as useOwnFiles gives them.
export function peekOf(view, files, topics = {}) {
  const { n } = view;
  const topic = n.item?.kind === 'learn' ? topics[n.item.topic] : null;
  const name = topic && OWN_FILES.find((f) => holds(topic, f));
  const have = (f) => files.find((x) => x.name === f && x.text?.trim());
  if (name && have(name)) return { name, text: have(name).text, from: 'mine' };
  if (name) {
    const cell = (topic.screens || []).flatMap((sc) => sc.blocks || []).find((b) => b?.type === 'code_cell' && b.file === name && b.code?.trim());
    return cell ? { name, text: cell.code, from: 'start' } : null;
  }
  const own = (n.item?.kind === 'project' ? ['tally.py', 'report.py'] : OWN_FILES).map(have).find(Boolean);
  return own ? { name: own.name, text: own.text, from: 'so-far' } : null;
}
