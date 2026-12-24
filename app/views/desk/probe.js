// One question of "Know some of this already?" (app/views/placement.js) on the desk: the question as a test asks it, and
// how sure he is. A guess never skips a lesson, so he can say that it was one.
import { html } from '../../lib.js';
import { getContent } from '../../store.js';
import { isAnswered } from '../../core/items.js';
import { useCourseStory } from '../../looks/data.js';
import { useDesk, Frame } from './frame.js';
import { PaperQuestion } from './paper.js';

const SURE = [['sure', 'I am sure'], ['think', 'I think so'], ['guess', 'It is a guess']];

export function DeskProbe({ part, item, courseId, place, no, most, sure, onSure, onNext }) {
  const desk = useDesk(courseId);
  const { story } = useCourseStory(courseId);
  const said = isAnswered(item, part.answers[item.id]);
  const bar = { courseId, ask: false, place, up: { href: `#/c/${courseId}`, unit: story.title }, way: { label: 'The questions', words: `Question ${no}, ${most} at the most`, beads: Array.from({ length: most }, (_, i) => (i + 1 === no ? 'here' : i + 1 < no ? 'past' : 'ahead')) } };
  const words = {
    label: 'The question', ways: 'Go on', askable: false, testid: 'desk-words', title: no === 1 ? 'Know some of this already?' : 'What do you know already?', left: html`<a class="d-quiet d-back" href=${`#/c/${courseId}`} data-testid="placement-leave">Leave it</a>`,
    onward: { words: said ? 'Next question' : 'I don’t know this', onClick: onNext, testid: 'placement-next' },
  };
  const scene = { courseId, topicId: item.topic, at: no - 1, done: (i) => i < no - 1, L: { of: 'questions', name: 'What do you know already?', say: 'answered', steps: Array.from({ length: most }, (_, i) => ({ key: i, title: `Question ${i + 1}` })) } };
  return html`<${Frame} desk=${desk} bar=${bar} testid="placement" facts=${{ 'data-page': 'test', 'data-item': item.id }}>
    <${PaperQuestion} key=${item.id} part=${part} item=${item} desk=${desk} words=${words} scene=${scene} profiles=${getContent().courses.profiles}
      top=${no === 1 && html`<p class="d-block">A few questions, and no answers until the end. What you know well, you can skip. If you are guessing, say so: a guess never skips a lesson.</p>`}>
      ${said && html`<div class="d-block d-sure" role="radiogroup" aria-label="How sure are you?">${SURE.map(([k, words]) => html`<button type="button" key=${k} class="d-option" role="radio" aria-checked=${sure === k} data-testid=${`sure-${k}`} onClick=${() => onSure(k)}>${words}</button>`)}</div>`}
    </${PaperQuestion}>
  </${Frame}>`;
}
