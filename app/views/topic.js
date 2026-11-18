import { html, useEffect, useRef, useMemo, Md, Icon } from '../lib.js';
import { emitMany, useStore, setSetting, setNote, getState } from '../store.js';
import { reanchor, placeBridges } from '../core/migrate.js';
import { lessonLayout, finishEvents } from '../core/lesson.js';
import { lessonNumber, routeTopics } from '../core/next.js';
import { Block, BridgeBlock } from './lesson.js';
import { useCourse } from './course.js';
import { setCtx } from './tutor.js';
import { practiceCount, NextLink } from './runner.js';
import { go } from '../learner.js';

export function bridgesFor(derived, topic, migration) {
  const blocks = new Set((topic.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.id))));
  return Object.values(derived.bridges).map((br) => ({ ...br, id: br.block.id, anchor: br.anchor?.block ? br.anchor : migration ? reanchor(br.block.anchor, migration) : null }))
    .filter((br) => br.anchor && (br.anchor.topic === topic.id || blocks.has(br.anchor.block)));
}

function useBeatCtx(beat) {
  const ref = useRef();
  useEffect(() => {
    if (!beat || !ref.current) return undefined;
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setCtx({ beat: beat.id, beatTitle: beat.title, layer: beat.part, block: null, blockIndex: -1 }); }, { rootMargin: '-25% 0px -65% 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [beat?.id]);
  return ref;
}

function Blocks({ list, beat, topic, bridges }) {
  const ids = new Set(list.map((x) => x.id));
  const mine = bridges.filter((b) => ids.has(b.anchor.block));
  const byId = Object.fromEntries(list.map((x) => [x.id, x]));
  const brById = Object.fromEntries(mine.map((b) => [b.id, b]));
  const index = (id) => beat?.blocks.findIndex((x) => x.id === id) ?? -1;
  return html`${placeBridges(list, mine).filter((x) => !x.orphan).map((x) => (x.kind === 'block'
    ? html`<div class="block-wrap" key=${x.id} id=${x.id} data-block-id=${x.id} data-block-index=${index(x.id)} data-content><${Block} block=${byId[x.id].block} topic=${topic} layer=${beat?.part} /></div>`
    : html`<${BridgeBlock} key=${x.id} br=${brById[x.id]} topic=${topic} layer=${beat?.part} />`))}`;
}

function MdItem({ item, beat, topic, bridges }) {
  const mine = bridges.filter((b) => b.anchor.block === item.id && b.status !== 'reverted');
  const index = beat?.blocks.findIndex((x) => x.id === item.id) ?? -1;
  return html`<div class="block-wrap" id=${item.id} data-block-id=${item.id} data-block-index=${index} data-content><${Md} src=${item.md} /></div>${mine.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${beat?.part} />`)}`;
}

function Section({ title, children, beat, cls }) {
  return html`<section class=${`ls ${cls || ''}`}>${title && html`<h2 class="ls-h">${title}</h2>`}${children}</section>`;
}

function Deeper({ d, topic, bridges, lessonBeat }) {
  const ref = useBeatCtx(d.beat);
  return html`<details class="deeper-item" ref=${ref} data-beat=${d.beat?.id} data-beat-title=${d.beat?.title}>
    <summary>${d.title}</summary>
    <div class="deeper-body">${d.md ? html`<${MdItem} item=${d} beat=${lessonBeat} topic=${topic} bridges=${bridges} />` : html`<${Blocks} list=${d.blocks} beat=${d.beat} topic=${topic} bridges=${bridges} />`}</div>
  </details>`;
}

export function LessonPage({ courseId, topicId }) {
  const c = useCourse(courseId);
  const { derived, content, state } = useStore();
  const topic = c?.atlas[topicId];
  const L = useMemo(() => (topic && topic.status !== 'stub' ? lessonLayout(topic) : null), [topic]);
  const mainRef = useBeatCtx(L?.beat);
  useEffect(() => { if (c && state.settings.course !== courseId) setSetting('course', courseId); }, [courseId]);
  useEffect(() => setCtx({ topic: topicId, course: courseId, layer: null, beat: L?.beat?.id || null, beatTitle: L?.beat?.title || '', block: null, section: topic ? topic.title : topicId, selection: '', blockIndex: -1 }), [topicId]);
  useEffect(() => {
    const h = (e) => { const key = `${topicId}:${e.detail.beat}`; const prev = getState().notes[key]?.text; setNote(key, `${prev ? `${prev}\n\n` : ''}> ${e.detail.quote}`, { topic: topicId, beat: e.detail.beat, title: topic?.title }); };
    window.addEventListener('adhy:note', h);
    return () => window.removeEventListener('adhy:note', h);
  }, [topicId]);
  if (!c || !c.course.placements[topicId]) return html`<div class="page v2-page narrow"><p>We couldn't find that lesson. <a href="#/">Go home</a></p></div>`;
  const model = derived.models[courseId];
  const head = html`<a class="back" href=${`#/c/${courseId}`}><${Icon} name="back" size=${14} /> ${c.course.title}</a>`;
  if (!L) {
    const t = c.model.topics[topicId];
    return html`<div class="page v2-page narrow lesson-v2" data-testid="lesson-not-ready">${head}
      <h1 class="display">${t?.title || topicId}</h1>
      <p class="lede">This lesson isn't written yet. It's being prepared and shows up here when it's ready.</p>
      ${t?.kcs?.length > 0 && html`<p class="small muted">It will cover:</p><ul class="plain-list">${t.kcs.map((k) => html`<li>${k.statement}</li>`)}</ul>`}
      <div class="cta-row"><${NextLink} courseId=${courseId} primary /></div></div>`;
  }
  const bridges = bridgesFor(derived, topic, c.migration);
  const known = new Set(L.beats.flatMap((b) => b.blocks.map((x) => x.id)));
  const orphans = bridges.filter((b) => !known.has(b.anchor.block));
  const n = practiceCount(courseId, topicId);
  const tp = derived.E.topics[topicId];
  const gap = (content.courses.queue?.summary?.gaps || []).some((g) => g.topic === topicId);
  const finish = () => {
    const evs = finishEvents(topic, { beats: tp?.beats || new Set(), parts: tp?.parts || new Set() });
    if (evs.length) emitMany(evs);
    go(courseId, n ? `#/practice/topic/${courseId}/${topicId}` : `#/next/${courseId}`);
  };
  const num = model ? lessonNumber(model, topicId) : null;
  const total = model ? routeTopics(model).length : null;
  const one = (x) => (x ? (x.md ? [] : [x]) : []);
  return html`<div class="page v2-page lesson-v2" data-testid="lesson" data-topic=${topicId}>
    ${head}
    <header class="v2-head"><p class="kicker">${num && total ? `Topic ${num} of ${total} · ` : ''}${topic.est_min} min</p><h1 class="display">${topic.title}</h1></header>
    ${gap && html`<p class="heads-up small" data-testid="heads-up"><${Icon} name="shield" size=${14} /> Parts of this lesson are still being double-checked. If something looks off, raise a doubt.</p>`}
    <main class="lesson-col" data-askable>
      <div ref=${mainRef} data-beat=${L.beat?.id} data-beat-title=${L.beat?.title}>
        <${Section} cls="answer">${L.answer?.md ? html`<${MdItem} item=${L.answer} beat=${L.beat} topic=${topic} bridges=${bridges} />` : html`<${Blocks} list=${one(L.answer)} beat=${L.beat} topic=${topic} bridges=${bridges} />`}</${Section}>
        ${L.example && html`<${Section} title="Example">${L.example.md ? html`<${MdItem} item=${L.example} beat=${L.beat} topic=${topic} bridges=${bridges} />` : html`<${Blocks} list=${[L.example]} beat=${L.beat} topic=${topic} bridges=${bridges} />`}</${Section}>`}
        ${(L.how.length > 0 || L.visual) && html`<${Section} title="How it works">
          ${L.v2 ? L.how.map((h) => html`<${MdItem} item=${h} beat=${L.beat} topic=${topic} bridges=${bridges} />`) : html`<${Blocks} list=${L.how} beat=${L.beat} topic=${topic} bridges=${bridges} />`}
          ${L.visual && html`<${Blocks} list=${[L.visual]} beat=${L.beat} topic=${topic} bridges=${bridges} />`}</${Section}>`}
        ${L.check && html`<${Section} title="Quick check" cls="check"><${Blocks} list=${[L.check]} beat=${L.beat} topic=${topic} bridges=${bridges} /></${Section}>`}
      </div>
      ${L.deeper.length > 0 && html`<details class="go-deeper" data-testid="go-deeper"><summary>Go deeper</summary><div class="deeper-list">${L.deeper.map((d) => html`<${Deeper} key=${d.id} d=${d} topic=${topic} bridges=${bridges} lessonBeat=${L.beat} />`)}</div></details>`}
      ${orphans.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${L.beat?.part} />`)}
    </main>
    <footer class="lesson-end">
      <button class="btn primary big" data-testid="lesson-practice" onClick=${finish}>${n ? `Practice · ${n} problem${n === 1 ? '' : 's'}` : 'Done · what’s next'}</button>
      <a class="btn ghost" data-testid="save-leave" href="#/">Save and leave</a>
    </footer>
  </div>`;
}
