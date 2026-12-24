// After the work: what came of it. On the left in words, with the one way on; on the right every answer with its sign,
// and each of them opens, so he can look again at the question and at why it is so. The end of a practice, of a quick
// check, of a part of a test and of the test: the same page, on the desk he worked at.
import { html, Md, useState } from '../../lib.js';
import { Ic, Key, Mark, Num, Scene, Surface, on } from '../../looks/kit.js';
import { useCourseStory, unitOfLesson } from '../../looks/data.js';
import { useDesk, Frame } from './frame.js';
import { Words, Block } from './words.js';
import { Seam, useFacts } from './task.js';

function Row({ r, i }) {
  const [open, setOpen] = useState(!!r.open);
  return html`<li class="d-answered" style=${`--i:${i}`} data-is=${r.is} data-topic=${r.topic} data-group=${r.group} data-testid=${r.testid || 'desk-answered'}>
    ${r.no ? html`<${Num} ...${r.no} />` : html`<${Mark} is=${r.is} />`}<div class="d-answered-says"><h3><${Md} inline src=${r.title} /></h3>${r.say && html`<p class="d-soft"><${Md} inline src=${r.say} /></p>`}</div>
    ${r.key && html`<${Key} class="d-small" name="visit" lit=${r.key.lit} place=${r.key.lit ? 'answer' : undefined} href=${r.key.href} onClick=${r.key.onClick} data-testid=${r.key.testid}>${r.key.words}</${Key}>`}
    ${r.other && html`<a class="d-link" href=${r.other.href} data-testid=${r.other.testid}>${r.other.words}</a>`}
    ${r.more && html`<button type="button" class="d-quiet d-see" aria-expanded=${open} data-testid="desk-see" onClick=${() => setOpen(!open)}>${open ? 'Close' : 'See it'}<${Ic} n=${open ? 'up' : 'down'} /></button>`}
    ${open && html`<div class="d-answered-more">${r.more()}</div>`}
  </li>`;
}

// The right side: a row for each. r: { id, is, no: a number instead of the sign, title, say, key, other: a quieter way, more, open: from the start }
export const Answers = ({ name, rows }) => html`<div class="d-desk" data-shows="answers"><${Surface} name="answers" aria-label=${name} data-testid="answers">
  <h2 class="d-answers-name"><${Ic} n="box" />${name}</h2><ol class="d-said">${rows.map((r, i) => html`<${Row} key=${r.id} r=${r} i=${i} />`)}</ol>
</${Surface}></div>`;

// The question once more, and how it is worked out.
export const Again = ({ item, children }) => html`<${Md} class="d-block" src=${item.prompt_md} />
  ${item.code && !['code', 'debug'].includes(item.kind) && !item.prompt_md.includes(item.code.trim()) && html`<${Block} block=${{ type: 'code', lang: 'python', kind: 'python', code: item.code.trimEnd() }} />`}
  ${children}${item.solution_md && html`<h4 class="d-block-name">How it goes</h4><${Md} class="d-block" src=${item.solution_md} />`}`;

// place: what the bar says · kicker, title: the heading · says: paragraphs (markdown, or drawn already)
// visits: [{ title, say, words, href, onClick, more: [another way] }], what is worth going back to · onward: the lit way on
// others: [{ words, href, onClick, testid }], quieter ways; the first stands at the foot
// scene: { steps: [{ key, title }], at: how many are done (all, when it is not said), end, made: his own file it is about }, when there are no answers: drawn by the look
//   (neither: the lessons of the unit) · move: 'next', the way on is lit; 'answer', a key of the page is; 'guess', none
// answers: [{ key, is: 'ok' | 'ne' | 'wait', title, say, key?: a way to the lesson, more?: () => what opens }] · name: what the list is
export function Ending({ courseId, topicId, place, kicker, title, says = [], visits = [], onward, others = [], answers = [], name = 'Your answers', scene = null, children, facts, visitsName = 'Worth a second visit', testid = 'result', label = 'What came of it', move = 'next' }) {
  const desk = useDesk(courseId);
  const view = useCourseStory(courseId);
  const { story } = view;
  const unit = unitOfLesson(view, topicId);
  const around = (unit || story.units[0])?.lessons || []; // with nothing of its own to show: the unit, and how far he is
  const lit = move === 'next';
  useFacts(desk, move, { 'data-done': true, 'data-words-only': !answers.length, ...facts });
  // two long names do not fit side by side at the foot: then the quiet one stands among the others
  const foot = others.length > 0 && String(others[0].words).length + String(onward.words).length <= 48;
  const first = foot ? others[0] : null;
  const rest = foot ? others.slice(1) : others;
  const quiet = (o, foot) => html`<a class=${foot ? 'd-quiet d-back' : 'd-link'} href=${o.href} onClick=${o.onClick} data-testid=${o.testid}>${o.words}</a>`;
  const bar = { courseId, topicId, ask: true, place, up: { href: unit ? `#/c/${courseId}/u/${unit.id}` : `#/c/${courseId}`, unit: unit ? unit.title.split(':')[0] : story.title, n: unit?.n } };
  return html`<${Frame} desk=${desk} bar=${bar} testid=${testid} facts=${{ 'data-page': 'ending' }}>
    <${Words} title=${html`<span data-testid="score">${title}</span>`} kicker=${kicker} label=${label} ways="Go on" askable=${false} lit=${lit} asked=${move === 'guess'} onward=${onward} left=${first ? quiet(first, true) : html`<span></span>`}>
      ${says.filter(Boolean).map((s, i) => (typeof s === 'string' ? html`<${Md} key=${i} class="d-block" src=${s} />` : html`<div key=${i} class="d-block">${s}</div>`))}
      ${visits.length > 0 && html`<h2 class="d-block-name">${visitsName}</h2><ul class="d-visits" data-testid="revisit">${visits.map((v) => html`<li key=${v.href}><p><b>${v.title}.</b> ${v.say && html`<${Md} inline src=${v.say} />`}</p><span class="d-visit-ways"><a class="d-link" href=${v.href} onClick=${v.onClick} data-testid="revisit-link">${v.words}</a>${(v.more || []).map((o) => quiet(o))}</span></li>`)}</ul>`}
      ${children}
      ${rest.length > 0 && html`<p class="d-block d-more-ways">${rest.map((o) => quiet(o))}</p>`}
    </${Words}><${Seam} />
    ${answers.length > 0 && html`<${Answers} name=${name} rows=${answers} />`}
    ${!answers.length && (scene ? html`<${Scene} of="beside" courseId=${courseId} topicId=${topicId} made=${scene.made} L=${{ of: 'parts', name: scene.name || place?.name, steps: scene.steps }} at=${scene.at ?? scene.steps.length} done=${(i) => i < (scene.at ?? scene.steps.length)} end=${scene.end} />`
    : around.length > 0 && html`<${Scene} of="beside" courseId=${courseId} topicId=${topicId} L=${{ of: 'lessons', name: unit ? unit.title.split(':')[0] : story.title, steps: around.map((l) => ({ key: l.id, title: l.title })) }} at=${around.findIndex((l) => l.id === topicId)} done=${(i) => around[i]?.lamp === 1} />`)}
  </${Frame}>`;
}
