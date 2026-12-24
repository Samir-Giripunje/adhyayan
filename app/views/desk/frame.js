// The page every desk stands on: the ground with its light, the bar, the guide, and in between whatever is worked on (a
// lesson, a practice task, a test, the unit's project). It stays while what stands on it changes, so nothing jumps and
// the guide flies from one place to the next. One page for both looks (app/looks/README.md).
import { html, useEffect, useRef } from '../../lib.js';
import { getContent, useStore } from '../../store.js';
import { warmUp } from '../../py.js';
import { openCourse } from '../../py-open.js';
import { useLight } from '../../looks/theme.js';
import { useLook } from '../../looks/kit.js';
import { useStage, turnTo } from './stage.js';
import { Bar } from './bar.js';

// → { look, light, root, api, stage, plain }   api: the editor in front (editor.js), kept over a change of look
export function useDesk(courseId) {
  const look = useLook();
  const { state } = useStore();
  const light = useLight();
  const root = useRef();
  const api = useRef(null);
  const stage = useStage(root, { look, light });
  useEffect(() => { openCourse(getContent().courses, courseId).then(() => warmUp()); return () => { openCourse(getContent().courses, null); }; }, []);
  useEffect(() => { const was = document.title; return () => { document.title = was; }; }, []);
  return { look, light, root, api, stage, plain: !!state.settings?.plain };
}

// Is this unit on the desk? The unit's file says it ("page": "desk"); every other unit keeps the pages it had.
export const onDesk = (course, unitId) => course?.units?.[unitId]?.page === 'desk';
export const topicOnDesk = (course, topicId) => onDesk(course, course?.course?.placements?.[topicId]?.unit);

// bar: what the bar shows (bar.js). facts: data-… attributes that say what page this is.
export function Frame({ desk, bar, facts, children, testid = 'desk' }) {
  const { look, light, root, api, stage } = desk;
  return html`<main class="d-page" ref=${root} data-desk data-time=${light} data-testid=${testid} ...${facts}>
    <i class="d-ground" aria-hidden="true"><i data-light></i></i>
    <${Bar} ...${bar} look=${look} plain=${desk.plain} onLook=${(id) => turnTo(id, { host: root.current, editor: api.current, from: stage.flameOf(id) })} />
    ${children}
    <div class="d-guide" aria-hidden="true">${look.guide && !desk.plain && html`<${look.guide.Drawn} />`}</div>
  </main>`;
}
