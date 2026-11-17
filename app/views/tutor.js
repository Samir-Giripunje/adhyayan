import { html, useState, useEffect, useRef, Md, cx, Icon, uid, slug, plain, lookupTerm, relTime } from '../lib.js';
import { emit, useStore, getContent, getDerived, now } from '../store.js';
import { validators } from '../content.js';
import { LAYER_META } from '../rules.js';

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
  useEffect(() => { ctxSubs.add(setC); return () => ctxSubs.delete(setC); }, []);
  return c;
}

const bus = new EventTarget();
export function openTutor(detail = {}) { bus.dispatchEvent(new CustomEvent('open', { detail })); }

const STOP = new Set('the a an is are of to in and or why what how does do i my it this that for on with be not can you me we vs'.split(' '));
const words = (s) => s.toLowerCase().match(/[a-z0-9@.-]+/g)?.filter((w) => !STOP.has(w) && w.length > 1) || [];

export function matchDoubt(text, c, topic) {
  if (!topic?.anticipated_doubts) return null;
  const t = `${text} ${c.selection || ''}`.toLowerCase();
  const tw = new Set(words(t));
  let best = null, bestS = 0;
  for (const d of topic.anticipated_doubts) {
    let s = 0;
    for (const m of d.match) if (t.includes(m)) s += 2 + m.length / 12;
    s += words(d.question).filter((w) => tw.has(w)).length * 0.6;
    if (d.beat === c.beat) s += 0.8;
    if (s > bestS) { bestS = s; best = d; }
  }
  return bestS >= 2 ? best : null;
}

function beatOf(c, content) {
  const b = c.beat && content.beats[c.beat];
  return b ? b.beat : null;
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
  const kcs = (beat?.kcs || []).map((k) => content.kc[k]?.statement).filter(Boolean);
  const terms = termsIn(`${text} ${c.selection}`);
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
  const topic = content.topics[c.topic];
  const kcs = beat?.kcs || [];
  const terms = termsIn(`${text} ${c.selection}`);
  const checks = beat ? beat.blocks.filter((b) => b.type === 'check').map((b) => b.question) : [];
  const pool = [...checks, ...(topic?.dpp_bank || []).filter((q) => q.kcs.some((k) => kcs.includes(k)))];
  const verify = pool[Math.floor(Math.random() * pool.length)] || topic?.dpp_bank?.[0];
  const subject = c.selection ? c.selection.slice(0, 48) : (text.slice(0, 48) || beat?.title || 'this idea');
  return {
    kind: 'zoom-in',
    title: `Zoom in: ${subject}${subject.length >= 48 ? '…' : ''}`,
    md: [
      `**Your question:** ${text || '(about the highlighted text)'}`,
      ...(kcs.length ? [`**The one idea to hold onto:** ${content.kc[kcs[0]]?.statement}`] : []),
      ...terms.map((g) => `**${g.term}**: ${Array.isArray(g.definition_md) ? g.definition_md.join(' ') : g.definition_md}`),
      'Re-read the paragraph above with that sentence in mind, then try the check below. If it still does not click, raise a follow-up doubt: the tutor will rewind one level further.',
    ],
    verify,
  };
}

export function answerFor(text, c) {
  const content = getContent();
  const topic = content.topics[c.topic] || content.topics.embeddings;
  const d = matchDoubt(text, c, topic);
  if (d) return { matched: d.id, answer: (c.selection ? `You highlighted *“${c.selection.slice(0, 120)}${c.selection.length > 120 ? '…' : ''}”*.\n\n` : '') + (Array.isArray(d.answer_md) ? d.answer_md.join('\n\n') : d.answer_md) };
  return { matched: null, answer: fallbackAnswer(text, c, content) };
}

export function buildBridge(doubt) {
  const content = getContent();
  const c = doubt.ctx;
  const topic = content.topics[c.topic] || content.topics.embeddings;
  const ad = doubt.matched && topic.anticipated_doubts.find((x) => x.id === doubt.matched);
  const src = ad ? ad.bridge : fallbackBridge(doubt.text, c, content);
  const beat = c.beat || ad?.beat;
  const where = content.beats[beat] || content.beats[ad?.beat];
  const n = Object.keys(getDerived().bridges).length + 1;
  const anchor = { topic: where?.topic || topic.id, layer: where?.layer || 'basics', beat: beat || ad?.beat || topic.layers.basics.beats[0].id, after_block: Number.isInteger(c.blockIndex) ? c.blockIndex : -1 };
  if (c.selection) anchor.quote = c.selection.slice(0, 200);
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

function ctxLabel(c) {
  const content = getContent();
  const t = content?.topics[c.topic];
  const bits = [];
  if (t) bits.push(t.title);
  if (c.layer) bits.push(LAYER_META[c.layer]?.short || c.layer);
  if (c.beatTitle) bits.push(c.beatTitle);
  else if (c.section) bits.push(c.section);
  return bits.join(' › ') || c.section || 'Anywhere';
}

function BridgeLog({ steps }) {
  return html`<div class="pi-log">${steps.map((s) => html`<div class=${cx('pi-line', s.state)}><span class="pi-k">›</span> <span dangerouslySetInnerHTML=${{ __html: s.text }}></span>${s.state === 'run' && html`<span class="dots"><i></i><i></i><i></i></span>`}</div>`)}</div>`;
}

function DoubtMessage({ d, fresh }) {
  const { derived, state } = useStore();
  const [shown, setShown] = useState(!fresh);
  const [log, setLog] = useState(null);
  useEffect(() => { if (fresh) { const t = setTimeout(() => setShown(true), 750); return () => clearTimeout(t); } }, []);
  const live = derived.doubts.find((x) => x.id === d.id) || d;
  const bridge = live.bridge && derived.bridges[live.bridge];
  const deeper = () => {
    const content = getContent();
    const topic = content.topics[live.ctx.topic] || content.topics.embeddings;
    const ad = live.matched && topic.anticipated_doubts.find((x) => x.id === live.matched);
    const answer = ad?.deeper_md ? (Array.isArray(ad.deeper_md) ? ad.deeper_md.join('\n\n') : ad.deeper_md) : `Let's go one level more basic.\n\n${fallbackAnswer(live.text, live.ctx, content)}`;
    emit('doubt_followup', { doubt: live.id, answer, topic: live.ctx.topic });
  };
  const patch = async () => {
    const block = buildBridge({ ...live, tutor: state.settings.tutor });
    const v = validators(getContent());
    const steps = [
      { text: `tutor (${state.settings.tutor === 'codex' ? 'Codex' : 'Claude Code'}, mocked): drafting a <b>${block.kind}</b> bridge for this doubt`, state: 'run' },
    ];
    setLog([...steps]);
    await wait(700);
    steps[0].state = 'ok';
    const ok = v?.bridge ? v.bridge(block) : true;
    steps.push({ text: `validate → topic-schema.json#/$defs/block_bridge … ${ok ? '<b class="ok">valid</b>' : `<b class="bad">invalid</b> (${(v.bridge.errors || []).map((e) => e.instancePath + ' ' + e.message).join('; ')})`}`, state: ok ? 'ok' : 'bad' });
    setLog([...steps]);
    if (!ok) return;
    await wait(500);
    const where = getContent().beats[block.anchor.beat];
    steps.push({ text: `patch → layers.${block.anchor.layer}.beats[${where?.index ?? '?'}].blocks[+${block.anchor.after_block >= 0 ? block.anchor.after_block + 1 : 'end'}]  (+1 block)`, state: 'ok' });
    setLog([...steps]);
    await wait(450);
    emit('bridge_applied', { block, doubt: live.id, topic: block.anchor.topic });
    steps.push({ text: 'hot-reload → lesson re-rendered in place. Your copy of the topic now has this bridge', state: 'ok' });
    setLog([...steps]);
    await wait(350);
    jumpToBridge(block);
  };
  const resolved = live.status === 'resolved';
  return html`<div class="msg-pair">
    <div class="msg me"><div class="ctx-mini">${ctxLabel(live.ctx)} · ${relTime(live.t, now())}</div>${live.ctx.selection && html`<blockquote class="sel-quote">${live.ctx.selection.slice(0, 160)}</blockquote>`}<p>${live.text || html`<i>Explain the highlighted text</i>`}</p></div>
    ${!shown ? html`<div class="msg ai thinking"><span class="dots"><i></i><i></i><i></i></span> thinking via local bridge…</div>` : html`<div class="msg ai">
      <div class="mock-tag"><${Icon} name="terminal" size=${12} /> MOCKED RESPONSE · ${live.matched ? 'grounded on an anticipated doubt from the topic file' : 'fallback built from this beat’s knowledge components'}</div>
      <${Md} src=${live.answer} />
      ${live.deeper && html`<div class="deeper"><div class="mock-tag">MOCKED · one level deeper</div><${Md} src=${live.deeper} /></div>`}
      ${log && html`<${BridgeLog} steps=${log} />`}
      <div class="msg-actions">
        ${resolved ? html`<span class="resolved"><${Icon} name="check" size=${13} /> resolved${live.resolvedBy === 'bridge' ? ' (bridge held)' : ''}</span>` : html`<button class="btn sm" onClick=${() => emit('doubt_resolve', { doubt: live.id, by: 'self', topic: live.ctx.topic })}><${Icon} name="check" size=${13} /> Got it</button>`}
        ${!resolved && !live.deeper && html`<button class="btn ghost sm" onClick=${deeper}>Still confused</button>`}
        ${bridge ? html`<button class="btn ghost sm" onClick=${() => jumpToBridge(bridge.block)}><${Icon} name="bridge" size=${13} /> View bridge</button>` : !log && html`<button class="btn accent sm" onClick=${patch} title="Insert a schema-valid explanation block into your copy of the lesson, right where you got stuck"><${Icon} name="bridge" size=${13} /> Patch the lesson here</button>`}
      </div>
    </div>`}
  </div>`;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function jumpToBridge(block) {
  const target = `#/t/${block.anchor.topic}/${block.anchor.layer}`;
  if (location.hash !== target) location.hash = target;
  let tries = 0;
  const go = () => {
    const el = document.querySelector(`[data-bridge="${block.id}"]`);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    else if (tries++ < 20) setTimeout(go, 120);
  };
  setTimeout(go, 60);
}

export function TutorPanel() {
  const { derived, content, state } = useStore();
  const c = useCtx();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [freshId, setFreshId] = useState(null);
  const [tab, setTab] = useState('chat');
  const [sel, setSel] = useState('');
  const threadRef = useRef();
  const inputRef = useRef();
  useEffect(() => {
    const h = (e) => { setOpen(true); setTab('chat'); if (e.detail?.selection != null) setSel(e.detail.selection); if (e.detail?.text) setText(e.detail.text); setTimeout(() => inputRef.current?.focus(), 50); };
    bus.addEventListener('open', h);
    const k = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => { bus.removeEventListener('open', h); window.removeEventListener('keydown', k); };
  }, []);
  useEffect(() => { if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight; }, [derived?.doubts.length, open, freshId]);
  if (!content || !derived) return null;
  const topic = content.topics[c.topic] || content.topics.embeddings;
  const open_n = derived.doubts.filter((x) => x.status === 'open').length;
  const suggestions = (topic.anticipated_doubts || []).filter((d) => !c.beat || d.beat === c.beat).slice(0, 3);
  const sugg = suggestions.length ? suggestions : (topic.anticipated_doubts || []).slice(0, 3);
  const thread = derived.doubts.slice(-8);
  const send = (q) => {
    const body = (q ?? text).trim();
    if (!body && !sel) return;
    const cc = { ...c, selection: sel };
    const { matched, answer } = answerFor(body, cc);
    const id = uid('doubt');
    emit('doubt', { id, text: body, ctx: cc, answer, matched, topic: cc.topic || topic.id });
    setFreshId(id);
    setText(''); setSel('');
  };
  return html`
    <button class=${cx('fab', open && 'hidden')} onClick=${() => { setSel(c.selection || ''); setOpen(true); setTimeout(() => inputRef.current?.focus(), 50); }} aria-label="Raise a doubt">
      <${Icon} name="doubt" size=${20} /><span>Raise a doubt</span>${open_n > 0 && html`<b class="fab-badge">${open_n}</b>`}
    </button>
    ${open && html`<aside class="tutor" role="dialog" aria-label="Raise a doubt">
      <header class="tutor-head">
        <div><h4>Raise a doubt</h4><span class="bridge-pill"><i></i>${state.settings.tutor === 'codex' ? 'Codex' : 'Claude Code'} · local bridge · <b>MOCK</b></span></div>
        <div class="tutor-tabs"><button class=${cx(tab === 'chat' && 'on')} onClick=${() => setTab('chat')}>Ask</button><button class=${cx(tab === 'log' && 'on')} onClick=${() => setTab('log')}>History ${derived.doubts.length ? `(${derived.doubts.length})` : ''}</button></div>
        <button class="icon-btn" aria-label="close" onClick=${() => setOpen(false)}><${Icon} name="close" /></button>
      </header>
      ${tab === 'chat' ? html`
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
        ${derived.doubts.length === 0 ? html`<p class="small">No doubts yet.</p>` : [...derived.doubts].reverse().map((d) => html`<div class="log-item"><span class=${cx('status-dot', d.status)}></span><div><b>${d.text || 'Explain the highlighted text'}</b><div class="small">${ctxLabel(d.ctx)} · ${relTime(d.t, now())}${d.bridge ? ' · bridge' : ''}</div></div></div>`)}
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
    window.dispatchEvent(new CustomEvent('strata:note', { detail: { beat: pos.beat, quote: pos.text } }));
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
