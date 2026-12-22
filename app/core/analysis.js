import { topicResult, evidenceLabel, kcRecall } from './evidence.js';
import { atDay } from './cal.js';

export const CAUSES = ['disputed', 'time', 'misconception', 'forgot', 'silly', 'concept gap', 'unknown'];
const TIER_W = { must: 1, recommended: 0.6, optional: 0.3 };
const ACTION = {
  time: { kind: 'pacing', minutes: 5, text: 'Timed 5-item mini-set + a pacing note' },
  misconception: { kind: 'repair', minutes: 10, text: 'Repair block at the anchor: bridge, contrast item, refuting explain-back' },
  forgot: { kind: 'review', minutes: 0, text: 'KC rated Again: due tomorrow' },
  silly: { kind: 'drill', minutes: 6, text: '6-item precision drill + one checklist line' },
  'concept gap': { kind: 'repair', minutes: 12, text: 'Restudy the named beats (≤ 12 min) + 4 items at rung − 1' },
};

export function suggestCause(g, { item, reviewPass, voided, confirmedSilly, proven, recall }) {
  if (voided) return 'disputed';
  if (!g || g.blank && g.timeout) return 'time';
  if (g.seconds != null && item?.est_seconds && g.seconds > 2 * item.est_seconds) return 'time';
  if (g.misconception) return 'misconception';
  if (proven && recall != null && recall < 0.75) return 'forgot';
  if (reviewPass === true) return confirmedSilly ? 'silly' : 'silly';
  if (reviewPass === false) return 'concept gap';
  return 'unknown';
}

export function analyse({ paper, lookup, model, E, day }) {
  const ids = paper.manifest.topics.flatMap((t) => t.items);
  const graded = ids.map((id) => ({ id, g: paper.graded[id], item: lookup[id], topic: paper.manifest.topics.find((t) => t.items.includes(id)).id }));
  const answered = graded.filter((x) => x.g && !x.g.blank);
  const correct = graded.filter((x) => x.g?.correct && !paper.voided.has(x.id));
  const minutes = paper.parts.reduce((a, p) => a + (p.sat ?? p.minutes), 0);
  const byTopic = paper.manifest.topics.map((t) => {
    const r = topicResult(paper, t, model.info[t.id]);
    const gs = t.items.map((id) => paper.graded[id]).filter(Boolean);
    const est = t.items.reduce((a, id) => a + (lookup[id]?.est_seconds || 60), 0);
    const sec = gs.reduce((a, g) => a + (g.seconds || 0), 0);
    const tp = E.topics[t.id];
    const change = t.qualification === 'concept' ? (tp?.proof.concept === paper.parts.find((p) => p.topics.includes(t.id))?.submittedDay ? `→ ${evidenceLabel(E, t.id, model.info[t.id])}` : 'not proven: retest after repair')
      : t.qualification === 'code' ? (tp?.proof.code != null || tp?.labPassedDay != null ? `→ ${evidenceLabel(E, t.id, model.info[t.id])}` : 'writing is next: a second try')
        : t.qualification === 'retained' ? (tp?.retained.concept || tp?.retained.code ? '→ Retained' : 'not retained: retried in ≥ 7 days')
          : t.qualification === 'audit' ? (tp?.claim?.audit === 'kept' ? 'claim kept ○✓' : 'un-claimed: back in your plan') : 'sampled: ratings only';
    return { topic: t.id, n: t.items.length, correct: r.correct, wrong: gs.filter((g) => !g.correct && !g.blank).length, skipped: t.items.length - gs.filter((g) => !g.blank).length, time_ratio: est ? Math.round((sec / est) * 100) / 100 : 0, evidence_change: change, pass: r.pass, qualification: t.qualification, reading: r.reading ?? null, writing: r.writing ?? null, extra: !!t.extra };
  });
  const tally = (key) => { const o = {}; for (const x of graded) { const k = String(key(x)); (o[k] ||= { n: 0, correct: 0 }); o[k].n++; if (x.g?.correct) o[k].correct++; } return o; };
  const losses = graded.filter((x) => !x.g?.correct).map((x) => {
    const proven = E.topics[x.topic]?.firstProofDay != null && E.topics[x.topic].firstProofDay < paper.day;
    const recall = Math.min(...(x.item?.kcs || []).map((k) => kcRecall(E, k, atDay(day)) ?? 1));
    const suggested = suggestCause(x.g, { item: x.item, reviewPass: paper.reviewPass[x.id], voided: paper.voided.has(x.id), proven, recall });
    return { item: x.id, topic: x.topic, code: x.item?.class === 'code', suggested, ...(paper.causes[x.id] ? { confirmed: paper.causes[x.id] } : {}), signals: { tag: x.g?.misconception || undefined, reattempt: paper.reviewPass[x.id] ?? null, recall: Number.isFinite(recall) ? Math.round(recall * 100) / 100 : null, time_ratio: x.item?.est_seconds && x.g?.seconds ? Math.round((x.g.seconds / x.item.est_seconds) * 100) / 100 : 0, confidence: x.g?.confidence || null } };
  });
  const actions = proposeActions({ paper, losses, byTopic, model });
  return {
    attempt: paper.attempt, paper_kind: paper.kind,
    score: { correct: correct.length, items: ids.length, attempted: answered.length, minutes },
    coverage: { full: paper.manifest.topics.filter((t) => ['concept', 'code', 'retained'].includes(t.qualification)).map((t) => t.id), sampled: paper.manifest.topics.filter((t) => ['sampled', 'audit'].includes(t.qualification)).map((t) => t.id) },
    by_topic: byTopic.map(({ pass, qualification, reading, writing, extra, ...x }) => x), by_rung: tally((x) => x.item?.level || 1), by_kind: tally((x) => x.item?.kind || 'single'),
    review_pass: Object.entries(paper.reviewPass).map(([item, c]) => ({ item, correct: c })),
    losses: losses.map(({ topic, code, ...l }) => l), actions,
    narrative_md: narrative(paper, byTopic, losses, model),
    _topics: byTopic, _losses: losses,
  };
}

export function proposeActions({ paper, losses, byTopic, model }) {
  const out = [];
  // on a paper of the new rule only a failed reading has a fix-up (writing has its second try), and an optional lesson never forces one
  const failed = byTopic.filter((t) => t.qualification === 'concept' && (t.reading ? !t.reading.pass && !t.extra : !t.writing && !t.pass));
  for (const t of failed) out.push({ kind: 'repair', target: t.topic, minutes: 12, reason: `${model.info[t.topic]?.title || t.topic}: contract not passed. Restudy the named beats, then a form-B retest ≥ 1 day later`, auto: true, retest: true });
  const byCause = {};
  const written = new Set(byTopic.filter((t) => t.writing && !t.writing.pass).map((t) => t.topic));
  for (const l of losses) {
    if (written.has(l.topic) && l.code) continue;
    const c = l.confirmed || l.suggested;
    if (!ACTION[c] || c === 'concept gap' && failed.some((f) => f.topic === l.topic)) continue;
    const w = TIER_W[model.info[l.topic]?.tier] ?? 1;
    const k = `${c}:${c === 'time' || c === 'silly' ? 'paper' : l.topic}`;
    (byCause[k] ||= { cause: c, topic: l.topic, lost: 0 }).lost += w;
  }
  const ranked = Object.values(byCause).sort((a, b) => b.lost - a.lost || CAUSES.indexOf(a.cause) - CAUSES.indexOf(b.cause));
  for (const r of ranked) {
    if (out.length >= 3) break;
    const a = ACTION[r.cause];
    out.push({ kind: a.kind, target: r.topic, minutes: a.minutes, reason: `${r.cause}: ${a.text}`, auto: true });
  }
  const trimmed = out.slice(0, Math.max(3, failed.length));
  const total = trimmed.reduce((s, a) => s + a.minutes, 0);
  if (total > 30) for (const a of trimmed) if (!a.retest) a.auto = false;
  return trimmed;
}

function narrative(paper, byTopic, losses, model) {
  const proven = byTopic.filter((t) => /→ Proven|→ Retained|kept/.test(t.evidence_change)).length;
  const lost = losses.length;
  return `*Model text (MOCK narrative, generated from the numbers above).* ${proven ? `${proven} topic${proven > 1 ? 's' : ''} changed state.` : 'No state changed.'} ${lost ? `${lost} item${lost > 1 ? 's' : ''} lost; each has a suggested cause you can confirm in one tap.` : 'Nothing lost.'}`;
}

export function trend(E, paper, n = 3) {
  return Object.values(E.papers).filter((p) => p.kind === paper.kind && p.status === 'done' && p.attempt !== paper.attempt && p.doneDay <= (paper.doneDay ?? Infinity)).sort((a, b) => b.doneDay - a.doneDay).slice(0, n).map((p) => {
    const ids = p.manifest.topics.flatMap((t) => t.items);
    return { attempt: p.attempt, day: p.doneDay, accuracy: ids.length ? ids.filter((id) => p.graded[id]?.correct).length / ids.length : 0 };
  });
}
