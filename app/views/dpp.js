import { html, useState, useEffect, Md, cx, Icon, rng, shuffle, DAY_MS } from '../lib.js';
import { emit, useStore, getDraft, setDraft, today, now } from '../store.js';
import { dueKcs, retrievability, proofAvailability, dayKey, dayIndex, XP, EVIDENCE_LABEL } from '../rules.js';
import { Question, grade, Diff, Empty } from './ui.js';
import { setCtx } from './tutor.js';

const SECTIONS = {
  A: ['Section A', 'Warm-up', 'Single correct, recall-level. Get your hand moving.'],
  B: ["Section B", "Today's topic", 'Apply and analyse what you studied most recently.'],
  C: ['Section C', 'Spaced review', 'Earlier material that is due for review. Remembering it now is what makes it stick.'],
  D: ['Section D', 'Challenge', 'Multi-step. Take your time.'],
};

export function generateDpp(day, d, content) {
  const r = rng(`dpp:${day}`);
  const t = now();
  const focusId = d.lastTopic && content.topics[d.lastTopic] && content.topics[d.lastTopic].status !== 'stub' ? d.lastTopic : 'embeddings';
  const focus = content.topics[focusId];
  const visited = d.visitedLayers[focusId] || new Set();
  const seen = d.seen[focusId] || new Set();
  const reachedLayer = (l) => l === 'basics' || visited.has(l) || (focus.layers?.[l]?.beats || []).some((b) => seen.has(b.id));
  const recent = (qid) => { const s = d.q[qid]; return s && s.lastCorrect && t - s.t < 3 * DAY_MS; };
  const used = new Set();
  const take = (pool, n, pred) => {
    const out = [];
    for (const q of shuffle(pool.filter((x) => pred(x) && !used.has(x.id)), r)) { if (out.length >= n) break; out.push(q); used.add(q.id); }
    return out;
  };
  const bank = (focus.dpp_bank || []).filter((q) => reachedLayer(q.layer || 'basics'));
  const fresh = bank.filter((q) => !recent(q.id));
  const pool = fresh.length >= 7 ? fresh : bank;
  const items = [];
  const push = (qs, section, extra = {}) => qs.forEach((q) => items.push({ qid: q.id, section, topic: q.topic || focusId, ...extra }));
  push(take(pool, 2, (q) => q.difficulty === 1), 'A');
  if (items.length < 2) push(take(pool, 2 - items.length, (q) => q.difficulty <= 2), 'A');
  push(take(pool, 4, (q) => q.difficulty === 2 || q.difficulty === 3), 'B');
  const due = dueKcs(d, t);
  const allBanks = Object.values(content.topics).flatMap((tp) => (tp.dpp_bank || []).map((q) => ({ ...q, topic: tp.id })));
  let review = 0;
  for (const k of due) {
    if (review >= 3) break;
    const [q] = take(allBanks, 1, (x) => x.kcs.includes(k.id));
    if (q) { items.push({ qid: q.id, section: 'C', topic: q.topic, review: true, reason: `${k.id.replace('kc-', '')}: recall ≈ ${Math.round(k.R * 100)}%` }); review++; }
  }
  const bridges = Object.values(d.bridges).filter((b) => b.verified && t - (b.verifiedT || 0) > DAY_MS && b.status === 'live');
  for (const b of bridges.slice(0, 1)) if (review < 3) { items.push({ qid: b.block.verify.id, bridge: b.block.id, section: 'C', topic: b.block.anchor.topic, review: true, reason: 'from your bridge: re-check the doubt you resolved' }); review++; }
  if (review === 0) {
    const prereq = Object.values(content.topics).filter((tp) => tp.status === 'stub').flatMap((tp) => (tp.dpp_bank || []).map((q) => ({ ...q, topic: tp.id })));
    for (const q of take(prereq, 2, () => true)) items.push({ qid: q.id, section: 'C', topic: q.topic, review: true, reason: 'prerequisite refresher (nothing due yet)' });
  }
  let [ch] = take(pool, 1, (q) => q.difficulty === 4);
  if (!ch) [ch] = take(bank, 1, (q) => q.difficulty >= 3);
  if (ch) push([ch], 'D');
  return { items, focus: focusId };
}

function questionFor(item, content, d) {
  if (item.bridge) return d.bridges[item.bridge]?.block.verify;
  return content.q[item.qid];
}

export function DppPage() {
  const { content, derived, state } = useStore();
  const day = today();
  const sheet = derived.dpp[day];
  useEffect(() => {
    setCtx({ topic: 'embeddings', layer: null, beat: null, beatTitle: '', section: "Today's DPP", selection: '' });
    if (!sheet) { const g = generateDpp(day, derived, content); emit('dpp_open', { day, items: g.items, focus: g.focus }); }
  }, [day]);
  if (!sheet) return html`<div class="page"><p>Preparing today's sheet…</p></div>`;
  return html`<${Sheet} key=${day} kind="dpp" day=${day} items=${sheet.items} sheet=${sheet} />`;
}

function Sheet({ kind, day, items, sheet, topic, set }) {
  const { content, derived, now: t } = useStore();
  const key = kind === 'dpp' ? `dpp:${day}` : `proof:${topic.id}:${set}`;
  const [answers, setAnswers] = useState(() => (kind === 'dpp' && sheet?.submitted && sheet.answers) || getDraft(key) || {});
  const [graded, setGraded] = useState(kind === 'dpp' && !!sheet?.submitted);
  const [startT] = useState(() => sheet?.opened || now());
  const [tick, setTick] = useState(0);
  const [openSol, setOpenSol] = useState({});
  useEffect(() => { if (graded) return; const i = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(i); }, [graded]);
  const qs = items.map((it) => ({ it, q: questionFor(it, content, derived) })).filter((x) => x.q);
  const targetSec = qs.reduce((s, x) => s + (x.q.est_seconds || 60), 0);
  const elapsed = graded && sheet?.elapsed ? sheet.elapsed : Math.max(0, Math.round((now() - startT) / 1000));
  const set_ = (qid, v) => { const a = { ...answers, [qid]: v }; setAnswers(a); setDraft(key, a); };
  const answered = qs.filter(({ q }) => grade(q, answers[q.id]) != null).length;
  const results = qs.map(({ q }) => grade(q, answers[q.id]) || { correct: false, label: '(blank)' });
  const score = results.filter((r) => r.correct).length;
  const submit = () => {
    if (kind === 'dpp') {
      qs.forEach(({ q, it }, i) => emit('answer', { qid: q.id, kind: q.kind, ctx: 'dpp', day, review: !!it.review, correct: results[i].correct, choice: answers[q.id] ?? null, kcs: q.kcs, misconception: results[i].misconception, topic: it.topic, difficulty: q.difficulty, choiceLabel: results[i].label }));
      emit('dpp_submit', { day, score, total: qs.length, elapsed, answers });
    } else {
      const pass = score >= Math.ceil(qs.length * 0.75);
      emit('proof', { topic: topic.id, set, score, total: qs.length, passed: pass, results: qs.map(({ q }, i) => ({ qid: q.id, kcs: q.kcs, correct: results[i].correct, misconception: results[i].misconception })) });
    }
    setDraft(key, undefined);
    setGraded(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const mm = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const sheetNo = Object.keys(derived.dpp).sort().indexOf(day) + 1;
  const date = new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const groups = kind === 'dpp' ? ['A', 'B', 'C', 'D'].map((s) => [s, qs.filter((x) => x.it.section === s)]).filter(([, l]) => l.length) : [['P', qs]];
  let n = 0;
  const passMark = Math.ceil(qs.length * 0.75);
  return html`<div class="page sheet-page">
    <div class="sheet">
      <header class="sheet-head">
        <div class="sheet-brand"><span class="sheet-code">${kind === 'dpp' ? `DPP · ${String(sheetNo).padStart(2, '0')}` : set === 1 ? 'PROOF CHECK' : 'RETAINED CHECK'}</span><h1 class="display">${kind === 'dpp' ? 'Daily Practice Problems' : `${topic.title}`}</h1><span class="small muted">${date}${kind === 'dpp' ? ` · focus: ${content.topics[sheet.focus || 'embeddings']?.title || ''}` : ''}</span></div>
        <div class="sheet-clock"><div><span class="small muted">time</span><b class=${cx(elapsed > targetSec && !graded && 'over')}>${mm(elapsed)}</b></div><div><span class="small muted">target</span><b>${mm(targetSec)}</b></div>${graded && html`<div class="score-box"><span class="small muted">score</span><b>${score}/${qs.length}</b></div>`}</div>
      </header>
      ${!graded ? html`<div class="instructions">
        ${kind === 'dpp' ? html`<p><b>Instructions.</b> ${qs.length} problems in four sections, from warm-up to challenge. Attempt every problem before submitting. Solutions unlock only after you submit. Correct answers earn XP; there is no negative marking. Review items pay a spacing bonus when they are genuinely due.</p>`
          : html`<p><b>${set === 1 ? 'Proof check' : 'Retained check'}.</b> Unseen items, no hints, no tutor. Pass mark: ${passMark}/${qs.length}. ${set === 1 ? 'Passing on a later day than you practised is what turns this topic <b>Proven</b>.' : 'A transfer check in new contexts, at least 7 days after proof: passing marks it <b>Retained</b>.'}</p>`}
      </div>` : html`<div class=${cx('result-banner', kind !== 'dpp' && (score >= passMark ? 'ok' : 'bad'))}>
        ${kind === 'dpp' ? html`<b>${score}/${qs.length}</b> in ${mm(elapsed)}. ${score / qs.length >= 0.8 ? 'Clean sheet.' : 'Every miss is now in your mistake log and will come back as a review.'} <a href="#/notebook/mistakes">Mistake log →</a>`
          : score >= passMark ? html`<b>Passed ${score}/${qs.length}.</b> ${topic.title} is now <b>${set === 1 ? 'Proven' : 'Retained'}</b>.` : html`<b>${score}/${qs.length}</b>. Pass mark is ${passMark}. Misses were logged; the check can be retaken on a later day with these KCs reviewed.`}
      </div>`}
      ${graded && html`<table class="answer-key"><thead><tr><th>Q</th>${qs.map((_, i) => html`<th>${i + 1}</th>`)}</tr></thead><tbody><tr><th>✓</th>${results.map((r) => html`<td class=${r.correct ? 'ok' : 'bad'}>${r.correct ? '✓' : '✗'}</td>`)}</tr></tbody></table>`}
      ${groups.map(([s, list]) => html`<section class="sheet-sec">
        ${kind === 'dpp' && html`<header class="sec-head"><span class="sec-code">${SECTIONS[s][0]}</span><h3>${SECTIONS[s][1]}</h3><span class="small muted">${SECTIONS[s][2]}</span></header>`}
        ${list.map(({ q, it }) => { n++; const i = qs.findIndex((x) => x.q.id === q.id); const r = results[i]; return html`<div class=${cx('sheet-q', graded && (r.correct ? 'ok' : 'bad'))}>
          <div class="sq-n">Q${n}</div>
          <div class="sq-body">
            <div class="sq-tags">${it.review && html`<span class="chip review"><${Icon} name="clock" size=${11} /> ${it.reason}</span>`}${kind === 'dpp' && it.topic !== sheet.focus && html`<span class="chip">${content.topics[it.topic]?.title}</span>`}<span class="chip">${q.kind === 'numeric' ? 'integer / numeric' : q.kind === 'multi' ? 'multiple correct' : q.kind === 'order' ? 'sequence' : 'single correct'}</span>${graded && kind === 'dpp' && (() => { const paid = derived.ledger.find((l) => l.key === `dpp:${day}:${q.id}`); return paid ? html`<span class="xp-chip" title=${paid.label}>+${paid.xp}</span>` : null; })()}</div>
            <${Question} q=${q} mode="sheet" value=${answers[q.id]} onChange=${(v) => set_(q.id, v)} graded=${graded} compact />
          </div>
        </div>`; })}
      </section>`)}
      ${!graded ? html`<div class="sheet-foot"><span class="small muted">${answered}/${qs.length} attempted</span><button class="btn ghost" onClick=${() => window.print()}><${Icon} name="sheet" size=${14} /> Print sheet</button><button class="btn primary" disabled=${answered < qs.length} onClick=${submit}>Submit ${kind === 'dpp' ? 'sheet' : 'check'}</button></div>`
        : html`<div class="sheet-foot"><span class="small muted">${kind === 'dpp' ? 'The next sheet unlocks tomorrow (the day turns at 04:00).' : ''}</span><a class="btn" href="#/">Back to Today</a></div>`}
    </div>
  </div>`;
}

export function ProofPage({ topicId, set }) {
  const { content, derived, now: t } = useStore();
  const topic = content.topics[topicId];
  const s = +set || 1;
  useEffect(() => setCtx({ topic: topicId, section: s === 1 ? 'Proof check' : 'Retained check', beat: null, beatTitle: '' }), []);
  const av = topic ? proofAvailability(derived, topicId, t) : { open: false };
  const [arrival] = useState(() => ({ done: !!derived.proof[`${topicId}:${s}`]?.passed, open: av.open && av.set === s }));
  if (!topic) return html`<div class="page">Unknown topic.</div>`;
  const done = arrival.done;
  if (done) return html`<div class="page narrow"><${Empty} icon="shield" title=${s === 1 ? `${topic.title} is Proven` : `${topic.title} is Retained`}><p>Passed ${derived.proof[`${topicId}:${s}`].last.score}/${derived.proof[`${topicId}:${s}`].last.total}. ${s === 1 ? 'The Retained check unlocks 7 days later.' : 'Reviews keep it fresh from here.'}</p><a class="btn" href="#/">Back to Today</a></${Empty}></div>`;
  if (!arrival.open) return html`<div class="page narrow"><${Empty} icon="lock" title=${s === 1 ? 'Proof check is locked' : 'Retained check is locked'}>
    <p>${av.reason}</p><p class="small muted">Evidence ladder: <b>Practiced</b> (all three layer checkpoints + 5 exercises) → <b>Proven</b> (unseen items on a later day) → <b>Retained</b> (transfer items ≥ 7 days later). Current state: <b>${EVIDENCE_LABEL[derived.provenAt[topicId] ? 'proven' : derived.practicedAt[topicId] ? 'practiced' : 'learning']}</b>.</p>
    <p class="small">Evaluating this prototype? Settings → <b>Demo clock</b> lets you jump ahead a day or a week.</p></${Empty}></div>`;
  const items = topic.proof_pool.filter((q) => q.set === s).map((q) => ({ qid: q.id, topic: topicId, section: 'P' }));
  return html`<${Sheet} kind="proof" items=${items} topic=${topic} set=${s} />`;
}
