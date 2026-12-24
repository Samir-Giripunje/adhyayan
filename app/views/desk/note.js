// A page of the desk with nothing to do on it: something is not there yet, or there is nothing left to do. A few plain
// words, the unit and how far he is in it, and one way on. And the moment while a page is fetched.
import { html } from '../../lib.js';
import { useCourseStory } from '../../looks/data.js';
import { nextWay, wayTo } from './ways.js';
import { useDesk, Frame } from './frame.js';
import { useFacts } from './task.js';
import { Ending } from './ending.js';

// says: paragraphs · onward: what else than the next thing on his path
export const Note = ({ courseId, topicId = null, place, title, says, onward = null, others = [], testid, children, facts }) => {
  const next = nextWay(courseId);
  return html`<${Ending} courseId=${courseId} topicId=${topicId} place=${place} title=${title} says=${says} label=${place.name} testid=${testid} facts=${{ 'data-done': null, ...facts }}
    onward=${onward || wayTo(courseId, next.label, next.href, 'result-next')} others=${others}>${children}</${Ending}>`;
};

export function Waiting({ courseId, place, words }) {
  const desk = useDesk(courseId);
  const { story } = useCourseStory(courseId);
  useFacts(desk, 'wait', { 'data-words-only': true });
  return html`<${Frame} desk=${desk} testid="page-loading" facts=${{ 'data-page': 'waiting' }} bar=${{ courseId, ask: false, place, up: { href: `#/c/${courseId}`, unit: story.title } }}>
    <p class="d-waiting" role="status">${words}</p>
  </${Frame}>`;
}
