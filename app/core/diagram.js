// Typed lesson diagrams: the author writes data ({ type: "diagram", kind, title, caption_md, alt, spec }); the app lays
// it out (app/core/diagram-layout.js) and draws themed SVG (app/views/diagram.js). Never model-drawn paths.
// This module is pure: the kinds, the deterministic gate the Referee runs before a lesson is saved, the text
// alternative (also what the tutor and the novice simulation read), and the step-sync helpers that tie numbered steps
// in the lesson text to diagram elements.
import { layoutDiagram, layoutBoxes, boxesOverlap, approxMeasure } from './diagram-layout.js';
import { FLOW_CAPS } from './lesson.js';
import { GUESS_FORMS } from './turn.js';

export const DIAGRAM_KINDS = ['flow', 'architecture', 'sequence', 'chart', 'memory', 'image'];
export const ARCH_TYPES = ['user', 'client', 'server', 'lb', 'cache', 'db', 'queue', 'cdn', 'dns', 'service', 'store', 'external'];
export const VISUAL_FIT = ['none', ...DIAGRAM_KINDS, 'compare', 'widget'];
export const PLAYABLE = new Set(['flow', 'sequence', 'memory']);
export const KIND_WORD = { flow: 'Flow', architecture: 'System', sequence: 'Sequence', chart: 'Chart', memory: 'Program state', image: 'Picture' };
export const LIMITS = { nodes: 9, edges: 10, label_words: 4, note_words: 12, title_words: 9, snapshots: 8, series: 4, points: 24, annotations: 4, alt_max: 400, phone_scale: 0.62 };
export const IMAGE_DIRS = ['atlas/assets/', 'app/assets/'];

const words = (s) => String(s ?? '').trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const md = (x) => (Array.isArray(x) ? x.join('\n\n') : String(x ?? ''));

// ── what the diagram says, in words ────────────────────────────────────────────────────────────────────────────────
const nameOf = (list, id) => list.find((x) => x.id === id)?.label || id;
const ref = (v) => (v.ref ? `→ ${v.ref}` : String(v.value ?? ''));

// The ordered play frames: one per edge (flow), message (sequence) or snapshot (memory). Each says which element keys
// to light, its caption, and the lesson-text step it matches (if the author tagged one).
export function playSteps(block) {
  const s = block.spec || {};
  if (block.kind === 'flow') {
    return (s.edges || []).map((e, i) => ({ keys: [`e:${i}`, `n:${e.from}`, `n:${e.to}`], caption: `${nameOf(s.nodes || [], e.from)} → ${nameOf(s.nodes || [], e.to)}${e.label ? `: ${e.label}` : ''}${e.detail ? `. ${e.detail}` : ''}`, step: e.step ?? null }));
  }
  if (block.kind === 'sequence') {
    const ps = s.participants || [];
    return (s.messages || []).map((m, i) => ({
      keys: [`m:${i}`, `p:${m.from}`, ...(m.to ? [`p:${m.to}`] : [])],
      caption: m.kind === 'note' ? `${nameOf(ps, m.from)}: ${m.label}` : `${nameOf(ps, m.from)} → ${nameOf(ps, m.to)}: ${m.label}${m.detail ? `. ${m.detail}` : ''}`,
      step: m.step ?? null,
    }));
  }
  if (block.kind === 'memory') return (s.steps || []).map((st, i) => ({ keys: [], snapshot: i, caption: st.label, run: st.run || null, step: st.step ?? null }));
  return [];
}

// ── stepped pictures that open at the first step ──────────────────────────────────────────────────────────────────
// A playable diagram may open at a step instead of its final state (`start`, 1-based) and stop before a step to ask
// a question (`pauses`: [{ before, turn, guess? }], `before` 1-based). A guess pause is never marked; a normal one is
// a marked turn. Without `start` the picture behaves as it always has: final state first, Play steps on demand.
export const steppedFrom = (block) => (Number.isInteger(block?.start) && block.start >= 1 && PLAYABLE.has(block.kind) ? block.start : null);
// The pause that stops the move to frame k (0-based), if any.
export const pauseBefore = (block, k) => (steppedFrom(block) ? (block.pauses || []).find((p) => p?.before === k + 1) || null : null);

export function playIssues(block) {
  const out = [];
  const pauses = block.pauses;
  if (block.start == null) {
    if (pauses != null) out.push('pauses need start: a picture that stops for a question opens at a step (start: 1)');
    return out;
  }
  const n = playSteps(block).length;
  if (!PLAYABLE.has(block.kind)) return [`start: a ${block.kind} picture has no steps to play (start works on ${[...PLAYABLE].join(', ')})`];
  if (n < 2) return ['start: the picture has one step, so there is nothing to step through'];
  if (!Number.isInteger(block.start) || block.start < 1 || block.start >= n) out.push(`start ${JSON.stringify(block.start)} must be a step from 1 to ${n - 1} (step ${n} is the final state, which the picture shows without start)`);
  if (pauses == null) return out;
  if (!Array.isArray(pauses)) return [...out, 'pauses must be a list'];
  if (pauses.length > FLOW_CAPS.pauses) out.push(`${pauses.length} pauses (at most ${FLOW_CAPS.pauses}): stop where a prediction matters`);
  const seen = new Set();
  for (const p of pauses) {
    const b = p?.before;
    if (!Number.isInteger(b) || b <= (block.start || 1) || b > n) out.push(`a pause before step ${JSON.stringify(b)}: it must stop before a step after the first one shown (${(block.start || 1) + 1} to ${n})`);
    else if (seen.has(b)) out.push(`two pauses before step ${b}`);
    seen.add(b);
    if (p?.turn?.type !== 'turn') out.push(`the pause before step ${b} has no turn: the question it asks`);
    else if (p.guess === true && !GUESS_FORMS.includes(p.turn.form)) out.push(`the guess pause before step ${b} is ${/^[aeiou]/.test(p.turn.form) ? 'an' : 'a'} ${p.turn.form} turn: a guess is a pick or a number`);
  }
  return out;
}

// Lesson-text step n → the element keys it lights (and back). Elements carry `step: n`; memory snapshots too.
export function stepTargets(block) {
  const s = block.spec || {};
  const map = new Map();
  const add = (n, key) => { if (Number.isInteger(n) && n > 0) { if (!map.has(n)) map.set(n, []); map.get(n).push(key); } };
  switch (block.kind) {
    case 'flow': case 'architecture':
      (s.nodes || []).forEach((n) => add(n.step, `n:${n.id}`));
      (s.edges || []).forEach((e, i) => add(e.step, `e:${i}`));
      break;
    case 'sequence': (s.messages || []).forEach((m, i) => add(m.step, `m:${i}`)); break;
    case 'chart': (s.annotations || []).forEach((a, i) => add(a.step, `a:${i}`)); break;
    case 'memory': (s.steps || []).forEach((st, i) => add(st.step, `snap:${i}`)); break;
    default: break;
  }
  return map;
}
export const stepOfKey = (block, key) => { for (const [n, keys] of stepTargets(block)) if (keys.includes(key)) return n; return null; };

// The numbered steps in a markdown text: the items of its first top-level ordered list ("1. … 2. …").
export function textSteps(mdSrc) {
  const lines = md(mdSrc).replace(/```[\s\S]*?```/g, '').split('\n');
  const out = [];
  let started = false;
  for (const l of lines) {
    const m = /^(\d+)[.)]\s+(.*)$/.exec(l);
    if (m) { started = true; out.push({ n: out.length + 1, text: m[2].trim() }); continue; }
    if (started && l.trim() && !/^\s{2,}\S/.test(l)) break;
  }
  return out;
}

export function diagramText(block) {
  const s = block.spec || {};
  const lines = [];
  switch (block.kind) {
    case 'flow': case 'architecture': {
      const nodes = s.nodes || [];
      const zone = (id) => ((block.kind === 'architecture' ? s.zones : s.groups) || []).find((z) => z.nodes.includes(id))?.label;
      if (block.kind === 'architecture') nodes.forEach((n) => lines.push(`${n.label}${n.sub ? ` (${n.sub})` : ''}: ${n.type}${n.count > 1 ? ` ×${n.count}` : ''}${zone(n.id) ? `, in ${zone(n.id)}` : ''}`));
      (s.edges || []).forEach((e) => lines.push(`${nameOf(nodes, e.from)} ${e.dir === 'both' ? '↔' : e.dir === 'none' ? '—' : '→'} ${nameOf(nodes, e.to)}${e.label ? `: ${e.label}` : ''}${e.async ? ' (async)' : ''}`));
      break;
    }
    case 'sequence': {
      const ps = s.participants || [];
      (s.messages || []).forEach((m, i) => {
        const fr = (s.frames || []).find((f) => f.from === i + 1);
        if (fr) lines.push(`[${fr.kind}${fr.label ? `: ${fr.label}` : ''}]`);
        lines.push(m.kind === 'note' ? `Note at ${nameOf(ps, m.from)}: ${m.label}` : `${nameOf(ps, m.from)} → ${nameOf(ps, m.to)}: ${m.label}${m.kind === 'reply' ? ' (reply)' : m.kind === 'async' ? ' (async)' : ''}`);
      });
      break;
    }
    case 'chart': {
      const u = (a) => (a?.unit ? ` ${a.unit}` : '');
      for (const se of s.series || []) {
        const pts = se.points || (se.values || []).map((v, i) => [s.x?.categories?.[i] ?? i, v]);
        lines.push(`${se.label}: ${pts.map(([x, y]) => `${x}${u(s.x)} → ${y}${u(s.y)}`).join(', ')}`);
      }
      (s.annotations || []).forEach((a) => lines.push(`Marked: ${a.label} (${a.x}${u(s.x)}, ${a.y}${u(s.y)})`));
      break;
    }
    case 'memory':
      (s.steps || []).forEach((st) => {
        const fr = (st.frames || []).map((f) => `${f.name}: ${(f.vars || []).map((v) => `${v.name} ${ref(v)}`).join(', ') || 'empty'}`).join('; ');
        const ob = (st.objects || []).map((o) => `${o.id} = ${o.label}${(o.fields || []).length ? ` [${o.fields.map((f) => `${f.name} ${ref(f)}`).join(', ')}]` : ''}`).join('; ');
        lines.push(`${st.run ? `${st.run}: ` : ''}${st.label}. Frames: ${fr || 'none'}. Objects: ${ob || 'none'}.${(st.output || []).length ? ` Printed so far: ${st.output.join(' / ')}.` : ''}`);
      });
      break;
    case 'image': lines.push(`${s.credit ? `Credit: ${s.credit}` : ''}${s.licence ? ` (${s.licence})` : ''}`.trim()); break;
    default: break;
  }
  return lines.filter(Boolean);
}

// One paragraph for the tutor packet and the novice simulation.
export function diagramSummary(block) {
  const asks = steppedFrom(block) ? (block.pauses || []).filter((p) => p?.turn).map((p) => `\nBefore step ${p.before} it stops and asks${p.guess ? ' (a guess, no marks)' : ''}: ${md(p.turn.prompt_md)}`).join('') : '';
  return `[${KIND_WORD[block.kind] || 'Diagram'} diagram] ${block.title}. ${block.alt}${(diagramText(block).length ? `\n${diagramText(block).map((l, i) => `${i + 1}. ${l}`).join('\n')}` : '')}${asks}`;
}

// ── labels the gate reads ──────────────────────────────────────────────────────────────────────────────────────────
export function diagramLabels(block) {
  const s = block.spec || {};
  const out = [];
  const L = (where, text, max = LIMITS.label_words) => { if (text != null && String(text).trim()) out.push({ where, text: String(text), max }); };
  L('title', block.title, LIMITS.title_words);
  switch (block.kind) {
    case 'flow': case 'architecture':
      (s.nodes || []).forEach((n) => { L(`node ${n.id}`, n.label); L(`node ${n.id} sub`, n.sub); });
      (s.edges || []).forEach((e, i) => { L(`edge ${i + 1}`, e.label); L(`edge ${i + 1} detail`, e.detail, LIMITS.note_words); });
      ((block.kind === 'architecture' ? s.zones : s.groups) || []).forEach((g, i) => L(`${block.kind === 'architecture' ? 'zone' : 'group'} ${i + 1}`, g.label));
      break;
    case 'sequence':
      (s.participants || []).forEach((p) => { L(`participant ${p.id}`, p.label); L(`participant ${p.id} sub`, p.sub); });
      (s.messages || []).forEach((m, i) => { L(`message ${i + 1}`, m.label, m.kind === 'note' ? LIMITS.note_words : LIMITS.label_words); L(`message ${i + 1} detail`, m.detail, LIMITS.note_words); });
      (s.frames || []).forEach((f, i) => L(`frame ${i + 1}`, f.label));
      break;
    case 'chart':
      L('x axis', s.x?.label); L('y axis', s.y?.label);
      (s.series || []).forEach((se, i) => L(`series ${i + 1}`, se.label));
      (s.annotations || []).forEach((a, i) => L(`annotation ${i + 1}`, a.label, 8));
      (s.x?.categories || []).forEach((c, i) => L(`category ${i + 1}`, c));
      break;
    case 'memory':
      (s.steps || []).forEach((st, i) => {
        L(`step ${i + 1}`, st.label, LIMITS.note_words);
        (st.objects || []).forEach((o) => L(`step ${i + 1} object ${o.id}`, o.label));
      });
      break;
    default: break;
  }
  return out;
}

// Terms a later lesson in the course introduces (the term-first-use rule, as lint L6 reads it): order is the course's
// lesson order, topics maps id → topic (with `introduces`). Terms this lesson or an earlier one introduces are allowed.
export function laterTerms(order, topics, id) {
  const at = order.indexOf(id);
  if (at < 0) return [];
  const known = new Set(order.slice(0, at + 1).flatMap((t) => (topics[t]?.introduces || []).map((x) => x.toLowerCase())));
  return [...new Set(order.slice(at + 1).flatMap((t) => (topics[t]?.introduces || []).map((x) => x.toLowerCase())))].filter((x) => !known.has(x) && x.length > 2);
}
// Later terms the lesson's own text already uses are its own terms (it defines them where it uses them).
export const notOwn = (later, ownText) => later.filter((t) => !termHit(String(ownText || ''), t));
const termHit = (text, term) => new RegExp(`(^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es)?($|[^\\p{L}\\p{N}])`, 'iu').test(text);

// ── the gate ────────────────────────────────────────────────────────────────────────────────────────────────────────
// diagramIssues(block, { validate, later, root, exists, howMd }) → [messages]. Deterministic; empty means it passes.
//   validate: optional (block) → [schema errors] (Ajv against topic-schema.json#/$defs/block_diagram)
//   later:    terms a later lesson introduces (laterTerms)
//   exists:   optional (path) → bool, for an image's local file
//   howMd:    the text beside the diagram, to check its step tags against the numbered steps there
export function diagramIssues(block, { validate, later = [], exists, howMd } = {}) {
  const where = `diagram ${block?.id || block?.kind || '?'}`;
  const out = [];
  const bad = (m) => out.push(`${where}: ${m}`);
  if (!block || block.type !== 'diagram') return [`${where}: not a diagram block`];
  if (validate) { const errs = validate(block); if (errs.length) return errs.slice(0, 6).map((e) => `${where}: schema ${e}`); }
  if (!DIAGRAM_KINDS.includes(block.kind)) return [`${where}: unknown kind "${block.kind}" (use ${DIAGRAM_KINDS.join(', ')})`];
  const s = block.spec;
  if (!s || typeof s !== 'object') return [`${where}: no spec`];
  if (!block.title) bad('no title');
  for (const m of playIssues(block)) bad(m);
  const alt = String(block.alt || '').trim();
  if (alt.length < 20) bad('alt text missing or shorter than 20 characters: say what the diagram shows for someone who cannot see it');
  if (alt.length > LIMITS.alt_max) bad(`alt text over ${LIMITS.alt_max} characters: keep it to what the picture shows`);
  const uniq = (list, what) => { const ids = list.map((x) => x.id); const d = ids.filter((x, i) => ids.indexOf(x) !== i); if (d.length) bad(`duplicate ${what} id ${d[0]}`); return new Set(ids); };
  switch (block.kind) {
    case 'flow': case 'architecture': {
      const nodes = s.nodes || [], edges = s.edges || [];
      const ids = uniq(nodes, 'node');
      if (nodes.length < 2) bad('needs at least 2 nodes');
      if (nodes.length > LIMITS.nodes) bad(`${nodes.length} nodes (at most ${LIMITS.nodes}): split it or drop the detail prose already carries`);
      if (edges.length > LIMITS.edges) bad(`${edges.length} edges (at most ${LIMITS.edges})`);
      if (!edges.length) bad('no edges: a diagram with no connections is a list; write it as text');
      edges.forEach((e, i) => { if (!ids.has(e.from) || !ids.has(e.to)) bad(`edge ${i + 1} (${e.from} → ${e.to}) names a node that does not exist`); if (e.from === e.to) bad(`edge ${i + 1} loops to itself`); });
      if (block.kind === 'architecture') nodes.forEach((n) => { if (!ARCH_TYPES.includes(n.type)) bad(`node ${n.id} has type "${n.type}" (use ${ARCH_TYPES.join(', ')})`); });
      const groups = (block.kind === 'architecture' ? s.zones : s.groups) || [];
      const seen = new Set();
      groups.forEach((g, i) => g.nodes.forEach((id) => { if (!ids.has(id)) bad(`${block.kind === 'architecture' ? 'zone' : 'group'} ${i + 1} names unknown node ${id}`); if (seen.has(id)) bad(`node ${id} is in two zones`); seen.add(id); }));
      break;
    }
    case 'sequence': {
      const ps = s.participants || [], ms = s.messages || [];
      const ids = uniq(ps, 'participant');
      if (ps.length < 2) bad('needs at least 2 participants');
      if (ps.length > LIMITS.nodes) bad(`${ps.length} participants (at most ${LIMITS.nodes})`);
      if (ms.length > LIMITS.edges) bad(`${ms.length} messages (at most ${LIMITS.edges}): show the part prose cannot`);
      if (!ms.length) bad('no messages');
      ms.forEach((m, i) => {
        if (!ids.has(m.from)) bad(`message ${i + 1} is from unknown participant ${m.from}`);
        if (m.kind !== 'note' && !ids.has(m.to)) bad(`message ${i + 1} is to unknown participant ${m.to}`);
        if (m.kind === 'note' && m.to != null && !ids.has(m.to)) bad(`note ${i + 1} spans to unknown participant ${m.to}`);
      });
      (s.frames || []).forEach((f, i) => { if (!(f.from >= 1 && f.to >= f.from && f.to <= ms.length)) bad(`frame ${i + 1} covers messages ${f.from}–${f.to}, outside 1–${ms.length}`); });
      break;
    }
    case 'chart': {
      const series = s.series || [];
      if (!s.y?.unit) bad('the y axis has no unit: say what the numbers count (ms, requests/s, GB, %)');
      if (!s.x?.categories && !s.x?.unit) bad('the x axis has no unit');
      if (!series.length) bad('no data series');
      if (series.length > LIMITS.series) bad(`${series.length} series (at most ${LIMITS.series})`);
      series.forEach((se, i) => {
        const pts = se.points || (se.values || []).map((v, k) => [k, v]);
        if (!pts.length) bad(`series ${i + 1} has no data`);
        if (pts.length > LIMITS.points) bad(`series ${i + 1} has ${pts.length} points (at most ${LIMITS.points}: small data only)`);
        if (pts.some((p) => !Array.isArray(p) || !p.every(Number.isFinite))) bad(`series ${i + 1} has a value that is not a number`);
        if (s.x?.categories && se.values && se.values.length !== s.x.categories.length) bad(`series ${i + 1} has ${se.values.length} values for ${s.x.categories.length} categories`);
        if (s.type === 'bar' && !se.values) bad(`series ${i + 1}: a bar chart takes values per category`);
      });
      if ((s.annotations || []).length > LIMITS.annotations) bad(`${s.annotations.length} annotations (at most ${LIMITS.annotations})`);
      break;
    }
    case 'memory': {
      const steps = s.steps || [];
      if (!steps.length) bad('no steps (one snapshot at least)');
      if (steps.length > LIMITS.snapshots) bad(`${steps.length} steps (at most ${LIMITS.snapshots})`);
      if (s.code && s.code.split('\n').length > 16) bad('code over 16 lines');
      steps.forEach((st, si) => {
        const objs = st.objects || [];
        const ids = new Set(objs.map((o) => o.id));
        const n = (st.frames || []).length + objs.length;
        if (n > LIMITS.nodes) bad(`step ${si + 1} shows ${n} frames and objects (at most ${LIMITS.nodes})`);
        let refs = 0;
        for (const f of st.frames || []) for (const v of f.vars || []) { if (v.ref) { refs++; if (!ids.has(v.ref)) bad(`step ${si + 1}: ${f.name}.${v.name} points at ${v.ref}, which is not an object in that step`); } else if (v.value == null) bad(`step ${si + 1}: ${f.name}.${v.name} has neither a value nor a ref`); }
        for (const o of objs) for (const f of o.fields || []) if (f.ref) { refs++; if (!ids.has(f.ref)) bad(`step ${si + 1}: ${o.id}.${f.name} points at ${f.ref}, which is not an object in that step`); }
        if (refs > LIMITS.edges) bad(`step ${si + 1} has ${refs} arrows (at most ${LIMITS.edges})`);
        const dup = objs.map((o) => o.id).find((x, i, a) => a.indexOf(x) !== i);
        if (dup) bad(`step ${si + 1} lists object ${dup} twice`);
        if (s.code && st.line && st.line > s.code.split('\n').length) bad(`step ${si + 1} points at line ${st.line}, past the code`);
      });
      break;
    }
    case 'image': {
      const src = String(s.src || '');
      if (/^[a-z]+:|^\/\//i.test(src) || src.startsWith('/')) bad('image src must be a local file in the repo, not a link to another site');
      else if (src.includes('..') || !IMAGE_DIRS.some((d) => src.startsWith(d))) bad(`image src must sit under ${IMAGE_DIRS.join(' or ')}`);
      else if (!/\.(png|jpe?g|webp|svg)$/i.test(src)) bad('image src must be a .png, .jpg, .webp or .svg file');
      else if (exists && !exists(src)) bad(`image file ${src} does not exist`);
      if (!s.credit) bad('image has no credit');
      if (!s.licence) bad('image has no licence');
      break;
    }
    default: break;
  }
  for (const l of diagramLabels(block)) {
    if (words(l.text) > l.max) bad(`${l.where} label "${l.text}" is ${words(l.text)} words (at most ${l.max})`);
    for (const t of later) if (termHit(l.text, t)) bad(`${l.where} label "${l.text}" uses "${t}", which a later lesson introduces`);
  }
  for (const t of later) if (termHit(alt, t)) bad(`alt text uses "${t}", which a later lesson introduces`);
  // the steps in the text beside it: a step tag must name one of them
  if (howMd != null) {
    const n = textSteps(howMd).length;
    for (const k of stepTargets(block).keys()) if (k > n) bad(`an element is tagged step ${k}, but the text beside the diagram has ${n ? `only ${n} numbered steps` : 'no numbered steps'}`);
  }
  if (out.length) return out;
  // it renders: lay it out at a desktop and a phone width and look for collisions and phone legibility
  for (const width of [680, 358]) {
    let L;
    try { L = layoutDiagram(block, { width, measure: approxMeasure }); } catch (e) { bad(`does not lay out (${e.message})`); break; }
    const nums = JSON.stringify(L).match(/-?\d+(\.\d+)?(e[+-]?\d+)?|NaN|Infinity/g) || [];
    if (nums.some((x) => x === 'NaN' || x === 'Infinity')) { bad(`layout at ${width} px has a coordinate that is not a number`); break; }
    const boxes = layoutBoxes(L);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxesOverlap(boxes[i], boxes[j], -1)) bad(`at ${width} px, ${boxes[i].name} overlaps ${boxes[j].name}`);
    if (L.groups) for (const g of L.groups) for (const n of L.nodes) if (!g.nodes.includes(n.id) && boxesOverlap(g, n, -2)) bad(`at ${width} px, the zone "${g.label}" covers ${n.id}, which is not in it: reorder the nodes or the zones`);
    if (block.kind !== 'image' && L.width && width / L.width < LIMITS.phone_scale) bad(`at ${width} px it would shrink to ${Math.round((width / L.width) * 100)}% (text too small on a phone): fewer columns or shorter labels`);
  }
  return [...new Set(out)];
}

// Every diagram block in a lesson: a flow lesson's step blocks (step tags checked against that step's own md) and
// Go deeper visuals; v2 (how.visual, deeper[].visual); or any appended to a beat.
export function lessonDiagrams(topic) {
  const out = [];
  // a screen lesson (app/core/screens.js): every diagram on a screen, checked against that screen's md
  if (Array.isArray(topic.screens)) {
    topic.screens.forEach((s, i) => (s?.blocks || []).forEach((b) => { if (b?.type === 'diagram') out.push({ block: b, howMd: s.md ?? '', where: `screen ${i + 1}` }); }));
    (topic.deeper || []).forEach((d, i) => { if (d.visual?.type === 'diagram') out.push({ block: d.visual, howMd: d.md, where: `deeper ${i + 1}` }); });
    return out;
  }
  if (Array.isArray(topic.flow)) {
    topic.flow.forEach((s, i) => { if (s?.block?.type === 'diagram') out.push({ block: s.block, howMd: s.md ?? '', where: `step ${i + 1}` }); });
    (topic.deeper || []).forEach((d, i) => { if (d.visual?.type === 'diagram') out.push({ block: d.visual, howMd: d.md, where: `deeper ${i + 1}` }); });
    return out;
  }
  if (topic.how?.visual?.type === 'diagram') out.push({ block: topic.how.visual, howMd: topic.how.md, where: 'how' });
  (topic.deeper || []).forEach((d, i) => { if (d.visual?.type === 'diagram') out.push({ block: d.visual, howMd: d.md, where: `deeper ${i + 1}` }); });
  if (!out.length && !topic.answer) for (const p of topic.parts || []) for (const b of p.beats) for (const x of b.blocks) if (x.block.type === 'diagram') out.push({ block: x.block, howMd: null, where: x.id });
  return out;
}

// visual_fit: none, or the kind of the lesson's main visual, with a one-line reason.
export function visualFitIssues(topic) {
  const f = topic.visual_fit;
  if (!f) return [];
  const out = [];
  if (!VISUAL_FIT.includes(f.kind)) out.push(`visual_fit "${f.kind}" is not one of ${VISUAL_FIT.join(', ')}`);
  if (!String(f.why || '').trim()) out.push('visual_fit has no reason');
  if (Array.isArray(topic.flow) || Array.isArray(topic.screens)) {
    const shown = flowVisuals(topic);
    const list = shown.map((x) => `${x.kind} (step ${x.step})`).join(', ');
    if (f.kind === 'none' && shown.length) out.push(`visual_fit is none, but the flow has pictures: ${list}`);
    if (f.kind !== 'none' && !shown.some((x) => x.kind === f.kind)) out.push(`visual_fit says ${f.kind}, but no step shows one (${shown.length ? `the steps show ${list}` : 'no step has a picture'}): name the kind of the lesson's main picture, or none with a reason`);
    return out;
  }
  const v = topic.answer ? topic.how?.visual : (topic.parts || []).flatMap((p) => p.beats.flatMap((b) => b.blocks.map((x) => x.block))).find((x) => ['diagram', 'visual'].includes(x.type));
  const actual = !v ? 'none' : v.type === 'diagram' ? v.kind : v.type === 'compare' ? 'compare' : 'widget';
  if (f.kind === 'none' && v) out.push(`visual_fit is none, but the lesson has a ${actual} visual`);
  if (f.kind !== 'none' && actual !== f.kind) out.push(`visual_fit says ${f.kind}, but the lesson's visual is ${actual}`);
  return out;
}

// The pictures in a flow lesson's steps, in order: { step (1-based), kind (a diagram kind, compare or widget), type }.
export function flowVisuals(topic) {
  if (Array.isArray(topic.screens)) {
    return topic.screens.flatMap((s, i) => (s?.blocks || []).filter((b) => ['diagram', 'compare', 'visual'].includes(b?.type))
      .map((b) => ({ step: i + 1, type: b.type, kind: b.type === 'diagram' ? b.kind : b.type === 'compare' ? 'compare' : 'widget' })));
  }
  return (topic.flow || []).flatMap((s, i) => {
    const b = s?.block;
    if (!b || !['diagram', 'compare', 'visual'].includes(b.type)) return [];
    return [{ step: i + 1, type: b.type, kind: b.type === 'diagram' ? b.kind : b.type === 'compare' ? 'compare' : 'widget' }];
  });
}
