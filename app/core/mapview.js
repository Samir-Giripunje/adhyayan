// View-model helpers for the course map (Lamplight phase 2): the roadmap-style spine of levels and units, lessons
// fanned left and right off each unit, activities and the unit test as their own shapes, and the topic drawer.
// Pure: they read a coursePath() result and never decide what the learner should do next.
import { tagOf, shapeOf, hrefOf, hoursOf } from './steps.js';
import { lessonLayout } from './lesson.js';

export const VIEW_KEY = 'adhy.ui.v1';
export const PHONE_MAX = 760;

// A node's stable key: the same in the map, the outline and the step bar.
export const nodeKey = (n) => `${n.type}:${n.id}`;

// Map on desktop, outline on a phone, unless the learner picked one (a saved choice always wins).
export function defaultView(width, saved = null) {
  if (saved === 'map' || saved === 'outline') return saved;
  return width != null && width < PHONE_MAX ? 'outline' : 'map';
}

// Units that start open on the map. A small course shows everything; a big one opens the level you are in (or the
// last level once every topic is done) and folds the rest into one summary node per unit.
export const SMALL_COURSE = 6;
export function defaultOpen(path) {
  const units = path.levels.flatMap((l) => l.units);
  if (units.length <= SMALL_COURSE) return new Set(units.map((u) => u.id));
  const lv = path.levels.find((l) => l.current) || path.levels[path.levels.length - 1];
  return new Set((lv?.units || []).map((u) => u.id));
}

// Topics that are done but have a question due for recall today: they show violet "needs review" on the map.
export function reviewTopics(model, plan) {
  const due = new Set((plan?.items || []).filter((x) => x.kind === 'review').flatMap((x) => x.kcs || []));
  if (!due.size) return new Set();
  return new Set(Object.keys(model.info).filter((id) => (model.info[id].kcs || []).some((k) => due.has(k))));
}

function viewNode(n, unit, { formatOf, review }) {
  const base = { key: nodeKey(n), type: n.type, id: n.id, unit: unit.id, tag: tagOf(n, formatOf), min: n.min ? Math.max(1, Math.round(n.min)) : null };
  if (n.type === 'lesson') {
    const unwritten = !!n.unwritten && n.state !== 'done';
    const shape = n.state === 'done' && review.has(n.id) ? 'review' : shapeOf(n);
    return { ...base, title: n.title, n: n.n, shape, unwritten, state: n.state };
  }
  if (n.type === 'test') return { ...base, title: 'Unit test', shape: shapeOf(n), state: n.state };
  return { ...base, title: n.title, kind: n.kind, shape: shapeOf(n), state: n.state, anchor: n.at?.at === 'topic' ? n.at.id : null };
}

// Lessons with the activities that follow them, split into two columns: the first half on the left, the rest on the
// right, so the path still reads top to bottom, left then right. Everything that hangs off the unit itself (the unit
// test, a unit-wide task) goes on the spine below the unit.
export function splitUnit(nodes) {
  const clusters = [];
  const foot = [];
  for (const n of nodes) {
    if (n.type === 'lesson') clusters.push([n]);
    else if (n.type === 'activity' && n.anchor && clusters.length && clusters[clusters.length - 1][0].id === n.anchor) clusters[clusters.length - 1].push(n);
    else if (n.type === 'activity' && n.anchor && clusters.some((c) => c[0].id === n.anchor)) clusters.find((c) => c[0].id === n.anchor).push(n);
    else foot.push(n);
  }
  const half = Math.ceil(clusters.length / 2);
  return { left: clusters.slice(0, half).flat(), right: clusters.slice(half).flat(), foot };
}

// The whole map: levels → units, each with its left/right/foot nodes, its progress, and whether it is folded.
// `open`: the unit ids shown in full (defaultOpen() unless the learner opened or folded some).
export function mapModel(path, { formatOf = () => null, review = new Set(), open = null } = {}) {
  const shown = open || defaultOpen(path);
  let n = 0;
  const order = [];
  let current = null;
  const levels = path.levels.map((l) => {
    const units = l.units.map((u) => {
      n += 1;
      const nodes = u.nodes.filter((x) => !(x.type === 'activity' && x.state === 'off')).map((x) => viewNode(x, u, { formatOf, review }));
      const { left, right, foot } = splitUnit(nodes);
      const done = u.topics.filter((t) => t.state === 'done').length;
      const here = nodes.find((x) => x.shape === 'current');
      if (here && !current) current = here.key;
      const collapsed = !shown.has(u.id);
      const unit = { id: u.id, n, title: u.title, level: l.name, done, total: u.topics.length, hours: hoursOf(u.nodes), current: !!here, collapsed, left, right, foot, dots: nodes.map((x) => ({ key: x.key, shape: x.shape, type: x.type })) };
      order.push(`unit:${u.id}`);
      if (!collapsed) for (const x of [...left, ...right, ...foot]) order.push(x.key);
      return unit;
    });
    return { name: l.name, done: l.done, total: l.total, current: l.current, units, hours: hoursOf(l.units.flatMap((u) => u.nodes)) };
  });
  return { levels, order, current };
}

// Where a node opens: a written lesson, a task, or a unit test that is ready (`testHref`). Null when there is nothing
// to open yet (an unwritten lesson offers Generate instead).
export function openHref(node, courseId, testHref = null) {
  if (node.type === 'lesson') return node.unwritten ? null : `#/c/${courseId}/t/${node.id}`;
  if (node.type === 'test') return testHref;
  return hrefOf(node, courseId);
}

// The drawer's main button, in plain words.
export function openLabel(node) {
  if (node.type === 'lesson') return node.state === 'done' ? 'Open lesson again' : node.state === 'current' ? 'Continue lesson' : 'Open lesson';
  if (node.type === 'test') return 'Start test';
  return node.state === 'done' ? 'Open task again' : 'Open task';
}

// The state in words (the drawer, screen readers). `ev` is the topic's learning state from the evidence log.
const DONE_WORDS = { practiced: 'Done · checked by practice', partial: 'Done · passed a test', proven: 'Done · passed a test', retained: 'Done · still remembered a week later', kept: 'Done · you knew it already' };
export function stateWords(node, ev = null, { unitDone = false } = {}) {
  if (node.type === 'lesson') {
    if (node.unwritten) return 'Not written yet';
    if (node.shape === 'review') return 'Due for recall · one quick question brings it back';
    if (node.state === 'done') return DONE_WORDS[ev] || 'Done';
    if (node.state === 'current') return 'You are here';
    return ev === 'learning' ? 'Started · not finished yet' : 'Not started';
  }
  if (node.type === 'test' && node.state === 'todo' && unitDone) return 'Every topic is done · it comes up in your plan soon';
  if (node.type === 'test') return { passed: 'Passed', taken: 'Taken · a retest comes later', todo: 'Opens after the last topic of this unit' }[node.state] || 'Not started';
  return { done: 'Done', skipped: 'Skipped · open it any time', waiting: 'Opens after its lesson', todo: 'Ready when you are' }[node.state] || 'Not started';
}

// The lesson's one-line answer, as a teaser: the first sentence of its "answer first" paragraph, without markdown.
export function stripMd(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_)(.+?)\1/g, '$2')
    .replace(/^#+\s*/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
export function firstSentence(text, max = 220) {
  const m = /^(.+?[.!?])(\s|$)/.exec(text);
  const s = (m ? m[1] : text).trim();
  return s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : s;
}
export function answerLine(topic) {
  if (!topic || topic.status === 'stub') return null;
  let L = null;
  try { L = lessonLayout(topic); } catch { return null; }
  const md = L?.answer?.md || L?.answer?.block?.md;
  const text = stripMd(Array.isArray(md) ? md.join(' ') : md);
  return text ? firstSentence(text) : null;
}

// "What you'll learn": the topic's ideas in plain words (never their ids).
export const learnLines = (topic) => (topic?.kcs || []).map((k) => (typeof k === 'string' ? null : k.statement)).filter(Boolean);

// Sources a topic was written from that a learner can open: [{ title, href, site }]. A topic names an entry as
// "section/entry" or just "entry". A raw GitHub README links to its repository page, named after the repository.
const human = (slug) => { const t = String(slug).replace(/[-_]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
export function sourceHome(ref) {
  let u;
  try { u = new URL(ref); } catch { return null; }
  if (u.hostname === 'raw.githubusercontent.com') {
    const [owner, repo] = u.pathname.split('/').filter(Boolean);
    return owner && repo ? { href: `https://github.com/${owner}/${repo}`, site: human(repo) } : null;
  }
  return { href: ref, site: u.hostname.replace(/^www\./, '') };
}
export function sourceLinks(topic, sources) {
  const entries = sources?.entries || [];
  const out = [];
  for (const s of topic?.sources || []) {
    const src = entries.find((e) => e.id === s.source);
    if (!src || !/^https?:\/\//.test(src.ref || '')) continue;
    const home = sourceHome(src.ref);
    if (!home) continue;
    const [secId, entId] = String(s.entry || '').includes('/') ? String(s.entry).split('/') : [null, s.entry];
    const secs = src.sections || [];
    const sec = secId ? secs.find((x) => x.id === secId) : null;
    const pool = sec ? [sec, ...(sec.entries || [])] : secs.flatMap((x) => [x, ...(x.entries || [])]);
    const entry = pool.find((e) => e.id === entId) || sec;
    const title = entry?.title || src.title || home.site;
    if (out.some((o) => o.href === home.href && o.title === title)) continue;
    out.push({ title, site: home.site, href: home.href });
  }
  return out.slice(0, 6);
}

// Steps that turned done since this learner last saw the course: they get the "step done" moment once.
// `prev` null (first visit) → none, so a returning learner is not greeted by a burst of old ticks.
export function freshlyDone(prev, now) {
  if (!Array.isArray(prev)) return [];
  const seen = new Set(prev);
  return now.filter((k) => !seen.has(k));
}

// Every done step on the path, by key (lessons, tasks and passed unit tests).
export function doneKeys(path) {
  return path.levels.flatMap((l) => l.units.flatMap((u) => u.nodes.filter((n) => shapeOf(n) === 'done').map(nodeKey)));
}

// Zoom: a few fixed steps, so text stays crisp.
export const ZOOMS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3];
export function stepZoom(z, dir) {
  if (dir > 0) return ZOOMS.find((x) => x > z + 1e-6) ?? ZOOMS[ZOOMS.length - 1];
  return [...ZOOMS].reverse().find((x) => x < z - 1e-6) ?? ZOOMS[0];
}
// The largest zoom step at which something `w × h` (at zoom 1) fits a `vw × vh` box; at least the smallest step.
export function fitZoom(w, h, vw, vh) {
  const best = ZOOMS.filter((z) => w * z <= vw && (h == null || h * z <= vh));
  return best.length ? Math.min(1, best[best.length - 1]) : ZOOMS[0];
}
