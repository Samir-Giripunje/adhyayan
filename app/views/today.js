import { html, useEffect, Md, cx, Icon, relTime, plain } from '../lib.js';
import { useStore, today } from '../store.js';
import { levelFor, weekly, weakestKcs, dueKcs, topicEvidence, EVIDENCE_LABEL, proofAvailability, practicedStatus, LAYERS, LAYER_META, sectionProgress, dayIndex } from '../rules.js';
import { Ring, Bar, Health } from './ui.js';
import { setCtx } from './tutor.js';

export function plan(derived, content, t, day) {
  const out = [];
  const topic = content.topics.embeddings;
  const sheet = derived.dpp[day];
  const due = dueKcs(derived, t).length;
  if (!sheet?.submitted) out.push({ icon: 'sheet', title: "Clear today's DPP", why: due ? `${due} knowledge component${due > 1 ? 's are' : ' is'} due for review, mixed with today's topic` : 'Mixed practice on what you studied most recently, warm-up to challenge', href: '#/dpp', cta: sheet ? 'Continue sheet' : 'Open sheet' });
  const proof = proofAvailability(derived, topic.id, t);
  if (proof.open) out.push({ icon: 'shield', title: proof.set === 1 ? 'Take the proof check' : 'Take the retained check', why: proof.reason, href: `#/proof/${topic.id}/${proof.set}`, cta: 'Start check', hot: true });
  const redeem = (topic.hands_on?.exercises || []).find((e) => { const s = derived.ex[e.id]; return s && (s.status === 'assisted' || s.status === 'revealed-passed') && dayIndex(t) - dayIndex(s.passT) >= 2; });
  if (redeem) out.push({ icon: 'undo', title: `Redeem “${redeem.title}”`, why: 'You passed it with help 2+ days ago. Solve it alone now to earn the deferred XP.', href: `#/t/${topic.id}/hands-on`, cta: 'Redo it' });
  const nextLayer = LAYERS.find((l) => !sectionProgress(derived, topic, l)?.cleared);
  if (nextLayer) {
    const L = topic.layers[nextLayer];
    const seen = derived.seen[topic.id] || new Set();
    const nb = L?.beats.find((b) => !seen.has(b.id));
    out.push({ icon: 'layers', title: `${LAYER_META[nextLayer].name}${nb ? `: ${nb.title}` : ''}`, why: `Next layer up the stack for ${topic.title}`, href: `#/t/${topic.id}/${nextLayer}`, cta: 'Continue' });
  }
  const open = derived.doubts.filter((d) => d.status === 'open');
  if (open.length) out.push({ icon: 'doubt', title: `Resolve a doubt: “${(open[0].text || 'highlighted text').slice(0, 48)}”`, why: 'Open doubts become bridges, and a bridge that holds becomes a review item', href: '#/notebook/doubts', cta: 'Open' });
  return out.slice(0, 3);
}

export function TodayPage() {
  const { derived, content, state, now: t } = useStore();
  useEffect(() => setCtx({ topic: 'embeddings', layer: null, beat: null, beatTitle: '', section: 'Today', selection: '' }), []);
  const day = today();
  const lv = levelFor(derived.xp);
  const wk = weekly(derived, t, state.settings.weeklyTarget);
  const quests = plan(derived, content, t, day);
  const topic = content.topics.embeddings;
  const ev = topicEvidence(derived, topic.id);
  const ps = practicedStatus(derived, topic.id, content);
  const weak = weakestKcs(derived, t, 5);
  const due = dueKcs(derived, t);
  const sheet = derived.dpp[day];
  const plainMode = state.settings.plain;
  const hour = new Date(t).getHours();
  const greet = hour < 5 ? 'Late night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const last = derived.lastLocation;
  const bridges = Object.values(derived.bridges);
  const proof = proofAvailability(derived, topic.id, t);
  const evSteps = ['learning', 'practiced', 'proven', 'retained'];
  const evIdx = evSteps.indexOf(ev);
  return html`<div class="page today">
    <section class="today-hero">
      <div>
        <div class="kicker">${new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${state.settings.clockOffsetDays ? html` · <span class="demo-clock">demo clock +${state.settings.clockOffsetDays}d</span>` : ''}</div>
        <h1 class="display">${greet}.</h1>
        <p class="lede">${derived.ledger.length === 0 ? html`Start at the bedrock: <a href="#/t/embeddings/basics">Embeddings, Layer 1</a>. Every layer is built on the one below.` : html`${quests.length} things worth doing today, in order. Each has a reason.`}</p>
      </div>
      ${!plainMode && html`<div class="level-card">
        <${Ring} frac=${lv.into / lv.span} size=${92} stroke=${7}><b class="lv">${lv.level}</b><small>level</small></${Ring}>
        <div><div class="xp-big">${derived.xp.toLocaleString()} <small>XP</small></div><div class="small muted">${lv.span - lv.into} XP to level ${lv.level + 1}</div><div class="small muted">XP = verified work only. Reading pays 0.</div></div>
      </div>`}
    </section>

    <div class="today-grid">
      <section class="card quests">
        <h3><${Icon} name="target" /> Today's three</h3>
        <ol class="quest-list">${quests.map((q, i) => html`<li class=${cx(q.hot && 'hot')}><span class="qn">${i + 1}</span><div class="q-txt"><b>${q.title}</b><span class="small muted">${q.why}</span></div><a class="btn sm ${i === 0 ? 'primary' : ''}" href=${q.href}>${q.cta}</a></li>`)}</ol>
        <p class="small muted">Planned from your evidence log: due reviews first, then proof, then new material. Finishing a quest pays nothing by itself; the work inside it does.</p>
      </section>

      <section class="card rhythm">
        <h3><${Icon} name="flame" /> Weekly rhythm</h3>
        <div class="week-dots">${wk.days.map((d, i) => html`<div class=${cx('wd', d.active && 'on', d.today && 'today', d.future && 'future')}><i></i><span>${'MTWTFSS'[i]}</span></div>`)}</div>
        <div class="rhythm-line"><b>${wk.thisWeek}/${wk.target}</b> study days this week ${wk.met ? html`<span class="ok-text">· target met</span>` : ''}</div>
        <div class="small muted">${wk.streak}-week streak · ${wk.totalDays} study day${wk.totalDays === 1 ? '' : 's'} in total. A day counts when you do verified work. Weeks, not days, so a missed Tuesday never resets anything.</div>
      </section>

      <section class="card dpp-card">
        <h3><${Icon} name="sheet" /> Today's DPP</h3>
        ${sheet?.submitted ? html`<div class="dpp-done"><b>${sheet.score}/${sheet.total}</b> submitted <span class="small muted">${relTime(sheet.t, t)}</span></div><p class="small muted">Tomorrow's sheet will re-mix whatever you missed.</p><a class="btn sm" href="#/dpp">Review solutions</a>`
          : html`<p>${sheet ? `${sheet.items.length} problems, in progress.` : '~10 problems: warm-up, today’s topic, spaced review, one challenge.'}</p><a class="btn primary sm" href="#/dpp">${sheet ? 'Continue' : 'Start'} the sheet</a>`}
      </section>

      <section class="card evidence">
        <h3><${Icon} name="shield" /> ${topic.title}</h3>
        <div class="ladder-ev">${evSteps.map((s, i) => html`<div class=${cx('ev-step', i <= evIdx && 'on', i === evIdx && 'cur')}><i></i><span>${EVIDENCE_LABEL[s]}</span></div>`)}</div>
        <div class="small muted">${ev === 'retained' ? 'Retained: it survived a week and a change of context.' : ev === 'proven' ? proof.reason : ev === 'practiced' ? proof.reason : `To reach Practiced: ${ps.layers}/3 layer checkpoints and ${ps.exercises}/${ps.needEx} exercises.`}</div>
        ${proof.open && html`<a class="btn accent sm" href=${`#/proof/${topic.id}/${proof.set}`}>Start ${proof.set === 1 ? 'proof' : 'retained'} check</a>`}
      </section>

      <section class="card memory">
        <h3><${Icon} name="clock" /> Memory health</h3>
        ${weak.length === 0 ? html`<p class="small muted">Nothing studied yet. Answer checks and the platform starts tracking how well you remember each idea. It fades if you don't review.</p>`
          : html`<ul class="kc-health">${weak.map((k) => html`<li><${Health} r=${k.R} /><span title=${content.kc[k.id]?.statement}>${k.id.replace('kc-', '')}</span><${Bar} frac=${k.R} cls=${k.R >= 0.9 ? 'ok' : k.R >= 0.8 ? 'mid' : 'bad'} /><small>${Math.round(k.R * 100)}%</small></li>`)}</ul>
          <p class="small muted">${due.length ? `${due.length} due now. They're in today's DPP, section C.` : 'Nothing due. Recall decays on a forgetting curve; reviews are scheduled just before it drops.'}</p>`}
      </section>

      <section class="card doubts-card">
        <h3><${Icon} name="bridge" /> Doubts & bridges</h3>
        <div class="stat-row"><div><b>${derived.doubts.filter((d) => d.status === 'open').length}</b><span>open doubts</span></div><div><b>${bridges.filter((b) => b.status === 'live').length}</b><span>live bridges</span></div><div><b>${bridges.filter((b) => b.verified).length}</b><span>held</span></div></div>
        <p class="small muted">Highlight any sentence in a lesson → <b>Ask tutor</b> → <b>Patch the lesson here</b>. Your copy of the topic grows exactly where you got stuck.</p>
        ${last && html`<a class="btn sm" href=${`#/t/${last.topic}/${last.layer}`}>Back to ${LAYER_META[last.layer]?.name || 'the lesson'}</a>`}
      </section>

      ${!plainMode && html`<section class="card receipts">
        <h3><${Icon} name="bolt" /> Receipts</h3>
        ${derived.ledger.length === 0 ? html`<p class="small muted">Every XP you earn appears here with the reason it was paid.</p>` : html`<ul class="receipt-list">${[...derived.ledger].reverse().slice(0, 7).map((r) => html`<li><b>+${r.xp}</b><span>${r.label}</span><small>${relTime(r.t, t)}</small></li>`)}</ul>`}
      </section>`}

      ${!plainMode && derived.milestones.length > 0 && html`<section class="card milestones">
        <h3><${Icon} name="trophy" /> Milestones</h3>
        <ul class="ms-list">${[...derived.milestones].reverse().slice(0, 6).map((m) => html`<li><${Icon} name="trophy" size=${14} /> ${m.label}<small>${relTime(m.t, t)}</small></li>`)}</ul>
      </section>`}
    </div>
  </div>`;
}
