import { rng, shuffle } from './util.js';
import { contractShape, writes } from './evidence.js';
import { partMinutes } from './obligations.js';

const ORIGIN_RANK = { static: 0, frozen: 1, generated: 2, 'curated-ref': 3 };
const SECTION = (it) => (it.class === 'mcq' ? 'A' : it.class === 'predict' ? 'B' : 'C');

export const BLUEPRINTS = {
  'unit-test@1': { id: 'unit-test@1', kind: 'unit', scope_rule: "the unit's route topics (stuck excluded), studied optional topics; claimed topics sampled", contracts: 'concept', budget_class: 'proof', l4_max_share: 0.15, kinds_min_distinct: 4, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }, { name: 'C', classes: ['parts', 'code'] }], order: 'easy-first', labels_hidden: false, audit_claims: false, forms: 2, split: 'by-topic' },
  'unit-test@2': { id: 'unit-test@2', kind: 'unit', scope_rule: "lesson by lesson: the unit's route topics, studied optional ones last; claimed topics sampled", contracts: 'concept', budget_class: 'proof', l4_max_share: 0.15, kinds_min_distinct: 1, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }, { name: 'C', classes: ['parts', 'code'] }], order: 'by-lesson', labels_hidden: false, audit_claims: false, forms: 2, split: 'by-topic' },
  'retest@2': { id: 'retest@2', kind: 'retest', scope_rule: 'what failed or was never asked, form B', contracts: 'concept', budget_class: 'proof', kinds_min_distinct: 1, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }, { name: 'C', classes: ['parts', 'code'] }], order: 'by-lesson', labels_hidden: false, audit_claims: false, forms: 2, split: 'by-topic' },
  'retest@1': { id: 'retest@1', kind: 'retest', scope_rule: 'failed or stuck topics, form B', contracts: 'concept', budget_class: 'proof', kinds_min_distinct: 1, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }], order: 'easy-first', labels_hidden: false, audit_claims: false, forms: 2, split: 'by-topic' },
  'lab-check@1': { id: 'lab-check@1', kind: 'lab-check', scope_rule: 'one code topic: one held-out code item', contracts: 'code', budget_class: 'proof', kinds_min_distinct: 1, sections: [{ name: 'C', classes: ['code'] }], order: 'easy-first', labels_hidden: false, audit_claims: false, forms: 2, split: 'by-topic' },
  'weekly@1': { id: 'weekly@1', kind: 'weekly', scope_rule: 'due audits, held topics, then other eligible ones', contracts: 'retained', budget_class: 'room', kinds_min_distinct: 1, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }, { name: 'C', classes: ['code'] }], order: 'easy-first', labels_hidden: true, audit_claims: true, forms: 1, split: 'by-topic' },
  'recall@1': { id: 'recall@1', kind: 'recall', scope_rule: 'topics proven since the last recall, plus older weak topics', contracts: 'mixed', budget_class: 'room', kinds_min_distinct: 2, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }, { name: 'C', classes: ['code'] }], order: 'shuffled', labels_hidden: true, older_share_min: 0.3, sampled_max_share: 0.4, audit_claims: true, forms: 1, split: 'by-topic' },
  'stage@1': { id: 'stage@1', kind: 'stage', scope_rule: 'the stage, + ≥ 20% from older stages', contracts: 'mixed', budget_class: 'room', kinds_min_distinct: 2, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }, { name: 'C', classes: ['code'] }], order: 'shuffled', labels_hidden: true, older_share_min: 0.2, audit_claims: true, forms: 1, split: 'by-topic' },
  'final@1': { id: 'final@1', kind: 'final', scope_rule: 'the whole route; absorbs the last stage exam', contracts: 'mixed', budget_class: 'proof', kinds_min_distinct: 2, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }, { name: 'C', classes: ['code'] }], order: 'shuffled', labels_hidden: true, audit_claims: true, forms: 1, split: 'by-topic' },
  'mock@1': { id: 'mock@1', kind: 'mock', scope_rule: "the course, in the target's real pattern", contracts: 'sampled', budget_class: 'room', kinds_min_distinct: 2, sections: [{ name: 'A', classes: ['mcq'] }, { name: 'B', classes: ['predict'] }], order: 'shuffled', labels_hidden: true, audit_claims: false, forms: 1, split: 'by-topic' },
};

const rank = (a, b) => (ORIGIN_RANK[a.origin] ?? 9) - (ORIGIN_RANK[b.origin] ?? 9) || a.level - b.level || (a.id < b.id ? -1 : 1);
const fresh = (xs, seen, taken) => xs.filter((x) => !seen.has(x.id) && !taken.has(x.id));

function contractFrom(pool, info, seen, taken) {
  const need = contractShape(info);
  const cls = need.mcq ? 'mcq' : 'predict';
  const n = need.mcq || need.predict;
  const cands = fresh(pool.filter((x) => x.class === cls), seen, taken).sort(rank);
  const out = [];
  for (const k of info.kcs) { const it = cands.find((x) => x.kcs.includes(k) && !out.includes(x)); if (it) out.push(it); }
  for (const it of cands) { if (out.length >= n) break; if (!out.includes(it)) out.push(it); }
  const kcOk = info.kcs.every((k) => out.some((x) => x.kcs.includes(k)));
  return out.length >= n && kcOk ? out.slice(0, n) : null;
}

const isQuestion = (x) => x.use === 'test' && x.class !== 'code' && x.class !== 'judged';
const isTask = (x) => x.class === 'code' && (x.use === 'test' || x.use === 'lab-check');
const byPick = (a, b) => (b.pick ? 1 : 0) - (a.pick ? 1 : 0) || rank(a, b);
const byLevel = (a, b) => a.level - b.level || (a.id < b.id ? -1 : 1);

// One lesson's part of a unit paper or a retest: up to two questions and then the task (a lesson that ends in writing),
// or three questions. The author's picks first; without any, one question for each idea the task does not cover, harder
// first. Unseen ones first, form A before B (B before A at a second try); when both forms are used up, seen ones come
// back, so a learner is never left without a way on.
export function lessonPaper({ info, S, wantTask = true, second = false, seen, taken }) {
  const forms = second ? [S.B || [], S.A || []] : [S.A || [], S.B || []];
  const skill = writes(info) && forms.some((f) => f.some(isTask));
  let task = null;
  if (skill && wantTask) {
    for (const f of forms) { task = fresh(f.filter(isTask), seen, taken).sort(byPick)[0] || null; if (task) break; }
    if (!task) for (const f of forms) { task = f.filter((x) => isTask(x) && !taken.has(x.id)).sort(byPick)[0] || null; if (task) break; }
  }
  const n = skill ? 2 : 3;
  const choose = (pool) => {
    const picked = pool.filter((x) => x.pick).sort(rank).slice(0, n);
    if (picked.length) return picked;
    const hard = [...pool].sort((a, b) => b.level - a.level || rank(a, b));
    const out = [];
    for (const k of info.kcs.filter((k) => !task?.kcs.includes(k))) { if (out.length >= n) break; const it = hard.find((x) => x.kcs.includes(k) && !out.includes(x)); if (it) out.push(it); }
    for (const it of hard) { if (out.length >= n) break; if (!out.includes(it)) out.push(it); }
    return out;
  };
  let questions = [];
  for (const f of forms) { questions = choose(fresh(f.filter(isQuestion), seen, taken)); if (questions.length) break; }
  if (!questions.length) for (const f of forms) { questions = choose(f.filter((x) => isQuestion(x) && !taken.has(x.id))); if (questions.length) break; }
  questions.sort(byLevel);
  const items = [...questions, ...(task ? [task] : [])];
  return items.length ? { items, writes: !!task } : null;
}

export function assemblePaper({ ob, model, E, sealed, items, attempt }) {
  const seen = E.exposure;
  const taken = new Set();
  const topics = [];
  const pending = [];
  const pick = (id, xs) => { xs.forEach((x) => taken.add(x.id)); return xs; };
  for (const e of ob.entries) {
    const info = model.info[e.id];
    const S = sealed[e.id] || { A: [], B: [], transfer: [] };
    const forms = ob.form === 'B' ? [S.B, S.A] : [S.A, S.B];
    let chosen = null;
    if (e.qualification === 'concept' && /@2$/.test(ob.blueprint)) {
      const r = lessonPaper({ info, S, wantTask: e.writes !== false, second: ob.form === 'B', seen, taken });
      if (!r) { pending.push({ topic: e.id, why: 'no question for this lesson yet' }); continue; }
      topics.push({ id: e.id, qualification: 'concept', items: pick(e.id, r.items).map((x) => x.id), writes: r.writes, ...(e.extra ? { extra: true } : {}) });
      continue;
    } else if (e.qualification === 'concept') {
      for (const f of forms) { chosen = contractFrom(f.filter((x) => x.use === 'test'), info, seen, taken); if (chosen) break; }
      if (!chosen) {
        pending.push({ topic: e.id, why: 'fresh assessment pending: no unseen full contract in forms A or B' });
        const any = fresh(forms.flat().filter(isQuestion), seen, taken).sort(rank).slice(0, 1);
        if (any.length) topics.push({ id: e.id, qualification: 'sampled', items: pick(e.id, any).map((x) => x.id) });
        continue;
      }
    } else if (e.qualification === 'code') {
      // the second try: the other form's task first; with none unseen, a task comes back rather than leave them stuck
      const tasks = forms.map((f) => f.filter(isTask));
      for (const f of tasks) { chosen = fresh(f, seen, taken).sort(byPick).slice(0, 1); if (chosen.length) break; }
      if (!chosen.length) for (const f of tasks) { chosen = f.filter((x) => !taken.has(x.id)).sort(byPick).slice(0, 1); if (chosen.length) break; }
      if (!chosen.length) { pending.push({ topic: e.id, why: 'no task for this lesson' }); continue; }
    } else if (e.qualification === 'retained') {
      const pool = S.transfer || [];
      if (e.code) chosen = fresh(pool.filter((x) => x.class === 'code'), seen, taken).sort(rank).slice(0, 1);
      else chosen = contractFrom(pool.filter((x) => x.class !== 'code'), info, seen, taken);
      if (!chosen || !chosen.length) { pending.push({ topic: e.id, why: 'fresh transfer set pending' }); continue; }
    } else if (e.qualification === 'audit') {
      const pool = (items[e.id] || []).filter((x) => x.use === 'set' && x.level === 2 && x.class !== 'judged' && x.class !== 'code');
      chosen = fresh(pool, seen, taken).sort(rank).slice(0, 1);
      if (!chosen.length) chosen = fresh(forms.flat().filter(isQuestion), seen, taken).sort(rank).slice(0, 1);
      if (!chosen.length) { pending.push({ topic: e.id, why: 'audit item pending' }); continue; }
    } else {
      const recall = ['weekly', 'recall', 'stage', 'final', 'mock'].includes(ob.kind);
      const pools = recall ? [(S.transfer || []).filter((x) => x.class !== 'code'), ...forms.map((f) => f.filter((x) => x.use === 'test'))] : forms.map((f) => f.filter(isQuestion));
      chosen = [];
      for (const p of pools) { chosen = fresh(p, seen, taken).sort(rank).slice(0, 1); if (chosen.length) break; }
      if (!chosen.length) chosen = fresh((items[e.id] || []).filter((x) => x.use === 'set' && x.level >= 2 && x.level <= 4 && ['mcq', 'predict'].includes(x.class)), seen, taken).sort(rank).slice(0, 1);
      if (!chosen.length) { pending.push({ topic: e.id, why: 'sampled item pending' }); continue; }
    }
    topics.push({ id: e.id, qualification: e.qualification, items: pick(e.id, chosen).map((x) => x.id) });
  }
  return { manifest: { topics, partition: [] }, pending, blueprint: BLUEPRINTS[ob.blueprint] };
}

export function partItems(manifest, topicIds, lookup, attempt) {
  const entries = manifest.topics.filter((t) => topicIds.includes(t.id));
  const ids = entries.flatMap((t) => t.items);
  const its = ids.map((id) => lookup[id]).filter(Boolean);
  // a paper of the new rule is already in order: the course's lessons, questions before the writing
  if (entries.some((t) => t.writes != null)) return its.map((x) => x.id);
  const r = rng(`order:${attempt}`);
  return shuffle(its, r).sort((a, b) => SECTION(a).localeCompare(SECTION(b)) || a.level - b.level).map((x) => x.id);
}

export function shuffledOptions(item, attempt) {
  if (!item.options || item.kind === 'assert_reason' || item.kind === 'match') return item.options;
  return shuffle(item.options, rng(`opts:${attempt}:${item.id}`));
}

export const sectionOf = SECTION;

export function cutPart(ob, model, M) {
  const out = [];
  for (const e of ob.entries) { if (partMinutes([...out, e], model.info) > M) break; out.push(e); }
  return out;
}

export const ITEM_MINUTES = { mcq: 1, predict: 1.25, code: 15, parts: 1.25, judged: 3 };
const honestMinutes = (it) => (it?.est_seconds || (it?.class === 'code' ? 600 : 75)) / 60;
export function topicMinutes(manifest, lookup) {
  // the new rule, and a second try, say what the items themselves claim; older papers keep their flat minutes
  const honest = (t) => t.writes != null || t.qualification === 'code';
  return Object.fromEntries(manifest.topics.map((t) => [t.id, t.items.reduce((a, id) => a + (honest(t) ? honestMinutes(lookup[id]) : ITEM_MINUTES[lookup[id]?.class] ?? 1), 0)]));
}
