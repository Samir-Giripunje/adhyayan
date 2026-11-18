import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './node.mjs';
import { enqueue, rebind, loadJobs, loadJob, readSignal, writeQueue, readStaged } from './desk.mjs';
import { readTopic, readItems, readSealed, readPlacement, readVerify, courseContext, probeInputs, outlineInputs, kcfixInputs, lessonInputs, stockInputs, formsInputs, transferInputs, forgeInputs, sectionsInputs, labInputs, solveInputs, noviceInputs, reviewInputs } from './inputs.mjs';
import { lessonSha, contentSha, unverifiedItems } from './referee.mjs';
import { stockPlan, GENERATE_KINDS } from '../app/core/stockplan.js';
import { planModel } from '../app/core/model.js';
import { probeSet } from '../app/core/placement.js';
import { SOLVABLE } from '../app/core/referee.js';

export function authorFixes(courseId) {
  const p = join(courseContext(courseId).dir, 'author-fixes.json');
  return existsSync(p) ? readJson(p).fixes : [];
}

export function atlasView(courseId) {
  const { course, unit } = courseContext(courseId);
  const units = Object.fromEntries(course.stages.flatMap((s) => s.units).map((u) => [u, unit(u)]).filter(([, x]) => x));
  const topics = {}, items = {}, sealed = {}, placement = {}, verify = {}, sha = {};
  for (const t of Object.keys(course.placements)) {
    topics[t] = readTopic(t);
    if (!topics[t]) continue;
    items[t] = readItems(t); sealed[t] = readSealed(t); placement[t] = readPlacement(t); verify[t] = readVerify(t);
    if (topics[t].parts) sha[t] = { lesson: lessonSha(topics[t]), content: contentSha(t) };
  }
  const model = planModel({ course, units, topics });
  return { course, units, atlas: { topics, items, sealed, placement, verify, sha, fixes: authorFixes(courseId) }, probeSet: probeSet(model).map((p) => p.topic) };
}

const topicFile = (t, f = 'topic.json') => `atlas/topics/${t}/${f}`;

export function materialize(r, courseId) {
  const course = r.course || courseId;
  const base = { kind: r.kind, course, ...(r.topic ? { topic: r.topic } : {}), ...(r.unit ? { unit: r.unit } : {}), priority: r.priority, request: { ...r, course } };
  const t = r.topic;
  switch (r.kind) {
    case 'probe': return { ...base, inputs: { inputs: probeInputs(r.topics, course) }, bind: Object.fromEntries(r.topics.map((x) => [`topic_${x}`, topicFile(x)])) };
    case 'outline': return { ...base, inputs: { inputs: outlineInputs(r.unit, course) }, bind: { unit: `courses/${course}/units/${r.unit}.json` } };
    case 'kcfix': return { ...base, inputs: { inputs: kcfixInputs(t, authorFixes(course).filter((f) => f.topic === t && !f.applied)) }, bind: { topic: topicFile(t) } };
    case 'lesson': return { ...base, inputs: { inputs: lessonInputs(t, course, { fixes: authorFixes(course).filter((f) => f.topic === t) }) }, bind: { topic: topicFile(t) } };
    case 'stock': return { ...base, inputs: { inputs: stockInputs(t, course) }, bind: { topic: topicFile(t) } };
    case 'forms': {
      const st = loadJobs().find((j) => j.spec.kind === 'stock' && j.spec.topic === t && j.state.state === 'validating');
      const practice = readItems(t).length ? readItems(t) : st ? readStaged(st.spec.id, 'items.json') || [] : [];
      return { ...base, inputs: { inputs: formsInputs(t, course, { practice }) }, bind: { topic: topicFile(t) } };
    }
    case 'transfer': return { ...base, inputs: { inputs: transferInputs(t, course, { avoid: [...readItems(t), ...Object.values(readSealed(t)).flat()] }) }, bind: { topic: topicFile(t) } };
    case 'forge': case 'restock': {
      const req = r.request || { level: 'same', kinds: [], count: 4 };
      return { ...base, inputs: { inputs: forgeInputs(t, { ...req, avoid: readItems(t) }) }, bind: { topic: topicFile(t), items: topicFile(t, 'items.json') } };
    }
    case 'lab': return { ...base, inputs: { inputs: labInputs(r.unit, course) } };
    case 'sections': return { ...base, inputs: { inputs: sectionsInputs(r.unit, course) } };
    case 'solve': {
      const parents = r.parents.map(loadJob);
      const items = parents.flatMap(unverifiedItems).filter((x) => SOLVABLE.has(x.kind));
      return { ...base, inputs: { inputs: solveInputs(items), referee: { items_full: items, parents: r.parents } } };
    }
    case 'novice': {
      const topic = readTopic(t);
      const items = readItems(t);
      const exit = (topic.exit_ticket || []).map((id) => items.find((x) => x.id === id)).filter(Boolean);
      const known = [...new Set((topic.requires || []).flatMap((q) => readTopic(q)?.introduces || []))];
      return { ...base, inputs: { inputs: noviceInputs(topic, exit), referee: { exit_full: exit, known, lesson_sha: lessonSha(topic) } }, bind: { topic: topicFile(t) } };
    }
    case 'review': {
      const topic = readTopic(t);
      const sealed = readSealed(t);
      const all = [...readItems(t), ...(sealed.A || []), ...(sealed.B || [])];
      return { ...base, inputs: { inputs: reviewInputs(topic, all, course), referee: { content_sha: contentSha(t) } }, bind: { topic: topicFile(t), items: topicFile(t, 'items.json'), A: topicFile(t, 'sealed/A.json'), B: topicFile(t, 'sealed/B.json') } };
    }
    default: throw new Error(`no materializer for ${r.kind}`);
  }
}

export function refreshInputs(spec) {
  if (!spec.request) return null;
  return rebind(spec, materialize(spec.request, spec.course));
}

export function scopeFor(courseId, scopeText, { kinds: only = null } = {}) {
  if (only && !scopeText) return () => false;
  if (!scopeText) return null;
  const { course } = courseContext(courseId);
  const parts = scopeText.split(',').map((x) => x.trim()).filter(Boolean);
  const units = new Set(parts.filter((p) => course.stages.some((s) => s.units.includes(p))));
  const kinds = new Set(parts.filter((p) => ['probe', 'kcfix', 'forge', 'solve'].includes(p)));
  const topics = new Set(parts.filter((p) => course.placements[p]));
  const outlines = new Set([...topics].map((t) => course.placements[t].unit));
  const within = (r) => {
    if (r.course && r.course !== courseId) return false;
    if (kinds.has(r.kind)) return true;
    if (r.kind === 'solve' || r.kind === 'patch') return true;
    if (r.unit) return units.has(r.unit) || (r.kind === 'outline' && outlines.has(r.unit));
    if (r.topic) return units.has(course.placements[r.topic]?.unit) || topics.has(r.topic);
    return false;
  };
  if (!only) return within;
  return (r) => only.has(r.kind) && ((r.kind === 'solve' || r.kind === 'patch') ? (!r.course || r.course === courseId) && (topics.has(r.topic) || units.has(course.placements[r.topic]?.unit)) : within(r));
}

export function requestedScope(courseId) {
  return scopeFor(courseId, (readSignal()[courseId]?.requested || []).join(','), { kinds: GENERATE_KINDS });
}

export function plan(courseId, { signal = readSignal()[courseId] || {}, scope = null, now = Date.now(), log = () => {}, dry = false, extra = {} } = {}) {
  const v = atlasView(courseId);
  const requests = stockPlan({ course: v.course, units: v.units, atlas: v.atlas, jobs: loadJobs(), signal: { ...signal, ...extra }, probeSet: v.probeSet, scope });
  if (dry) return { requests, created: [] };
  const created = [];
  for (const [i, r] of requests.entries()) {
    const j = enqueue({ ...materialize(r, courseId), now: now + i });
    created.push(j);
    log(`+ ${j.spec.id} (P${r.priority}) · ${r.reason}`);
  }
  writeQueue(now);
  return { requests, created };
}
