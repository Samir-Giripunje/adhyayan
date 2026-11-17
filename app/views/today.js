import { html, useEffect, useState, cx, Icon, relTime, Md } from '../lib.js';
import { useStore, emit, setSetting, activeCourse, courseIds, todayIndex, now, isAdopted } from '../store.js';
import { AdoptPrompt } from './intake.js';
import { levelFor } from '../core/rules.js';
import { paceLine, keepGoing, sittings, label as topicLabel } from '../core/planner.js';
import { evidenceState, evidenceLabel } from '../core/evidence.js';
import { shortDate, nextStudyDay, slotOnOrAfter, dateOf } from '../core/cal.js';
import { unitReady, papersFor, eligibleRetained, auditsDue, label as paperLabel } from '../core/obligations.js';
import { todayPlan, recordPlan, itemDone, itemHref, itemTitle, KIND_TITLE, paperName } from '../plan.js';
import { Ring } from './ui.js';
import { EvGlyph } from './course.js';
import { LogStudied } from './practice.js';
import { setCtx } from './tutor.js';

const CHIPS = [30, 60, 90, 120, 180];

export function gatePace(f, model) {
  if (!f || f.source !== 'gate' || f.D !== model.budget.D || f.days !== model.budget.study.size || Math.abs(f.s - model.budget.s) > 1e-9) return null;
  const late = f.by_month.filter((m) => m.month >= 4);
  const reviews = Math.round(Math.max(0, ...(late.length ? late : f.by_month).map((m) => m.review_min)));
  return { month1: f.pace.month1, sustained: f.pace.sustained ?? f.pace.month1, binds: f.binding, reviews, gate: true, seeds: f.seeds, weeks: f.weeks, p90: f.p90_weeks };
}
const KIND_ICON = { review: 'clock', revision: 'note', paper: 'shield', analysis: 'target', halfway: 'layers', repair: 'bridge', learn: 'book', set: 'sheet', 'lab-practice': 'code', 'hands-on': 'terminal', debrief: 'check' };
const BINDING = { time: 'time binds', ceiling: 'the KC ceiling binds', forecast: 'the 14-day review forecast binds', guard: 'the evidence guard binds', 'guard-floor': 'opened by the guard floor', 'first-topic': 'first-topic rule', closed: 'new topics closed' };

export function TodayPage() {
  const { derived, content, state } = useStore();
  const courseId = activeCourse();
  useEffect(() => setCtx({ topic: null, course: courseId, layer: null, beat: null, beatTitle: '', section: 'Today', selection: '' }), []);
  if (!courseId) return html`<div class="page"><p>No course yet.</p></div>`;
  if (!isAdopted(courseId)) return html`<div class="page"><${AdoptPrompt} courseId=${courseId} title=${content.courses.courses[courseId].course.title} /></div>`;
  const { model, plan, done, day, fresh } = todayPlan(derived, content, courseId);
  useEffect(() => { if (fresh) recordPlan(plan); }, [fresh, plan.total, plan.D_day]);
  const E = derived.E;
  const D_day = plan.D_day;
  const lv = levelFor(derived.xp);
  const plainMode = state.settings.plain;
  const [T_s, setTs] = useState(null);
  const [logOpen, setLogOpen] = useState(false);
  const doneSet = new Set(plan.items.filter((it) => itemDone(it, E, day)).map((it) => `${it.kind}:${it.ref}`));
  const spent = done.reduce((a, x) => a + x.min, 0) + plan.items.filter((it) => doneSet.has(`${it.kind}:${it.ref}`)).reduce((a, x) => a + x.min, 0);
  const remaining = Math.max(0, Math.round(D_day - spent));
  const chip = T_s ?? Math.max(30, CHIPS.filter((c) => c <= Math.max(30, remaining)).pop() || 30);
  const [sit] = sittings({ items: plan.items.filter((it) => !doneSet.has(`${it.kind}:${it.ref}`)) }, [chip]);
  const inSitting = new Set((sit?.items || []).map((x) => `${x.kind}:${x.ref}`));
  const unit = currentUnit(model, E);
  const pace = gatePace(content.courses.courses[courseId]?.forecast, model) || paceLine(model.budget.D, model.budget.R, model.budget.s, plan.K, plan.h);
  const kg = keepGoing(plan, doneSet);
  const sittingDone = [...inSitting].every((k) => doneSet.has(k) || k === 'debrief:debrief');
  const moreNote = plan.notes.find((n) => n.kind === 'review-more');
  const offer = plan.notes.find((n) => n.kind === 'longer-day');
  const setBudget = (v, reason) => { if (v !== D_day) emit('budget.change', { D_day: v, reason }); };
  return html`<div class="page today2" data-testid="today">
    <section class="today2-hero">
      <div class="t2-head">
        <div class="kicker">${shortDate(day)} · ${D_day} min, any sittings${state.settings.clock_offset_days ? html` · <span class="demo-clock">demo clock +${state.settings.clock_offset_days}d</span>` : ''}</div>
        <h1 class="display">Today</h1>
        <p class="t2-crumb">${courseIds().length > 1 ? html`<select class="course-pick" aria-label="course" value=${courseId} onChange=${(e) => setSetting('course', e.target.value)}>${courseIds().map((id) => html`<option value=${id}>${content.courses.courses[id].course.title}</option>`)}</select>` : model.title}${unit && html` <span class="muted">›</span> <a href=${`#/c/${courseId}/u/${unit}`}>${model.units[unit].title}</a>`}</p>
        <div class="budget-chips" role="group" aria-label="today's budget"><span class="small muted">Today's budget</span>${CHIPS.map((c) => html`<button class=${cx('chip', c === D_day && 'on')} aria-pressed=${c === D_day} onClick=${() => setBudget(c, 'today override')}>${c}</button>`)}${D_day !== model.budget.D ? html`<button class="link-btn small" onClick=${() => setBudget(model.budget.D, 'back to the standing budget')}>reset to ${model.budget.D}</button>` : ''}</div>
      </div>
      ${!plainMode && html`<div class="level-card">
        <${Ring} frac=${lv.into / lv.span} size=${84} stroke=${7}><b class="lv">${lv.level}</b><small>level</small></${Ring}>
        <div><div class="xp-big">${derived.xp.toLocaleString()} <small>XP</small></div><div class="small muted">${lv.span - lv.into} XP to level ${lv.level + 1}</div><div class="small muted">verified work only; reading pays 0</div></div>
      </div>`}
    </section>

    <div class="today2-grid">
      <section class="card plan-card" aria-label="day plan">
        <header class="plan-head"><h3><${Icon} name="list" /> Day plan</h3><span class="plan-total"><b>${Math.round(plan.total)}</b> of ${D_day} min planned · ${Math.round(spent)} done</span></header>
        <div class="sitting-row"><span class="small muted">This sitting</span>${CHIPS.map((c) => html`<button class=${cx('chip', c === chip && 'on')} onClick=${() => { setTs(c); emit('plan.sitting', { T_s: c, from_item: 0, to_item: Math.max(0, (sit?.items.length || 1) - 1) }); }}>${c}</button>`)}</div>
        <ol class="plan-list">
          ${done.map((it) => html`<li class=${cx('plan-item', `k-${it.kind}`, 'done')}><span class="pi-n"><${Icon} name="check" size=${13} /></span><div class="pi-body"><div class="pi-top"><span class="pi-kind">${KIND_TITLE[it.kind]}</span><span class="pi-title">${itemTitle(it, model)}</span><span class="pi-min">${Math.round(it.min)} min</span></div></div></li>`)}
          ${plan.items.map((it, i) => {
            const isDone = doneSet.has(`${it.kind}:${it.ref}`);
            const href = itemHref(it, model, E, courseId);
            const later = !inSitting.has(`${it.kind}:${it.ref}`) && !isDone;
            return html`<li class=${cx('plan-item', `k-${it.kind}`, isDone && 'done', later && 'later')} data-kind=${it.kind}>
              <span class="pi-n">${isDone ? html`<${Icon} name="check" size=${13} />` : i + 1}</span>
              <div class="pi-body">
                <div class="pi-top"><span class="pi-kind"><${Icon} name=${KIND_ICON[it.kind]} size=${14} /> ${KIND_TITLE[it.kind]}</span><span class="pi-title">${itemTitle(it, model)}</span><span class="pi-min">${Math.round(it.min * 10) / 10} min</span></div>
                <div class="pi-why"><span class="why-tag">why</span> ${it.why}</div>
                ${it.kind === 'set' && html`<div class="pi-sub small muted">${it.topics.map((t) => `${model.info[t.id]?.label} · ${t.min} min`).join(' · ')}</div>`}
              </div>
              <div class="pi-act">${isDone ? html`<span class="ok-text small">done</span>` : it.kind === 'debrief' ? html`<button class="btn sm" onClick=${() => emit('day.closed', {})}>Close the day</button>` : href && html`<a class=${cx('btn sm', !later && 'primary')} href=${href}>${it.kind === 'learn' ? 'Open lesson' : it.kind === 'paper' ? 'Enter the hall' : 'Start'}</a>`}</div>
            </li>`;
          })}
        </ol>
        ${sittingDone && kg && remaining >= 10 && html`<div class="keep-going"><button class="btn primary" onClick=${() => { emit('keep_going', { minutes: Math.round(kg.min + (kg.setMin || 0)) }); setTs(Math.min(180, chip + 30)); }}><${Icon} name="play" size=${13} /> Keep going: ${kg.kind === 'learn' ? `${topicLabel(model, kg.topic)} · ${Math.round(kg.min)} + ${kg.setMin} min` : `${KIND_TITLE[kg.kind]} · ${Math.round(kg.min)} min`}</button></div>`}
        ${!kg && remaining < 10 && spent >= D_day - 1 && html`<div class="keep-going"><button class="btn" onClick=${() => setBudget(D_day + 30, 'Raise today’s budget (+30 min)')}>Raise today's budget (+30 min)</button></div>`}
        <div class="plan-notes">
          <div class="binding-line"><span class="chip">${BINDING[plan.binding] || plan.binding}</span>${plan.guard && html`<span class="small" data-testid="guard-note">${plan.guard}</span>`}</div>
          ${plan.notes.filter((n) => !['review-more', 'longer-day', 'guard'].includes(n.kind)).map((n) => html`<p class="small muted note-line">${n.text}</p>`)}
          ${moreNote && html`<p class="note-line"><button class="btn sm" data-testid="review-more" onClick=${() => emit('review.more', { n: moreNote.n, minutes: Math.ceil(moreNote.minutes) })}>${moreNote.text}</button></p>`}
          ${offer && html`<p class="note-line small" data-testid="longer-day">${offer.text.replace(/:? ?\[.*$/, '')}<button class="btn sm" onClick=${() => setBudget(Math.min(300, offer.minutes), 'a longer day for a paper')}>Make today ${offer.minutes}</button><button class="btn ghost sm" onClick=${() => emit('later', { obligation: offer.ref })}>Later</button></p>`}
          ${plan.welcomeBack && html`<p class="small note-line"><b>Welcome back.</b> One easy review first; at most one test offer; new topics reopen after a day ends with nothing deferred.</p>`}
        </div>
      </section>

      <aside class="today2-side">
        <section class="card coming-up"><h3><${Icon} name="clock" /> Coming up</h3><ul class="cu-list">${comingUp(model, E, day).map((x) => html`<li><span class="diamond mini"><i></i></span><span>${x}</span></li>`)}</ul></section>
        <section class="card pace-card" data-testid="pace"><h3><${Icon} name="flame" /> Pace</h3>
          <p class="pace-line">this month ≈ <b>${pace.month1}</b> topics a study day · ≈ <b>${pace.sustained}</b> from month 4 (${pace.binds}${['tests', 'reviews'].includes(pace.binds) ? ' bind' : ' binds'}) · <b>${plan.h}</b> min kept from new topics for hands-on · reviews grow to ≈ ${pace.reviews} min</p>
          <p class="small muted" data-testid="pace-source">${model.budget.D} min × ${model.budget.study.size} days · reviews ≤ ${plan.R} (today ${plan.R_day}) · tests ${Math.round(plan.s * 100)}% · K ${plan.K}. ${pace.gate ? `A model estimate: the sim gate's forecast, median of ${pace.seeds} runs (≈ ${pace.weeks} weeks, p90 ${pace.p90}).` : 'An estimate (§6.3 arithmetic): no gate forecast for this budget yet.'}</p>
          <p class="small hands-on-line"><${Icon} name="terminal" size=${13} /> Hands-on time today: floor <b>${plan.h}</b> min${plan.items.find((x) => x.kind === 'hands-on') ? ` · planned ${plan.items.find((x) => x.kind === 'hands-on').min}` : ''}. Lab first, then Field and Interview; never sets or tests.</p></section>
        <section class="card"><h3><${Icon} name="note" /> Studied elsewhere?</h3><p class="small muted">A video, a book chapter, a course. Logging adds those topics to practice scope; it is never evidence.</p><button class="btn sm" data-testid="log-open" onClick=${() => setLogOpen(true)}>Log what I studied</button></section>
        ${!plainMode && html`<section class="card receipts"><h3><${Icon} name="bolt" /> Receipts</h3>${derived.ledger.length === 0 ? html`<p class="small muted">Every XP you earn appears here with the reason it was paid.</p>` : html`<ul class="receipt-list">${[...derived.ledger].reverse().slice(0, 6).map((r) => html`<li><b>+${r.xp}</b><span>${r.label}</span><small>${relTime(r.t, now())}</small></li>`)}</ul>`}</section>`}
        ${!plainMode && derived.milestones.length > 0 && html`<section class="card milestones"><h3><${Icon} name="trophy" /> Milestones</h3><ul class="ms-list">${[...derived.milestones].reverse().slice(0, 5).map((m) => html`<li><${Icon} name="trophy" size=${14} /> ${m.label}</li>`)}</ul></section>`}
      </aside>
    </div>
    <section class="card unit-strip"><h3><${Icon} name="layers" /> ${unit ? model.units[unit].title : 'Evidence'}</h3>
      <ol class="ev-strip">${(unit ? model.units[unit].topics : model.order.slice(0, 6)).map((id) => html`<li><a href=${`#/c/${courseId}/t/${id}`}><${EvGlyph} state=${evidenceState(E, id, model.info[id])} /><span class="mono">${model.info[id].label}</span> ${model.info[id].title}</a><span class="small muted">${evidenceLabel(E, id, model.info[id])}</span></li>`)}</ol></section>
    ${logOpen && html`<${LogStudied} courseId=${courseId} model=${model} onClose=${() => setLogOpen(false)} />`}
  </div>`;
}

function currentUnit(model, E) {
  let cur = null;
  for (const u of model.unitOrder) if (model.units[u].topics.some((id) => E.topics[id]?.lessonDay != null)) cur = u;
  return cur || model.unitOrder[0];
}

function comingUp(model, E, day) {
  const out = [];
  const study = model.budget.study;
  for (const uid of model.unitOrder) {
    const u = model.units[uid];
    if (!u.route.length || papersFor(E, `unit:${uid}`).length) continue;
    if (!u.route.some((id) => E.topics[id]?.lessonDay != null)) continue;
    const ready = unitReady(model, E, uid);
    if (ready != null) { out.push(`${model.units[uid].title} test: ${shortDate(nextStudyDay(ready, study))}`); continue; }
    const left = u.route.filter((id) => E.topics[id]?.practicedDay == null && !(E.topics[id]?.claim && E.topics[id].claim.audit !== 'unclaimed'));
    out.push(`${model.units[uid].title} test: the study day after ${left.length > 1 ? `${left.length} more topics are` : `${model.info[left[0]].label} is`} Practiced`);
    break;
  }
  for (const id of model.order) {
    const tp = E.topics[id], info = model.info[id];
    if (info?.mode === 'code' && tp?.practicedDay != null && tp.proof.code == null && tp.labPassedDay == null) out.push(`Lab check for ${info.label}: any study day now`);
  }
  const slot = slotOnOrAfter(day + 1, model.budget.slot);
  const elig = model.order.filter((id) => E.topics[id] && model.info[id] && eligibleRetained(E.topics[id], model.info[id], slot));
  const audits = auditsDue(model, E, slot);
  out.push(`Weekly slot ${shortDate(slot)}: ${elig.length || audits.length ? `${elig.length ? `${elig.length} Retained contract${elig.length > 1 ? 's' : ''}` : ''}${elig.length && audits.length ? ' + ' : ''}${audits.length ? `${audits.length} audit${audits.length > 1 ? 's' : ''}` : ''}` : 'nothing eligible yet'}`);
  return out;
}
