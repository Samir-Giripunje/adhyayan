import { html, useState, useEffect, useMemo, cx, Icon } from '../lib.js';
import { useStore, emit, emitMany, setSetting, isAdopted, diffStatuses, todayIndex } from '../store.js';
import { parseChips, intentFor, matchCatalogue, architectCommand, courseIdFor, LEVELS, TARGETS, DEPTHS, BUDGETS, WEEKDAYS } from '../core/intake.js';
import { classifyFinding, withDepth } from '../core/diffs.js';
import { closedForm, components, courseShape } from '../core/closedform.js';
import { probeSet, probeItems, placementState, placementEvents, PLACEMENT } from '../core/placement.js';
import { gradeItem, emptyResponse, isAnswered } from '../core/items.js';
import { slotOnOrAfter, shortDate } from '../core/cal.js';
import { ItemCard } from './items.js';
import { forecastLabel } from './course.js';
import { setCtx, setCheckMode } from './tutor.js';

const DRAFT = 'adhy.intake.v1';
const DAY_LABEL = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const BIND = { time: 'time binds', tests: 'tests bind', reviews: 'reviews bind', ceiling: 'the KC ceiling binds', guard: 'the evidence guard binds' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const readDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)) || null; } catch { return null; } };
const writeDraft = (d) => { try { sessionStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* private mode */ } };

function ChipRow({ label, values, value, onPick, fmt = cap, testid }) {
  return html`<div class="intake-row" data-testid=${testid}><span class="kicker">${label}</span><div class="seg">${values.map((v) => html`<button class=${cx('seg-btn', value === v && 'on')} aria-pressed=${value === v} onClick=${() => onPick(v)}>${fmt(v)}</button>`)}</div></div>`;
}

export function IntakePage() {
  const { content } = useStore();
  const saved = readDraft();
  const [goal, setGoal] = useState(saved?.goal || '');
  const [chips, setChips] = useState(saved?.chips || {});
  const [sittings, setSittings] = useState(saved?.sittings || 1);
  const [deadline, setDeadline] = useState(saved?.deadline || '');
  const [asked, setAsked] = useState(false);
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'New goal', selection: '' }), []);
  const parsed = useMemo(() => parseChips(goal), [goal]);
  const intent = intentFor(goal || 'goal', chips);
  const c = intent.chips;
  const pick = (k) => (v) => setChips({ ...chips, [k]: v });
  const toggleDay = (d) => { const days = c.days.includes(d) ? c.days.filter((x) => x !== d) : [...c.days, d]; if (days.length) setChips({ ...chips, days }); };
  const match = goal.trim() ? matchCatalogue(goal, content.courses.catalogue || []) : null;
  const submit = () => {
    writeDraft({ goal, chips: c, sittings, deadline });
    setAsked(true);
    if (!match) return;
    writeDraft({ goal, chips: c, sittings, deadline, match: match.id });
    location.hash = match.fork === false ? `#/sketch/${match.id}` : `#/new/fork/${match.id}`;
  };
  return html`<div class="page intake-page">
    <div class="kicker">New course</div>
    <h1 class="display">What do you want to study?</h1>
    <p class="muted">A topic, a chapter or a whole field. Paste a syllabus or a table of contents if you have one. The chips below fill themselves from what you type; correct any that are wrong.</p>
    <textarea class="goal-box" data-testid="goal-box" rows="3" placeholder="e.g. “ML”, “DSA for interviews, 2 hours a day”, “System design for interviews”" value=${goal} onInput=${(e) => { setGoal(e.target.value); setAsked(false); }}></textarea>
    ${parsed.parsed_from.length > 0 && html`<p class="small muted parsed-line">Read from your goal: ${parsed.parsed_from.map((p) => html`<span class="chip">${p.chip.replace('_min', '')} ← “${p.phrase}”</span> `)}</p>`}
    <section class="card intake-chips">
      <${ChipRow} label="Level" testid="chip-level" values=${LEVELS} value=${c.level} onPick=${pick('level')} fmt=${(v) => (v === 'strong' ? 'Strong (test me)' : cap(v))} />
      <${ChipRow} label="Target" testid="chip-target" values=${TARGETS} value=${c.target} onPick=${pick('target')} />
      <${ChipRow} label="Depth" testid="chip-depth" values=${DEPTHS} value=${c.depth} onPick=${pick('depth')} fmt=${(v) => ({ survey: 'Survey · must', working: 'Working · + recommended', deep: 'Deep · + optional' }[v])} />
      <${ChipRow} label="Daily budget" testid="chip-budget" values=${BUDGETS.includes(c.daily_min) ? BUDGETS : [...BUDGETS, c.daily_min]} value=${c.daily_min} onPick=${pick('daily_min')} fmt=${(v) => `${v} min`} />
      <div class="intake-row" data-testid="chip-days"><span class="kicker">Study days</span><div class="seg">${WEEKDAYS.map((d) => html`<button class=${cx('seg-btn', c.days.includes(d) && 'on')} aria-pressed=${c.days.includes(d)} onClick=${() => toggleDay(d)}>${DAY_LABEL[d]}</button>`)}</div><span class="small muted">${Math.round((c.daily_min * c.days.length) / 6) / 10} h a week</span></div>
      <${ChipRow} label="Sittings" testid="chip-sittings" values=${[1, 2, 3]} value=${sittings} onPick=${setSittings} fmt=${(v) => (v === 3 ? 'Any' : `${v} a day`)} />
      <div class="intake-row"><span class="kicker">Deadline</span><input type="date" class="date-in" value=${deadline} onInput=${(e) => setDeadline(e.target.value)} /><span class="small muted">optional: the sketch checks your budget against it</span></div>
    </section>
    <div class="btn-row"><button class="btn primary" data-testid="intake-go" disabled=${!goal.trim()} onClick=${submit}><${Icon} name="map" /> Build my sketch</button>${match && html`<span class="small muted" data-testid="intake-match">Matches <b>${match.label}</b>${match.fixture ? ' (golden fixture, content canned to §14)' : ''}</span>`}</div>
    ${asked && !match && html`<${NewGoal} intent=${intentFor(goal, c)} />`}
  </div>`;
}

function NewGoal({ intent }) {
  const id = courseIdFor(intent.goal_text);
  const cmd = architectCommand(intent, { id });
  return html`<section class="card new-goal" data-testid="new-goal">
    <h3><${Icon} name="terminal" /> A new goal: the architect builds it through your CLI</h3>
    <p class="small">No sketch exists for this goal yet. The architect runs the scout, the course pass, one pass per stage, the compiler and the critic through your own Claude Code login (no API key), then writes <code>courses/${id}/</code>. It takes 20–60 minutes for a field-sized goal. Run this from <code>prototypes/adhyayan/</code>, then reload: the course and its sketch appear in your list.</p>
    <pre class="cmd" data-testid="architect-cmd">${cmd}</pre>
    <div class="btn-row"><button class="btn sm" onClick=${() => navigator.clipboard?.writeText(cmd)}><${Icon} name="note" size=${13} /> Copy</button><span class="small muted">Queued until your agent is connected. Nothing here is generated in the browser.</span></div>
  </section>`;
}

const sketchCache = {};
async function fetchJson(path, optional) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) { if (optional) return null; throw new Error(`${path}: ${r.status}`); }
  return r.json();
}

export function useSketchSource(id) {
  const { content } = useStore();
  const entry = (content.courses.catalogue || []).find((e) => e.id === id);
  const [src, setSrc] = useState(sketchCache[id] || null);
  useEffect(() => {
    if (!entry || sketchCache[id]) return;
    (async () => {
      try {
      const live = entry.course && content.courses.courses[entry.course];
      const [grid, intent, course, sketch, forecast, coursePass] = await Promise.all([
        entry.grid ? fetchJson(`${entry.dir}/forecast-grid.json`) : null,
        fetchJson(`${entry.dir}/intent.json`, true),
        live ? live.course : fetchJson(`${entry.dir}/course.json`),
        live ? live.sketch : fetchJson(`${entry.dir}/sketch.json`),
        live ? live.forecast : fetchJson(`${entry.dir}/forecast.json`, true),
        live ? live.coursePass : fetchJson(`${entry.dir}/course-pass.json`),
      ]);
      const architect = live ? live.architect : await Promise.all(course.stages.map((s) => fetchJson(`${entry.dir}/architect/${s.id}.json`)));
      sketchCache[id] = { entry, grid: grid?.forecasts || [], intent, course, sketch, forecast, coursePass, architect, diffs: live?.diffs || [], findings: live?.findings || null, live: !!live };
      setSrc(sketchCache[id]);
      } catch (e) { setSrc({ error: String(e.message || e), entry }); }
    })();
  }, [id]);
  return entry ? src : undefined;
}

export function ForkPage({ id }) {
  const src = useSketchSource(id);
  const draft = readDraft();
  if (src === undefined) return html`<div class="page"><p>Unknown sketch. <a href="#/new">Start again</a></p></div>`;
  if (!src) return html`<div class="page"><p class="muted">Loading…</p></div>`;
  if (src.error) return html`<div class="page"><p>This sketch could not be loaded: ${src.error}</p></div>`;
  const fork = src.intent?.fork || src.course.goal.fork;
  if (!fork) { location.hash = `#/sketch/${id}`; return null; }
  const chosen = src.course.goal.fork?.chosen || fork.chosen;
  const cards = [...fork.cards].sort((a, b) => (a.id === chosen ? -1 : b.id === chosen ? 1 : 0));
  const intent = intentFor(draft?.goal || src.course.goal.text, draft?.chips || {});
  return html`<div class="page fork-page">
    <div class="crumbs"><a href="#/new">New goal</a><span>›</span><span>Interpretation</span></div>
    <div class="kicker">${src.course.scope_class} scope: one question first</div>
    <h1 class="display">${fork.question}</h1>
    <p class="muted">“${src.course.goal.text}” can mean several courses. Each card is its own stage list and effort. The first is the default.</p>
    <div class="fork-cards" data-testid="fork-cards">${cards.map((card, i) => html`<article class=${cx('card', 'fork-card', i === 0 && 'default')} data-card=${card.id}>
      <div class="fork-head"><h3>${card.label}</h3>${i === 0 && html`<span class="chip on">default</span>`}</div>
      ${card.effort_h && html`<p class="small muted">${card.effort_h[0]}–${card.effort_h[1]} hours of study</p>`}
      <ol class="fork-stages">${card.stages.map((s) => html`<li>${s}</li>`)}</ol>
      ${card.id === chosen
        ? html`<a class="btn primary sm" href=${`#/sketch/${id}`} data-testid="fork-choose">Choose and see the sketch</a>`
        : html`<details class="fork-other"><summary class="btn sm">Choose this one</summary><p class="small">This interpretation has no compiled sketch yet. The architect builds it through your CLI:</p><pre class="cmd">${architectCommand(intent, { id: `${courseIdFor(intent.goal_text)}-${card.id}`, forkLabel: card.label })}</pre></details>`}
    </article>`)}</div>
  </div>`;
}

function estimateWeeks(course, architect, coursePass, budget) {
  return closedForm(components(courseShape(course, architect, coursePass)), { D: budget.daily_min, days: budget.days.length, s: budget.test_share });
}

function routeMinutes(course, architect) {
  const stubs = Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, t])));
  return course.committed_route.topics.reduce((a, id) => a + (stubs[id]?.est_min || 0), 0);
}

export function SketchPage({ id }) {
  const { state } = useStore();
  const src = useSketchSource(id);
  const draft = readDraft();
  const fromIntake = draft?.match === id ? draft.chips : null;
  const [depth, setDepth] = useState(fromIntake?.depth ?? null);
  const [D, setD] = useState(fromIntake?.daily_min ?? null);
  useEffect(() => setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'Sketch', selection: '' }), []);
  if (src === undefined) return html`<div class="page"><p>Unknown sketch. <a href="#/new">Start again</a></p></div>`;
  if (!src) return html`<div class="page"><p class="muted">Loading the sketch…</p></div>`;
  if (src.error) return html`<div class="page"><p>This sketch could not be loaded: ${src.error}</p></div>`;
  const { course, sketch, forecast, architect, coursePass, entry } = src;
  const baseBudget = course.budget;
  const wantD = D ?? baseBudget.daily_min;
  const wantDepth = depth ?? course.goal.depth;
  const edited = withDepth(course, wantDepth);
  const budget = { ...baseBudget, daily_min: wantD };
  const est = estimateWeeks(edited, architect, coursePass, budget);
  const gate = wantDepth === course.goal.depth ? [forecast, ...(src.grid || [])].find((x) => x?.source === 'gate' && x.D === wantD && x.days === baseBudget.days.length) : null;
  const f = gate ? { source: 'gate', median_weeks: gate.weeks, p90_weeks: gate.p90_weeks, binding: gate.binding, by_month: gate.by_month } : null;
  const routeN = edited.committed_route.topics.length, route0 = course.committed_route.topics.length;
  const minDelta = routeMinutes(edited, architect) - routeMinutes(course, architect);
  const statuses = diffStatuses(state.events);
  const findings = src.findings?.items || [];
  const topicIds = new Set(Object.keys(course.placements));
  const author = findings.filter((x) => classifyFinding(x, topicIds).kind === 'author');
  const archi = findings.filter((x) => classifyFinding(x, topicIds).kind === 'architect');
  const adopted = entry.course && isAdopted(entry.course);
  const level = draft?.chips?.level || course.goal.level;
  const weeksLeft = draft?.deadline ? Math.round(((Date.parse(draft.deadline) / 864e5 - todayIndex()) / 7) * 10) / 10 : null;
  const median = f ? f.median_weeks : est.weeks;
  const tiers = sketch.tiers;
  const whyOf = (tier) => Object.entries(course.placements).filter(([, p]) => p.tier === tier).slice(0, 3).map(([t, p]) => `${t}: ${p.why.rule}${p.why.outcome ? ` (${p.why.outcome})` : ''}`).join(' · ');
  const adopt = () => {
    const b = { daily_min: wantD, days: baseBudget.days, test_share: baseBudget.test_share, weekly_slot: baseBudget.weekly_slot, review_min: wantD === baseBudget.daily_min ? baseBudget.review_min : Math.max(15, Math.round(0.25 * wantD)) };
    emit('adopt', { course: entry.course, depth: wantDepth, budget: b, sittings: draft?.sittings || 1, route_version: edited.committed_route.version, diffs: Object.entries(statuses).filter(([k, v]) => v === 'accepted' && src.diffs.some((d) => d.id === k)).map(([k]) => k) });
    setSetting('budgets', { ...(state.settings.budgets || {}), [entry.course]: b });
    setSetting('course', entry.course);
  };
  return html`<div class="page sketch-page" data-sketch=${id}>
    <div class="crumbs"><a href="#/new">New goal</a><span>›</span><span>Sketch</span></div>
    <header class="sketch-head">
      <div>
        <div class="kicker">${course.archetype} · ${course.scope_class} scope${course.goal.fork ? ` · ${course.goal.fork.cards.find((x) => x.id === course.goal.fork.chosen)?.label}` : ''}</div>
        <h1 class="display">${course.title}</h1>
        <p class="small muted">“${course.goal.text}” · target ${course.goal.target} · level ${level}${entry.fixture ? ' · golden fixture (§14): lessons and items are canned MOCK content' : ''}</p>
      </div>
      <section class="card forecast-card" data-testid="sketch-forecast">
        <div class="kicker">Forecast</div>
        <div class="fc-big"><b>≈ ${Math.round(median * 10) / 10}</b> weeks${f ? html` <span class="muted">· p90 ${Math.round(f.p90_weeks * 10) / 10}</span>` : null}</div>
        <p class="fc-bind" data-testid="sketch-binding">${BIND[f ? f.binding : est.binding] || `${f ? f.binding : est.binding} binds`}</p>
        <p class="small muted" data-testid="sketch-forecast-label">${f ? html`<i>${forecastLabel(f)}</i>: median of ${gate.seeds} seeded runs of the sim gate at ${gate.D} min × ${gate.days} days, s ${gate.s}, K ${gate.K}` : html`<i>${forecastLabel(null)}</i> for ${wantD} min × ${baseBudget.days.length} days at ${wantDepth} depth${forecast ? ' (model estimates exist for the course’s own depth at 60, 90, 120 and 180 min)' : ''}`}</p>
        ${f && f.by_month?.length > 0 && html`<table class="fc-months"><thead><tr><th>Month</th><th>Topics / study day</th><th>Reviews</th><th>Tests</th><th>Hands-on</th><th>Binds</th></tr></thead><tbody>${f.by_month.slice(0, 8).map((m) => html`<tr><td>${m.month}</td><td>${m.topics_per_day}</td><td>${Math.round(m.review_min)}</td><td>${Math.round(m.test_min)}</td><td>${m.hands_on_min != null ? Math.round(m.hands_on_min) : ''}</td><td>${m.binding || ''}</td></tr>`)}</tbody></table>`}
        ${weeksLeft != null && median > weeksLeft && html`<p class="budget-note" data-testid="budget-note">Must set ≈ ${Math.round(median * 10) / 10} weeks at ${baseBudget.days.length} × ${wantD} min (${f ? f.binding : est.binding} binds); your deadline is in ${weeksLeft}. <button class="btn sm" onClick=${() => setDepth('survey')}>Survey depth</button> <button class="btn sm" onClick=${() => setD(Math.min(180, wantD + 30))}>+30 min a day</button></p>`}
      </section>
    </header>

    <section class="card sketch-edit">
      <div class="intake-row"><span class="kicker">Depth</span><div class="seg" data-testid="sketch-depth">${DEPTHS.map((d) => html`<button class=${cx('seg-btn', wantDepth === d && 'on')} onClick=${() => setDepth(d)}>${cap(d)}</button>`)}</div>
        <span class="kicker">Daily budget</span><div class="seg">${BUDGETS.map((b) => html`<button class=${cx('seg-btn', wantD === b && 'on')} onClick=${() => setD(b)}>${b}</button>`)}</div></div>
      ${(wantDepth !== course.goal.depth || wantD !== baseBudget.daily_min) && html`<div class="diff-card learner" data-testid="learner-diff"><b>Your edit</b> ${wantDepth !== course.goal.depth ? html`<span>depth ${course.goal.depth} → ${wantDepth}: route ${route0} → ${routeN} topics (${minDelta >= 0 ? '+' : ''}${minDelta} lesson min)</span>` : null} ${wantD !== baseBudget.daily_min ? html`<span>budget ${baseBudget.daily_min} → ${wantD} min</span>` : null} <span class="muted">≈ ${est.weeks} weeks (estimate). It is applied when you adopt.</span></div>`}
    </section>

    <div class="sketch-grid">
      <section class="card"><h3><${Icon} name="target" /> Outcomes</h3><ol class="outcomes">${(sketch.outcomes || course.outcomes).map((o) => html`<li><b>${o.id}</b> ${o.text}<div class="small muted">Observable: ${o.observable}</div></li>`)}</ol></section>
      <section class="card" data-testid="sketch-tiers"><h3><${Icon} name="layers" /> Topics</h3>
        <div class="tier-counts"><span class="tier tier-must" title=${whyOf('must')}>${tiers.must} must</span><span class="tier tier-recommended" title=${whyOf('recommended')}>${tiers.recommended} recommended</span><span class="tier tier-optional" title=${whyOf('optional')}>${tiers.optional} optional</span>${tiers.dropped ? html`<span class="chip">${tiers.dropped} dropped</span>` : null}</div>
        <p class="small muted">Route at ${wantDepth} depth: <b data-testid="route-count">${routeN}</b> topics. Must = needed by an outcome (via its prerequisites); recommended = score ≥ 0.40 or a pick-one default; hover a count for reasons.</p>
        <div class="kicker">Sources</div><div class="src-badges">${sketch.sources.map((s) => html`<span class="chip">${s.badge} · ${s.id}</span>`)}</div>
      </section>
    </div>

    <section class="card"><h3><${Icon} name="map" /> Stages and units</h3>
      <ol class="sketch-stages">${sketch.stages.map((s) => html`<li class=${cx(s.provisional && 'provisional')}><b>${s.title}</b>${s.provisional ? html` <span class="chip">provisional</span>` : null}<div class="small muted">${s.units.map((u) => `${u.title} (${u.topics})`).join(' · ')}</div></li>`)}</ol>
    </section>

    ${sketch.out_of_scope.length > 0 && html`<section class="card"><h3>Out of scope</h3><ul class="small">${sketch.out_of_scope.map((x) => html`<li><b>${x.title}</b>: ${x.why}</li>`)}</ul></section>`}

    ${(src.diffs.length > 0 || author.length > 0 || archi.length > 0) && html`<section class="card critic-card" data-testid="critic-diffs"><h3><${Icon} name="shield" /> Proposed edits from the critic</h3>
      <p class="small muted">The critic (${src.findings?.reviewer?.vendor || 'other vendor'}) left ${findings.length} findings after its two rounds. Structural ones arrive as diffs for you to accept or reject; KC wording fixes go to the author before any lesson is written.</p>
      ${src.diffs.map((d) => html`<div class=${cx('diff-card', statuses[d.id])} data-diff=${d.id}>
        <ul class="small">${d.changes.map((ch) => html`<li>${ch.op === 'retier' ? html`<b>${ch.topic}</b>: ${ch.from} → ${ch.to}${ch.minutes_delta ? ` (${ch.minutes_delta > 0 ? '+' : ''}${ch.minutes_delta} min)` : ''}` : html`<b>${ch.topic}</b>: ${Object.keys(ch.from)[0]} ${Object.values(ch.from)[0]} → ${Object.keys(ch.to)[0]}`}</li>`)}</ul>
        <p class="small muted">${d.changes[0].why}</p>
        <div class="btn-row"><span class="small">≈ ${d.forecast_delta_weeks > 0 ? '+' : ''}${d.forecast_delta_weeks} weeks (estimate)</span>
          ${statuses[d.id] ? html`<span class=${cx('chip', statuses[d.id] === 'accepted' && 'on')}>${statuses[d.id]}</span><button class="btn ghost sm" onClick=${() => emit('plan.diff', { diff: d.id, status: 'proposed' })}>Undo</button>` : html`<button class="btn sm primary" data-testid="diff-accept" onClick=${() => emit('plan.diff', { diff: d.id, status: 'accepted' })}>Accept</button><button class="btn sm" data-testid="diff-reject" onClick=${() => emit('plan.diff', { diff: d.id, status: 'rejected' })}>Reject</button>`}</div>
      </div>`)}
      ${author.length > 0 && html`<details><summary class="small"><b>${author.length} KC wording fixes</b> queued for adhy-author (not your decision)</summary><ul class="small">${author.map((x) => html`<li><b>${x.target}</b>: ${x.fix}</li>`)}</ul></details>`}
      ${archi.length > 0 && html`<details><summary class="small"><b>${archi.length} findings need an architect re-run</b></summary><ul class="small">${archi.map((x) => html`<li><b>${x.target}</b> (${x.severity}): ${x.claim}</li>`)}</ul></details>`}
    </section>`}

    ${sketch.lints?.length > 0 && html`<section class="card"><h3>Lints</h3><ul class="small">${sketch.lints.slice(0, 8).map((l) => html`<li>${l.id} ${l.level}: ${l.target}</li>`)}</ul></section>`}

    <section class="card adopt-card" data-testid="adopt-card">
      ${entry.fixture
        ? html`<p class="small"><b>A golden fixture.</b> Its stubs exist to test the compiler and the gate; adopting it needs atlas stubs written by an architect run. For a real course of your own, use the command on the <a href="#/new">intake</a> page.</p><button class="btn primary" disabled>Adopt</button>`
        : adopted
          ? html`<p class="small"><b>Adopted.</b> ${level !== 'new' ? 'An optional placement (≤ 12 minutes) can skip what you know.' : ''}</p><div class="btn-row">${level !== 'new' && html`<a class="btn primary" href=${`#/placement/${entry.course}`} data-testid="go-placement">Placement (≤ 12 min)</a>`}<a class="btn" href="#/">Today</a></div>`
          : html`<p class="small">Adopting fixes the route (${routeN} topics at ${wantDepth} depth) and your budget. Nothing is admitted or paid before you adopt.</p><button class="btn primary" data-testid="adopt" onClick=${adopt}><${Icon} name="check" /> Adopt</button>`}
    </section>
  </div>`;
}

export function PlacementPage({ courseId }) {
  const { derived, content, state } = useStore();
  const model = derived.models[courseId];
  const [log, setLog] = useState([]);
  const [cur, setCur] = useState({ answers: [], i: 0, value: null, conf: 'think', t0: Date.now() });
  const [flag, setFlag] = useState(false);
  const [start] = useState(Date.now());
  const [saved, setSaved] = useState(false);
  useEffect(() => { setCtx({ topic: null, layer: null, beat: null, beatTitle: '', section: 'Placement', selection: '', item: null }); setCheckMode(true); return () => setCheckMode(false); }, []);
  const items = useMemo(() => (model ? Object.fromEntries(Object.keys(model.info).map((t) => [t, [...(content.courses.atlas.placement?.[t] || []), ...(content.courses.atlas.items[t] || [])]])) : {}), [courseId]);
  if (!model) return html`<div class="page"><p>Course not found.</p></div>`;
  const probes = probeSet(model);
  const used = new Set(log.flatMap((r) => r.answers.map((a) => a.item)));
  let logX = log;
  let st = placementState(probes, logX);
  let nextItems = null;
  while (st.next) {
    nextItems = probeItems(items, st.next, new Set([...derived.E.exposure, ...used]));
    if (nextItems) break;
    logX = [...logX, { topic: st.next, answers: [], pending: true }];
    st = placementState(probes, logX);
  }
  const finish = () => {
    const events = placementEvents(model, st.results);
    const graded = logX.flatMap((r) => r.answers.map((a) => ['graded', { ...a.event }]));
    emitMany([...graded, ...events.map((e) => ['placement.result', e])]);
    setSaved(true);
  };
  if (!st.next && !logX.some((r) => r.answers.length)) {
    return html`<div class="page narrow placement-page" data-testid="placement-pending"><h1 class="display">Placement</h1>
      <div class="empty"><h4>The probe pool is queued</h4><p>Placement probes ${probes.length} topics (${probes.map((p) => p.topic).join(', ')}) with 2 L2 items each. None is stocked yet: the probe pool is the first stocking job at adoption (P1), and with no agent connected nothing can be generated. Start Lesson 1 now; placement opens when the pool is stocked.</p><a class="btn primary" href="#/">Go to Today</a></div></div>`;
  }
  if (!st.next) {
    const claims = placementEvents(model, st.results).filter((e) => e.result === 'claimed').map((e) => e.topic);
    const slot = slotOnOrAfter(todayIndex() + 3, model.budget.slot);
    return html`<div class="page narrow placement-page" data-testid="placement-done"><h1 class="display">Placement result</h1>
      <p class="muted">${st.items} items in ${Math.round(st.seconds / 60)} min${st.stopped ? ' (stopped at the 12-minute or 16-item limit)' : ''}. Placement never mints Proven: a claim is hollow until one audit item keeps it.</p>
      <section class="card"><h3>Claimed (${claims.length})</h3><ul class="claim-list" data-testid="claims">${claims.map((t) => html`<li><span class="ev-glyph ev-claimed">◌</span> ${model.info[t].label} ${model.info[t].title}</li>`)}</ul>
        ${claims.length > 0 && html`<p class="small">Each claim owes one L2 audit item at the weekly slot on <b>${shortDate(slot)}</b> (the first slot ≥ 3 days away). A correct audit keeps it (○✓); a miss returns the topic to your plan.</p>`}</section>
      ${Object.entries(st.results).filter(([, r]) => r !== 'claimed').length > 0 && html`<section class="card"><h3>Frontier</h3><ul class="small">${Object.entries(st.results).filter(([, r]) => r !== 'claimed').map(([t, r]) => html`<li>${model.info[t].label} ${model.info[t].title}: ${r === 'frontier' ? 'your frontier: start here' : 'not yet: it stays in your plan'}</li>`)}</ul></section>`}
      ${st.pending.length > 0 && html`<p class="small muted">Probe pool queued for ${st.pending.join(', ')}: not probed.</p>`}
      ${saved ? html`<p class="ok-line" data-testid="placement-saved">Saved. Claimed topics leave your plan until their audit.</p><a class="btn primary" href="#/">Today</a>` : html`<button class="btn primary" data-testid="placement-save" onClick=${finish}>Save the result</button>`}
    </div>`;
  }
  const it = nextItems[cur.i];
  const value = cur.value ?? emptyResponse(it);
  const next = () => {
    const r = gradeItem(it, value);
    const seconds = Math.round((Date.now() - cur.t0) / 1000);
    const ans = { item: it.id, correct: !!r?.correct, confidence: cur.conf, seconds, assisted: false, event: { item: it.id, version: it.version, family: it.family, kind: it.kind, cls: it.class, level: it.level, topic: it.topic, kcs: it.kcs, ctx: 'placement', ref: `placement-${courseId}`, slot: null, correct: !!r?.correct, blank: !isAnswered(it, value), first: true, assisted: false, revealed: false, confidence: cur.conf, hints: 0, seconds } };
    const answers = [...cur.answers, ans];
    if (answers.length >= PLACEMENT.perTopic) { setLog([...logX, { topic: st.next, answers }]); setCur({ answers: [], i: 0, value: null, conf: 'think', t0: Date.now() }); }
    else setCur({ answers, i: cur.i + 1, value: null, conf: 'think', t0: Date.now() });
  };
  const elapsed = Math.round((Date.now() - start) / 60000);
  return html`<div class="page narrow placement-page" data-testid="placement">
    <div class="crumbs"><a href=${`#/sketch/${courseId}`}>Sketch</a><span>›</span><span>Placement</span></div>
    <div class="placement-head"><h1 class="display">Placement</h1><span class="chip">${st.items + cur.answers.length + 1} of ≤ ${PLACEMENT.maxItems} · ${elapsed} of ≤ 12 min</span></div>
    <p class="small muted">Probing <b data-testid="probe-topic">${model.info[st.next].label} ${model.info[st.next].title}</b>. One item at a time, no hints and no feedback until the end. Answer “guess” honestly: a guess never claims a topic.</p>
    <${ItemCard} key=${it.id} item=${it} embedded profiles=${content.courses.profiles} optSeed=${`placement-${courseId}`} value=${value} onChange=${(v) => setCur({ ...cur, value: v })} />
    <div class="intake-row"><span class="kicker">Confidence</span><div class="seg">${['sure', 'think', 'guess'].map((k) => html`<button class=${cx('seg-btn', cur.conf === k && 'on')} onClick=${() => setCur({ ...cur, conf: k })}>${{ sure: 'Sure', think: 'Think so', guess: 'Guess' }[k]}</button>`)}</div></div>
    <div class="btn-row"><button class="btn primary" data-testid="placement-next" onClick=${next}>${isAnswered(it, value) ? 'Next' : 'Skip (blank)'}</button></div>
    <button class="fab flag-fab" aria-label="Flag this question" onClick=${() => setFlag(true)}><${Icon} name="shield" size=${18} /><span>Flag this question</span></button>
    ${flag && html`<div class="modal-back" onClick=${() => setFlag(false)}><div class="modal small-modal" onClick=${(e) => e.stopPropagation()}><h3>Flag this question</h3><p class="small">Placement is a check: the tutor cannot see this item. Your flag stays on this device.</p><div class="btn-row">${['unclear', 'wrong', 'broken', 'other'].map((r) => html`<button class="btn sm" onClick=${() => { emit('paper.flag', { attempt: `placement-${courseId}`, item: it.id, reason: r, note: '' }); setFlag(false); }}>${r}</button>`)}</div></div></div>`}
  </div>`;
}

export function AdoptPrompt({ courseId, title }) {
  return html`<section class="card adopt-prompt" data-testid="adopt-prompt"><h3><${Icon} name="map" /> ${title} is not adopted yet</h3><p class="small">Nothing is admitted or paid before you adopt. Open its sketch to review the route, the forecast and the critic's proposed edits, then adopt.</p><a class="btn primary" href=${`#/sketch/${courseId}`}>Open the sketch</a></section>`;
}

