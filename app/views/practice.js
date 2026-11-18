import { html, useState, useEffect, useRef, Md, cx, Icon } from '../lib.js';
import { useStore, emit, emitMany, activeCourse, todayIndex, now, getDraft, setDraft } from '../store.js';
import { freezeSet, freezeHalfway, forge, reviewSession, matchStudied, practicePool } from '../core/assemble.js';
import { evidenceState, evidenceLabel, practicedParts, isDue } from '../core/evidence.js';
import { earlyExit, enoughForToday, RUNG_NAME } from '../core/ladder.js';
import { halfwayDue, setCap, label as topicLabel } from '../core/planner.js';
import { dateOf } from '../core/cal.js';
import { todayPlan, itemLookup, stockFn, servableItems } from '../plan.js';
import { ForgeRequest, GeneratedBadge } from './queue.js';
import { ItemCard, Rung, KIND_LABEL } from './items.js';
import { Workspace } from './handson.js';
import { EvGlyph } from './course.js';
import { Modal, Empty } from './ui.js';
import { setCtx, openTutor } from './tutor.js';

const SCOPES = [['session', 'Session'], ['today', 'Today'], ['unit', 'Unit'], ['pick', 'Pick']];

function metKcs(model, E, id) {
  const tp = E.topics[id];
  const info = model.info[id];
  if (!tp || !info) return [];
  if (tp.studiedDay != null) return info.kcs;
  return [...new Set(info.beats.filter((b) => tp.beats.has(b.id)).flatMap((b) => b.kcs))];
}

function scopeTopics(mode, model, E, day, plan, picked) {
  const studied = model.order.filter((id) => metKcs(model, E, id).length);
  if (mode === 'session') {
    const fromPlan = (plan.items.find((x) => x.kind === 'set')?.topics || []).filter((t) => metKcs(model, E, t.id).length).map((t) => ({ id: t.id, kcs: t.kcs.filter((k) => metKcs(model, E, t.id).includes(k)) }));
    if (fromPlan.length) return fromPlan;
    return studied.filter((id) => E.topics[id].lessonDay === day || E.topics[id].beats.size && [...E.topics[id].beats].length && E.topics[id].lessonDay === day).map((id) => ({ id, kcs: metKcs(model, E, id) }));
  }
  if (mode === 'today') return studied.filter((id) => E.topics[id].lessonDay === day || E.topics[id].setDays.includes(day)).map((id) => ({ id, kcs: metKcs(model, E, id) }));
  if (mode === 'unit') {
    const last = [...studied].pop();
    const unit = last && model.info[last].unit;
    return studied.filter((id) => model.info[id].unit === unit).map((id) => ({ id, kcs: metKcs(model, E, id) }));
  }
  return [...new Set([...studied, ...Object.keys(E.external)])].filter((id) => picked.includes(id) && model.info[id]).map((id) => ({ id, kcs: metKcs(model, E, id).length ? metKcs(model, E, id) : model.info[id].kcs }));
}

export function PracticePage({ sub, arg }) {
  const { derived, content } = useStore();
  const courseId = activeCourse();
  const { model, plan, day } = todayPlan(derived, content, courseId);
  const E = derived.E;
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: 'Abhyas · practice', selection: '' }), []);
  if (sub === 'halfway') return html`<${HalfwayPage} model=${model} unit=${arg} day=${day} />`;
  if (sub === 'repair') return html`<${RepairPage} model=${model} ref_=${decodeURIComponent(arg || '')} courseId=${courseId} />`;
  if (sub && sub !== 'session') return html`<${SetPage} model=${model} id=${sub} />`;
  const [mode, setMode] = useState('session');
  const [picked, setPicked] = useState([]);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const open = Object.values(E.sets).filter((s) => s.status === 'open');
  const scope = scopeTopics(mode, model, E, day, plan, picked);
  const S = setCap(model.setShare, plan.D_day);
  const usedToday = Object.values(E.sets).filter((s) => s.day === day && !s.halfway).reduce((a, s) => a + s.manifest.minutes, 0);
  const start = () => {
    const id = `set-${dateOf(day)}-${Math.floor(now() / 1000) % 100000}`;
    const reviewLeft = Math.max(0, plan.R_day - (plan.items.find((x) => x.kind === 'review')?.min || 0));
    const manifest = freezeSet({ id, created: new Date(now()).toISOString(), day, mode, scope, model, E, items: servableItems(content), seed: id, S: Math.max(5 * scope.length, S - usedToday), reviewLeft });
    emit('set.frozen', { manifest });
    location.hash = `#/practice/${id}`;
  };
  const studied = model.order.filter((id) => metKcs(model, E, id).length);
  const rungs = Object.fromEntries(studied.map((id) => [id, E.topics[id].ladder.rung]));
  const setsToday = {};
  for (const s of Object.values(E.sets)) if (s.day === day) for (const t of s.manifest.scope.topics) setsToday[t.id] = (setsToday[t.id] || 0) + 1;
  const enough = enoughForToday(rungs, setsToday);
  const half = halfwayDue(model, E, day);
  return html`<div class="page abhyas" data-testid="abhyas">
    <header class="page-head"><div class="kicker">Practice</div><h1 class="display">Abhyas <span class="deva" lang="hi">अभ्यास</span></h1>
      <p class="lede">Practice follows what you studied. Each Session Set climbs five demand rungs, L1 Recognise → L5 Design; problem types vary on their own axis. No negative marking, instant feedback.</p></header>
    ${enough && html`<div class="banner ok"><${Icon} name="check" /><span><b>Enough for today.</b> Every scope topic is at L3 or above, or you have done three sets' worth on one topic. Practice stays open; extra items pay nothing.</span></div>`}
    <div class="abhyas-grid">
      <section class="card set-start">
        <h3><${Icon} name="sheet" /> Session Set</h3>
        ${open.map((s) => html`<div class="open-set"><span>Open set · ${s.manifest.items.length} items · ${s.manifest.minutes} min · ${s.manifest.scope.topics.map((t) => model.info[t.id]?.label).join(', ')}</span><a class="btn sm primary" href=${`#/practice/${s.manifest.id}`}>Resume</a></div>`)}
        <div class="seg scope-seg" role="tablist" aria-label="scope">${SCOPES.map(([k, l]) => html`<button role="tab" aria-selected=${mode === k} class=${cx('seg-btn', mode === k && 'on')} onClick=${() => setMode(k)}>${l}</button>`)}</div>
        ${mode === 'pick' && html`<div class="pick-list">${[...new Set([...studied, ...Object.keys(E.external).filter((x) => model.info[x])])].map((id) => html`<label class="pick"><input type="checkbox" checked=${picked.includes(id)} onChange=${(e) => setPicked(e.target.checked ? [...picked, id] : picked.filter((x) => x !== id))} /> ${topicLabel(model, id)}${E.external[id] != null && !metKcs(model, E, id).length ? html` <span class="chip">logged</span>` : ''}</label>`)}</div>`}
        ${scope.length ? html`<ul class="scope-list">${scope.map((t) => html`<li><${EvGlyph} state=${evidenceState(E, t.id, model.info[t.id])} /><span class="mono">${model.info[t.id].label}</span> ${model.info[t.id].title} <span class="small muted">· ${t.kcs.length} KC${t.kcs.length > 1 ? 's' : ''}</span></li>`)}</ul>
          <div class="btn-row"><button class="btn primary" data-testid="start-set" onClick=${start}><${Icon} name="play" size=${13} /> Start a set (${scope.length} topic${scope.length > 1 ? 's' : ''})</button><span class="small muted">Today's sets ≤ S = ${S} min (${usedToday} used)</span></div>`
          : html`<p class="small muted">Nothing in this scope yet. Study a topic (Today → Learn), or log what you studied elsewhere.</p>`}
        <p class="small muted">The manifest freezes before the first item: a started set never changes, and newly studied topics go to a new set.</p>
      </section>
      <aside class="abhyas-side">
        ${half.map((h) => html`<section class="card"><h3><${Icon} name="layers" /> Halfway check</h3><p class="small">${model.units[h.unit].title}: 8 minutes over ${h.topics.map((x) => model.info[x].label).join(', ')}. Formative; it never blocks.</p><a class="btn sm primary" href=${`#/practice/halfway/${h.unit}`}>Start the halfway check</a></section>`)}
        <section class="card"><h3><${Icon} name="spark" /> Forge · generate more</h3><p class="small muted">Unseen stock first. With no agent connected, Forge serves stock or says "queued".</p><button class="btn sm" data-testid="forge-open" onClick=${() => setForgeOpen(true)}>Open Forge</button></section>
        <section class="card"><h3><${Icon} name="note" /> Studied elsewhere</h3><button class="btn sm" onClick=${() => setLogOpen(true)}>Log what I studied</button>${Object.keys(E.external).length > 0 && html`<p class="small muted">Logged: ${Object.keys(E.external).filter((x) => model.info[x]).map((x) => model.info[x].label).join(', ')}</p>`}</section>
      </aside>
    </div>
    <section class="card ladder-card"><h3><${Icon} name="target" /> Your ladder</h3>
      ${studied.length ? html`<table class="ladder-table"><thead><tr><th>Topic</th><th>Rung</th><th>Evidence</th><th>Practiced needs</th><th>Override</th></tr></thead><tbody>${studied.map((id) => { const tp = E.topics[id]; const pp = practicedParts(tp, model.info[id]); return html`<tr>
        <td><span class="mono">${model.info[id].label}</span> ${model.info[id].title}</td><td><${Rung} n=${tp.ladder.rung} /> <span class="small muted">${RUNG_NAME[tp.ladder.rung]}</span></td>
        <td><${EvGlyph} state=${evidenceState(E, id, model.info[id])} /> <span class="small">${evidenceLabel(E, id, model.info[id])}</span></td>
        <td class="small">${tp.practicedDay != null ? '✓' : [!pp.a && 'exit ticket', !pp.b && `set attempts (${pp.correct}/${pp.window} of last 6)`, !pp.c && 'practice code item'].filter(Boolean).join(' · ')}</td>
        <td><div class="ovr">${[['same', 'Same level'], ['harder', 'Harder'], ['type', 'Different type']].map(([op, l]) => html`<button class="chip" onClick=${() => override(model, E, id, op)}>${l}</button>`)}</div></td></tr>`; })}</tbody></table>` : html`<p class="small muted">Rungs appear once you have studied a topic. Each topic starts at L2 (apply); 2 unaided first-attempt successes on different item families promote it.</p>`}
    </section>
    ${forgeOpen && html`<${ForgeDrawer} model=${model} onClose=${() => setForgeOpen(false)} studied=${studied} />`}
    ${logOpen && html`<${LogStudied} courseId=${courseId} model=${model} onClose=${() => setLogOpen(false)} />`}
  </div>`;
}

function override(model, E, id, op) {
  const r = E.topics[id].ladder.rung;
  if (op === 'harder' && r < 5) emit('ladder.move', { topic: id, from: r, to: r + 1, why: 'learner: harder' });
  else if (op === 'same') { const last = E.topics[id].ladder.history.slice(-1)[0]; if (last && last.to > last.from) emit('ladder.move', { topic: id, from: r, to: last.from, why: 'learner: same level' }); else emit('override', { op: 'same-level', topic: id, why: 'learner: keep this rung' }); }
  else emit('override', { op: 'different-type', topic: id, why: 'learner: different item types next' });
}

function SetPage({ model, id }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const s = E.sets[id];
  if (!s) return html`<div class="page narrow"><${Empty} icon="sheet" title="Set not found"><a href="#/practice">Back to Abhyas</a></${Empty}></div>`;
  return html`<${SetRunner} model=${model} set=${s} ctx=${s.halfway ? 'halfway' : 'set'} />`;
}

export function SetRunner({ model, set, ctx }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const lookup = itemLookup(content);
  const m = set.manifest;
  const [results, setResults] = useState({});
  const [assisted, setAssisted] = useState({});
  const [skipped, setSkipped] = useState({});
  const t0 = useRef({});
  const answered = (row) => results[row.item] || E.items[row.item]?.attempts && graded(E, row.item, m.id);
  const done = m.items.filter((row) => answered(row) || skipped[row.item]).length;
  const submitted = set.status === 'submitted';
  const onResult = (row, it) => (r, meta) => {
    const sec = Math.round((now() - (t0.current[row.item] || now())) / 1000);
    const extra = row.slot === 'interleave' && /extra practice/.test(row.reason) && !it.kcs.some((k) => isDue(E, k, todayIndex()));
    emit('graded', { item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx, ref: m.id, slot: row.slot, correct: r.correct == null ? null : !!r.correct, first: true, assisted: !!assisted[row.item] || meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: sec, misconception: r.misconception || null, ...(extra ? { extra: true } : {}) });
    const next = { ...results, [row.item]: r };
    setResults(next);
    const topic = it.topic;
    const mine = m.items.filter((x) => x.slot === 'current' && lookup[x.item]?.topic === topic);
    const attempts = mine.map((x) => ({ item: x.item, ...(next[x.item] ? { correct: !!next[x.item].correct, first: true, seconds: Math.round((now() - (t0.current[x.item] || now())) / 1000) } : {}) })).filter((x) => x.correct != null);
    if (ctx === 'set' && attempts.length === 5 && earlyExit(attempts, Object.fromEntries(mine.map((x) => [x.item, lookup[x.item]?.est_seconds || 60])))) {
      const r0 = E.topics[topic]?.ladder.rung ?? 2;
      if (r0 < 5) emit('ladder.move', { topic, from: r0, to: r0 + 1, why: 'early exit: first 5 correct, unaided and fast' });
      setSkipped({ ...skipped, ...Object.fromEntries(mine.filter((x) => !next[x.item]).map((x) => [x.item, true])) });
    }
  };
  const submit = () => emit('set.submitted', { set: m.id });
  const byTopic = m.scope.topics;
  return html`<div class="page set-page" data-testid="set-runner">
    <header class="page-head"><div class="crumbs"><a href="#/practice">Abhyas</a><span>›</span><span>${ctx === 'halfway' ? 'Halfway check' : 'Session Set'}</span></div>
      <h1 class="display">${ctx === 'halfway' ? 'Halfway application check' : 'Session Set'}</h1>
      <p class="small muted">${m.items.length} items · ${m.minutes} min · scope ${m.scope.mode}: ${byTopic.map((t) => `${model.info[t.id]?.label} (L${m.rungs_at_start[t.id] || 2})`).join(', ')} · frozen ${m.created.slice(0, 16).replace('T', ' ')} · seed ${m.seed}</p>
      ${m.pending_coverage.length > 0 && html`<p class="small warn-text">Pending coverage: ${m.pending_coverage.join(', ')} (no unseen item; it leads the next set, or Forge queues one).</p>`}
      <div class="progress-bar"><i style=${`width:${Math.round((done / Math.max(1, m.items.length)) * 100)}%`}></i></div></header>
    <ol class="set-items">${m.items.map((row, i) => {
      const it = lookup[row.item];
      if (!it) return html`<li class="set-row missing">Item ${row.item} is not in the loaded stock.</li>`;
      if (!t0.current[row.item]) t0.current[row.item] = now();
      const prior = graded(E, row.item, m.id);
      return html`<li class=${cx('set-row', `slot-${row.slot}`, skipped[row.item] && 'skipped')} key=${row.item}>
        <div class="set-meta"><span class="sn">${i + 1}</span><span class=${cx('slot-chip', row.slot)}>${row.slot === 'current' ? `L${it.level}` : row.slot}</span><span class="small muted">${model.info[it.topic]?.label} · ${row.reason}</span>
          ${!prior && !results[row.item] && !skipped[row.item] && html`<button class=${cx('btn ghost sm', assisted[row.item] && 'has-note')} title="Before answering: topic context only, and it counts as help" onClick=${() => { setAssisted({ ...assisted, [row.item]: true }); setCtx({ topic: it.topic, section: `${ctx === 'halfway' ? 'Halfway check' : 'Session Set'} (counts as help)`, beat: null, beatTitle: '', item: null }); openTutor({}); }}><${Icon} name="doubt" size=${13} /> Doubt${assisted[row.item] ? ' · assisted' : ''}</button>`}</div>
        ${skipped[row.item] ? html`<p class="small muted">Skipped: early exit moved ${model.info[it.topic]?.label} up a rung.</p>` : prior && !results[row.item] ? html`<p class="small">${prior.correct ? '✓ correct' : '✗ not quite'} (answered earlier)</p>` : html`<${ItemCard} item=${it} profiles=${content.courses.profiles} extra=${html`<${GeneratedBadge} item=${it} />`} labelCtx=${{ ctx: ctx === 'halfway' ? 'mixed' : 'set', slot: row.slot }} onResult=${onResult(row, it)} />`}
      </li>`;
    })}</ol>
    <div class="set-foot">${submitted ? html`<span class="ok-text">Set submitted.</span><a class="btn primary" href="#/">Back to Today</a>` : html`<span class="small muted">${done}/${m.items.length} answered · no negative marking</span><button class="btn primary" data-testid="submit-set" disabled=${done < m.items.length} onClick=${submit}>Submit set</button><button class="btn ghost sm" onClick=${submit}>End set early</button>`}</div>
  </div>`;
}

function graded(E, item, ref) {
  return E.items[item]?.attempts ? (E.lastGraded?.[`${ref}|${item}`] ?? null) : null;
}

function HalfwayPage({ model, unit, day }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const existing = Object.values(E.sets).find((s) => s.halfway && s.manifest.scope.topics.some((t) => model.info[t.id]?.unit === unit));
  useEffect(() => {
    if (existing) return;
    const due = halfwayDue(model, E, day).find((h) => h.unit === unit);
    const topics = due?.topics || model.units[unit].route.slice(0, model.units[unit].halfwayAfter || 3);
    const id = `half-${unit}-${dateOf(day)}`;
    emit('set.frozen', { manifest: freezeHalfway({ id, created: new Date(now()).toISOString(), unit, topics, model, E, items: servableItems(content), seed: id }) });
  }, [unit]);
  if (!existing) return html`<div class="page"><p>Preparing the halfway check…</p></div>`;
  return html`<${SetRunner} model=${model} set=${existing} ctx="halfway" />`;
}

function RepairPage({ model, ref_, courseId }) {
  const { derived, content } = useStore();
  const E = derived.E;
  const a = E.actions.find((x) => `${x.attempt}#${x.index}` === ref_);
  const [answered, setAnswered] = useState(0);
  if (!a) return html`<div class="page narrow"><${Empty} icon="bridge" title="Repair not found"><a href="#/">Back to Today</a></${Empty}></div>`;
  const tp = E.topics[a.target];
  const rung = Math.max(1, (tp?.ladder.rung ?? 2) - 1);
  const pool = practicePool(content.courses.atlas.items, a.target).filter((x) => !E.exposure.has(x.id)).sort((x, y) => Math.abs(x.level - rung) - Math.abs(y.level - rung)).slice(0, a.kind === 'drill' ? 6 : a.kind === 'pacing' ? 5 : 4);
  const done = a.status === 'done';
  return html`<div class="page narrow repair-page" data-testid="repair">
    <div class="crumbs"><a href="#/">Today</a><span>›</span><span>Repair</span></div>
    <h1 class="display">Repair: ${model.info[a.target]?.title || a.target}</h1>
    <p class="lede">${a.reason}</p>
    ${a.kind === 'repair' && html`<p><a class="btn" href=${`#/c/${courseId}/t/${a.target}`}><${Icon} name="book" size=${13} /> Restudy the lesson's beats (≤ 12 min)</a></p>`}
    <p class="small muted">${pool.length} items at rung ${rung} (rung − 1). Extra practice: no XP; due KCs are rated.</p>
    ${pool.map((it) => html`<${ItemCard} key=${it.id} item=${it} profiles=${content.courses.profiles} onResult=${(r, meta) => { setAnswered(answered + 1); emit('graded', { item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx: 'extra', ref: ref_, slot: 'repair', correct: !!r.correct, first: true, assisted: meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: null, misconception: r.misconception || null, extra: true }); }} />`)}
    <div class="btn-row">${done ? html`<span class="ok-text">Repair done. Its retest falls due ≥ 1 study day from today.</span>` : html`<button class="btn primary" data-testid="repair-done" onClick=${() => emit('repair.done', { attempt: a.attempt, index: a.index, minutes: a.minutes })}>Mark the repair done</button>`}<a class="btn ghost" href="#/">Back to Today</a></div>
  </div>`;
}

export function ReviewPage() {
  const { derived, content } = useStore();
  const courseId = activeCourse();
  const { model, plan, day } = todayPlan(derived, content, courseId);
  const E = derived.E;
  const item = plan.items.find((x) => x.kind === 'review');
  useEffect(() => setCtx({ topic: null, section: 'Reviews', beat: null, beatTitle: '' }), []);
  const [session] = useState(() => (item ? reviewSession(model, E, content.courses.atlas.items, item.kcs) : []));
  if (!item) return html`<div class="page narrow"><${Empty} icon="clock" title="No reviews due today">Nothing is due. Recall decays on a forgetting curve; reviews are scheduled just before it drops.<p><a href="#/">Back to Today</a></p></${Empty}></div>`;
  const byTopic = [...new Set(session.map((x) => x.topic))];
  return html`<div class="page narrow review-page" data-testid="reviews">
    <div class="crumbs"><a href="#/">Today</a><span>›</span><span>Reviews</span></div>
    <h1 class="display">Reviews</h1>
    <p class="lede">One prompt per due topic, exercising its due ideas, least recently probed first. ${item.min} minutes within today's allowance of ${plan.R_day}.</p>
    ${byTopic.map((t) => html`<section class="review-topic"><h3><span class="mono">${model.info[t].label}</span> ${model.info[t].title}</h3>
      ${session.filter((x) => x.topic === t).map((x) => x.item ? html`<${ItemCard} key=${x.kc} item=${x.item} profiles=${content.courses.profiles} label=${`Review · ${x.kc.replace(/^kc-/, '')}`} onResult=${(r, meta) => emit('graded', { item: x.item.id, version: x.item.version, family: x.item.family, kind: x.item.kind, cls: x.item.class, level: x.item.level, topic: t, kcs: [x.kc], ctx: 'review', ref: 'reviews', slot: null, correct: !!r.correct, first: true, assisted: meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: null, misconception: r.misconception || null })} />` : html`<p class="small muted">${x.kc}: no review item in stock (a template predict is queued).</p>`)}</section>`)}
    <div class="btn-row"><a class="btn primary" href="#/">Back to Today</a></div>
  </div>`;
}

function ForgeDrawer({ model, studied, onClose }) {
  const { derived, content } = useStore();
  const [topics, setTopics] = useState(studied.slice(-1));
  const [level, setLevel] = useState('same');
  const [type, setType] = useState('surprise');
  const [count, setCount] = useState(5);
  const [res, setRes] = useState(null);
  const lookup = itemLookup(content);
  const kinds = [...new Set(topics.flatMap((t) => (content.courses.atlas.items[t] || []).filter((x) => x.use === 'set').map((x) => x.kind)))];
  return html`<${Modal} title="Forge · generate more" onClose=${onClose} wide>
    <div class="forge">
      <div class="forge-row"><b>Topics</b>${studied.map((id) => html`<label class="pick"><input type="checkbox" checked=${topics.includes(id)} onChange=${(e) => setTopics(e.target.checked ? [...topics, id] : topics.filter((x) => x !== id))} /> ${model.info[id].label}</label>`)}</div>
      <div class="forge-row"><b>Level</b><div class="seg">${[['same', 'Same'], ['harder', 'Harder'], ['mix', 'Mix']].map(([k, l]) => html`<button class=${cx('seg-btn', level === k && 'on')} onClick=${() => setLevel(k)}>${l}</button>`)}</div></div>
      <div class="forge-row"><b>Type</b><select value=${type} onChange=${(e) => setType(e.target.value)}><option value="surprise">Surprise me</option>${kinds.map((k) => html`<option value=${k}>${KIND_LABEL[k]}</option>`)}</select></div>
      <div class="forge-row"><b>Count</b><div class="seg">${[5, 10].map((n) => html`<button class=${cx('seg-btn', count === n && 'on')} onClick=${() => setCount(n)}>${n}</button>`)}</div></div>
      <button class="btn primary" data-testid="forge-go" onClick=${() => setRes(forge({ topics, level, type, count, model, E: derived.E, items: servableItems(content), seed: now() }))}><${Icon} name="spark" size=${13} /> Forge</button>
      ${res && html`<p class=${cx('small', res.queued && 'warn-text')} data-testid="forge-result">${res.text}</p>`}
      ${res?.queued && html`<${ForgeRequest} topics=${topics} level=${level} count=${count} kind=${type} courseId=${model.id} />`}
      ${res?.items.map((x) => { const it = lookup[x.item]; return html`<div class="forge-item">${it.origin === 'generated' ? null : html`<span class="chip">${it.origin} · pre-built stock</span>`}<${ItemCard} item=${it} profiles=${content.courses.profiles} extra=${html`<${GeneratedBadge} item=${it} />`} onResult=${(r, meta) => emit('graded', { item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx: 'forge', ref: 'forge', slot: null, correct: r.correct == null ? null : !!r.correct, first: true, assisted: meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: null, misconception: r.misconception || null })} /></div>`; })}
      <p class="small muted">Forge serves unseen stock first and pays 0 XP (it rates only due KCs). When a rung runs dry it asks your agent for more: generated items are execution-validated and blind-solved before they reach you, carry a badge, and one flag quarantines an item.</p>
    </div>
  </${Modal}>`;
}

export function LogStudied({ model, onClose }) {
  const [text, setText] = useState('');
  const [matches, setMatches] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [saved, setSaved] = useState(false);
  return html`<${Modal} title="Log what I studied" onClose=${onClose}>
    <div class="log-studied" data-testid="log-studied">
      <p class="small muted">Free text, e.g. “watched a video on cosine similarity and HNSW”. A local matcher proposes topics; you confirm. A claim adds topics to practice scope. It is not evidence.</p>
      <textarea class="short-in" rows="3" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="What did you study elsewhere?"></textarea>
      <div class="btn-row"><button class="btn sm" data-testid="log-match" onClick=${() => { const m = matchStudied(text, model); setMatches(m); setChosen(m.slice(0, 3)); }}>Match topics</button></div>
      ${matches && (matches.length ? html`<ul class="match-list">${matches.map((id) => html`<li><label class="pick"><input type="checkbox" checked=${chosen.includes(id)} onChange=${(e) => setChosen(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))} /> <span class="mono">${model.info[id].label}</span> ${model.info[id].title}</label></li>`)}</ul>` : html`<p class="small">No topic matched. The architect's map mode would try next (needs an agent).</p>`)}
      ${matches?.length > 0 && html`<div class="btn-row">${saved ? html`<span class="ok-text">Logged ${chosen.length} topic${chosen.length > 1 ? 's' : ''}: they join practice scope (Pick).</span>` : html`<button class="btn primary sm" data-testid="log-confirm" disabled=${!chosen.length} onClick=${() => { emit('study.claim', { topics: chosen, text: text.trim() || 'studied elsewhere', source: 'external' }); setSaved(true); }}>Confirm ${chosen.length}</button>`}</div>`}
    </div>
  </${Modal}>`;
}

export function LabPage({ courseId, unitId }) {
  const { derived, content } = useStore();
  const c = content.courses.courses[courseId];
  const model = derived.models[courseId];
  const lab = c?.labs?.[unitId];
  const E = derived.E;
  const day = todayIndex();
  const [mins, setMins] = useState(15);
  useEffect(() => setCtx({ topic: null, section: 'Lab', beat: null, beatTitle: '' }), []);
  if (!model?.units[unitId]) return html`<div class="page"><p>Unit not found.</p></div>`;
  const codeTopics = model.units[unitId].topics.filter((id) => model.info[id]?.mode === 'code' && E.topics[id]?.studiedDay != null);
  const handsOn = E.days[day]?.handsOnMin || 0;
  return html`<div class="page lab-page" data-testid="lab">
    <div class="crumbs"><a href="#/">Today</a><span>›</span><a href=${`#/c/${courseId}/u/${unitId}`}>${model.units[unitId].title}</a><span>›</span><span>Lab</span></div>
    <h1 class="display">Lab · hands-on</h1>
    <p class="lede">The hands-on floor is kept from new topics for this: the unit's Lab first, then Field and Interview. Logged today: <b>${handsOn}</b> min.</p>
    ${codeTopics.map((id) => { const tp = E.topics[id]; const code = practicePool(content.courses.atlas.items, id, { includeCode: true }).find((x) => x.kind === 'code'); return code && html`<section class="card"><h3><${Icon} name="code" /> Practice code item · ${model.info[id].label} ${model.info[id].title}</h3>
      <p class="small muted">Code mode: Practiced needs this item passed (in a set or here). ${tp.codePracticeDay != null ? html`<span class="ok-text">Passed.</span>` : ''}</p>
      <${ItemCard} item=${code} profiles=${content.courses.profiles} onResult=${(r, meta) => { if (r.correct == null) return; emitMany([['graded', { item: code.id, version: code.version, family: code.family, kind: code.kind, cls: code.class, level: code.level, topic: id, kcs: code.kcs, ctx: 'lab', ref: `lab:${unitId}`, slot: null, correct: !!r.correct, first: true, assisted: meta.hints > 0, revealed: false, confidence: meta.confidence || 'think', hints: meta.hints, seconds: null, misconception: null }], ['handson.done', { unit: unitId, ref: code.id, kind: 'code-practice', minutes: 15 }]]); }} /></section>`; })}
    ${lab ? html`<section class="card"><h3><${Icon} name="terminal" /> Lab exercises</h3><ol class="ladder">${lab.exercises.map((ex) => html`<li class="rung open"><div class="rung-head"><span class=${`stage-badge stage-${ex.stage}`}>${ex.stage}</span><span class="rung-title">${ex.title}</span><span class="rung-meta">${ex.est_minutes} min</span></div><${Workspace} ex=${ex} topic=${{ id: model.units[unitId].route.find((x) => model.info[x].mode === 'code') || model.units[unitId].route[0] }} prelude="" /></li>`)}</ol></section>` : html`<p class="small muted">This unit's Lab is not stocked yet.</p>`}
    <section class="card"><h3><${Icon} name="clock" /> Log hands-on time</h3><div class="btn-row"><div class="seg">${[5, 10, 15, 20, 30].map((n) => html`<button class=${cx('seg-btn', mins === n && 'on')} onClick=${() => setMins(n)}>${n}</button>`)}</div><button class="btn primary sm" data-testid="log-handson" onClick=${() => emit('handson.done', { unit: unitId, ref: unitId, kind: 'lab', minutes: mins })}>Log ${mins} min</button></div><p class="small muted">Lab, Field cases and Interview questions count; Session Sets never do.</p></section>
  </div>`;
}
