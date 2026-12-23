// The stops of a lesson that are no screens: the warm-up before it, the end of a part, and what to keep at the end.
import { html, Md, useState, useLayoutEffect } from '../../lib.js';
import { Key, Mark, Scene } from '../../looks/kit.js';
import { Item } from '../flow.js';
import { Deeper } from '../topic.js';
import { AskedBefore } from '../section.js';
import { BridgeBlock } from '../lesson.js';
import { Words } from './words.js';
import { Question } from './question.js';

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
  const name = kind === 'part' ? `part-${stop.sit.n}` : 'end';
  const [opened, setOpened] = useState(() => !recap?.block?.ask || les.shown(name));
  const open = () => { setOpened(true); les.show(name); };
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
        ${L.deeper.length > 0 && html`<div class="d-block d-more-to-read"><h3>If you want to know more</h3>${L.deeper.map((d) => html`<${Deeper} key=${d.id} d=${d} topic=${topic} bridges=${ctx.bridges} lessonBeat=${L.beat} />`)}</div>`}
        ${!sample && html`<${AskedBefore} courseId=${courseId} topicId=${topic.id} />`}
        ${orphans.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${L.beat?.part} />`)}`}
    </${Words}>
    <div class="d-seam" aria-hidden="true"></div>
    <${Scene} of="beside" L=${L} at=${kind === 'recall' ? -1 : kind === 'part' ? stop.sit.to + 1 : L.steps.length} done=${(i) => les.isDone(L.steps[i])} end=${kind === 'keep'} courseId=${courseId} topicId=${topic.id} />`;
}
