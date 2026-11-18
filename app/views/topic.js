import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { emit, emitMany, useStore } from '../store.js';
import { reanchor, placeBridges } from '../core/migrate.js';
import { Block, BridgeBlock } from './lesson.js';
import { ItemCard } from './items.js';
import { useCourse, unitNo, TierChip, EvGlyph, whyText } from './course.js';
import { setCtx, openTutor } from './tutor.js';

const MODE = { code: 'code', prediction: 'prediction', quiz: 'quiz' };
const THREAD = { mechanism: 'Mechanism', math: 'Math', implementation: 'Implementation', edge: 'Edge case', history: 'History', frontier: 'Frontier', adjacent: 'Adjacent' };

export function bridgesFor(derived, topic, migration) {
  const blocks = new Set((topic.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.id))));
  return Object.values(derived.bridges).map((br) => ({ ...br, id: br.block.id, anchor: br.anchor?.block ? br.anchor : migration ? reanchor(br.block.anchor, migration) : null }))
    .filter((br) => br.anchor && (br.anchor.topic === topic.id || blocks.has(br.anchor.block)));
}

export function LessonPage({ courseId, topicId }) {
  const c = useCourse(courseId);
  const { derived, content } = useStore();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [topicId]);
  if (!c || !c.course.placements[topicId]) return html`<div class="page"><p>Topic not found. <a href=${`#/c/${courseId}`}>Back to the map</a></p></div>`;
  const topic = c.atlas[topicId];
  const label = c.model.label[topicId];
  useEffect(() => setCtx({ topic: topicId, course: courseId, layer: null, beat: null, beatTitle: '', block: null, section: `${c.course.title} › ${label} ${topic?.title || topicId}`, selection: '', blockIndex: -1 }), [topicId]);
  if (!topic || topic.status === 'stub') return html`<${StubLesson} c=${c} id=${topicId} />`;
  const bridges = bridgesFor(derived, topic, c.migration);
  const gap = (content.courses.queue?.summary?.gaps || []).find((g) => g.topic === topicId);
  return html`<div class="lesson2">
    <${LessonHead} c=${c} topic=${topic} />
    ${gap && html`<div class="banner warn gap-banner" data-testid="topic-gap"><${Icon} name="shield" /><div><b>Visible gap.</b> An independent critic still disputes ${gap.findings?.length || 'some'} point${gap.findings?.length === 1 ? '' : 's'} in this topic after the allowed repair rounds (§11.4). The lesson and items are usable; read these with care:<ul class="small">${(gap.findings?.length ? gap.findings : gap.gap).slice(0, 4).map((f) => html`<li>${f}</li>`)}</ul></div></div>`}
    <div class="lesson2-grid">
      <${PartsRail} c=${c} topic=${topic} />
      <main class="lesson-main" data-askable>
        ${topic.parts.map((part, pi) => html`<section class="part" id=${part.id} data-part=${part.id}>
          ${topic.parts.length > 1 && html`<header class="part-head"><span class="kicker">Part ${pi + 1} of ${topic.parts.length}</span><h2 class="display">${part.title}</h2></header>`}
          ${part.beats.map((b, bi) => html`<${Beat2} key=${b.id} topic=${topic} part=${part} beat=${b} n=${`${label}.${beatIndex(topic, b.id) + 1}`} bridges=${bridges} />`)}
        </section>`)}
        <${ExitTicket} c=${c} topic=${topic} />
        <${Recap} topic=${topic} />
        <${GoDeeper} topic=${topic} />
        <${PractiseNow} c=${c} topic=${topic} />
        <${NextPrev} c=${c} id=${topicId} />
      </main>
    </div>
  </div>`;
}

const beatIndex = (topic, id) => topic.parts.flatMap((p) => p.beats).findIndex((b) => b.id === id);

function LessonHead({ c, topic }) {
  const p = c.course.placements[topic.id];
  const [open, setOpen] = useState(false);
  const why = whyText(c, topic.id);
  return html`<header class="topic-head lesson2-head">
    <div class="crumbs"><a href="#/c">Courses</a><span>›</span><a href=${`#/c/${c.course.id}`}>${c.course.title}</a><span>›</span><a href=${`#/c/${c.course.id}/u/${p.unit}`}>Unit ${unitNo(p.unit)}</a><span>›</span><span>${c.model.label[topic.id]}</span></div>
    <div class="topic-title-row"><div><h1 class="display">${topic.title}</h1>
      <p class="subtitle">${topic.size} topic · ${topic.kcs.length} knowledge component${topic.kcs.length > 1 ? 's' : ''} · about ${topic.est_min} minutes · ${MODE[topic.mode]} mode</p></div>
      <div class="topic-badges"><${TierChip} tier=${p.tier} /><span class=${cx('status-pill pill-lg', topic.status)}>${topic.status}</span></div></div>
    <p class="small muted why-line">${why.head}</p>
    <button class="link-btn" onClick=${() => setOpen(!open)}><${Icon} name="target" size=${14} /> What you will be able to do ${open ? '▴' : '▾'}</button>
    ${open && html`<ul class="kc-grid2">${topic.kcs.map((k) => html`<li><${EvGlyph} /><span>${k.statement}</span></li>`)}</ul>`}
  </header>`;
}

function PartsRail({ c, topic }) {
  const label = c.model.label[topic.id];
  const go = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  let n = 0;
  return html`<nav class="parts-rail" aria-label="Lesson parts">
    ${topic.parts.map((part, pi) => html`<div class="pr-part"><div class="pr-part-title">${topic.parts.length > 1 ? `Part ${pi + 1} · ` : ''}${part.title}</div>
      <ol>${part.beats.map((b) => html`<li><a href=${`#${b.id}`} onClick=${go(b.id)}><span class="bn">${label}.${++n}</span>${b.title}</a></li>`)}</ol></div>`)}
    <ol class="pr-tail"><li><a href="#exit-ticket" onClick=${go('exit-ticket')}><span class="bn">✓</span>Exit ticket</a></li><li><a href="#recap" onClick=${go('recap')}><span class="bn">≡</span>Recap</a></li><li><a href="#go-deeper" onClick=${go('go-deeper')}><span class="bn">↓</span>Go deeper</a></li></ol>
  </nav>`;
}

function Beat2({ topic, part, beat, n, bridges }) {
  const ref = useRef();
  const { content } = useStore();
  useEffect(() => {
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setCtx({ beat: beat.id, beatTitle: beat.title, layer: part.id, block: null, blockIndex: -1 }); }, { rootMargin: '-25% 0px -65% 0px' });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, [beat.id]);
  const placed = placeBridges(beat.blocks, bridges.filter((b) => beat.blocks.some((x) => x.id === b.anchor.block)));
  const byId = Object.fromEntries(beat.blocks.map((x, i) => [x.id, { ...x, i }]));
  const brById = Object.fromEntries(bridges.map((b) => [b.id, b]));
  return html`<section class="beat" id=${beat.id} data-beat=${beat.id} data-beat-title=${beat.title} ref=${ref}>
    <header class="beat-head"><span class="beat-n">${n}</span><h3>${beat.title}</h3><div class="beat-kcs">${beat.kcs.map((k) => html`<span class="kc-tag" title=${topic.kcs.find((x) => x.id === k)?.statement}>${k.replace('kc-', '')}</span>`)}</div></header>
    ${placed.map((x) => (x.kind === 'block'
      ? html`<div class="block-wrap" key=${x.id} id=${x.id} data-block-id=${x.id} data-block-index=${byId[x.id].i}><${Block} block=${byId[x.id].block} topic=${topic} layer=${part.id} /></div>`
      : html`<${BridgeBlock} key=${x.id} br=${brById[x.id]} topic=${topic} layer=${part.id} />`))}
    <footer class="beat-foot"><${BeatDone} topic=${topic} part=${part} beat=${beat} /><button class="btn ghost sm" onClick=${() => { setCtx({ beat: beat.id, beatTitle: beat.title, layer: part.id, blockIndex: -1, block: null }); openTutor({}); }}><${Icon} name="doubt" size=${14} /> Doubt about this beat</button></footer>
  </section>`;
}

function BeatDone({ topic, part, beat }) {
  const { derived } = useStore();
  const tp = derived.E.topics[topic.id];
  const done = !!tp?.beats.has(beat.id);
  const checks = beat.blocks.map((x) => x.block).filter((b) => b.type === 'check').map((b) => b.question.id);
  const answered = !checks.length || checks.some((id) => derived.q[id]?.attempts > 0);
  const mark = () => {
    const evs = [['lesson.beat', { topic: topic.id, beat: beat.id, part: part.id, kcs: beat.kcs, minutes: beat.est_minutes }]];
    const others = part.beats.filter((b) => b.id !== beat.id);
    if (others.every((b) => tp?.beats.has(b.id)) && !tp?.parts.has(part.id)) evs.push(['study.encounter', { topic: topic.id, topic_version: topic.version, part: part.id, kcs: [...new Set(part.beats.flatMap((b) => b.kcs))], minutes: part.beats.reduce((a, b) => a + b.est_minutes, 0), source: 'lesson' }]);
    emitMany(evs);
  };
  return done ? html`<span class="beat-done ok-text small"><${Icon} name="check" size=${13} /> Beat studied</span>`
    : html`<button class="btn sm" data-testid="beat-done" disabled=${!answered} title=${answered ? 'Records this beat as encountered (§7.1)' : 'Answer this beat’s check first'} onClick=${mark}><${Icon} name="check" size=${13} /> ${answered ? 'Done with this beat' : 'Answer the check to finish this beat'}</button>`;
}

function ExitTicket({ c, topic }) {
  const items = c.items[topic.id] || [];
  const [slots, setSlots] = useState(() => topic.exit_ticket.map((id) => items.find((x) => x.id === id)).filter(Boolean));
  const [results, setResults] = useState({});
  const [used, setUsed] = useState(() => new Set(topic.exit_ticket));
  const fresh = (slot) => items.find((x) => x.use === 'set' && x.level <= 2 && !used.has(x.id) && x.kcs.some((k) => slot.kcs.includes(k)) && x.class !== 'judged' && x.class !== 'code');
  const correct = slots.filter((s) => results[s.id]?.correct).length;
  return html`<section class="exit-ticket" id="exit-ticket">
    <header><span class="kicker"><${Icon} name="shield" size=${14} /> Exit ticket</span><h3>${slots.length} quick items, one per idea</h3>
      <p class="small muted">Answer each correctly to finish the lesson (one part of Practiced, §8.1). A wrong slot retries with an unseen L1–L2 practice item; each slot pays once, when first correct.</p></header>
    ${slots.map((it, i) => html`<div class="cp-q" key=${it.id}><span class="cp-n">${i + 1}</span><${ItemCard} item=${it} profiles=${c.profiles} labelCtx=${{ ctx: 'exit', firstLearning: true }} onResult=${(r, meta) => { setResults({ ...results, [it.id]: r }); emit('graded', { item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: topic.id, kcs: it.kcs, ctx: 'exit', ref: topic.id, slot: i + 1, correct: !!r.correct, first: true, assisted: meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: null, misconception: r.misconception || null }); }}
      extra=${results[it.id] && !results[it.id].correct && fresh(it) && html`<button class="btn sm" onClick=${() => { const f = fresh(it); setUsed(new Set([...used, f.id])); setSlots(slots.map((s) => (s.id === it.id ? f : s))); }}>Retry this slot with a fresh item</button>`} /></div>`)}
    <div class=${cx('cp-foot', correct === slots.length && 'ok')}><b>${correct}/${slots.length}</b> ${correct === slots.length ? 'Exit ticket complete.' : 'slots correct so far.'}</div>
  </section>`;
}

function Recap({ topic }) {
  const r = topic.recap || {};
  return html`<section class="recap-card" id="recap"><div class="kicker">Recap card</div>
    ${r.formula && html`<div class="recap-row"><b>Formula</b><${Md} src=${r.formula} inline /></div>`}
    ${r.template && html`<div class="recap-row"><b>Template</b><${Md} src=${r.template} inline /></div>`}
    <div class="recap-row pitfall"><b>Pitfall</b><${Md} src=${r.pitfall} inline /></div></section>`;
}

function GoDeeper({ topic }) {
  return html`<section class="go-deeper" id="go-deeper"><div class="kicker">Go deeper</div>
    ${topic.depth_threads?.length ? html`<ul class="threads">${topic.depth_threads.map((t) => html`<li><span class="chip">${THREAD[t.kind]} · L${t.level}</span><span>${t.title}</span><span class="small muted">${t.status === 'stub' ? 'Queued until your agent is connected: run /adhy-work' : t.status}</span></li>`)}</ul>` : html`<p class="small muted">No depth threads yet.</p>`}
    <p class="small muted">A depth thread becomes an optional mini-topic and joins your route only when you choose “Keep in my course”.</p></section>`;
}

function PractiseNow({ c, topic }) {
  const pool = (c.items[topic.id] || []).filter((x) => x.use === 'set').sort((a, b) => a.level - b.level);
  const [i, setI] = useState(null);
  if (!pool.length) return null;
  return html`<section class="practise-now"><div class="kicker">Practise this now</div>
    ${i == null ? html`<p class="small muted">${pool.length} pre-built practice items, L1 → L3. Session Sets (Abhyas) are where practice counts; this is extra practice: no rating, no XP.</p><div class="btn-row"><button class="btn" onClick=${() => setI(0)}><${Icon} name="play" size=${13} /> Try one</button><a class="btn ghost" href="#/practice">Open Abhyas</a></div>`
      : html`<${ItemCard} key=${pool[i].id} item=${pool[i]} profiles=${c.profiles} onResult=${(r, meta) => emit('graded', { item: pool[i].id, version: pool[i].version, family: pool[i].family, kind: pool[i].kind, cls: pool[i].class, level: pool[i].level, topic: topic.id, kcs: pool[i].kcs, ctx: 'extra', ref: topic.id, slot: null, correct: r.correct == null ? null : !!r.correct, first: true, assisted: meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: null, misconception: null, extra: true })} /><div class="btn-row"><span class="small muted">${i + 1} of ${pool.length}</span><button class="btn sm" disabled=${i >= pool.length - 1} onClick=${() => setI(i + 1)}>Next item</button><button class="btn ghost sm" onClick=${() => setI(null)}>Close</button></div>`}</section>`;
}

function NextPrev({ c, id }) {
  const i = c.model.order.indexOf(id);
  const prev = c.model.order[i - 1], next = c.model.order[i + 1];
  return html`<div class="layer-nav">${prev ? html`<a class="btn ghost" href=${`#/c/${c.course.id}/t/${prev}`}><${Icon} name="back" size=${14} /> ${c.model.label[prev]} ${c.model.topics[prev].title}</a>` : html`<span></span>`}
    ${next ? html`<a class="btn primary" href=${`#/c/${c.course.id}/t/${next}`}>${c.model.label[next]} ${c.model.topics[next].title} <${Icon} name="arrow" size=${14} /></a>` : html`<a class="btn primary" href=${`#/c/${c.course.id}`}>Back to the map</a>`}</div>`;
}

function StubLesson({ c, id }) {
  const t = c.model.topics[id];
  const p = c.course.placements[id];
  return html`<div class="page narrow stub-lesson">
    <div class="crumbs"><a href="#/c">Courses</a><span>›</span><a href=${`#/c/${c.course.id}`}>${c.course.title}</a><span>›</span><a href=${`#/c/${c.course.id}/u/${p.unit}`}>Unit ${unitNo(p.unit)}</a><span>›</span><span>${c.model.label[id]}</span></div>
    <div class="card">
      <div class="topic-badges"><span class="status-pill pill-lg stub">stub</span><${TierChip} tier=${p.tier} /></div>
      <h1 class="display">${t.title}</h1>
      <p class="queued"><${Icon} name="terminal" size=${15} /><span>Not stocked yet: queued until your agent is connected. Run <code>/adhy-work</code>.</span></p>
      <p class="small muted">${t.size} · ${t.kcs.length} KC · ${t.est_min} min · ${t.mode} mode. This is the architect's stub: what the lesson will teach, not the lesson.</p>
      <div class="kicker">Knowledge components</div><ul class="kc-list">${t.kcs.map((k) => html`<li>${k.statement}</li>`)}</ul>
      ${t.requiresWhy?.length > 0 && html`<div class="kicker">Builds on</div><ul class="kc-list">${t.requiresWhy.map((r) => html`<li><a href=${`#/c/${c.course.id}/t/${r.topic}`}>${c.model.label[r.topic] || ''} ${c.model.topics[r.topic]?.title || r.topic}</a> · <span class="small muted">${r.reason}</span></li>`)}</ul>`}
      <div class="kicker">Practice ideas the setter will draw on</div><ul class="small">${(t.problem_ideas || []).map((x) => html`<li>${x}</li>`)}</ul>
    </div></div>`;
}
