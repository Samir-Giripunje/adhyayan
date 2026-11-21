import { html, useState, useEffect, useRef, Md, cx, Icon, relTime, download } from '../lib.js';
import { emit, useStore, exportProgress, importProgress, resetProgress, now } from '../store.js';
import { LAYER_META } from '../core/rules.js';
import { validators } from '../content.js';
import { topicStats, AUTHORING_MINIMUMS } from '../core/legacy.js';
import { lint, splitKept } from '../core/lint.js';
import { courseIds, loadCourseBundle, browserValidator, loadBuildRun } from '../course-loader.js';
import { WIDGETS } from '../widgets.js';
import { Empty, Modal } from './ui.js';
import { setCtx, jumpToBridge, openTutor } from './tutor.js';
import { PROVIDERS } from '../core/tutor.js';
import { Button, Chip, Segmented } from './kit.js';

const TABS = [['doubts', 'Doubts'], ['mistakes', 'Mistakes'], ['notes', 'Notes'], ['bridges', 'Bridges'], ['progress', 'Save & sync'], ['contract', 'Swarm contract']];

export function NotebookPage({ tab = 'doubts' }) {
  const { derived, content } = useStore();
  useEffect(() => setCtx({ topic: content.primary, layer: null, beat: null, beatTitle: '', section: 'Notebook', selection: '' }), []);
  const counts = { doubts: derived.doubts.length, mistakes: Object.values(derived.mistakes).filter((m) => m.status === 'active').length, bridges: Object.keys(derived.bridges).length };
  return html`<div class="page notebook">
    <header class="nb-head"><div class="kicker">Notebook</div><h1 class="display">Your learning record</h1><p class="small muted">Everything here is plain data on your machine: doubts, mistakes, notes, bridges and the evidence log. Export it any time.</p></header>
    <nav class="tabs big">${TABS.map(([id, label]) => html`<a class=${cx(tab === id && 'on')} href=${`#/notebook/${id}`}>${label}${counts[id] ? html` <b class="count">${counts[id]}</b>` : ''}</a>`)}</nav>
    <div class="nb-body">
      ${tab === 'doubts' && html`<${Doubts} />`}
      ${tab === 'mistakes' && html`<${Mistakes} />`}
      ${tab === 'notes' && html`<${Notes} />`}
      ${tab === 'bridges' && html`<${Bridges} />`}
      ${tab === 'progress' && html`<${Progress} />`}
      ${tab === 'contract' && html`<${Contract} />`}
    </div>
  </div>`;
}

const tutorLine = (d) => [PROVIDERS[d.provider]?.label, d.model, d.usage && `${((d.usage.input || 0) + (d.usage.cache_read || 0) + (d.usage.cache_write || 0) + (d.usage.output || 0)).toLocaleString()} tokens`].filter(Boolean).join(' · ');
const where = (c, content) => [content.topics[c?.topic]?.title, c?.layer && LAYER_META[c.layer]?.short, c?.beatTitle || c?.section].filter(Boolean).join(' › ');

function Doubts() {
  const { derived, content, now: t } = useStore();
  const [f, setF] = useState('all');
  const list = [...derived.doubts].reverse().filter((d) => f === 'all' || d.status === f);
  if (!derived.doubts.length) return html`<${Empty} icon="doubt" title="No doubts yet">Raise one from the bottom-right button, or highlight any lesson sentence and choose <i>Ask tutor</i>.</${Empty}>`;
  return html`<div>
    <${Segmented} label="Show" value=${f} onChange=${setF} options=${['all', 'open', 'resolved'].map((x) => [x, x])} />
    <ul class="doubt-list">${list.map((d) => html`<li class=${cx('doubt-item', d.status)}>
      <div class="di-head"><span class=${cx('status-dot', d.status)}></span><b>${d.text || 'Explain the highlighted text'}</b><span class="grow"></span><small>${relTime(d.t, t)}</small></div>
      <div class="small muted">${where(d.ctx, content)}${d.mocked === false ? ` · ${tutorLine(d)}` : d.matched ? ' · matched an anticipated doubt' : ' · fallback answer'}${d.disagrees ? ' · disagrees with the lesson' : ''}</div>
      ${d.ctx?.selection && html`<blockquote class="sel-quote">${d.ctx.selection}</blockquote>`}
      <details><summary>Tutor's answer${d.mocked === false ? '' : ' (mocked)'}</summary><${Md} src=${d.answer || '_No answer yet._'} />${d.deeper && html`<${Md} src=${d.deeper} />`}${(d.turns || []).map((x) => html`<p class="small"><b>Follow-up:</b> ${x.q}</p><${Md} src=${x.a || '_No answer yet._'} />`)}</details>
      <div class="btn-row">
        ${d.bridge ? html`<${Button} size="sm" onClick=${() => jumpToBridge(derived.bridges[d.bridge].block)}><${Icon} name="bridge" size=${13} /> View bridge${derived.bridges[d.bridge].verified ? ' (holds)' : ''}</${Button}>` : d.status === 'open' && html`<${Button} size="sm" onClick=${() => openTutor({})}>Continue in tutor</${Button}>`}
        ${d.status === 'open' && html`<${Button} variant="ghost" size="sm" onClick=${() => emit('doubt_resolve', { doubt: d.id, by: 'self', topic: d.topic })}>Mark resolved</${Button}>`}
      </div>
    </li>`)}</ul>
  </div>`;
}

function Mistakes() {
  const { derived, content, now: t } = useStore();
  const ms = Object.values(derived.mistakes).sort((a, b) => (a.status === b.status ? b.last - a.last : a.status === 'active' ? -1 : 1));
  if (!ms.length) return html`<${Empty} icon="target" title="No mistakes logged">Wrong answers, failed tests and traps in case studies land here, grouped by the misconception behind them. Each closes after two clean answers on the same idea.</${Empty}>`;
  return html`<div>
    <p class="small muted">Grouped by misconception, not by question: the same wrong belief usually shows up in many forms. A misconception closes after <b>2 clean answers</b> on its knowledge components. <b>Confidently wrong</b> means you marked “Sure” and missed; those get priority in the DPP.</p>
    <ul class="mistake-list">${ms.map((m) => { const mc = m.mc && content.mc[m.mc]; return html`<li class=${cx('mistake', m.status)}>
      <div class="mk-head"><span class=${cx('mk-status', m.status)}>${m.status === 'active' ? 'active' : 'resolved'}</span><b>${mc ? mc.wrong_belief : `Shaky on: ${content.kc[m.kcs[0]]?.statement || m.kcs[0] || 'unknown'}`}</b><span class="grow"></span><span class="mk-count">×${m.count}</span>${m.confident > 0 && html`<${Chip} class="warn">confidently wrong ×${m.confident}</${Chip}>`}</div>
      ${mc && html`<div class="mk-why"><b>Why it's wrong:</b> <${Md} src=${mc.why_wrong_md} inline /></div>`}
      <div class="small muted">Last seen ${relTime(m.last, t)} · ${m.cleanSince}/2 clean since · ${m.items.slice(-3).map((i) => i.ctx || 'item').join(', ')}</div>
    </li>`; })}</ul>
  </div>`;
}

function Notes() {
  const { state, content, now: t } = useStore();
  const notes = Object.entries(state.notes).sort((a, b) => b[1].t - a[1].t);
  if (!notes.length) return html`<${Empty} icon="note" title="No notes yet">Every beat has an <i>Add note</i> button, and highlighting text offers <i>Note</i>. Writing an idea in your own words is one of the cheapest ways to remember it.</${Empty}>`;
  return html`<ul class="notes-list">${notes.map(([k, n]) => html`<li class="note-card"><div class="small muted"><a href=${`#/t/${n.topic}/${n.layer || 'basics'}`}>${content.topics[n.topic]?.title} › ${n.title}</a> · ${relTime(n.t, t)}</div><${Md} src=${n.text} /></li>`)}</ul>`;
}

function Bridges() {
  const { derived, now: t } = useStore();
  const [show, setShow] = useState(null);
  const list = Object.values(derived.bridges).sort((a, b) => b.t - a.t);
  if (!list.length) return html`<${Empty} icon="bridge" title="No bridges yet">Raise a doubt, then choose <b>Patch the lesson here</b>. The tutor writes a schema-valid block into your copy of the topic, right where you got stuck.</${Empty}>`;
  const patchFile = (b) => JSON.stringify({ patch: 'adhy.bridge/1', topic: b.block.anchor.topic, op: 'insert', path: `layers.${b.block.anchor.layer}.beats[id=${b.block.anchor.beat}].blocks[after=${b.block.anchor.after_block}]`, block: b.block, evidence: { verified: !!b.verified, from_doubt: b.doubt } }, null, 2);
  return html`<div>
    <p class="small muted">A git-log of how your copy of each topic has grown. In the real product each line is a commit under <code>patches/</code> in your study repo. Bridges that hold can be proposed upstream, so the next learner never hits the same gap.</p>
    <ul class="patch-log">${list.map((b) => html`<li class=${cx('patch', b.status)}>
      <code class="sha">${b.block.id}</code>
      <div class="patch-main"><b>${b.block.title}</b><div class="small muted">+1 block in ${b.block.anchor.layer} › ${b.block.anchor.beat} · ${b.block.kind} · ${relTime(b.t, t)} · ${b.status}${b.verified ? ' · holds ✓' : b.verified === false ? ' · did not hold yet' : ' · not verified'}${b.upstream ? ' · proposed upstream' : ''}</div></div>
      <div class="btn-row">
        <${Button} variant="ghost" size="sm" onClick=${() => jumpToBridge(b.block)}>View</${Button}>
        <${Button} variant="ghost" size="sm" onClick=${() => setShow(b)}>Diff</${Button}>
        ${b.status === 'live' ? html`<${Button} variant="ghost" size="sm" onClick=${() => emit('bridge_reverted', { id: b.block.id, topic: b.block.anchor.topic })}>Revert</${Button}>` : html`<${Button} variant="ghost" size="sm" onClick=${() => emit('bridge_reapplied', { id: b.block.id, topic: b.block.anchor.topic })}>Re-apply</${Button}>`}
        <${Button} size="sm" disabled=${!b.verified} title=${b.verified ? '' : 'Only bridges that held (verify check passed) can go upstream'} onClick=${() => { download(`${b.block.id}.patch.json`, patchFile(b)); emit('bridge_upstream', { id: b.block.id, topic: b.block.anchor.topic }); }}>Propose upstream</${Button}>
      </div>
    </li>`)}</ul>
    ${show && html`<${Modal} title=${`Diff: ${show.block.id}`} onClose=${() => setShow(null)} wide><pre class="json diff">${patchFile(show).split('\n').map((l) => html`<span class="add">+ ${l}\n</span>`)}</pre></${Modal}>`}
  </div>`;
}

function Progress() {
  const { state, derived } = useStore();
  const fileRef = useRef();
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(false);
  const bytes = new Blob([JSON.stringify(state)]).size;
  const doImport = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { const n = importProgress(await f.text()); setMsg(`Imported ${n} events. Everything was rebuilt from the log.`); }
    catch (err) { setMsg(`Import failed: ${err.message}`); }
    e.target.value = '';
  };
  const types = state.events.reduce((m, e) => ({ ...m, [e.type]: (m[e.type] || 0) + 1 }), {});
  return html`<div class="progress-tab">
    <div class="card">
      <h3>Your data</h3>
      <p>Progress is an <b>append-only event log</b> (${state.events.length} events, ${(bytes / 1024).toFixed(1)} KB) plus notes and drafts. XP, levels, mastery, doubts and bridges are all <i>recomputed</i> from that log on load, so an export is complete by construction and an import replays exactly.</p>
      <div class="btn-row">
        <${Button} variant="primary" onClick=${() => download(`adhyayan-progress-${new Date().toISOString().slice(0, 10)}.json`, exportProgress())}><${Icon} name="download" size=${14} /> Export progress</${Button}>
        <${Button} onClick=${() => fileRef.current.click()}><${Icon} name="upload" size=${14} /> Import file…</${Button}>
        <input type="file" accept="application/json,.json" ref=${fileRef} style="display:none" onChange=${doImport} />
        <${Button} variant="ghost" class="danger" onClick=${() => setConfirm(true)}>Reset everything</${Button}>
      </div>
      ${msg && html`<p class="small">${msg}</p>`}
      <div class="event-types">${Object.entries(types).map(([k, v]) => html`<${Chip}>${k} ×${v}</${Chip}>`)}</div>
    </div>
    <div class="card">
      <h3>In the real product</h3>
      <p class="small">The same events are written as <code>events/&lt;device&gt;.jsonl</code> in a local git repo by the Referee process; notes as <code>notes/*.md</code>, bridges as <code>patches/&lt;topic&gt;/*.json</code>. Sync is <code>git push</code>. This prototype keeps them in <code>localStorage</code> with the identical shape.</p>
      <pre class="json small">${JSON.stringify(state.events.slice(-2), null, 2) || '[]'}</pre>
    </div>
    ${confirm && html`<${Modal} title="Reset all progress?" onClose=${() => setConfirm(false)}><p>This deletes every event, note and draft in this browser. Export first if you want to keep them.</p><div class="btn-row"><${Button} variant="danger" onClick=${() => { resetProgress(); setConfirm(false); setMsg('Progress reset.'); }}>Reset</${Button}><${Button} variant="ghost" onClick=${() => setConfirm(false)}>Cancel</${Button}></div></${Modal}>`}
  </div>`;
}

function Contract() {
  const { content } = useStore();
  const v = validators(content);
  const rows = Object.values(content.topics).map((t) => {
    const ok = v?.topic ? v.topic(t) : null;
    return { t, ok, errors: ok === false ? [...(v.topic.errors || [])] : [] };
  });
  const sample = content.topics[content.primary];
  const st = topicStats(sample);
  return html`<div class="contract">
    <p>The swarm writes topics into one JSON format (<a href="topic-schema.json" target="_blank">topic-schema.json</a>, rules in <a href="AUTHORING.md" target="_blank">AUTHORING.md</a>). This page validates every loaded topic in your browser with Ajv, the same check the swarm's validator agent runs before merging.</p>
    <table class="contract-table"><thead><tr><th>Topic file</th><th>Status</th><th>Schema</th></tr></thead><tbody>
      ${rows.map((r) => html`<tr><td>${r.t.title} <code>${r.t.id}.json</code></td><td><${Chip}>${r.t.status}</${Chip}></td><td>${r.ok === null ? 'validator unavailable (offline?)' : r.ok ? html`<span class="ok-text"><${Icon} name="check" size=${13} /> valid</span>` : html`<span class="bad-text">${r.errors.length} errors</span><pre class="json small">${r.errors.slice(0, 6).map((e) => `${e.instancePath} ${e.message}`).join('\n')}</pre>`}</td></tr>`)}
      ${content.loadErrors.map((e) => html`<tr><td><code>${e.file}</code></td><td>—</td><td class="bad-text">${e.error}</td></tr>`)}
    </tbody></table>
    <${CourseValidation} />
    <h3>Depth minimums for a full topic (from AUTHORING.md)</h3>
    <table class="contract-table"><thead><tr><th>Rule</th><th>Minimum</th><th>${sample.title}</th></tr></thead><tbody>
      ${AUTHORING_MINIMUMS.map((m) => html`<tr><td>${m.label}</td><td>${m.min}</td><td class=${st[m.key] >= m.min ? 'ok-text' : 'bad-text'}>${st[m.key]} ${st[m.key] >= m.min ? '✓' : '✗'}</td></tr>`)}
    </tbody></table>
    <h3>Widget registry</h3>
    <p class="small muted">Visual blocks reference these widgets. Tasks are predicates over the variables each widget exposes. An unknown widget id renders its storyboard and queues a widget-building agent.</p>
    <table class="contract-table"><thead><tr><th>widget</th><th>exposed variables</th><th>params</th></tr></thead><tbody>
      ${Object.entries(WIDGETS).map(([id, w]) => html`<tr><td><code>${id}</code></td><td class="small">${Object.entries(w.vars).map(([k, d]) => html`<div><code>${k}</code>: ${d}</div>`)}</td><td class="small">${w.params}</td></tr>`)}
    </tbody></table>
  </div>`;
}

function CourseValidation() {
  const [report, setReport] = useState(null);
  useEffect(() => {
    (async () => {
      const v = await browserValidator();
      const out = [];
      for (const id of await courseIds()) {
        const b = await loadCourseBundle(id);
        const schemaErrors = [['course', b.course], ...Object.values(b.units).map((u) => ['unit', u]), ...Object.values(b.topics).map((t) => ['topic', t])].flatMap(([k, d]) => v(k, d));
        const results = lint(b);
        const { open, kept } = splitKept(results, (await loadBuildRun(id))?.accepted);
        out.push({ id, title: b.course.title, results, blocking: open.length, kept: kept.map((r) => r.id), schemaErrors });
      }
      setReport(out);
    })().catch((e) => setReport({ error: String(e.message || e) }));
  }, []);
  if (!report) return html`<p class="small muted">Validating courses…</p>`;
  if (report.error) return html`<p class="bad-text">${report.error}</p>`;
  return html`<div data-testid="course-validation">${report.map((r) => html`
    <h3>Course validation: ${r.title}</h3>
    <p class="small muted">The same <code>app/core/lint.js</code> that <code>node tools/adhy.mjs validate</code> runs: schema shape, then lints L1–L23 by phase.</p>
    <p><b class=${r.blocking || r.schemaErrors.length ? 'bad-text' : 'ok-text'} data-testid="blocking-count">${r.blocking} blocking</b>${r.kept.length ? html` · <span class="muted" data-testid="kept-count">${r.kept.join(', ')} kept by the build (recorded in its run file)</span>` : ''} · ${r.schemaErrors.length} schema errors</p>
    <table class="contract-table"><thead><tr><th>Lint</th><th>Phase</th><th>Result</th><th>Detail</th></tr></thead><tbody>
      ${r.results.map((x) => html`<tr><td><code>${x.id}</code> ${x.rule}</td><td>${x.phase}</td><td class=${x.result === 'fail' ? 'bad-text' : x.result === 'pass' ? 'ok-text' : 'muted'}>${x.result}</td><td class="small">${x.detail}</td></tr>`)}
    </tbody></table>`)}</div>`;
}
