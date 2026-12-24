// A unit's final project, the moment the learner does it alone, and the last page a course may have after it. Both stand on
// the desk (app/views/desk/project.js).
import { html, useEffect } from '../lib.js';
import { useStore, getDraft } from '../store.js';
import { projectKey, projectState, answerSeen } from '../core/project.js';
import { setCtx } from './tutor.js';
import { Nowhere } from './chrome/nowhere.js';
import { DeskProject, DeskLastPage } from './desk/project.js';

export function ProjectPage({ courseId, unitId }) {
  const { content, derived } = useStore();
  const c = content.courses.courses[courseId];
  const model = derived.models[courseId];
  if (!c?.units?.[unitId]?.capstone?.prompt_md || !model?.units[unitId]) return html`<${Nowhere} title="This project is not here">It may have left the course.</${Nowhere}>`;
  return html`<${DeskProject} courseId=${courseId} unitId=${unitId} c=${c} model=${model} E=${derived.E} />`;
}

// A few words after the work is over. Nothing to answer and nothing to press but the way back.
export function ProjectLastPage({ courseId, unitId }) {
  const { content, derived } = useStore();
  const c = content.courses.courses[courseId];
  const capstone = c?.units?.[unitId]?.capstone;
  const ready = !!capstone?.closing_md && !!derived.models[courseId]?.units[unitId]
    && projectState(derived.E, courseId, unitId) === 'done' && answerSeen(capstone, getDraft(projectKey(courseId, unitId)));
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: 'The last page', selection: '' }), [courseId, unitId]);
  // too early (or no such page): the project is where to be
  useEffect(() => { if (!ready) location.replace(`#/c/${courseId}/u/${unitId}/project`); else window.scrollTo(0, 0); }, [ready]);
  if (!ready) return null;
  return html`<${DeskLastPage} courseId=${courseId} unitId=${unitId} c=${c} model=${derived.models[courseId]} />`;
}
