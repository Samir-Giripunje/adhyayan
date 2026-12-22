import { html, useState, useEffect, useLayoutEffect, useRef, Md, cx, Icon, fmt, plain, relTime, useOverflowX } from '../lib.js';
import { emit, useStore, setNote, getDraft, setDraft, now } from '../store.js';
import { LAYERS, LAYER_META, layerProgress, sectionProgress, topicEvidence, EVIDENCE_LABEL, topicHealth, kcHealth, proofAvailability } from '../core/rules.js';
import { WIDGETS } from '../widgets.js';
import { evalPredicate } from '../core/predicate.js';
import { grade } from '../core/grade.js';
import { Question, Bar, Health, Modal } from './ui.js';
import { setCtx, openTutor } from './tutor.js';
import { crumbsFor } from '../core/legacy.js';
import { HandsOn } from './handson.js';
import { Interview } from './interview.js';
import { RealWorld } from './realworld.js';
import { Button, IconButton, Chip, Field, Textarea } from './kit.js';
import { DiagramCard, CompareCard } from './diagram.js';
import { TurnBlock, RecapCard } from './turns.js';
import { CodeCell } from './cell.js';
import { showsWhitespace, LEADING_WS, folds, foldSummary } from '../core/cell.js';
import { SystemsBlock } from './systems.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function TopicPage({ topicId, layer }) {
  const { content, derived } = useStore();
  const topic = content.topics[topicId];
  const L = LAYERS.includes(layer) ? layer : 'basics';
  useEffect(() => {
    if (!topic) return;
    const last = derived.lastLocation;
    if (!last || last.topic !== topicId || last.layer !== L) emit('visit', { topic: topicId, layer: L });
    setCtx({ topic: topicId, layer: L, beat: null, beatTitle: '', section: LAYER_META[L].name, selection: '', blockIndex: -1 });
    window.scrollTo({ top: 0 });
  }, [topicId, L]);
  if (!topic) return html`<div class="page"><p>Topic not found.</p></div>`;
  if (topic.status === 'stub') return html`<${StubTopic} topic=${topic} />`;
  return html`<div class="topic-page">
    <${TopicHeader} topic=${topic} />
    <div class="topic-grid">
      <${StrataRail} topic=${topic} layer=${L} />
      <main class="lesson-main" data-askable>
        ${['basics', 'intermediate', 'advanced'].includes(L) && html`<${LayerView} key=${L} topic=${topic} layer=${L} />`}
        ${L === 'hands-on' && html`<${HandsOn} topic=${topic} />`}
        ${L === 'interview' && html`<${Interview} topic=${topic} />`}
        ${L === 'real-world' && html`<${RealWorld} topic=${topic} />`}
        <${LayerNav} topic=${topic} layer=${L} />
      </main>
    </div>
  </div>`;
}

function StubTopic({ topic }) {
  return html`<div class="page narrow"><div class="card">
    <span class="badge stub">Stub topic</span><h1 class="display">${topic.title}</h1><${Md} src=${topic.summary_md} />
    <p>This topic only carries a review bank (${topic.dpp_bank.length} items) so the DPP can mix earlier material into today's sheet. The agent swarm fills the remaining sections with <code>topic-schema.json</code>.</p>
    <${Button} href="#/map">Back to the map</${Button}></div></div>`;
}

function TopicHeader({ topic }) {
  const { derived, content, now: t } = useStore();
  const [rootCrumb, sectionCrumb] = crumbsFor(content.roadmap, topic.id);
  const ev = topicEvidence(derived, topic.id);
  const h = topicHealth(derived, topic, t);
  const proof = proofAvailability(derived, topic.id, t);
  const [kcOpen, setKcOpen] = useState(false);
  return html`<header class="topic-head">
    <div class="crumbs"><a href="#/map">${rootCrumb}</a>${sectionCrumb && html`<span>›</span><span>${sectionCrumb}</span>`}</div>
    <div class="topic-title-row">
      <div>
        <h1 class="display">${topic.title}</h1>
        <p class="subtitle">${topic.subtitle}</p>
      </div>
      <div class="topic-badges">
        ${topic.status === 'sample' && html`<span class="badge sample" title="Demonstration content written to show the framework end to end">Sample content</span>`}
        <span class=${`badge ev-${ev}`}>${EVIDENCE_LABEL[ev]}</span>
        <${Health} r=${h} label=${h == null ? 'no recall data yet' : `recall ${Math.round(h * 100)}%`} />
      </div>
    </div>
    <div class="topic-meta">
      <span><${Icon} name="clock" size=${14} /> ~${Math.round(topic.est_minutes / 60 * 10) / 10} h total</span>
      <${Button} variant="link" onClick=${() => setKcOpen(!kcOpen)}><${Icon} name="target" size=${14} /> ${topic.kcs.length} knowledge components ${kcOpen ? '▴' : '▾'}</${Button}>
      ${proof.open && html`<${Button} variant="primary" size="sm" href=${`#/proof/${topic.id}/${proof.set}`}><${Icon} name="shield" size=${14} /> ${proof.set === 1 ? 'Proof check unlocked' : 'Retained check unlocked'}</${Button}>`}
    </div>
    ${kcOpen && html`<div class="kc-grid">${topic.kcs.map((k) => html`<div class="kc-item"><${Health} r=${kcHealth(derived, k.id, t)} /><span class="kc-layer">${LAYER_META[k.layer].short}</span><span><${Md} inline src=${k.statement} /></span></div>`)}</div>`}
  </header>`;
}

function StrataRail({ topic, layer }) {
  const { derived } = useStore();
  const doubtsByBeat = {};
  for (const d of derived.doubts) if (d.ctx?.beat) doubtsByBeat[d.ctx.beat] = (doubtsByBeat[d.ctx.beat] || 0) + 1;
  return html`<nav class="strata" aria-label="Topic layers">
    <div class="strata-cap">surface · real world</div>
    ${[...LAYERS].reverse().map((l) => {
      const p = sectionProgress(derived, topic, l);
      const active = l === layer;
      const beats = topic.layers?.[l]?.beats;
      return html`<div class=${cx('stratum', `s-${l}`, active && 'active', p?.cleared && 'cleared')}>
        <a class="stratum-head" href=${`#/t/${topic.id}/${l}`}>
          <span class="stratum-n">${LAYER_META[l].n}</span>
          <span class="stratum-name">${LAYER_META[l].short}</span>
          ${p?.cleared ? html`<${Icon} name="check" size=${14} />` : html`<span class="stratum-pct">${Math.round((p?.frac || 0) * 100)}%</span>`}
          <span class="stratum-fill" style=${`width:${Math.round((p?.frac || 0) * 100)}%`}></span>
        </a>
        ${active && beats && html`<ol class="stratum-beats">${beats.map((b, i) => html`<li class=${cx(derived.seen[topic.id]?.has(b.id) && 'seen')}><a href=${`#/t/${topic.id}/${l}`} onClick=${(e) => { e.preventDefault(); document.getElementById(b.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><span class="bn">${LAYER_META[l].n}.${i + 1}</span>${b.title}${doubtsByBeat[b.id] ? html`<span class="doubt-dot" title="doubts raised here">${doubtsByBeat[b.id]}</span>` : null}</a></li>`)}
          <li class="cp"><a href=${`#/t/${topic.id}/${l}`} onClick=${(e) => { e.preventDefault(); document.getElementById(`cp-${l}`)?.scrollIntoView({ behavior: 'smooth' }); }}><span class="bn">✓</span>Layer checkpoint</a></li></ol>`}
      </div>`;
    })}
    <div class="strata-cap bottom">bedrock · start here</div>
  </nav>`;
}

function LayerNav({ topic, layer }) {
  const i = LAYERS.indexOf(layer);
  const prev = LAYERS[i - 1], next = LAYERS[i + 1];
  return html`<div class="layer-nav">
    ${prev ? html`<${Button} variant="ghost" href=${`#/t/${topic.id}/${prev}`}><${Icon} name="back" size=${14} /> ${LAYER_META[prev].name}</${Button}>` : html`<span></span>`}
    ${next ? html`<${Button} variant="primary" href=${`#/t/${topic.id}/${next}`}>Next layer: ${LAYER_META[next].name} <${Icon} name="arrow" size=${14} /></${Button}>` : html`<${Button} variant="primary" href="#/dpp">Today's DPP <${Icon} name="arrow" size=${14} /></${Button}>`}
  </div>`;
}

function LayerView({ topic, layer }) {
  const { derived } = useStore();
  const L = topic.layers[layer];
  const p = layerProgress(derived, topic, layer);
  const rootRef = useRef();
  useEffect(() => {
    const els = rootRef.current?.querySelectorAll('[data-beat]') || [];
    const seenIo = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) {
        const b = e.target.dataset.beat;
        seenIo.unobserve(e.target);
        emit('beat_seen', { topic: topic.id, layer, beat: b });
      }
    }, { rootMargin: '0px 0px -55% 0px', threshold: 0 });
    const ctxIo = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setCtx({ beat: e.target.dataset.beat, beatTitle: e.target.dataset.beatTitle, blockIndex: -1 });
    }, { rootMargin: '-25% 0px -65% 0px' });
    const seen = derived.seen[topic.id] || new Set();
    els.forEach((el) => { if (!seen.has(el.dataset.beat)) seenIo.observe(el); ctxIo.observe(el); });
    return () => { seenIo.disconnect(); ctxIo.disconnect(); };
  }, [layer]);
  return html`<div class="layer" ref=${rootRef}>
    <section class=${cx('layer-intro', `s-${layer}`)}>
      <div class="layer-kicker">Layer ${LAYER_META[layer].n} of 6 · ${LAYER_META[layer].name}</div>
      <h2 class="display">${cap(L.title.split(': ')[1] || L.title)}</h2>
      <${Md} src=${L.goal_md} />
      <div class="layer-stats"><span><${Icon} name="clock" size=${14} /> ~${L.est_minutes} min</span><span>${p.seenN}/${p.beats} beats read</span><span>${p.correct}/${p.checks} checks right</span>${p.cleared && html`<span class="ok"><${Icon} name="check" size=${14} /> cleared</span>`}</div>
    </section>
    ${L.beats.map((b, i) => html`<${Beat} key=${b.id} beat=${b} n=${`${LAYER_META[layer].n}.${i + 1}`} topic=${topic} layer=${layer} />`)}
    <${Checkpoint} topic=${topic} layer=${layer} cp=${L.checkpoint} />
  </div>`;
}

function Beat({ beat, n, topic, layer }) {
  const { derived, state, content } = useStore();
  const noteKey = `${topic.id}:${beat.id}`;
  const note = state.notes[noteKey];
  const [noteOpen, setNoteOpen] = useState(false);
  const [draft, setDraftText] = useState(note?.text || '');
  useEffect(() => {
    const h = (e) => { if (e.detail.beat === beat.id) { setNoteOpen(true); setDraftText((x) => `${x ? x + '\n\n' : ''}> ${e.detail.quote}\n\n`); } };
    window.addEventListener('adhy:note', h);
    return () => window.removeEventListener('adhy:note', h);
  }, []);
  const bridges = Object.values(derived.bridges).filter((b) => b.block.anchor.beat === beat.id);
  const doubts = derived.doubts.filter((d) => d.ctx?.beat === beat.id).length;
  const items = [];
  beat.blocks.forEach((bl, i) => {
    items.push(html`<div class="block-wrap" data-block-index=${i} key=${i}><${Block} block=${bl} topic=${topic} layer=${layer} /></div>`);
    for (const br of bridges.filter((x) => x.block.anchor.after_block === i)) items.push(html`<${BridgeBlock} key=${br.block.id} br=${br} topic=${topic} layer=${layer} />`);
  });
  for (const br of bridges.filter((x) => !(x.block.anchor.after_block >= 0 && x.block.anchor.after_block < beat.blocks.length))) items.push(html`<${BridgeBlock} key=${br.block.id} br=${br} topic=${topic} layer=${layer} />`);
  return html`<section class="beat" id=${beat.id} data-beat=${beat.id} data-beat-title=${beat.title}>
    <header class="beat-head">
      <span class="beat-n">${n}</span>
      <h3>${beat.title}</h3>
      <div class="beat-kcs">${beat.kcs.map((k) => html`<span class="kc-tag" title=${content.kc[k]?.statement}>${k.replace('kc-', '')}</span>`)}</div>
    </header>
    ${items}
    <footer class="beat-foot">
      <${Button} variant="ghost" size="sm" onClick=${() => { setCtx({ beat: beat.id, beatTitle: beat.title, blockIndex: -1 }); openTutor({}); }}><${Icon} name="doubt" size=${14} /> Doubt about this beat</${Button}>
      <${Button} variant="ghost" size="sm" icon="note" class=${note && 'has-note'} aria-expanded=${noteOpen ? 'true' : 'false'} onClick=${() => setNoteOpen(!noteOpen)}>${note ? 'Your note' : 'Add note'}</${Button}>
      ${doubts > 0 && html`<span class="small muted">${doubts} doubt${doubts > 1 ? 's' : ''} raised here</span>`}
    </footer>
    ${noteOpen && html`<div class="note-box">
      <${Field} label="Your note">${(p) => html`<${Textarea} rows="4" placeholder="Write it in your own words. Explaining is remembering." value=${draft} onInput=${(e) => setDraftText(e.target.value)} ...${p} />`}</${Field}>
      <div class="btn-row"><${Button} variant="primary" size="sm" onClick=${() => { setNote(noteKey, draft, { topic: topic.id, beat: beat.id, title: beat.title, layer }); setNoteOpen(false); }}>Save note</${Button}><${Button} variant="ghost" size="sm" onClick=${() => setNoteOpen(false)}>Close</${Button}>${note && html`<span class="small muted">saved ${relTime(note.t, now())}</span>`}</div>
    </div>`}
  </section>`;
}

// state/onState: what the lesson page keeps for a block (a code cell's code, a stepped picture's place); lead: the
// block is the next thing to do; all: "Show the whole lesson" is on (a stepped picture lists every step and its pause questions
// under it). Other blocks ignore them.
export function Block({ block, topic, layer, visual, state, onState, lead, all }) {
  switch (block.type) {
    case 'diagram': return html`<${DiagramCard} block=${block} state=${state} onState=${onState} all=${all} />`;
    case 'code_cell': return html`<${CodeCell} block=${block} rec=${state} onChange=${onState} lead=${lead} />`;
    case 'prose': return html`<${Md} src=${block.md} class="prose" />`;
    case 'predict': return html`<div class="predict-card"><${Question} q=${block.question} ctx="predict" topic=${topic.id} layer=${layer} /></div>`;
    case 'check': return html`<${Question} q=${block.question} ctx="lesson" topic=${topic.id} layer=${layer} />`;
    case 'visual': return html`<${VisualBlock} block=${block} topic=${topic} layer=${layer} />`;
    case 'worked_example': return html`<${Worked} block=${block} />`;
    case 'math': return html`<${MathBlock} block=${block} />`;
    case 'code': return html`<${CodeBlock} block=${block} open=${state} onOpen=${onState} all=${all} />`;
    case 'callout': return html`<${Callout} block=${block} />`;
    case 'systems': return html`<${SystemsBlock} block=${block} />`;
    case 'compare': return visual ? html`<${CompareCard} block=${block} />` : html`<${Compare} title=${block.title} columns=${block.columns} rows=${block.rows} />`;
    case 'turn': return html`<${TurnBlock} block=${block} />`;
    case 'remember': return html`<${Remember} block=${block} />`;
    case 'rewind': return html`<details class="rewind"><summary><${Icon} name="rewind" size=${14} /> Rewind: ${block.title} <span class="small muted">(skip if you know this)</span></summary><${Md} src=${block.md} /></details>`;
    default: return html`<div class="unknown-block">Unknown block type <code>${block.type}</code></div>`;
  }
}

// A remember card that asks a question keeps its points closed until the learner has thought about it.
function Remember({ block }) {
  const [shown, setShown] = useState(false);
  return html`<${RecapCard} block=${block} ...${block.ask ? { shown, onShow: () => setShown(true) } : {}} />`;
}

function VisualBlock({ block, topic, layer }) {
  const { derived } = useStore();
  const W = WIDGETS[block.widget];
  const done = block.tasks.map((t) => derived.vt.has(`${block.id}:${t.id}`));
  const next = done.indexOf(false);
  const latest = useRef();
  latest.current = { next, done };
  const onState = (vars, user) => {
    const { next: nx } = latest.current;
    if (!user || nx < 0) return;
    const task = block.tasks[nx];
    if (evalPredicate(task.when, vars)) emit('visual_task', { visual: block.id, task: task.id, topic: topic.id, layer });
  };
  return html`<figure class="visual" id=${block.id}>
    <div class="visual-head"><span class="visual-kicker"><${Icon} name="spark" size=${13} /> Interactive</span><h4>${block.title}</h4><${Md} src=${block.goal_md} class="visual-goal" /></div>
    <div class="visual-stage" aria-label=${block.alt}>
      ${W ? html`<${W.Component} params=${block.params || {}} onState=${onState} />` : html`<div class="storyboard"><p class="small">Widget <code>${block.widget}</code> isn't built yet. It's queued for a widget-building agent. The storyboard:</p>${(block.storyboard || []).map((f) => html`<div class="frame"><b>Frame ${f.frame}</b><${Md} src=${f.md} /></div>`)}</div>`}
    </div>
    ${block.tasks.length > 0 && html`<ol class="vtasks">${block.tasks.map((t, i) => html`<li class=${cx(done[i] && 'done', i === next && 'current', i > next && next >= 0 && 'locked')}>
      <span class="vt-mark">${done[i] ? html`<${Icon} name="check" size=${13} />` : i + 1}</span>
      <div><div class="vt-prompt"><${Md} src=${t.prompt} inline /></div>${done[i] && html`<div class="aha"><b>Aha:</b> <${Md} src=${t.aha_md} inline /></div>`}</div>
      ${done[i] && html`<span class="xp-chip">+3</span>`}
    </li>`)}</ol>`}
    ${block.caption_md && html`<figcaption><${Md} src=${block.caption_md} inline /></figcaption>`}
  </figure>`;
}

// A worked example, revealed step by step. In a flow lesson its last step can be left to the learner: `turn` is that
// step (a rendered Turn), shown once the worked steps are out; `open` starts with every step shown.
// How many steps are revealed: kept here, or (a flow lesson) by the page through at/onAt, so it survives a reload and
// "Show the whole lesson". open shows every step without changing that count.
export function Worked({ block, turn = null, open = false, at, onAt }) {
  const N = block.steps.length;
  const [local, setLocal] = useState(open ? N : 0);
  useEffect(() => { if (open && !onAt) setLocal(N); }, [open]);
  const kept = onAt ? Math.max(0, Math.min(N, at | 0)) : local;
  const shown = onAt && open ? N : kept;
  const setShown = (k) => (onAt ? onAt(k) : setLocal(k));
  const all = shown >= N;
  return html`<div class=${cx('worked', turn && 'has-turn')}>
    <div class="worked-head"><span class="kicker"><${Icon} name="list" size=${13} /> Worked example</span><h4>${block.title}</h4></div>
    <${Md} src=${block.problem_md} class="worked-problem" />
    <ol class="worked-steps">${block.steps.slice(0, shown).map((s, i) => html`<li class="step-in"><${Md} src=${s.md} />${s.why_md && html`<div class="why"><${Md} src=${s.why_md} inline /></div>`}</li>`)}</ol>
    ${!all ? html`<div class="worked-cta"><span class="small muted">Try step ${shown + 1} yourself first, then reveal.</span><${Button} size="sm" onClick=${() => setShown(shown + 1)}>Reveal step ${shown + 1} of ${block.steps.length}</${Button}>${shown === 0 && html`<${Button} variant="ghost" size="sm" onClick=${() => setShown(block.steps.length)}>Show all</${Button}>`}</div>`
      : html`<div class="worked-answer"><${Icon} name="check" size=${14} /> <${Md} src=${block.answer_md} inline /></div>
        ${turn && html`<ol class="worked-steps worked-last" start=${block.steps.length + 1}><li class="step-in">${turn}</li></ol>`}`}
  </div>`;
}

function MathBlock({ block }) {
  const [parts, setParts] = useState(false);
  return html`<div class="math-block">
    <${Md} src=${`$$${block.tex}$$`} />
    <${Md} src=${block.explain_md} class="small-prose" />
    ${block.parts && html`<${Button} variant="link" onClick=${() => setParts(!parts)}>${parts ? 'Hide' : 'Read it'} symbol by symbol</${Button}>
    ${parts && html`<table class="sym-table">${block.parts.map((p) => html`<tr><td class="sym">${p.symbol}</td><td>${p.means}</td></tr>`)}</table>`}`}
  </div>`;
}

// Writes `code` into `el`: Python coloured (CodeMirror's runMode, when it loaded), anything else literal. With `ws`
// (show_whitespace: true or line numbers from 1), each marked line's leading spaces go in a span.ws-lead the stylesheet
// dots, one dot per space; the text is still the code's own spaces, so a selection copies the code unchanged.
export function paintCode(el, code, lang, ws = null) {
  el.textContent = '';
  const tokens = [];
  if (window.CodeMirror?.runMode && lang === 'python') window.CodeMirror.runMode(code, 'python', (text, style) => tokens.push([text, style || null]));
  else tokens.push([code, null]);
  let line = 1, atStart = true, lead = null;
  const put = (text, style) => {
    if (!text) return;
    if (!style) { el.appendChild(document.createTextNode(text)); return; }
    const span = document.createElement('span');
    span.className = `cm-${style.trim().replace(/ +/g, ' cm-')}`;
    span.textContent = text;
    el.appendChild(span);
  };
  for (const [text, style] of tokens) {
    String(text).split('\n').forEach((part, k) => {
      if (k > 0) { el.appendChild(document.createTextNode('\n')); line++; atStart = true; lead = null; }
      let rest = part;
      if (atStart && ws && showsWhitespace(ws, line)) {
        const m = LEADING_WS.exec(rest)?.[0] || '';
        if (m) {
          if (!lead) { lead = document.createElement('span'); lead.className = 'ws-lead'; lead.dataset.n = '0'; el.appendChild(lead); }
          lead.textContent += m;
          lead.dataset.n = String(lead.textContent.length);
          rest = rest.slice(m.length);
        }
      }
      if (rest) atStart = false;
      put(rest, style);
    });
  }
}

// Only Python is coloured. Any other language (text and http among them: a raw request, a DNS record) is literal text.
// A block wider than its box (a long line, a list of ten reads on a phone) scrolls inside it and says so in the bar.
// show_whitespace draws leading spaces (paintCode); the bar says so, and Copy gives the code as written.
// collapsed: one line (the summary and the line count) that opens on a click, and folds again from the bar. `open` /
// `onOpen`: the lesson page keeps whether the learner opened it (else it is kept here); `all` (Show the whole
// lesson) shows it open.
export function CodeBlock({ block, open: kept, onOpen, all = false }) {
  const ref = useRef();
  const pre = useRef();
  const [copied, setCopied] = useState(false);
  const [local, setLocal] = useState(false);
  const foldable = folds(block);
  const open = !foldable || all || (onOpen ? kept === true : local);
  const setOpen = (v) => (onOpen ? onOpen(v) : setLocal(v));
  const sum = foldable ? foldSummary(block) : null;
  // The code element's content is set here only, never as a Preact child: a re-render (the block turning wide in a
  // narrow column) would put the plain text back after the highlighted lines and show the code twice.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    paintCode(el, block.code, block.lang, block.show_whitespace || null);
  }, [block.code, block.lang, JSON.stringify(block.show_whitespace ?? null), open]);
  const wide = useOverflowX(pre, [block.code, open]);
  const ws = !!block.show_whitespace;
  if (!open) {
    return html`<figure class="code-block is-folded" data-folded="">
      <button type="button" class="code-fold" aria-expanded="false" data-testid="code-open" onClick=${() => setOpen(true)}>
        <${Icon} name="chev" size=${14} /><span class="code-fold-label">${sum.label}</span><span class="code-fold-n"> · ${sum.count}</span><span class="code-fold-cta">Show</span>
      </button>
      ${block.caption_md && html`<figcaption><${Md} src=${block.caption_md} inline /></figcaption>`}
    </figure>`;
  }
  return html`<figure class=${cx('code-block', ws && 'show-ws', foldable && 'is-open')} data-wide=${wide ? '' : undefined}>
    <div class="code-bar"><span>${sum ? html`<span class="code-fold-label">${sum.label}</span> · ${sum.count}` : block.lang}${ws && html`<span class="code-ws-note" data-testid="code-ws-note"> · dots mark spaces</span>`}</span>${wide && html`<span class="code-more" data-testid="code-more">Scroll for more <${Icon} name="arrow" size=${12} /></span>`}<span class="code-actions">${foldable && !all && html`<${Button} variant="ghost" size="sm" aria-expanded="true" data-testid="code-fold" onClick=${() => setOpen(false)}>Fold</${Button}>`}<${Button} variant="ghost" size="sm" icon=${copied ? 'check' : 'copy'} aria-live="polite" onClick=${() => { navigator.clipboard?.writeText(block.code); setCopied(true); setTimeout(() => setCopied(false), 1200); }}>${copied ? 'Copied' : 'Copy'}</${Button}></span></div>
    <pre class="cm-s-strata" ref=${pre} tabindex=${wide ? '0' : undefined}><code ref=${ref}></code></pre>
    ${block.caption_md && html`<figcaption><${Md} src=${block.caption_md} inline /></figcaption>`}
  </figure>`;
}

const CALLOUT_ICON = { misconception: 'x', tip: 'spark', warning: 'bolt', history: 'clock', analogy: 'bridge', production: 'globe' };
const CALLOUT_LABEL = { misconception: 'Common misconception', tip: 'Tip', warning: 'Watch out', history: 'History', analogy: 'Analogy', production: 'In production' };
export function Callout({ block }) {
  return html`<aside class=${`callout c-${block.kind}`}>
    <div class="callout-head"><${Icon} name=${CALLOUT_ICON[block.kind]} size=${15} /><span>${CALLOUT_LABEL[block.kind]}</span>${block.title && html`<b class="callout-title"><${Md} src=${block.title} inline /></b>`}</div>
    <${Md} src=${block.md} />
  </aside>`;
}

export function Compare({ title, columns, rows }) {
  return html`<div class="compare"><div class="compare-title">${title}</div><div class="tbl-scroll"><table>
    <thead><tr>${columns.map((c) => html`<th><${Md} src=${c} inline /></th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr>${r.map((c, i) => (i === 0 ? html`<th><${Md} src=${c} inline /></th>` : html`<td><${Md} src=${c} inline /></td>`))}</tr>`)}</tbody>
  </table></div></div>`;
}

export function BridgeBlock({ br, topic, layer }) {
  const { derived } = useStore();
  const b = br.block;
  const [json, setJson] = useState(false);
  const doubt = derived.doubts.find((d) => d.id === br.doubt);
  if (br.status === 'reverted') return html`<div class="bridge reverted" data-bridge=${b.id}><${Icon} name="undo" size=${14} /> Explanation “${b.title}” removed <${Button} variant="link" onClick=${() => emit('bridge_reapplied', { id: b.id, topic: topic.id })}>re-apply</${Button}></div>`;
  return html`<div class="bridge flash-in" data-bridge=${b.id}>
    <div class="bridge-head">
      <span class="bridge-tag"><${Icon} name="spark" size=${14} /> Added for you</span>
      <${Chip} class="kind">${b.kind}</${Chip}>
      <span class="small muted">added from your doubt${doubt?.text ? html`: <i>“${doubt.text.slice(0, 70)}”</i>` : ''} · ${b.provenance?.mocked ? 'an example answer' : `written by ${String(b.provenance?.agent || 'your tutor').replace(/ via local bridge.*$/, '')}`}</span>
      <span class="grow"></span>
      ${br.verified === true && html`<span class="holds"><${Icon} name="check" size=${13} /> holds</span>`}
      <${IconButton} icon="code" size=${15} label="View the patch (schema-valid JSON)" onClick=${() => setJson(true)} />
      <${IconButton} icon="undo" size=${15} label="Revert this bridge" onClick=${() => emit('bridge_reverted', { id: b.id, topic: topic.id })} />
    </div>
    ${b.anchor.quote && html`<blockquote class="sel-quote">${b.anchor.quote}</blockquote>`}
    <h4>${b.title}</h4>
    <${Md} src=${b.md} />
    ${b.diagram && html`<div class="bridge-diagram"><${DiagramCard} block=${b.diagram} testid="bridge-diagram" /></div>`}
    ${b.verify && html`<${Question} q=${b.verify} ctx="bridge" topic=${topic.id} layer=${layer} onResult=${(r) => emit('bridge_verify', { id: b.id, correct: r.correct, kcs: b.verify.kcs, misconception: r.misconception, topic: topic.id })} />`}
    ${br.verified === false && html`<p class="small warn-text">This explanation didn't settle it yet. Ask a follow-up and the tutor will go one level more basic.</p>`}
    ${json && html`<${Modal} title="Patch: one schema-valid block" onClose=${() => setJson(false)} wide>
      <p class="small">This is exactly what would be committed to your study repo as <code>patches/${topic.id}/${b.id}.json</code>. It is the same <code>block_bridge</code> type the swarm uses, so a bridge that holds can be proposed upstream unchanged.</p>
      <pre class="json">${JSON.stringify(b, null, 2)}</pre></${Modal}>`}
  </div>`;
}

function Checkpoint({ topic, layer, cp }) {
  const { derived } = useStore();
  const key = `cp:${topic.id}:${layer}`;
  const [answers, setAnswers] = useState(() => getDraft(key) || {});
  const [graded, setGraded] = useState(false);
  const status = derived.checkpoints[`${topic.id}:${layer}`];
  const set = (qid, v) => { const a = { ...answers, [qid]: v }; setAnswers(a); setDraft(key, a); };
  const results = graded ? cp.questions.map((q) => grade(q, answers[q.id]) || { correct: false }) : [];
  const score = results.filter((r) => r.correct).length;
  const submit = () => {
    const rs = cp.questions.map((q) => grade(q, answers[q.id]) || { correct: false, label: '(blank)' });
    cp.questions.forEach((q, i) => emit('answer', { qid: q.id, kind: q.kind, ctx: 'checkpoint', correct: rs[i].correct, choice: answers[q.id], kcs: q.kcs, misconception: rs[i].misconception, topic: topic.id, layer, difficulty: q.difficulty, choiceLabel: rs[i].label }));
    const s = rs.filter((r) => r.correct).length;
    emit('checkpoint', { topic: topic.id, layer, score: s, total: cp.questions.length, passed: s >= cp.pass });
    setGraded(true);
    setDraft(key, undefined);
  };
  const retry = () => { setAnswers({}); setGraded(false); };
  const answered = cp.questions.filter((q) => grade(q, answers[q.id]) != null).length;
  return html`<section class=${cx('checkpoint', status?.passed && 'passed')} id=${`cp-${layer}`}>
    <header><span class="kicker"><${Icon} name="shield" size=${14} /> Layer checkpoint</span><h3>Pass ${cp.pass} of ${cp.questions.length} to clear ${LAYER_META[layer].name}</h3>
      ${status?.passed && !graded ? html`<p class="ok-text"><${Icon} name="check" size=${14} /> Cleared (best ${status.best}/${cp.questions.length}). Retake any time; only first-time correct answers pay XP.</p>` : html`<p class="small muted">No hints. Answer everything, then submit. Feedback comes after, the way it would in an exam.</p>`}
    </header>
    ${cp.questions.map((q, i) => html`<div class="cp-q"><span class="cp-n">${i + 1}</span><${Question} q=${q} mode="sheet" value=${answers[q.id]} onChange=${(v) => set(q.id, v)} graded=${graded} compact /></div>`)}
    <div class="cp-foot">
      ${graded ? html`<div class=${cx('cp-score', score >= cp.pass ? 'ok' : 'bad')}><b>${score}/${cp.questions.length}</b> ${score >= cp.pass ? 'Layer cleared.' : `Need ${cp.pass}. Read the explanations, then retry.`}</div><${Button} onClick=${retry}>Retake</${Button}>`
        : html`<span class="small muted">${answered}/${cp.questions.length} answered</span><${Button} variant="primary" disabled=${answered < cp.questions.length} onClick=${submit}>Submit checkpoint</${Button}>`}
    </div>
  </section>`;
}
