import { closedForm, components, courseShape } from './closedform.js';
import { slug } from './util.js';
import { blocking } from './lint.js';
import { placeSection, anchorOf, anchorText, anchorKnown } from './sections.js';
import { KINDS, KIND_IDS, KIND_LIST, makeActivity } from '../kinds/index.js';
import { FORMATS, TITLE as TRYIT_TITLE } from './tryit.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const ID = /^[a-z0-9][a-z0-9-]*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SIZE = { micro: { kcs: [1, 1], min: 6 }, standard: { kcs: [2, 3], min: 10 } };
const UNIT_MAX = 8;

export const PLAN_OPS = ['skip', 'restore', 'add', 'move', 'deadline', 'add_activity', 'remove_activity', 'move_activity', 'revise_lesson'];
export const ACTIVITY_OPS = new Set(['add_section', 'remove_section', 'move_section', 'add_set', 'revise']);
const INSTRUCTION_MAX = 200;

const nullable = (t) => ({ type: [t, 'null'] });
const strings = { type: 'array', items: { type: 'string' } };
export const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'ops', 'cannot'],
  properties: {
    reply: { type: 'string' },
    ops: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['op', 'topic', 'after', 'title', 'date', 'size', 'kind', 'format', 'kcs', 'introduces', 'uses', 'ideas', 'activity', 'anchor', 'scope', 'instruction', 'why'],
        properties: {
          op: { type: 'string', enum: PLAN_OPS },
          topic: nullable('string'),
          after: nullable('string'),
          title: nullable('string'),
          date: nullable('string'),
          size: { type: ['string', 'null'], enum: ['micro', 'standard', null] },
          kind: { type: ['string', 'null'], enum: [...KIND_IDS, null] },
          format: { type: ['string', 'null'], enum: [...FORMATS, null] },
          kcs: strings,
          introduces: strings,
          uses: strings,
          ideas: strings,
          activity: nullable('string'),
          anchor: nullable('string'),
          scope: strings,
          instruction: nullable('string'),
          why: { type: 'string' },
        },
      },
    },
    cannot: strings,
  },
};

const orderOf = (course) => Object.entries(course.placements).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
const passTopics = (architect) => Object.fromEntries(architect.flatMap((p) => p.topics.map((t) => [t.id, { ...t, stage: p.stage.id }])));

export function digest({ course, units = {}, topics = {}, sections = [] }, { today }) {
  const route = new Set(course.committed_route.topics);
  const order = orderOf(course);
  const titleOf = (id) => topics[id]?.title || id;
  return {
    today, title: course.title, aim: course.goal.target, deadline: course.budget.deadline || null, daily_min: course.budget.daily_min,
    parts: course.stages.map((s) => ({
      id: s.id, title: s.title,
      units: s.units.map((u) => {
        const ids = order.filter((id) => course.placements[id].unit === u);
        return { id: u, title: units[u]?.title || u, room: Math.max(0, UNIT_MAX - ids.length), topics: ids.map((id) => ({ id, title: titleOf(id), on_path: route.has(id), ...(course.placements[id].status === 'skipped' ? { skipped: true } : {}), ...(topics[id]?.status === 'stub' ? { written: false } : {}) })) };
      }),
    })),
    activities: sections.map((s) => ({ id: s.id, kind: s.kind, title: s.title, anchor: anchorText(anchorOf(s.after)) })),
    kinds: KIND_LIST.map((k) => ({ kind: k.id, usual_title: k.template.title, what: k.template.blurb })),
  };
}

const minutesOf = (t) => t?.est_min || 0;

export function weeksOf(course, architect, coursePass) {
  return closedForm(components(courseShape(course, architect, coursePass)), { D: course.budget.daily_min, days: course.budget.days.length, s: course.budget.test_share }).weeks;
}

function newTopicId(prefix, title, taken) {
  const base = `${prefix}-${slug(title).replace(/^-+|-+$/g, '')}`.replace(/-+$/, '');
  let id = base, k = 2;
  while (taken.has(id)) id = `${base}-${k++}`;
  taken.add(id);
  return id;
}

export function planChange(bundle, out, { today, prefix }) {
  const { course, architect } = bundle;
  const stubs = passTopics(architect);
  const route = new Set(course.committed_route.topics);
  const order = orderOf(course);
  const taken = new Set([...Object.keys(course.placements), ...Object.keys(stubs)]);
  const unitSize = Object.fromEntries(course.stages.flatMap((s) => s.units).map((u) => [u, order.filter((id) => course.placements[id].unit === u).length]));
  const known = (id) => !!id && !!course.placements[id];
  const titleOf = (id) => bundle.topics?.[id]?.title || stubs[id]?.title || id;
  const changes = [], topics = [], sections = [], skipped = [...(out.cannot || [])];
  const existing = bundle.sections || [];
  const touched = new Set(), revised = new Set(), gone = new Set();
  const unitIds = new Set(course.stages.flatMap((st) => st.units));
  const scopeOf = (list) => {
    const xs = [...new Set((list || []).map(String))];
    return { units: xs.filter((x) => unitIds.has(x)), topics: xs.filter((x) => known(x)) };
  };
  for (const o of out.ops || []) {
    const why = String(o.why || '').trim() || 'You asked for it.';
    if (o.op === 'deadline') {
      if (!DATE.test(o.date || '') || o.date < today) { skipped.push(`An exam date I could not read: ${o.date || 'none given'}.`); continue; }
      changes.push({ op: 'deadline', from: course.budget.deadline || null, to: o.date, minutes_delta: 0, why });
      continue;
    }
    if (o.op === 'add_activity' || o.op === 'section') {
      const kind = KINDS[o.kind] ? o.kind : null;
      const title = String(o.title || '').trim();
      if (!kind) { skipped.push(`Something I could not add${title ? ` (“${title}”)` : ''}.`); continue; }
      const a = o.op === 'section' ? anchorOf('end') : anchorOf(o.anchor || (o.after ? `topic:${o.after}` : 'end'));
      if (!anchorKnown(a, course)) { skipped.push(`I could not find where to put${title ? ` “${title}”` : ' it'}.`); continue; }
      const scope = scopeOf(o.scope);
      const all = [...existing, ...sections];
      const format = kind === 'try-it' ? (FORMATS.includes(o.format) ? o.format : 'written') : null;
      const s0 = makeActivity(kind, { course, title: title || (format ? TRYIT_TITLE[format] : ''), created: today, banks: all.filter((x) => x.kind === 'question-bank' && !gone.has(x.id)).map((x) => x.id), after: anchorText(a), scope, format });
      const twin = all.find((x) => x.kind === kind && anchorText(anchorOf(x.after)) === s0.after && x.title.toLowerCase() === s0.title.toLowerCase() && !gone.has(x.id));
      if (twin) { skipped.push(`You already have “${twin.title}” there.`); continue; }
      const s = placeSection(s0, all, { created: today });
      sections.push(s);
      if (kind === 'question-bank') for (const m of sections.filter((x) => x.kind === 'mock-exam')) m.mock.from = [`bank:${s.id}`, ...m.mock.from];
      changes.push({ op: 'add_section', section: s.id, from: null, to: { kind, title: s.title, after: s.after, ...(s.scope ? { scope: s.scope } : {}), ...(format ? { format } : {}) }, minutes_delta: 0, why });
      continue;
    }
    if (o.op === 'remove_activity' || o.op === 'move_activity') {
      const s = existing.find((x) => x.id === o.activity);
      if (!s || gone.has(s.id)) { skipped.push(`${o.op === 'remove_activity' ? 'Something I could not find to remove' : 'Something I could not find to move'}${o.activity ? ` (${o.activity})` : ''}.`); continue; }
      if (o.op === 'remove_activity') {
        gone.add(s.id);
        changes.push({ op: 'remove_section', section: s.id, from: { kind: s.kind, title: s.title, after: s.after }, to: null, minutes_delta: 0, why });
        continue;
      }
      const a = anchorOf(o.anchor || 'end');
      if (!anchorKnown(a, course)) { skipped.push(`I could not find where to move “${s.title}”.`); continue; }
      if (anchorText(a) === anchorText(anchorOf(s.after))) continue;
      gone.add(s.id);
      sections.push({ ...s, after: anchorText(a) });
      changes.push({ op: 'move_section', section: s.id, from: { after: s.after }, to: { after: anchorText(a) }, minutes_delta: 0, why });
      continue;
    }
    if (o.op === 'revise_lesson') {
      const instruction = String(o.instruction || '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').slice(0, INSTRUCTION_MAX);
      if (!known(o.topic) || revised.has(o.topic)) { if (!known(o.topic)) skipped.push(`A lesson I could not find to change (${o.topic || 'none named'}).`); continue; }
      if (bundle.topics?.[o.topic]?.status === 'stub') { skipped.push(`“${titleOf(o.topic)}” is not written yet, so there is nothing in it to change.`); continue; }
      if (!instruction) { skipped.push(`I could not tell how to change “${titleOf(o.topic)}”.`); continue; }
      revised.add(o.topic);
      changes.push({ op: 'revise', topic: o.topic, from: null, to: { instruction }, minutes_delta: 0, why });
      continue;
    }
    if (o.op === 'skip') {
      if (!known(o.topic) || !route.has(o.topic) || touched.has(o.topic)) { if (!known(o.topic)) skipped.push(`A lesson I could not find to skip (${o.topic || 'none named'}).`); continue; }
      touched.add(o.topic);
      changes.push({ op: 'remove', topic: o.topic, from: course.placements[o.topic].tier, to: null, minutes_delta: -minutesOf(stubs[o.topic]), why });
      continue;
    }
    if (o.op === 'restore') {
      if (!known(o.topic) || route.has(o.topic) || touched.has(o.topic)) continue;
      touched.add(o.topic);
      changes.push({ op: 'retier', topic: o.topic, from: course.placements[o.topic].tier, to: 'must', minutes_delta: minutesOf(stubs[o.topic]), why });
      continue;
    }
    if (o.op === 'move') {
      if (!known(o.topic) || !known(o.after) || o.topic === o.after || touched.has(o.topic)) { skipped.push(`A move I could not place (${titleOf(o.topic)}).`); continue; }
      const toUnit = course.placements[o.after].unit, fromUnit = course.placements[o.topic].unit;
      if (toUnit !== fromUnit && unitSize[toUnit] >= UNIT_MAX) { skipped.push(`“${titleOf(o.after)}” sits in a part that is already full, so “${titleOf(o.topic)}” can't move there.`); continue; }
      touched.add(o.topic);
      if (toUnit !== fromUnit) { unitSize[toUnit]++; unitSize[fromUnit]--; }
      const prev = order[order.indexOf(o.topic) - 1] || null;
      changes.push({ op: 'move', topic: o.topic, from: { after: prev, unit: fromUnit }, to: { after: o.after, unit: toUnit }, minutes_delta: 0, why });
      continue;
    }
    if (o.op === 'add') {
      const anchor = known(o.after) ? o.after : null;
      const size = SIZE[o.size] ? o.size : 'standard';
      const kcs = (o.kcs || []).map((k) => String(k).trim()).filter(Boolean).slice(0, SIZE[size].kcs[1]);
      const title = String(o.title || '').trim();
      if (!anchor || !title || kcs.length < SIZE[size].kcs[0]) { skipped.push(`A new lesson I could not place${title ? ` (“${title}”)` : ''}.`); continue; }
      const unit = course.placements[anchor].unit;
      if (unitSize[unit] >= UNIT_MAX) { skipped.push(`“${title}” would go in a part that is already full.`); continue; }
      unitSize[unit]++;
      const id = newTopicId(prefix, title, taken);
      const a = stubs[anchor];
      const ideas = [...new Set((o.ideas || []).map((x) => String(x).trim()).filter(Boolean))];
      topics.push({
        id, title, size, est_min: SIZE[size].min, section: a.section, mode_hint: a.mode_hint === 'code' && size === 'micro' ? 'quiz' : a.mode_hint,
        kcs: kcs.map((statement, i) => ({ id: `kc-${slug(id.replace(`${prefix}-`, '')).slice(0, 30)}-${i + 1}`, statement })),
        serves: servesFor(course, a, unit).map((outcome) => ({ outcome, reason: `You asked to go further on ${a.title}.` })),
        requires: [{ topic: anchor, reason: 'It builds on this lesson.' }], suggests: [], confusable_with: [],
        introduces: [...new Set((o.introduces || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean))],
        uses: [...new Set((o.uses || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean))],
        problem_ideas: ideas, sources: a.sources, depth_threads: [], lens: { score: 0.5, reason: 'Added because you asked for it.' }, stage: a.stage, after: anchor, unit,
      });
      changes.push({ op: 'add', topic: id, from: null, to: { after: anchor, unit, title }, minutes_delta: SIZE[size].min, why });
      continue;
    }
  }
  return { changes, topics, sections, cannot: skipped };
}

function servesFor(course, anchor, unit) {
  const adopted = new Set(course.outcomes.map((o) => o.id));
  const direct = [...new Set(anchor.serves.map((s) => s.outcome).filter((o) => adopted.has(o)))];
  if (direct.length) return direct;
  const stage = course.stages.find((s) => s.units.includes(unit));
  return [stage?.outcome.find((o) => adopted.has(o)) || course.outcomes[0].id];
}

export function attachPapers(planned, bundle, papers, { today }) {
  if (!papers?.sets.length) return planned;
  const removed = new Set(planned.changes.filter((c) => c.op === 'remove_section').map((c) => c.section));
  const existing = (bundle.sections || []).find((s) => s.kind === 'question-bank' && !removed.has(s.id));
  let bank = planned.sections.find((s) => s.kind === 'question-bank' && planned.changes.some((c) => c.op === 'add_section' && c.section === s.id));
  const changes = [...planned.changes], sections = [...planned.sections];
  const why = 'You attached these papers.';
  if (!bank && existing) {
    const moved = sections.findIndex((s) => s.id === existing.id);
    bank = { ...(moved >= 0 ? sections[moved] : existing), sets: [...existing.sets], questions: [...existing.questions] };
    if (moved >= 0) sections.splice(moved, 1, bank); else sections.push(bank);
    changes.push({ op: 'add_set', section: bank.id, from: null, to: { title: bank.title, sets: papers.sets.map((s) => s.id), questions: papers.questions.length }, minutes_delta: 0, why });
  } else if (!bank) {
    bank = placeSection(makeActivity('question-bank', { course: bundle.course, created: today }), [...(bundle.sections || []), ...sections], { created: today });
    sections.unshift(bank);
    changes.push({ op: 'add_section', section: bank.id, from: null, to: { kind: 'question-bank', title: bank.title, after: 'end' }, minutes_delta: 0, why });
  }
  bank.sets = [...bank.sets, ...papers.sets];
  bank.questions = [...bank.questions, ...papers.questions];
  bank.status = 'ready';
  for (const m of sections.filter((s) => s.kind === 'mock-exam')) if (!m.mock.from.includes(`bank:${bank.id}`)) m.mock.from = [`bank:${bank.id}`, ...m.mock.from];
  return { ...planned, changes, sections };
}

function knownTerms(course, architect, stubs, before) {
  const known = new Set(architect.flatMap((p) => (p.stage.assumes || []).map((x) => x.toLowerCase())));
  for (const id of orderOf(course)) {
    for (const i of stubs[id]?.introduces || []) known.add(i.toLowerCase());
    if (id === before) break;
  }
  return known;
}

export function applyChange(bundle, change, { today }) {
  const course = clone(bundle.course);
  const architect = clone(bundle.architect);
  const units = clone(bundle.units || {});
  const stubs = passTopics(architect);
  const changedUnits = new Set();
  const newTopics = [];
  let order = orderOf(course);
  const why = (ch) => ch.why;
  for (const ch of change.diff.changes) {
    if (ch.op === 'deadline') course.budget.deadline = ch.to;
    if (ch.op === 'remove') {
      course.placements[ch.topic].status = 'skipped';
      course.overrides.push({ at: today, op: 'skip', topic: ch.topic, why: why(ch) });
    }
    if (ch.op === 'retier') {
      const p = course.placements[ch.topic];
      course.placements[ch.topic] = { ...p, tier: ch.to, status: p.status === 'skipped' ? 'planned' : p.status, why: { rule: 'learner', sources: p.why.sources } };
      course.overrides.push({ at: today, op: 'tier', topic: ch.topic, value: ch.to, why: why(ch) });
      const pass = architect.flatMap((x) => x.topics).find((x) => x.id === ch.topic);
      const outcomes = new Set(course.outcomes.map((o) => o.id));
      if (pass && !pass.serves.some((s) => outcomes.has(s.outcome))) {
        const stage = course.stages.find((s) => s.units.includes(p.unit));
        const outcome = stage?.outcome.find((o) => outcomes.has(o)) || course.outcomes[0].id;
        pass.serves = [...pass.serves, { outcome, reason: 'You asked to study this.' }];
      }
    }
    if (ch.op === 'move') {
      order = order.filter((id) => id !== ch.topic);
      order.splice(order.indexOf(ch.to.after) + 1, 0, ch.topic);
      course.placements[ch.topic].unit = ch.to.unit;
      changedUnits.add(ch.from.unit).add(ch.to.unit);
      course.overrides.push({ at: today, op: 'reorder', topic: ch.topic, value: { after: ch.to.after }, why: why(ch) });
    }
    if (ch.op === 'add') {
      const t = change.topics.find((x) => x.id === ch.topic);
      const { stage, after, unit, ...pass } = t;
      const known = knownTerms(course, architect, stubs, after);
      pass.uses = pass.uses.filter((u) => known.has(u));
      const p = architect.find((x) => x.stage.id === stage);
      p.topics.splice(p.topics.findIndex((x) => x.id === after) + 1, 0, pass);
      stubs[t.id] = { ...pass, stage };
      newTopics.push(pass);
      order.splice(order.indexOf(after) + 1, 0, t.id);
      const a = course.placements[after];
      course.placements[t.id] = { topic_version: 1, tier: 'must', why: { rule: 'learner', sources: [...new Set(pass.sources.map((s) => s.source))] }, unit, order: 0, status: 'planned', badges: a.badges.filter((b) => b !== 'generated-only') };
      changedUnits.add(unit);
      course.overrides.push({ at: today, op: 'add', topic: t.id, value: { after }, why: why(ch) });
    }
  }
  order.forEach((id, i) => { course.placements[id].order = i + 1; });
  const was = new Set(course.committed_route.topics);
  const keep = (id) => course.placements[id].status !== 'skipped' && (was.has(id) || change.diff.changes.some((c) => (c.op === 'add' || c.op === 'retier') && c.topic === id));
  const route = order.filter(keep);
  for (const ch of change.diff.changes) if (['remove', 'add', 'retier'].includes(ch.op)) changedUnits.add(course.placements[ch.topic].unit);
  course.committed_route = { ...course.committed_route, version: course.committed_route.version + 1, topics: route, from: { ...course.committed_route.from, diffs: [...course.committed_route.from.diffs, change.diff.id] } };
  course.version += 1;
  const inRoute = new Set(route);
  for (const u of changedUnits) {
    if (!units[u]) continue;
    const ids = order.filter((id) => course.placements[id].unit === u);
    const routeN = ids.filter((id) => inRoute.has(id)).length;
    units[u] = { ...units[u], topics: ids.map((id, i) => ({ id, tier: course.placements[id].tier, order: i + 1 })), halfway_after: routeN >= 3 ? Math.ceil(routeN / 2) : null };
  }
  const touches = (op) => new Set(change.diff.changes.filter((c) => op.includes(c.op)).map((c) => c.section));
  const write = touches(['add_section', 'add_set', 'move_section']), added = touches(['add_section']);
  const sections = (change.sections || []).filter((s) => write.has(s.id));
  const revise = change.diff.changes.filter((c) => c.op === 'revise').map((c) => ({ topic: c.topic, instruction: c.to.instruction }));
  return { course, architect, units, changedUnits: [...changedUnits], newTopics, writing: newTopics.map((t) => t.id), sections, writeSections: sections.filter((s) => s.status === 'writing' && added.has(s.id)).map((s) => s.id), removeSections: [...touches(['remove_section'])], revise };
}

const failureKeys = (results) => new Set(blocking(results).flatMap((r) => r.failures.map((f) => `${r.id}|${f.target}`)));

export const REASONS = {
  L6: 'it would use a term before a lesson teaches it',
  L11: 'that part of the course would get too big',
  L1: 'lessons would end up depending on each other in a loop',
  L2: 'a lesson would lose something it builds on',
  L13: 'it would no longer lead to any of your goals',
};
export const reasonFor = (failures) => REASONS[failures.find((f) => REASONS[f.id])?.id] || 'it would leave the course out of order';

export function newFailures(before, after) {
  const was = failureKeys(before);
  return blocking(after).flatMap((r) => r.failures.filter((f) => !was.has(`${r.id}|${f.target}`)).map((f) => ({ id: r.id, target: f.target, message: f.message })));
}

const lessonWord = (n) => `${n} lesson${n === 1 ? '' : 's'}`;
const listTitles = (ids, titleOf, max = 3) => {
  const names = ids.slice(0, max).map((id) => `“${titleOf(id)}”`);
  return ids.length > max ? `${names.join(', ')} and ${ids.length - max} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
};

export function weeksLine(delta) {
  const w = Math.round(Math.abs(delta));
  if (w < 1) return 'About the same time to finish.';
  return `About ${w} week${w === 1 ? '' : 's'} ${delta > 0 ? 'more' : 'less'} to finish.`;
}

export function previewOf(bundle, change, { weeksBefore, weeksAfter, titleOf }) {
  const by = (op) => change.diff.changes.filter((c) => c.op === op);
  const lines = [];
  const adds = by('add');
  const groups = {};
  for (const c of adds) (groups[c.to.after] ||= []).push(c.to.title);
  for (const [after, titles] of Object.entries(groups)) lines.push({ kind: 'add', text: `Adds ${lessonWord(titles.length)} after “${titleOf(after)}”: ${titles.map((t) => `“${t}”`).join(', ')}.` });
  const back = by('retier').map((c) => c.topic);
  if (back.length) lines.push({ kind: 'add', text: `Brings back ${lessonWord(back.length)}: ${listTitles(back, titleOf)}.` });
  const skips = by('remove').map((c) => c.topic);
  if (skips.length) lines.push({ kind: 'remove', text: `Skips ${lessonWord(skips.length)}: ${listTitles(skips, titleOf)}.` });
  for (const c of by('move')) lines.push({ kind: 'move', text: `Moves “${titleOf(c.topic)}” to just after “${titleOf(c.to.after)}”.` });
  const dateWord = { exam: 'exam date', interview: 'interview date' }[bundle.course.goal.target] || 'target date';
  for (const c of by('deadline')) lines.push({ kind: 'deadline', text: `Sets your ${dateWord} to ${new Date(`${c.to}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}.` });
  const unitTitle = (u) => bundle.units?.[u]?.title || u;
  const placeName = (after) => {
    const a = anchorOf(after);
    if (a.at === 'topic') return `“${titleOf(a.id)}”`;
    if (a.at === 'unit') return `the unit “${unitTitle(a.id)}”`;
    if (a.at === 'stage') return `“${bundle.course.stages.find((x) => x.id === a.id)?.title || a.id}”`;
    return null;
  };
  const scopeWords = (sc) => { const names = [...(sc?.units || []).map((u) => `“${unitTitle(u)}”`), ...(sc?.topics || []).map((t) => `“${titleOf(t)}”`)]; return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || null; };
  const nameOf = (id) => (change.sections || []).find((x) => x.id === id)?.title || (bundle.sections || []).find((x) => x.id === id)?.title || id;
  for (const c of by('add_section')) {
    const s = (change.sections || []).find((x) => x.id === c.section);
    const k = KINDS[c.to.kind];
    const what = s && k ? k.preview(s, { scopeWords: scopeWords(s.scope) }) : '';
    const place = placeName(c.to.after);
    lines.push({ kind: 'section', text: `Adds a ${k?.noun || 'section'} ${place ? `after ${place}` : 'at the end'}: “${c.to.title}”${what}.` });
  }
  for (const c of by('remove_section')) lines.push({ kind: 'remove', text: `Removes “${c.from.title}” from your path.` });
  for (const c of by('move_section')) { const place = placeName(c.to.after); lines.push({ kind: 'move', text: `Moves “${nameOf(c.section)}” ${place ? `to just after ${place}` : 'to the end'}.` }); }
  for (const c of by('revise')) lines.push({ kind: 'revise', text: `Rewrites the lesson “${titleOf(c.topic)}”: ${c.to.instruction}.` });
  for (const c of by('add_set')) {
    const n = c.to.sets.length;
    lines.push({ kind: 'section', text: `Adds ${n} paper${n === 1 ? '' : 's'} (${c.to.questions} questions) to “${c.to.title}”.` });
  }
  const fresh = new Set(by('add_set').flatMap((c) => c.to.sets));
  const added = (change.sections || []).filter((s) => s.kind === 'question-bank').flatMap((s) => s.questions.filter((q) => by('add_section').some((c) => c.section === s.id) || fresh.has(q.set)));
  const disputed = added.filter((q) => !q.check.agree).length;
  if (disputed) lines.push({ kind: 'check', text: `${disputed} answer${disputed === 1 ? ' differs' : 's differ'} from our own check. ${disputed === 1 ? 'It is' : 'They are'} marked so you can look at ${disputed === 1 ? 'it' : 'them'}.` });
  const minutes = change.diff.changes.reduce((a, c) => a + c.minutes_delta, 0);
  const weeks = Math.round((weeksAfter - weeksBefore) * 100) / 100;
  return {
    headline: lines.length ? 'Here’s the change' : 'Nothing to change',
    lines, minutes_delta: minutes, weeks_delta: weeks, time: lines.length ? weeksLine(weeks) : null, new_lessons: adds.length,
    kept: 'Your progress is kept.',
  };
}
