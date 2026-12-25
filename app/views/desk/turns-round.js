// The stops of a lesson that are no screens: the warm-up before it, the end of a part, and what to keep at the end.
import { html, Md, useState, useLayoutEffect } from '../../lib.js';
import { Ic, Key, Mark, Scene } from '../../looks/kit.js';
import { useStore } from '../../store.js';
import { sectionsOf, topicQuestions, answeredBank, bankItem } from '../../core/sections.js';
import { unmark } from '../../core/util.js';
import { Item } from './item.js';
import { Added } from './added.js';
import { Words, Block } from './words.js';
import { Question } from './question.js';
import { Showing } from './showing.js';

// To read on, one thing at a time. What it shows stands on the right while it is open.
const Deeper = ({ list, open, onOpen, ctx }) => html`<div class="d-block d-more-to-read" data-testid="go-deeper"><h3>If you want to know more</h3>${list.map((d) => html`<section key=${d.id} class="d-deeper" data-open=${open === d.id ? '' : undefined}>
    <button type="button" class="d-deeper-name" aria-expanded=${open === d.id} onClick=${() => onOpen(open === d.id ? null : d.id)}><${Ic} n=${open === d.id ? 'down' : 'right'} /><span>${d.title}</span></button>
    ${open === d.id && html`<${Item} id=${d.id} ...${ctx}><${Block} block=${{ type: 'prose', md: d.md }} /></${Item}>`}</section>`)}</div>`;

// Questions from old exams and interviews on this very lesson, where the course has some.
function AskedBefore({ courseId, topicId }) {
  const { content, state } = useStore();
  const rows = topicQuestions(sectionsOf(content, courseId), topicId);
  if (!rows.length) return null;
  const right = answeredBank(state.events);
  const fresh = rows.filter((r) => !right.has(bankItem(r.section, r.q, r.set).id)).length;
  const from = (r) => (r.set?.source?.year ? `${r.set.source.publisher || ''} ${r.set.source.year}`.trim() : r.set?.label || '');
  return html`<div class="d-block d-asked-before" data-testid="asked-before"><h3>Asked before</h3>
    <ul>${rows.slice(0, 3).map((r, i) => html`<li key=${i}>${unmark(r.q.stem_md)}${from(r) && html` <span class="d-soft">${from(r)}</span>`}</li>`)}</ul>
    <a class="d-link" data-testid="asked-practice" href=${`#/bank/${courseId}/topic/${topicId}/practice`}>Practise ${rows.length === 1 ? 'it' : `these ${rows.length}`}${fresh < rows.length ? `, ${fresh} new` : ''}</a></div>`;
}

// What to remember. First the question, when there is one: he answers it in his head, then looks.
function Keep({ block, open, onOpen, lit }) {
  return html`<div class="d-block d-keep" data-testid="desk-keep">
    ${block.ask && html`<p class="d-keep-ask" data-place=${open ? undefined : 'guess'}><${Md} inline src=${block.ask} /></p>`}
    ${!open ? html`<div class="d-ways"><${Key} name="hand" lit=${lit} place="answer" data-testid="keep-show" onClick=${onOpen}>Show the answer</${Key}><span class="d-soft">Say it to yourself first.</span></div>`
    : html`<ul>${(block.points || []).map((p, i) => html`<li key=${i}><${Md} inline src=${p} /></li>`)}</ul>
      ${block.pitfall && html`<div class="d-verdict" data-is="wait"><${Mark} is="bad" /><p><${Md} inline src=${block.pitfall} /></p></div>`}
      ${block.formula && html`<p><code>${block.formula}</code></p>`}`}
  </div>`;
}

const facts = (root, stage, move, done) => {
  const el = root.current;
  for (const k of ['data-running', 'data-end', 'data-right', 'data-just-done']) el.removeAttribute(k);
  for (const k of ['data-words-only', 'data-ready']) el.setAttribute(k, '');
  el.toggleAttribute('data-done', !!done);
  el.setAttribute('data-move', move);
  stage.follow(move);
};

export function TurnRound({ stop, les, L, topic, ctx, stage, root, back, onward, courseId, sample, orphans, away }) {
  const { kind } = stop;
  const recap = kind === 'part' ? stop.sit.recap : kind === 'keep' ? L.recap : null;
  const part = kind === 'part' ? stop.sit : null;
  const [opened, setOpened] = useState(() => !recap?.block?.ask || les.shown(part));
  const open = () => { setOpened(true); les.show(part); };
  const [reads, setReads] = useState(null); // what he reads on in, under the last words
  const more = kind === 'keep' ? L.deeper.find((d) => d.id === reads)?.visual : null;
  const asked = kind === 'recall' ? L.recall.find((r) => !les.recall(r.block) || les.recall(r.block).s === 'idle') : null;
  const complete = asked && les.recall(asked.block)?.v != null && String(les.recall(asked.block).v).length > 0;
  const move = recap && !opened ? 'answer' : asked ? (complete ? 'answer' : 'guess') : 'next';
  useLayoutEffect(() => facts(root, stage, move, kind !== 'recall' && move === 'next'));
  const title = kind === 'recall' ? 'From earlier lessons' : kind === 'part' ? `That was part ${stop.sit.n}` : 'What to keep';
  return html`<${Words} title=${title} back=${back} onward=${onward} lit=${move === 'next'} askable=${!sample} beat=${ctx.beat}>
      ${kind === 'recall' && html`<p class="d-block">A few questions to warm up. Nothing is marked, and you can go on whenever you like.</p>
        ${L.recall.map((r) => html`<${Item} key=${r.id} id=${r.id} ...${ctx}><${Question} block=${r.block} rec=${les.recall(r.block)} guess onChange=${(x) => les.setRecall(r.block, x)} asked=${asked === r && move === 'guess'} lit=${asked === r && move === 'answer'} /></${Item}>`)}`}
      ${recap && html`<${Item} id=${recap.id} ...${ctx}><${Keep} block=${recap.block} open=${opened} onOpen=${open} lit=${move === 'answer'} /></${Item}>`}
      ${kind === 'part' && opened && html`<p class="d-block">Next comes ${stop.next.title ? html`<b>${stop.next.title}</b>` : `part ${stop.next.n}`}.</p>
        <p class="d-block d-rest-here">This is a good place to stop, if you like. ${sample ? '' : 'Everything is kept, and the lesson opens again right here.'} <a class="d-link" href=${away} data-testid="desk-stop-here">Stop here for now</a></p>`}
      ${kind === 'keep' && opened && html`
        ${!recap && html`<p class="d-block">That is the whole lesson.</p>`}
        ${L.deeper.length > 0 && html`<${Deeper} list=${L.deeper} open=${reads} onOpen=${setReads} ctx=${ctx} />`}
        ${!sample && html`<${AskedBefore} courseId=${courseId} topicId=${topic.id} />`}
        ${orphans.map((br) => html`<${Added} key=${br.id} br=${br} topic=${topic} layer=${L.beat?.part} />`)}`}
    </${Words}>
    <div class="d-seam" aria-hidden="true"></div>
    ${more ? html`<${Showing} key=${more.id} id="deeper" entries=${[more]} les=${les} topic=${topic} ctx=${ctx} sample=${sample} />` : html`<${Scene} of="beside" L=${L} at=${kind === 'recall' ? -1 : kind === 'part' ? stop.sit.to + 1 : L.steps.length} done=${(i) => les.isDone(L.steps[i])} end=${kind === 'keep'} test=${kind === 'recall'} courseId=${courseId} topicId=${topic.id} />`}`;
}
