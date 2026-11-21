import { compile } from './compile.js';
import { dayKey, fold } from './rules.js';

export const STORAGE = { from_key: 'strata.progress.v1', from_format: 'strata.progress/1', to_key: 'adhy.progress.v1', to_format: 'adhy.progress/1' };
const EXIT_ITEMS = { micro: 2, standard: 3, big: 4 };
const KIND = { mcq: 'single', multi: 'multi', numeric: 'numeric', order: 'order', short: 'explain' };

export const blockId = (topic, i) => `blk-${topic}-${String(i + 1).padStart(2, '0')}`;
export const topicMinutes = (beatMinutes, newKcs, size) => beatMinutes + 7 * newKcs + EXIT_ITEMS[size];
const md = (x) => (Array.isArray(x) ? x.join('\n\n') : x || '');
const firstSentence = (s) => (md(s).split(/(?<=[.!?])\s/)[0] || '').trim();

function strataIndex(strata) {
  const beats = {};
  for (const [layer, L] of Object.entries(strata.layers)) L.beats.forEach((b, i) => { beats[b.id] = { layer, index: i, beat: b }; });
  const kcs = Object.fromEntries(strata.kcs.map((k) => [k.id, k]));
  const checkpoints = Object.values(strata.layers).flatMap((L) => L.checkpoint.questions);
  const lessonQuestions = Object.values(strata.layers).flatMap((L) => L.beats.flatMap((b) => b.blocks.filter((x) => x.type === 'check' || x.type === 'predict').map((x) => x.question)));
  return { beats, kcs, checkpoints, lessonQuestions };
}

function kcRecord(k, strataKcs) {
  if (k.eq === 'identical') return { id: k.id, version: 1, statement: strataKcs[k.id].statement };
  return { id: k.id, version: k.eq === 'narrowed' ? 2 : 1, statement: k.statement };
}

function toItem(q, { topic, use, profiles, kcStatement, from }) {
  const kind = KIND[q.kind];
  const correct = (q.options || []).find((o) => o.correct);
  const solution = md(q.solution_md) || md(correct?.why_md) || '';
  const item = {
    id: q.id, version: 1, family: q.id.replace(/\//g, '-'), kind, class: profiles.kinds[kind].class, scaffold: 'independent', level: q.difficulty, topic, kcs: q.kcs.slice(0, 3), use,
    origin: 'static', seal: use === 'test' ? 'sealed' : 'public', ...(use === 'test' ? { form: q.set === 2 ? 'B' : 'A' } : {}),
    est_seconds: profiles.kinds[kind].minutes * 60, prompt_md: md(q.prompt_md), ...(q.code ? { code: q.code } : {}),
  };
  if (q.options) item.options = q.options.map((o) => ({ id: o.id, md: md(o.md), ...(o.correct ? { correct: true } : {}), why_md: md(o.why_md), ...(o.misconception ? { misconception: o.misconception } : {}) }));
  if (q.kind === 'numeric') {
    item.answer = { value: q.answer.value, tolerance: q.answer.tolerance, ...(q.answer.unit ? { unit: q.answer.unit } : {}) };
    if (q.answer.common_wrong?.length) item.common_wrong = q.answer.common_wrong.map((w) => ({ value: w.value, kind: w.misconception ? 'misconception' : 'slip', ...(w.misconception ? { tag: w.misconception } : {}), why_md: md(w.why_md) }));
  }
  if (q.kind === 'order') item.answer = { sequence: q.answer.sequence };
  item.hints = [md(q.hint_md) || `Which idea applies? ${kcStatement}`, firstSentence(solution) || kcStatement];
  item.solution_md = solution;
  item.provenance = { origin: 'migrated', from };
  return item;
}

function conceptMap(unit, topicsById, label) {
  const ids = unit.topics.map((t) => t.id);
  const lines = ['flowchart TD', ...ids.map((id) => `  ${id}["${label[id]} ${topicsById[id].title.replace(/"/g, "'")}"]`)];
  for (const id of ids) for (const r of topicsById[id].requires) if (ids.includes(r)) lines.push(`  ${r} --> ${id}`);
  return lines.join('\n');
}

export function migrationInputs(strata, map, { hashes }) {
  const ix = strataIndex(strata);
  const unitByLayer = Object.fromEntries(map.units.map((u) => [u.layer, u]));
  const sectionFor = (t) => unitByLayer[ix.beats[t.beat].layer].section;
  const intent = {
    goal_text: map.course.goal.text, pasted: [],
    chips: { level: map.course.goal.level, target: map.course.goal.target, depth: map.course.goal.depth, daily_min: map.course.budget.daily_min, days: map.course.budget.days },
    parsed_from: [],
  };
  const coursePass = {
    course: { id: map.course.id, title: map.course.title, archetype: map.course.archetype, unit_prefix: map.course.unit_prefix, first_unit: 1 },
    outcomes: map.course.outcomes, exclusions: map.course.exclusions,
    stages: [{ id: map.stage.id, title: map.stage.title, outcome: map.stage.outcome, assumes: map.stage.assumes, provides: map.stage.provides, topic_estimate: map.topics.length }],
  };
  const architect = {
    stage: { id: map.stage.id, title: map.stage.title, outcome: map.stage.outcome, assumes: map.stage.assumes, provides: map.stage.provides },
    sections: map.units.map((u, i) => ({ id: u.section, title: u.title, rank: i + 1, source_ref: { source: 'strata-pack', section: u.layer } })),
    topics: map.topics.map((t) => {
      const beat = ix.beats[t.beat].beat;
      return {
        id: t.id, title: t.title, size: t.size, est_min: topicMinutes(beat.est_minutes, t.kcs.filter((k) => k.eq === 'new').length, t.size), section: sectionFor(t),
        mode_hint: t.mode, kcs: t.kcs.map((k) => { const r = kcRecord(k, ix.kcs); return { id: r.id, statement: r.statement }; }),
        serves: t.serves, requires: t.requires, suggests: t.suggests, confusable_with: t.confusable_with, introduces: t.introduces, uses: t.uses,
        sources: t.sources, problem_ideas: t.problem_ideas, depth_threads: [], lens: t.lens,
      };
    }),
    groups: {},
  };
  const sources = { entries: map.course.sources.map((s) => ({ id: s.id, kind: s.kind, ref: s.ref, fetched: map.course.fetched, sha256: hashes[s.id], sections: s.sections })) };
  const sectionOfEntry = (src, entry) => {
    if (entry.includes('/')) return entry.split('/')[0];
    const s = map.course.sources.find((x) => x.id === src);
    return (s.sections.find((sec) => sec.entries.some((e) => e.id === entry)) || s.sections[0]).id;
  };
  const candidates = { items: map.topics.map((t) => ({ id: t.id, title: t.title, aliases: [], spine: t.spine, refs: t.sources.map((s) => ({ source: s.source, section: sectionOfEntry(s.source, s.entry), entry: s.entry })) })) };
  return { intent, coursePass, architect: [architect], sources, candidates };
}

export function migrateStrata(strata, map, { profiles, hashes }) {
  const ix = strataIndex(strata);
  const inputs = migrationInputs(strata, map, { hashes });
  const { course, units: stubs, sketch } = compile(inputs);
  const topicOfKc = Object.fromEntries(map.topics.flatMap((t) => t.kcs.map((k) => [k.id, t.id])));
  const mapTopic = Object.fromEntries(map.topics.map((t) => [t.id, t]));
  const label = {};
  for (const s of course.stages) s.units.forEach((u, ui) => stubs[u].topics.forEach((t, ti) => { label[t.id] = `${ui + 1}.${ti + 1}`; }));
  const stub = Object.fromEntries(inputs.architect[0].topics.map((t) => [t.id, t]));
  const kcText = (id) => stub[topicOfKc[id]]?.kcs.find((k) => k.id === id)?.statement || ix.kcs[id]?.statement || id;

  const items = {}, sealed = {};
  const push = (q, use) => {
    const topic = topicOfKc[q.kcs[0]];
    const it = toItem(q, { topic, use, profiles, kcStatement: kcText(q.kcs[0]), from: `${strata.id}@strata` });
    if (use === 'test') ((sealed[topic] ||= { A: [], B: [] })[it.form]).push(it);
    else (items[topic] ||= []).push(it);
    return it;
  };
  const exitItems = ix.checkpoints.map((q) => push(q, 'exit'));
  strata.dpp_bank.forEach((q) => push(q, 'set'));
  strata.proof_pool.forEach((q) => push(q, 'test'));

  const glossaryHome = {};
  const beatText = (b) => JSON.stringify(b.blocks).toLowerCase();
  for (const g of strata.glossary) {
    const names = [g.term, ...(g.aliases || [])].map((n) => n.toLowerCase());
    const home = map.topics.find((t) => names.some((n) => beatText(ix.beats[t.beat].beat).includes(n)));
    glossaryHome[g.term] = (home || map.topics[0]).id;
  }

  const topics = {};
  const anchors = [];
  for (const t of map.topics) {
    const { beat, layer } = ix.beats[t.beat];
    const blocks = beat.blocks.map((b, i) => ({ id: blockId(t.id, i), block: b }));
    blocks.forEach((b, i) => anchors.push({ old: { topic: strata.id, layer, beat: beat.id, after_block: i }, new: { topic: t.id, block: b.id } }));
    topics[t.id] = {
      schema: 'adhy.topic/2', id: t.id, version: 1, title: t.title, size: t.size, est_min: stub[t.id].est_min,
      kcs: t.kcs.map((k) => kcRecord(k, ix.kcs)), mode_hint: t.mode, mode: t.mode,
      requires: t.requires.map((r) => r.topic), suggests: t.suggests, confusable_with: t.confusable_with, introduces: t.introduces, uses: t.uses,
      misconceptions: strata.misconceptions.filter((m) => topicOfKc[m.kcs[0]] === t.id).map((m) => ({ id: m.id, statement: m.wrong_belief, tags: m.kcs })),
      glossary: strata.glossary.filter((g) => glossaryHome[g.term] === t.id).map((g) => ({ term: g.term, md: md(g.definition_md) })),
      parts: [{ id: `${t.id}-p1`, title: beat.title, beats: [{ id: beat.id, title: beat.title, kcs: beat.kcs, est_minutes: beat.est_minutes, blocks }] }],
      exit_ticket: exitItems.filter((it) => it.topic === t.id).map((it) => it.id).slice(0, 4),
      recap: t.recap, depth_threads: [], anticipated_doubts: strata.anticipated_doubts.filter((d) => d.beat === beat.id),
      problem_ideas: t.problem_ideas, sources: t.sources, provenance: { origin: 'static' }, status: 'drafted',
    };
  }

  const units = {}, labs = {};
  const exercises = Object.fromEntries(strata.hands_on.exercises.map((e) => [e.id, e]));
  const cases = Object.fromEntries(strata.real_world.case_studies.map((c) => [c.id, c]));
  const route = new Set(course.committed_route.topics);
  for (const u of map.units) {
    const s = stubs[u.id];
    if (!s) throw new Error(`compiled units do not include ${u.id}`);
    const routeTopics = s.topics.filter((x) => route.has(x.id));
    const must = s.topics.filter((x) => x.tier === 'must').map((x) => x.id);
    const pairs = new Set();
    for (const x of s.topics) for (const c of mapTopic[x.id].confusable_with) if (s.topics.some((y) => y.id === c)) pairs.add([x.id, c].sort().join('|'));
    units[u.id] = {
      ...s, outcome: u.outcome, bench: u.bench, concept_map: conceptMap(s, topics, label),
      halfway_after: routeTopics.length >= 3 ? Math.ceil(routeTopics.length / 2) : null,
      confusables: [...pairs].sort().map((p) => p.split('|')), capstone: { prompt_md: u.capstone, uses: must },
      lab: { exercises: u.exercises, checks: [] }, interview: u.interview ? strata.interview.questions : [], cases: u.cases.map((c) => cases[c]),
      tests: { unit: 'unit-test@1', forms: ['A', 'B'] }, est_min: s.topics.reduce((a, x) => a + topics[x.id].est_min, 0), status: 'drafted',
    };
    labs[u.id] = { schema: 'adhy.lab/1', exercises: u.exercises.map((e) => exercises[e]) };
  }
  course.resolution.written = map.units.map((u) => u.id);

  const keys = [];
  for (const t of Object.values(topics)) t.exit_ticket.forEach((id, i) => keys.push({ legacy: `q:${id}`, new: `quiz:${t.id}:${i + 1}` }));
  for (const t of map.topics.filter((x) => x.practice_exercise)) {
    keys.push({ legacy: `ex:${t.practice_exercise}`, new: `first-pass:${t.id}` }, { legacy: `redeem:${t.practice_exercise}`, new: `redeem:${t.id}` });
  }

  const unitOfTopic = Object.fromEntries(Object.values(units).flatMap((u) => u.topics.map((x) => [x.id, u.id])));
  const itemMap = [
    ...ix.lessonQuestions.map((q) => ({ id: q.id, kcs_new: q.kcs, use_new: 'check' })),
    ...ix.checkpoints.map((q) => ({ id: q.id, kcs_new: q.kcs, use_new: 'exit' })),
    ...strata.dpp_bank.map((q) => ({ id: q.id, kcs_new: q.kcs, use_new: 'set' })),
    ...strata.proof_pool.map((q) => ({ id: q.id, kcs_new: q.kcs, use_new: 'test' })),
    ...strata.hands_on.exercises.map((e) => ({ id: e.id, kcs_new: e.kcs, use_new: 'lab' })),
    ...strata.interview.questions.map((q) => ({ id: q.id, kcs_new: q.kcs || [], use_new: 'interview' })),
    ...strata.real_world.case_studies.map((c) => ({ id: c.id, kcs_new: [], use_new: 'case' })),
    ...Object.values(ix.beats).flatMap(({ beat }) => beat.blocks.filter((b) => b.type === 'visual').map((b) => ({ id: b.id, kcs_new: beat.kcs, use_new: 'visual' }))),
  ];

  const migration = {
    from: { topic: strata.id, schema: 'strata.topic/1', version: String(strata.schema_version) },
    kcs: map.topics.map((t) => ({ old: t.kcs[0].id, new: t.kcs.map((k) => ({ id: k.id, eq: k.eq })) })),
    topics: map.topics.map((t) => ({ beat: t.beat, topic: t.id, unit: unitOfTopic[t.id] })),
    items: itemMap.filter((x) => x.kcs_new.length),
    anchors, keys, storage: STORAGE,
  };

  const review = [];
  const allQuestions = [...ix.lessonQuestions, ...ix.checkpoints, ...strata.dpp_bank, ...strata.proof_pool];
  for (const q of allQuestions) {
    const text = `${md(q.prompt_md)} ${(q.options || []).map((o) => md(o.md)).join(' ')}`.toLowerCase();
    const t = mapTopic[topicOfKc[q.kcs[0]]];
    for (const k of t.kcs.filter((x) => x.eq === 'new')) if ((k.cues || []).some((c) => text.includes(c.toLowerCase()))) review.push({ item: q.id, kc: k.id });
  }
  return { inputs, course, sketch, topics, items, sealed, units, labs, migration, review };
}

export function migrateProgress(strata, { device, now }) {
  if (strata.format !== STORAGE.from_format) throw new Error(`expected ${STORAGE.from_format}`);
  const s = strata.settings || {};
  const events = (strata.events || []).map((e, i) => ({ v: 1, id: e.id, dev: device, seq: i + 1, ts: e.t, day: dayKey(e.t), ...e }));
  return {
    format: STORAGE.to_format, device, seq: events.length, events, cards: {},
    settings: { theme: s.theme || 'system', plain: !!s.plain, clock_offset_days: s.clockOffsetDays || 0, worker: 'on', weekly_target: s.weeklyTarget || 4, tutor: s.tutor || 'claude-code', reduced_motion: !!s.reducedMotion },
    notes: strata.notes || {}, drafts: strata.drafts || {}, created: strata.created || now,
    legacy: { key: STORAGE.from_key, imported_at: new Date(now).toISOString() },
  };
}

export function exposure(progress) {
  const seen = new Set();
  for (const e of progress.events) {
    if (e.type === 'answer' && e.qid) seen.add(e.qid);
    if (e.type === 'dpp_open') for (const it of e.items || []) seen.add(it.qid);
    if (e.type === 'proof') for (const r of e.results || []) seen.add(r.qid);
  }
  return seen;
}

export function paidKeys(progress, migration, content) {
  const legacy = new Set(fold(progress.events, content).ledger.map((l) => l.key));
  for (const k of migration.keys) if (legacy.has(k.legacy)) legacy.add(k.new);
  return legacy;
}

export const payOnce = (paid, key, amount) => (paid.has(key) ? 0 : (paid.add(key), amount));

export function reanchor(old, migration) {
  const inBeat = migration.anchors.filter((a) => a.old.topic === old.topic && a.old.layer === old.layer && a.old.beat === old.beat);
  if (!inBeat.length) return null;
  const i = Number.isInteger(old.after_block) && old.after_block >= 0 ? old.after_block : inBeat.length - 1;
  const hit = inBeat.find((a) => a.old.after_block === i) || inBeat[inBeat.length - 1];
  return { ...hit.new };
}

// After a course update (bridge/install.mjs), a lesson patch anchored to a block the new lesson no longer has moves to
// the nearest block that survives: reanchor.json { blocks: { <topic>: { <old block>: <new block> } } }.
export function reanchorBlock(anchor, reanchor) {
  const to = anchor?.block && reanchor?.blocks?.[anchor.topic]?.[anchor.block];
  return to ? { ...anchor, block: to, moved_from: anchor.block } : anchor;
}

export function placeBridges(blocks, bridges) {
  const live = bridges.filter((b) => b.status !== 'reverted');
  const out = [];
  for (const b of blocks) {
    out.push({ kind: 'block', id: b.id });
    for (const br of live.filter((x) => x.anchor.block === b.id)) out.push({ kind: 'bridge', id: br.id });
  }
  const placed = new Set(out.map((x) => x.id));
  for (const br of live) if (!placed.has(br.id)) out.push({ kind: 'bridge', id: br.id, orphan: true });
  return out;
}
