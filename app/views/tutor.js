import { html, useState, useEffect, useRef, Md, cx, Icon, uid, slug, lookupTerm, relTime } from '../lib.js';
import { emit, useStore, getContent, getDerived, getState, now, setSetting } from '../store.js';
import { validators } from '../content.js';
import { LAYER_META } from '../core/rules.js';
import { matchDoubt, buildContext } from '../core/doubt.js';
import { evidenceState } from '../core/evidence.js';
import { mainEnd } from '../core/lesson.js';
import { PROVIDERS, buildPacket, recentMistakes, isolationViolation, tutorStatus, tutorSetting, effortsOf, splitDiagrams } from '../core/tutor.js';
import { useTutorBridge, refreshTutor, streamTutor, requestPatch, getBridge, liveOf } from '../tutor-client.js';
import { TutorChip, resetLabel } from './tutor-settings.js';
import { ConceptMap } from './unit.js';

let checkMode = false;
const checkSubs = new Set();
export const transportLog = [];
export function setCheckMode(on) { checkMode = !!on; for (const f of checkSubs) f(checkMode); if (typeof window !== 'undefined') window.__adhyTransport = transportLog; }
export const inCheck = () => checkMode;
function useCheckMode() {
  const [m, setM] = useState(checkMode);
  useEffect(() => { checkSubs.add(setM); setM(checkMode); return () => checkSubs.delete(setM); }, []);
  return m;
}

let ctx = { route: '', topic: null, layer: null, beat: null, beatTitle: '', section: '', selection: '', blockIndex: -1 };
const ctxSubs = new Set();
export const getCtx = () => ctx;
export function setCtx(patch) {
  const next = { ...ctx, ...patch };
  if (JSON.stringify(next) === JSON.stringify(ctx)) return;
  ctx = next;
  for (const f of ctxSubs) f(ctx);
}
function useCtx() {
  const [c, setC] = useState(ctx);
  useEffect(() => { ctxSubs.add(setC); setC(ctx); return () => ctxSubs.delete(setC); }, []);
  return c;
}

const bus = new EventTarget();
export function openTutor(detail = {}) { bus.dispatchEvent(new CustomEvent('open', { detail })); }
export function onTutorOpened(f) { bus.addEventListener('opened', f); return () => bus.removeEventListener('opened', f); }

export function topicFor(content, id) {
  return content.topics[id] || content.courses?.atlas.topics[id] || null;
}

function atlasBeat(content, c) {
  const t = content.courses?.atlas.topics[c.topic];
  if (!t?.parts || !c.beat) return null;
  for (const p of t.parts) for (const b of p.beats) if (b.id === c.beat) return { topic: t, part: p, beat: b };
  return null;
}

function beatOf(c, content) {
  const a = atlasBeat(content, c);
  if (a) return { ...a.beat, blocks: a.beat.blocks.map((x) => x.block) };
  const b = c.beat && content.beats[c.beat];
  return b ? b.beat : null;
}

const kcText = (content, k) => content.kc[k]?.statement || Object.values(content.courses?.atlas.topics || {}).flatMap((t) => t.kcs).find((x) => x.id === k)?.statement;

export function courseOfTopic(content, topicId) {
  return Object.values(content.courses?.courses || {}).find((c) => c.course.placements[topicId])?.course.id || null;
}

function termsIn(text) {
  const found = [];
  const t = text.toLowerCase();
  for (const g of getContent().glossary) {
    const names = [g.term, ...(g.aliases || [])];
    if (names.some((n) => new RegExp(`(^|[^a-z])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t)) && !found.includes(g)) found.push(g);
  }
  return found.slice(0, 3);
}

function fallbackAnswer(text, c, content) {
  const beat = beatOf(c, content);
  const kcs = (beat?.kcs || []).map((k) => kcText(content, k)).filter(Boolean);
  const terms = termsIn(`${text} ${c.selection || ''}`);
  const parts = [];
  if (c.selection) parts.push(`You highlighted *“${c.selection.slice(0, 140)}${c.selection.length > 140 ? '…' : ''}”*.`);
  parts.push(`I don't have a prepared explanation for that exact question. Here is the core idea of **${beat?.title || c.section || 'this section'}**, stated plainly:`);
  if (kcs.length) parts.push(kcs.map((k) => `- ${k}`).join('\n'));
  if (terms.length) parts.push(terms.map((g) => `**${g.term}**: ${Array.isArray(g.definition_md) ? g.definition_md.join(' ') : g.definition_md}`).join('\n\n'));
  parts.push('Tell me which word or step lost you and I can go one level more basic. Or patch this section with a bridge, and I will add a zoom-in right where you are.');
  return parts.join('\n\n');
}

function fallbackBridge(text, c, content) {
  const beat = beatOf(c, content);
  const topic = topicFor(content, c.topic);
  const kcs = beat?.kcs || [];
  const terms = termsIn(`${text} ${c.selection || ''}`);
  const checks = beat ? beat.blocks.filter((b) => b.type === 'check').map((b) => b.question) : [];
  const pool = [...checks, ...(topic?.dpp_bank || []).filter((q) => q.kcs.some((k) => kcs.includes(k)))];
  const anyCheck = (topic?.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.block))).find((b) => b.type === 'check')?.question;
  const verify = pool[Math.floor(Math.random() * pool.length)] || topic?.dpp_bank?.[0] || anyCheck;
  const subject = c.selection ? c.selection.slice(0, 48) : (text.slice(0, 48) || beat?.title || 'this idea');
  return {
    kind: 'zoom-in',
    title: `Zoom in: ${subject}${subject.length >= 48 ? '…' : ''}`,
    md: [
      `**Your question:** ${text || '(about the highlighted text)'}`,
      ...(kcs.length ? [`**The one idea to hold onto:** ${kcText(content, kcs[0])}`] : []),
      ...terms.map((g) => `**${g.term}**: ${Array.isArray(g.definition_md) ? g.definition_md.join(' ') : g.definition_md}`),
      'Re-read the paragraph above with that sentence in mind, then try the check below. If it still does not click, raise a follow-up doubt: the tutor will rewind one level further.',
    ],
    verify,
  };
}

export function answerFor(text, c) {
  const content = getContent();
  const topic = topicFor(content, c.topic) || content.topics[content.primary];
  const d = matchDoubt(text, c, topic);
  if (d) return { matched: d.id, answer: (c.selection ? `You highlighted *“${c.selection.slice(0, 120)}${c.selection.length > 120 ? '…' : ''}”*.\n\n` : '') + (Array.isArray(d.answer_md) ? d.answer_md.join('\n\n') : d.answer_md) };
  return { matched: null, answer: fallbackAnswer(text, c, content) };
}

function deeperMock(d) {
  const content = getContent();
  const topic = topicFor(content, d.ctx.topic) || content.topics[content.primary];
  const ad = d.matched && topic.anticipated_doubts?.find((x) => x.id === d.matched);
  return ad?.deeper_md ? (Array.isArray(ad.deeper_md) ? ad.deeper_md.join('\n\n') : ad.deeper_md) : `Let's go one level more basic.\n\n${fallbackAnswer(d.text, d.ctx, content)}`;
}

export function bridgeAnchor(doubt) {
  const content = getContent();
  const c = doubt.ctx;
  const topic = topicFor(content, c.topic) || content.topics[content.primary];
  const ad = doubt.matched && topic.anticipated_doubts?.find((x) => x.id === doubt.matched);
  const beat = c.beat || ad?.beat;
  const atlas = topic.parts ? atlasBeat(content, { topic: topic.id, beat: beat || topic.parts[0].beats[0].id }) : null;
  const where = atlas ? { topic: topic.id, layer: atlas.part.id } : content.beats[beat] || content.beats[ad?.beat];
  const anchor = { topic: where?.topic || topic.id, layer: where?.layer || 'basics', beat: atlas ? atlas.beat.id : beat || ad?.beat || topic.layers.basics.beats[0].id, after_block: Number.isInteger(c.blockIndex) ? c.blockIndex : -1 };
  if (c.selection) anchor.quote = c.selection.slice(0, 200);
  return { anchor, topic, ad };
}

export function buildBridge(doubt) {
  const content = getContent();
  const { anchor, ad } = bridgeAnchor(doubt);
  const src = ad ? ad.bridge : fallbackBridge(doubt.text, doubt.ctx, content);
  const n = Object.keys(getDerived().bridges).length + 1;
  const id = `br-${n}-${slug(src.title).slice(0, 28).replace(/-$/, '')}`;
  return {
    type: 'bridge',
    id,
    kind: src.kind,
    title: src.title,
    md: src.md,
    anchor,
    from_doubt: doubt.id,
    verify: src.verify && { ...src.verify, id: `q-${id}` },
    provenance: { agent: `${doubt.tutor || 'claude-code'} via local bridge (MOCK)`, mocked: true, created: new Date(now()).toISOString() },
  };
}

export function blockAnchor(block, content) {
  const a = atlasBeat(content, { topic: block.anchor.topic, beat: block.anchor.beat });
  if (!a) return null;
  const blocks = a.beat.blocks;
  const i = block.anchor.after_block >= 0 && block.anchor.after_block < blocks.length ? block.anchor.after_block : mainEnd(a.beat);
  return { topic: a.topic.id, block: blocks[i].id };
}

export function packetFor(c) {
  const content = getContent();
  const derived = getDerived();
  const topic = topicFor(content, c.topic) || content.topics[content.primary];
  const courseId = c.course || courseOfTopic(content, topic.id);
  const cc = courseId && content.courses?.courses[courseId];
  const course = cc?.course;
  const unitId = course?.placements[topic.id]?.unit;
  const unit = unitId && cc.units?.[unitId];
  const a = atlasBeat(content, c) || (!c.beat && topic.parts?.[0]?.beats?.[0] ? { topic, part: topic.parts[0], beat: topic.parts[0].beats[0] } : null);
  const legacy = !a && c.beat && content.beats[c.beat];
  const beat = a ? a.beat : legacy ? legacy.beat : null;
  const part = a ? a.part : legacy ? { id: c.layer || legacy.layer, title: LAYER_META[c.layer || legacy.layer]?.name } : null;
  const blocks = a ? a.beat.blocks.map((x) => x.block) : legacy ? legacy.beat.blocks : [];
  const kcs = (beat?.kcs || []).map((k) => ({ id: k, statement: kcText(content, k) || null }));
  const statementOf = (m) => m.mc && (content.mc?.[m.mc]?.statement || topic.misconceptions?.find((x) => x.id === m.mc)?.statement);
  return buildPacket({
    course: course ? { id: course.id, title: course.title, goal: course.goal?.text } : null,
    unit: unit ? { id: unit.id, title: unit.title } : null,
    topic: { id: topic.id, title: topic.title, kcs: (topic.kcs || []).map((k) => (typeof k === 'string' ? { id: k, statement: kcText(content, k) } : k)) },
    part,
    beat: beat ? { id: beat.id, title: beat.title, kcs } : null,
    blocks,
    focus: Number.isInteger(c.blockIndex) ? c.blockIndex : -1,
    selection: c.selection,
    level: { self: course?.goal?.level || null, state: derived?.E ? evidenceState(derived.E, topic.id, derived.info?.[topic.id]) : null },
    mistakes: recentMistakes(derived?.mistakes, topic.id, statementOf),
    section: c.section,
  });
}

function currentStatus() {
  const { bridge, health } = getBridge();
  return tutorStatus({ bridge, health, settings: getState().settings, t: Date.now() });
}

function callOpts(st) {
  const { health } = getBridge();
  const efforts = effortsOf(health, st.provider, st.model);
  return { provider: st.provider, model: st.model, effort: st.effort && efforts.includes(st.effort) ? st.effort : null };
}

async function askLive(d, turn, path, body, mockAnswer) {
  try {
    const r = await streamTutor(`${d.id}:${turn}`, path, body);
    emit('doubt_reply', { doubt: d.id, turn, answer: r.text, mocked: false, provider: r.provider, model: r.model, effort: r.effort, usage: r.usage, latency_ms: r.latency_ms, thread: r.thread, disagrees: r.disagrees, topic: d.topic });
  } catch (e) {
    const fb = mockAnswer();
    emit('doubt_reply', { doubt: d.id, turn, answer: fb.answer, matched: fb.matched, mocked: true, provider: body.provider, reason: e.code === 'quota' && e.resetsAt ? `usage limit reached, resets ${resetLabel(e.resetsAt)}` : e.message, topic: d.topic });
  }
}

function sendPacket(c) {
  const packet = packetFor(c);
  if (isolationViolation(packet) || checkMode) throw new Error('context isolation: nothing reaches the tutor during a test');
  transportLog.push({ t: now(), packet });
  return packet;
}

function ctxLabel(c) {
  const content = getContent();
  const t = content && topicFor(content, c.topic);
  const bits = [];
  if (t) bits.push(t.title);
  if (c.layer && LAYER_META[c.layer]) bits.push(LAYER_META[c.layer].short);
  if (c.beatTitle) bits.push(c.beatTitle);
  else if (c.section) bits.push(c.section);
  return bits.join(' › ') || c.section || 'Anywhere';
}

const fmtTokens = (u) => {
  if (!u) return null;
  const n = (u.input || 0) + (u.cache_read || 0) + (u.cache_write || 0) + (u.output || 0);
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k tokens` : `${n} tokens`;
};

function TutorMd({ src, nocache }) {
  return html`${splitDiagrams(src || '').map((p) => (p.kind === 'mermaid' ? html`<${ConceptMap} src=${p.text} label="Diagram from the tutor" caption="Diagram from the tutor." />` : html`<${Md} src=${p.text} nocache=${nocache} />`))}`;
}

function ReplyTag({ r }) {
  if (r.mocked) return html`<div class="mock-tag"><${Icon} name="terminal" size=${12} /> MOCKED RESPONSE · ${r.reason ? `the live tutor failed (${r.reason})` : r.matched ? 'grounded on an anticipated doubt from the topic file' : 'fallback built from this beat’s knowledge components'}</div>`;
  const P = PROVIDERS[r.provider];
  const bits = [P?.label || r.provider, r.model, r.latency_ms != null && `${(r.latency_ms / 1000).toFixed(1)} s`, fmtTokens(r.usage)].filter(Boolean);
  return html`<div class="tutor-tag" data-testid="live-tag"><${Icon} name="spark" size=${12} /> ${bits.join(' · ')}</div>`;
}

function Answer({ id, turn, reply }) {
  useTutorBridge();
  const l = liveOf(`${id}:${turn}`);
  if (l) return html`<div class="msg ai live" data-testid="streaming">${l.text ? html`<${TutorMd} src=${l.text} nocache /><span class="caret"></span>` : html`<span class="dots"><i></i><i></i><i></i></span> ${PROVIDERS[l.provider]?.label || 'The tutor'} is thinking…`}</div>`;
  if (reply.answer == null) return html`<div class="msg ai"><p class="small muted">This answer was interrupted.</p></div>`;
  return html`<div class="msg ai"><${ReplyTag} r=${reply} /><${TutorMd} src=${reply.answer} /></div>`;
}

function BridgeLog({ steps }) {
  return html`<div class="pi-log">${steps.map((s) => html`<div class=${cx('pi-line', s.state)}><span class="pi-k">›</span> <span dangerouslySetInnerHTML=${{ __html: s.text }}></span>${s.state === 'run' && html`<span class="dots"><i></i><i></i><i></i></span>`}</div>`)}</div>`;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function DoubtMessage({ d, fresh }) {
  const { derived, state } = useStore();
  useTutorBridge();
  const [shown, setShown] = useState(!fresh || d.mocked === false);
  const [log, setLog] = useState(null);
  const [asking, setAsking] = useState(false);
  const [follow, setFollow] = useState('');
  useEffect(() => { if (!shown) { const t = setTimeout(() => setShown(true), 750); return () => clearTimeout(t); } }, []);
  const live = derived.doubts.find((x) => x.id === d.id) || d;
  const bridge = live.bridge && derived.bridges[live.bridge];
  const busy = !!liveOf(`${live.id}:0`) || live.turns.some((_, i) => liveOf(`${live.id}:${i + 1}`));
  const followUp = (q) => {
    const text = q.trim();
    if (!text || busy) return;
    const turn = live.turns.length + 1;
    emit('doubt_ask', { doubt: live.id, text, topic: live.topic });
    setFollow(''); setAsking(false);
    const st = currentStatus();
    const mock = () => ({ answer: deeperMock(live) });
    if (!st.live) { const fb = mock(); emit('doubt_reply', { doubt: live.id, turn, answer: fb.answer, mocked: true, provider: st.provider, reason: st.state === 'offline' ? null : st.chip, topic: live.topic }); return; }
    let packet;
    try { packet = sendPacket(live.ctx); } catch { return; }
    const opts = callOpts(st);
    const history = [{ q: live.text || 'Explain the highlighted text.', a: live.answer }, ...live.turns.filter((x) => x.a).map((x) => ({ q: x.q, a: x.a }))].filter((x) => x.a);
    if (live.thread?.startsWith(`${st.provider}:`)) askLive(live, turn, `/doubt/${encodeURIComponent(live.thread)}/followup`, { ...opts, packet, question: text }, mock);
    else askLive(live, turn, '/doubt', { ...opts, packet, question: text, history }, mock);
  };
  const stillConfused = () => {
    if (live.mocked !== false && !live.turns.length && !currentStatus().live) { emit('doubt_followup', { doubt: live.id, answer: deeperMock(live), topic: live.ctx.topic }); return; }
    followUp('I am still confused. Explain it one level more basic, with one small concrete example.');
  };
  const patch = async () => {
    const st = currentStatus();
    const v = validators(getContent());
    const steps = [];
    const show = () => setLog([...steps]);
    if (!st.live) return patchMock();
    const { anchor } = bridgeAnchor(live);
    const n = Object.keys(getDerived().bridges).length + 1;
    let packet;
    try { packet = sendPacket(live.ctx); } catch { return; }
    steps.push({ text: `tutor (${esc(st.chip.replace(/^Tutor: /, '').replace(/ · live$/, ''))}): writing a bridge for this exact spot`, state: 'run' });
    show();
    let r;
    try {
      r = await requestPatch({ ...callOpts(st), packet, doubt: { id: live.id, text: live.text, answer: live.answer, turns: live.turns }, anchor, n });
    } catch (e) {
      steps[0].state = 'bad';
      steps.push({ text: `<b class="bad">not inserted</b>: ${esc(e.problems?.length ? `the bridge failed validation (${e.problems.slice(0, 3).join('; ')})` : e.message)}. Your lesson is unchanged; try again.`, state: 'bad' });
      return show();
    }
    steps[0].state = 'ok';
    const block = r.block;
    const ok = v?.bridge ? v.bridge(block) : false;
    steps.push({ text: `validate → topic-schema.json#/$defs/block_bridge … ${ok ? '<b class="ok">valid</b>' : `<b class="bad">invalid</b> (${esc((v?.bridge?.errors || []).map((e) => `${e.instancePath} ${e.message}`).join('; ') || 'no validator')}). Nothing was inserted.`}`, state: ok ? 'ok' : 'bad' });
    show();
    if (!ok) return;
    const target = blockAnchor(block, getContent());
    emit('bridge_applied', { block, doubt: live.id, topic: block.anchor.topic, ...(target ? { anchor: target } : {}) });
    steps.push({ text: `patch → ${esc(block.anchor.topic)} after block <b>${esc(target?.block || `#${block.anchor.after_block}`)}</b> · ${(r.latency_ms / 1000).toFixed(1)} s · ${fmtTokens(r.usage) || ''}`, state: 'ok' });
    show();
    await wait(300);
    jumpToBridge(block);
  };
  const patchMock = async () => {
    const block = buildBridge({ ...live, tutor: state.settings.tutor });
    const v = validators(getContent());
    const steps = [{ text: `tutor (offline, mocked): drafting a <b>${block.kind}</b> bridge for this doubt`, state: 'run' }];
    setLog([...steps]);
    await wait(700);
    steps[0].state = 'ok';
    const ok = v?.bridge ? v.bridge(block) : true;
    steps.push({ text: `validate → topic-schema.json#/$defs/block_bridge … ${ok ? '<b class="ok">valid</b>' : `<b class="bad">invalid</b> (${(v.bridge.errors || []).map((e) => e.instancePath + ' ' + e.message).join('; ')})`}`, state: ok ? 'ok' : 'bad' });
    setLog([...steps]);
    if (!ok) return;
    await wait(500);
    const where = getContent().beats[block.anchor.beat];
    const anchor = blockAnchor(block, getContent());
    steps.push({ text: anchor ? `patch → ${anchor.topic} after block <b>${anchor.block}</b>  (+1 block, anchored by id)` : `patch → layers.${block.anchor.layer}.beats[${where?.index ?? '?'}].blocks[+${block.anchor.after_block >= 0 ? block.anchor.after_block + 1 : 'end'}]  (+1 block)`, state: 'ok' });
    setLog([...steps]);
    await wait(450);
    emit('bridge_applied', { block, doubt: live.id, topic: block.anchor.topic, ...(anchor ? { anchor } : {}) });
    steps.push({ text: 'hot-reload → lesson re-rendered in place. Your copy of the topic now has this bridge', state: 'ok' });
    setLog([...steps]);
    await wait(350);
    jumpToBridge(block);
  };
  const resolved = live.status === 'resolved';
  const pending = live.answer == null && !!liveOf(`${live.id}:0`);
  return html`<div class="msg-pair" data-doubt=${live.id}>
    <div class="msg me"><div class="ctx-mini">${ctxLabel(live.ctx)} · ${relTime(live.t, now())}</div>${live.ctx.selection && html`<blockquote class="sel-quote">${live.ctx.selection.slice(0, 160)}</blockquote>`}<p>${live.text || html`<i>Explain the highlighted text</i>`}</p></div>
    ${!shown ? html`<div class="msg ai thinking"><span class="dots"><i></i><i></i><i></i></span> thinking…</div>` : html`
      <${Answer} id=${live.id} turn=${0} reply=${live} />
      ${live.deeper && html`<div class="msg ai deeper"><div class="mock-tag">MOCKED · one level deeper</div><${Md} src=${live.deeper} /></div>`}
      ${live.turns.map((x, i) => html`<div class="msg me followup"><p>${x.q}</p></div><${Answer} id=${live.id} turn=${i + 1} reply=${{ ...x, answer: x.a }} />`)}
      ${live.disagrees && html`<div class="disagree small" data-testid="disagrees"><${Icon} name="shield" size=${13} /> The tutor disagrees with the lesson here. This is logged for the lesson's reviewer.</div>`}
      ${log && html`<${BridgeLog} steps=${log} />`}
      ${!pending && html`<div class="msg-actions">
        ${resolved ? html`<span class="resolved"><${Icon} name="check" size=${13} /> resolved${live.resolvedBy === 'bridge' ? ' (bridge held)' : ''}</span>` : html`<button class="btn sm" onClick=${() => emit('doubt_resolve', { doubt: live.id, by: 'self', topic: live.ctx.topic })}><${Icon} name="check" size=${13} /> Got it</button>`}
        ${!resolved && !live.deeper && html`<button class="btn ghost sm" disabled=${busy} onClick=${stillConfused}>Still confused</button>`}
        ${!resolved && live.mocked === false && html`<button class="btn ghost sm" disabled=${busy} onClick=${() => setAsking(!asking)}>Follow up</button>`}
        ${bridge ? html`<button class="btn ghost sm" onClick=${() => jumpToBridge(bridge.block)}><${Icon} name="bridge" size=${13} /> View bridge</button>` : !log && html`<button class="btn accent sm" disabled=${busy} onClick=${patch} title="Insert a schema-valid explanation block into your copy of the lesson, right where you got stuck"><${Icon} name="bridge" size=${13} /> Patch the lesson here</button>`}
      </div>`}
      ${asking && html`<div class="followup-box"><textarea rows="2" data-testid="followup-input" placeholder="Ask a follow-up about this answer" value=${follow} onInput=${(e) => setFollow(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); followUp(follow); } }}></textarea><button class="btn primary sm" onClick=${() => followUp(follow)}>Ask</button></div>`}
    `}
  </div>`;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function jumpToBridge(block) {
  const course = courseOfTopic(getContent(), block.anchor.topic);
  const target = course && !getContent().topics[block.anchor.topic] ? `#/c/${course}/t/${block.anchor.topic}` : `#/t/${block.anchor.topic}/${block.anchor.layer}`;
  if (location.hash !== target) location.hash = target;
  let tries = 0;
  const go = () => {
    const el = document.querySelector(`[data-bridge="${block.id}"]`);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    else if (tries++ < 20) setTimeout(go, 120);
  };
  setTimeout(go, 60);
}

function StatusBar({ st }) {
  if (st.live) return null;
  return html`<div class=${cx('tutor-note', st.state)} data-testid="tutor-note">
    <${Md} src=${st.state === 'quota' ? `${st.reason} Resets at ${resetLabel(st.resetsAt)}.` : st.reason} inline />
    <div class="btn-row">
      ${st.switchTo && html`<button class="btn sm" data-testid="tutor-switch" onClick=${() => setSetting('tutor', tutorSetting(st.switchTo))}>Switch to ${PROVIDERS[st.switchTo].label}</button>`}
      <button class="btn ghost sm" onClick=${() => refreshTutor({ force: true })}>Check again</button>
    </div>
  </div>`;
}

export function TutorPanel() {
  const { derived, content, state } = useStore();
  const { bridge, health } = useTutorBridge();
  const c = useCtx();
  const check = useCheckMode();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [freshId, setFreshId] = useState(null);
  const [tab, setTab] = useState('chat');
  const [sel, setSel] = useState('');
  const threadRef = useRef();
  const inputRef = useRef();
  useEffect(() => { refreshTutor(); }, []);
  useEffect(() => { if (open) { refreshTutor(); bus.dispatchEvent(new Event('opened')); } }, [open]);
  useEffect(() => {
    const h = (e) => { setOpen(true); setTab('chat'); if (e.detail?.selection != null) setSel(e.detail.selection); if (e.detail?.text) setText(e.detail.text); setTimeout(() => inputRef.current?.focus(), 50); };
    bus.addEventListener('open', h);
    const k = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => { bus.removeEventListener('open', h); window.removeEventListener('keydown', k); };
  }, []);
  const lastLen = derived?.doubts.reduce((s, d) => s + (d.answer?.length || 0) + d.turns.length, 0);
  useEffect(() => { if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight; }, [derived?.doubts.length, open, freshId, lastLen]);
  if (!content || !derived) return null;
  if (check) return null;
  const st = tutorStatus({ bridge, health, settings: state.settings, t: Date.now() });
  const topic = topicFor(content, c.topic) || content.topics[content.primary];
  const open_n = derived.doubts.filter((x) => x.status === 'open').length;
  const suggestions = (topic.anticipated_doubts || []).filter((d) => !c.beat || d.beat === c.beat).slice(0, 3);
  const sugg = suggestions.length ? suggestions : (topic.anticipated_doubts || []).slice(0, 3);
  const thread = derived.doubts.slice(-8);
  const send = (q) => {
    const body = (q ?? text).trim();
    if (!body && !sel) return;
    if (checkMode) return;
    const cc = buildContext({ ...c, selection: sel });
    transportLog.push({ t: now(), text: body, ctx: cc });
    const id = uid('doubt');
    const doubtTopic = cc.topic || topic.id;
    setFreshId(id);
    setText(''); setSel('');
    const now_st = currentStatus();
    if (!now_st.live) {
      const { matched, answer } = answerFor(body, cc);
      emit('doubt', { id, text: body, ctx: cc, answer, matched, topic: doubtTopic, mocked: true, provider: now_st.provider });
      return;
    }
    let packet;
    try { packet = sendPacket(cc); } catch { return; }
    const opts = callOpts(now_st);
    const ev = emit('doubt', { id, text: body, ctx: cc, answer: null, matched: null, topic: doubtTopic, mocked: false, provider: opts.provider, model: opts.model });
    askLive({ id, topic: doubtTopic, t: ev.t }, 0, '/doubt', { ...opts, packet, question: body }, () => answerFor(body, cc));
  };
  return html`
    <button class=${cx('fab', open && 'hidden')} onClick=${() => { setSel(c.selection || ''); setOpen(true); setTimeout(() => inputRef.current?.focus(), 50); }} aria-label="Raise a doubt">
      <${Icon} name="doubt" size=${20} /><span>Raise a doubt</span>${open_n > 0 && html`<b class="fab-badge">${open_n}</b>`}
    </button>
    ${open && html`<aside class="tutor" role="dialog" aria-label="Raise a doubt">
      <header class="tutor-head">
        <div><h4>Raise a doubt</h4><${TutorChip} st=${st} /></div>
        <div class="tutor-tabs"><button class=${cx(tab === 'chat' && 'on')} onClick=${() => setTab('chat')}>Ask</button><button class=${cx(tab === 'log' && 'on')} onClick=${() => setTab('log')}>History ${derived.doubts.length ? `(${derived.doubts.length})` : ''}</button></div>
        <button class="icon-btn" aria-label="close" onClick=${() => setOpen(false)}><${Icon} name="close" /></button>
      </header>
      ${tab === 'chat' ? html`
        <${StatusBar} st=${st} />
        <div class="ctx-chips" aria-label="context sent with your doubt">
          <span class="ctx-chip"><${Icon} name="target" size=${12} /> ${ctxLabel(c)}</span>
          ${sel && html`<span class="ctx-chip sel"><${Icon} name="note" size=${12} /> “${sel.slice(0, 60)}${sel.length > 60 ? '…' : ''}” <button aria-label="remove selection" onClick=${() => setSel('')}>×</button></span>`}
        </div>
        <div class="thread" ref=${threadRef}>
          ${thread.length === 0 && html`<div class="tutor-empty"><p><b>Stuck? Ask anything.</b> I already know where you are${sel ? ' and what you highlighted' : ''}. Tip: highlight any sentence in a lesson and hit <i>Ask tutor</i>.</p><p class="small">Every doubt is saved to your doubt log. Doubts that a bridge resolves become spaced-review items.</p></div>`}
          ${thread.map((d) => html`<${DoubtMessage} key=${d.id} d=${d} fresh=${d.id === freshId} />`)}
        </div>
        <div class="suggest">${sugg.map((s) => html`<button class="chip" onClick=${() => send(s.question)}>${s.question}</button>`)}</div>
        <div class="composer">
          <textarea ref=${inputRef} rows="2" placeholder=${sel ? 'What about the highlighted text is unclear?' : 'What is confusing you?'} value=${text} onInput=${(e) => setText(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}></textarea>
          <button class="btn primary icon" aria-label="send" onClick=${() => send()}><${Icon} name="send" /></button>
        </div>
      ` : html`<div class="thread log">
        ${derived.doubts.length === 0 ? html`<p class="small">No doubts yet.</p>` : [...derived.doubts].reverse().map((d) => html`<div class="log-item"><span class=${cx('status-dot', d.status)}></span><div><b>${d.text || 'Explain the highlighted text'}</b><div class="small">${ctxLabel(d.ctx)} · ${relTime(d.t, now())}${d.mocked === false ? ` · ${PROVIDERS[d.provider]?.label || ''}${d.model ? ` ${d.model}` : ''}` : ' · mocked'}${d.bridge ? ' · bridge' : ''}</div></div></div>`)}
        <a class="btn ghost sm" href="#/notebook/doubts" onClick=${() => setOpen(false)}>Open the doubt log in Notebook</a>
      </div>`}
    </aside>`}
  `;
}

export function SelectionToolbar() {
  const [pos, setPos] = useState(null);
  useEffect(() => {
    const onUp = () => setTimeout(() => {
      const s = window.getSelection();
      const text = s && !s.isCollapsed ? s.toString().trim() : '';
      if (!text || text.length < 3 || text.length > 800) { setPos(null); return; }
      const node = s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement;
      const host = node?.closest?.('[data-askable]');
      if (!host || node.closest('.tutor')) { setPos(null); return; }
      const beatEl = node.closest('[data-beat]');
      const blockEl = node.closest('[data-block-index]');
      const r = s.getRangeAt(0).getBoundingClientRect();
      setPos({ x: r.left + r.width / 2, y: r.top + window.scrollY, text, beat: beatEl?.dataset.beat, beatTitle: beatEl?.dataset.beatTitle, block: blockEl ? +blockEl.dataset.blockIndex : -1 });
    }, 10);
    const onDown = (e) => { if (!e.target.closest?.('.sel-toolbar')) setPos(null); };
    document.addEventListener('mouseup', onUp);
    document.addEventListener('keyup', onUp);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('mouseup', onUp); document.removeEventListener('keyup', onUp); document.removeEventListener('mousedown', onDown); };
  }, []);
  if (!pos) return null;
  const ask = () => {
    if (pos.beat) setCtx({ beat: pos.beat, beatTitle: pos.beatTitle, blockIndex: pos.block });
    setCtx({ selection: pos.text });
    openTutor({ selection: pos.text });
    window.getSelection()?.removeAllRanges();
    setPos(null);
  };
  const note = () => {
    window.dispatchEvent(new CustomEvent('adhy:note', { detail: { beat: pos.beat, quote: pos.text } }));
    window.getSelection()?.removeAllRanges();
    setPos(null);
  };
  return html`<div class="sel-toolbar" style=${`left:${pos.x}px;top:${pos.y - 46}px`}>
    <button onClick=${ask}><${Icon} name="doubt" size=${14} /> Ask tutor</button>
    ${pos.beat && html`<button onClick=${note}><${Icon} name="note" size=${14} /> Note</button>`}
  </div>`;
}

export function termPopoverHandler() {
  const onClick = (e) => {
    const b = e.target.closest?.('.term');
    document.querySelectorAll('.term-pop').forEach((x) => x.remove());
    if (!b) return;
    const g = lookupTerm(b.dataset.term);
    if (!g) return;
    const pop = document.createElement('div');
    pop.className = 'term-pop';
    const def = Array.isArray(g.definition_md) ? g.definition_md.join(' ') : g.definition_md;
    pop.innerHTML = `<b>${g.term}</b><div class="md-inline"></div><div class="term-foot">glossary · click anywhere to close</div>`;
    import('../lib.js').then(({ mdToHtml }) => { pop.querySelector('.md-inline').innerHTML = mdToHtml(def, true); });
    document.body.appendChild(pop);
    const r = b.getBoundingClientRect();
    pop.style.left = `${Math.min(window.innerWidth - 300, Math.max(8, r.left))}px`;
    pop.style.top = `${r.bottom + window.scrollY + 6}px`;
    e.stopPropagation();
  };
  document.addEventListener('click', onClick);
}
