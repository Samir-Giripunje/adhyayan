import { html, useEffect, useLayoutEffect, useRef, useMemo, Md, Icon, cx } from '../lib.js';
import { emitMany, useStore, setSetting, setNote, getState, setReadOnly } from '../store.js';
import { reanchor, reanchorBlock, placeBridges } from '../core/migrate.js';
import { lessonLayout, finishEvents, readingMinutes } from '../core/lesson.js';
import { lessonNumber, routeTopics } from '../core/next.js';
import { ShortTag } from './more.js';
import { Block, BridgeBlock } from './lesson.js';
import { blockKind, joinsAbove } from '../core/codekind.js';
import { useCourse } from './course.js';
import { setCtx, setCheckMode } from './tutor.js';
import { go, practiceCount, onwardFrom } from '../learner.js';
import { useLessons, stateOf, LessonState } from './generate.js';
import { AskedBefore } from './section.js';
import { StepBar } from './stepbar.js';
import { Button, Card, Chip, Tag, EmptyState, Loading, Skeleton, SkeletonText } from './kit.js';
import { FlowLesson } from './flow.js';
import { LessonDesk } from './desk/page.js';
import { ScreenLesson } from './screens.js';
import { hashOf } from '../core/util.js';

export function bridgesFor(derived, topic, migration, moved = null) {
  const blocks = new Set((topic.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.id))));
  const place = (a) => (a && !blocks.has(a.block) ? reanchorBlock(a, moved) : a);
  return Object.values(derived.bridges).map((br) => ({ ...br, id: br.block.id, anchor: place(br.anchor?.block ? br.anchor : migration ? reanchor(br.block.anchor, migration) : null) }))
    .filter((br) => br.anchor && (br.anchor.topic === topic.id || blocks.has(br.anchor.block)));
}

export function useBeatCtx(beat) {
  const ref = useRef();
  useEffect(() => {
    if (!beat || !ref.current) return undefined;
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setCtx({ beat: beat.id, beatTitle: beat.title, layer: beat.part, block: null, blockIndex: -1 }); }, { rootMargin: '-25% 0px -65% 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [beat?.id]);
  return ref;
}

function Blocks({ list, beat, topic, bridges, visual }) {
  const ids = new Set(list.map((x) => x.id));
  const mine = bridges.filter((b) => ids.has(b.anchor.block));
  const byId = Object.fromEntries(list.map((x) => [x.id, x]));
  const brById = Object.fromEntries(mine.map((b) => [b.id, b]));
  const index = (id) => beat?.blocks.findIndex((x) => x.id === id) ?? -1;
  const shown = list.map((x) => x.block);
  const at = (id) => list.findIndex((x) => x.id === id);
  return html`${placeBridges(list, mine).filter((x) => !x.orphan).map((x) => (x.kind === 'block'
    ? html`<div class=${cx('block-wrap', joinsAbove(shown, at(x.id)) && 'is-joined')} key=${x.id} id=${x.id} data-block-id=${x.id} data-block-index=${index(x.id)} data-content><${Block} block=${byId[x.id].block} topic=${topic} layer=${beat?.part} visual=${visual} role=${blockKind(shown, at(x.id))} /></div>`
    : html`<${BridgeBlock} key=${x.id} br=${brById[x.id]} topic=${topic} layer=${beat?.part} />`))}`;
}

function MdItem({ item, beat, topic, bridges }) {
  const mine = bridges.filter((b) => b.anchor.block === item.id && b.status !== 'reverted');
  const index = beat?.blocks.findIndex((x) => x.id === item.id) ?? -1;
  return html`<div class="block-wrap" id=${item.id} data-block-id=${item.id} data-block-index=${index} data-content><${Md} src=${item.md} /></div>${mine.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${beat?.part} />`)}`;
}

// A part of the lesson. The Example and the Quick check are kit Cards; the answer is the lesson's lit panel.
function Section({ title, children, cls, id, card, scope }) {
  const body = html`${title && html`<h2 class="ls-h">${title}</h2>`}${children}`;
  return card ? html`<${Card} as="section" class=${`ls ${cls || ''}`} id=${id}>${body}</${Card}>` : html`<section class=${`ls ${cls || ''}`} id=${id} data-diagram-scope=${scope ? '' : undefined}>${body}</section>`;
}

// Jump links for a long lesson: Example · How it works · Check.
function Jumps({ L }) {
  const list = [L.example && ['ls-example', 'Example'], (L.how.length > 0 || L.visual) && ['ls-how', 'How it works'], L.check && ['ls-check', 'Check']].filter(Boolean);
  if (list.length < 2) return null;
  const jump = (e, id) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return html`<nav class="jumps" aria-label="In this lesson">${list.map(([id, label]) => html`<${Chip} href=${`#${id}`} onClick=${(e) => jump(e, id)}>${label}</${Chip}>`)}</nav>`;
}

export function Deeper({ d, topic, bridges, lessonBeat }) {
  const ref = useBeatCtx(d.beat);
  return html`<details class="deeper-item" ref=${ref} data-beat=${d.beat?.id} data-beat-title=${d.beat?.title}>
    <summary>${d.title}</summary>
    <div class="deeper-body" data-diagram-scope>${d.md ? html`<${MdItem} item=${d} beat=${lessonBeat} topic=${topic} bridges=${bridges} />` : html`<${Blocks} list=${d.blocks} beat=${d.beat} topic=${topic} bridges=${bridges} />`}
      ${d.visual && html`<${Blocks} list=${[d.visual]} beat=${lessonBeat} topic=${topic} bridges=${bridges} visual />`}</div>
  </details>`;
}

function useSampleMode(on) {
  useLayoutEffect(() => {
    if (!on) return undefined;
    setReadOnly(true);
    setCheckMode(true);
    return () => { setReadOnly(false); setCheckMode(false); };
  }, [on]);
}

// stop: where in the lesson the address points, for a lesson on the desk (app/views/desk/page.js)
export function LessonPage({ courseId, topicId, stop, sample = false }) {
  const c = useCourse(courseId);
  const { derived, content, state } = useStore();
  const topic = c?.atlas[topicId];
  const L = useMemo(() => (topic && topic.status !== 'stub' ? lessonLayout(topic) : null), [topic]);
  const mainRef = useBeatCtx(L?.beat);
  useSampleMode(sample);
  const lessons = useLessons(!sample && c?.course.placements[topicId] && !L ? courseId : null);
  useEffect(() => { if (!sample && c && state.settings.course !== courseId) setSetting('course', courseId); }, [courseId]);
  useEffect(() => setCtx({ topic: topicId, course: courseId, layer: null, beat: L?.beat?.id || null, beatTitle: L?.beat?.title || '', block: null, section: topic ? topic.title : topicId, selection: '', blockIndex: -1 }), [topicId]);
  useEffect(() => {
    if (sample) return undefined;
    const h = (e) => { const key = `${topicId}:${e.detail.beat}`; const prev = getState().notes[key]?.text; setNote(key, `${prev ? `${prev}\n\n` : ''}> ${e.detail.quote}`, { topic: topicId, beat: e.detail.beat, title: topic?.title }); };
    window.addEventListener('adhy:note', h);
    return () => window.removeEventListener('adhy:note', h);
  }, [topicId]);
  if (!c || !c.course.placements[topicId]) return html`<div class="page v2-page narrow"><${EmptyState} title="We couldn't find that lesson" action=${html`<${Button} href="#/">Go home</${Button}>`} /></div>`;
  const model = derived.models[courseId];
  const preview = `#/preview/${courseId}`;
  const head = html`<a class="back" href=${sample ? preview : `#/c/${courseId}`}><${Icon} name="back" size=${14} /> ${c.course.title}</a>`;
  if (!L) {
    const t = c.model.topics[topicId];
    return html`<div class="page v2-page narrow lesson-v2" data-testid="lesson-not-ready">${head}
      <h1 class="display" data-vt=${`lesson:${topicId}`}>${t?.title || topicId}</h1>
      <p class="lede">This lesson isn't written yet. ${sample ? 'It shows up here when it is ready.' : 'Once it is written, it opens right here.'}</p>
      ${!sample && html`<div class="not-ready-state"><${LessonState} courseId=${courseId} id=${topicId} state=${stateOf(lessons, topicId)} /></div>`}
      ${!sample && ['writing', 'ready', 'queued'].includes(stateOf(lessons, topicId)) && html`<${Loading} label="This lesson is being written" class="lesson-skel" testid="lesson-writing"><${Skeleton} class="skel-hero" /><${SkeletonText} lines=${4} /><div class="skel-card"><${Skeleton} w="30%" /><${SkeletonText} lines=${3} /></div></${Loading}>`}
      ${t?.kcs?.length > 0 && html`<p class="small muted">It will cover:</p><ul class="plain-list">${t.kcs.map((k) => html`<li><${Md} inline src=${k.statement} /></li>`)}</ul>`}
      <div class="cta-row">${sample ? html`<${Button} variant="primary" size="lg" href=${preview}>See the course</${Button}>` : html`<${Button} variant="primary" size="lg" data-testid="not-ready-back" href=${`#/c/${courseId}`}>Back to your course</${Button}>`}</div></div>`;
  }
  const bridges = sample ? [] : bridgesFor(derived, topic, c.migration, c.reanchor);
  const known = new Set(L.beats.flatMap((b) => b.blocks.map((x) => x.id)));
  const orphans = bridges.filter((b) => !known.has(b.anchor.block));
  const n = sample ? 0 : practiceCount(courseId, topicId);
  const tp = derived.E.topics[topicId];
  const gap = (content.courses.queue?.summary?.gaps || []).some((g) => g.topic === topicId);
  // Going to practice from the middle is fine, but what was not reached stays unread (`whole` false).
  const finish = (whole, to) => {
    const evs = whole === false ? [] : finishEvents(topic, { beats: tp?.beats || new Set(), parts: tp?.parts || new Set() });
    if (evs.length) emitMany(evs);
    go(courseId, to || (n ? `#/practice/topic/${courseId}/${topicId}` : (model && onwardFrom(courseId, topicId).ahead?.href) || `#/next/${courseId}`));
  };
  const num = model ? lessonNumber(model, topicId) : null;
  const total = model ? routeTopics(model).length : null;
  const one = (x) => (x ? (x.md ? [] : [x]) : []);
  // a flow lesson says how long the lesson itself takes to read and do (est_min also counts the practice after it); a
  // screen lesson shows its est_min, the figure the course page, the unit and the planner use for the topic (its own
  // reading time is only the fallback, and the lint holds est_min near it: L19)
  const minutes = L?.screens && Number.isInteger(topic.est_min) ? topic.est_min : readingMinutes(topic);
  const place = sample ? 'Sample lesson · ' : num && total ? `Topic ${num} of ${total} · ` : model && !model.route.has(topicId) ? 'Optional lesson · ' : '';
  const meta = `${place}about ${minutes} min`;
  const short = topic.edition === 'short' && html`<p class="short-note small"><${ShortTag} /> <span class="muted">The fuller lesson is being written. What you do here counts.</span></p>`;
  const notes = html`${short}${sample && html`<p class="sample-note small" data-testid="sample-note"><${Icon} name="eye" size=${14} /> A look inside this course. Nothing here is saved, and the course doesn't start until you choose to.</p>`}
    ${gap && html`<p class="heads-up small" data-testid="heads-up"><${Icon} name="shield" size=${14} /> Parts of this lesson are still being double-checked. If something looks off, raise a doubt.</p>`}`;
  // A unit whose lessons were written for the desk says so in its file ("page": "desk"); every other lesson stays where it was.
  if (L.screens && c.units?.[c.course.placements[topicId].unit]?.page === 'desk') {
    const end = () => { if (sample) { location.hash = preview; return; } finish(true, `#/lamp/${courseId}/${topicId}`); };
    return html`<${LessonDesk} key=${`${courseId}:${topicId}:${hashOf([topic.format, topic.recall, topic.screens])}`} courseId=${courseId} courseTitle=${c.course.title} topicId=${topicId} topic=${topic} L=${L} sample=${sample} bridges=${bridges} orphans=${orphans}
      wanted=${stop} base=${sample ? `#/sample/${courseId}/${topicId}` : `#/c/${courseId}/t/${topicId}`} notes=${short || sample || gap ? notes : null} finish=${end} finished=${!!tp?.beats?.has(L.beat?.id)} carriedSigs=${c.reanchor?.cells?.[topicId]} />`;
  }
  if (L.screens) {
    return html`<${ScreenLesson} key=${`${courseId}:${topicId}:${hashOf([topic.format, topic.recall, topic.screens])}`} courseId=${courseId} courseTitle=${c.course.title} topicId=${topicId} topic=${topic} L=${L} sample=${sample} bridges=${bridges} orphans=${orphans}
      head=${head} meta=${meta} notes=${notes} n=${n} finish=${finish} finished=${!!tp?.beats?.has(L.beat?.id)} carriedSigs=${c.reanchor?.cells?.[topicId]} />`;
  }
  if (L.flow) {
    return html`<${FlowLesson} key=${`${courseId}:${topicId}:${hashOf([topic.hook, topic.flow])}`} courseId=${courseId} topicId=${topicId} topic=${topic} L=${L} sample=${sample} bridges=${bridges} orphans=${orphans}
      head=${head} meta=${meta} notes=${notes} n=${n} finish=${finish} finished=${!!tp?.beats?.has(L.beat?.id)} />`;
  }
  return html`<div class=${`page v2-page lesson-v2${sample ? ' sample' : ''}`} data-testid=${sample ? 'sample-lesson-page' : 'lesson'} data-topic=${topicId}>
    ${head}
    <header class="v2-head lesson-head"><p class="kicker"><${Tag}>Lesson</${Tag}> ${place}${topic.est_min} min</p><h1 class="display" data-vt=${`lesson:${topicId}`}>${topic.title}</h1><${Jumps} L=${L} /></header>
    ${short}
    ${sample && html`<p class="sample-note small" data-testid="sample-note"><${Icon} name="eye" size=${14} /> A look inside this course. Nothing here is saved, and the course doesn't start until you choose to.</p>`}
    ${gap && html`<p class="heads-up small" data-testid="heads-up"><${Icon} name="shield" size=${14} /> Parts of this lesson are still being double-checked. If something looks off, raise a doubt.</p>`}
    <main class="lesson-col" data-askable=${sample ? undefined : ''}>
      <div ref=${mainRef} data-beat=${L.beat?.id} data-beat-title=${L.beat?.title}>
        <${Section} cls="answer">${L.answer?.md ? html`<${MdItem} item=${L.answer} beat=${L.beat} topic=${topic} bridges=${bridges} />` : html`<${Blocks} list=${one(L.answer)} beat=${L.beat} topic=${topic} bridges=${bridges} />`}</${Section}>
        ${L.example && html`<${Section} title="Example" cls="example" id="ls-example" card>${L.example.md ? html`<${MdItem} item=${L.example} beat=${L.beat} topic=${topic} bridges=${bridges} />` : html`<${Blocks} list=${[L.example]} beat=${L.beat} topic=${topic} bridges=${bridges} />`}</${Section}>`}
        ${(L.how.length > 0 || L.visual) && html`<${Section} title="How it works" cls="how" id="ls-how" scope>
          ${L.v2 ? L.how.map((h) => html`<${MdItem} item=${h} beat=${L.beat} topic=${topic} bridges=${bridges} />`) : html`<${Blocks} list=${L.how} beat=${L.beat} topic=${topic} bridges=${bridges} />`}
          ${L.visual && html`<${Blocks} list=${[L.visual]} beat=${L.beat} topic=${topic} bridges=${bridges} visual />`}</${Section}>`}
        ${L.check && html`<${Section} title="Quick check" cls="check" id="ls-check" card><${Blocks} list=${[L.check]} beat=${L.beat} topic=${topic} bridges=${bridges} /></${Section}>`}
      </div>
      ${L.deeper.length > 0 && html`<details class="go-deeper" data-testid="go-deeper"><summary>Go deeper</summary><div class="deeper-list">${L.deeper.map((d) => html`<${Deeper} key=${d.id} d=${d} topic=${topic} bridges=${bridges} lessonBeat=${L.beat} />`)}</div></details>`}
      ${orphans.map((br) => html`<${BridgeBlock} key=${br.id} br=${br} topic=${topic} layer=${L.beat?.part} />`)}
      ${!sample && html`<${AskedBefore} courseId=${courseId} topicId=${topicId} />`}
    </main>
    ${sample ? html`<footer class="lesson-end">
      <${Button} variant="primary" size="lg" data-testid="sample-see-course" href=${preview}>See the course <${Icon} name="arrow" size=${15} /></${Button}>
      <${Button} variant="ghost" href="#/">Back home</${Button}>
    </footer>` : html`<p class="lesson-saved small muted"><${Icon} name="check" size=${14} /> Your place in this lesson is saved as you read.</p>
    <${StepBar} courseId=${courseId} here=${{ type: 'lesson', id: topicId }} lesson=${{ back: null }}
      next=${{ label: n ? `Practice this lesson · ${n} problem${n === 1 ? '' : 's'}` : 'Done · what’s next', onClick: finish, testid: 'lesson-practice', primary: true }} />`}
  </div>`;
}
