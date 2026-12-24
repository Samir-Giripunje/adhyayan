// What the panel of one step says (app/views/pages/about.js): a lesson, a task, a project or a unit's test. Pure: it reads a
// coursePath() result and never decides what the learner should do next.
import { tagOf, shapeOf, hrefOf } from './steps.js';
import { lessonLayout } from './lesson.js';
import { unmark } from './util.js';

export const VIEW_KEY = 'adhy.ui.v1';
// A step's stable key.
export const nodeKey = (n) => `${n.type}:${n.id}`;

// Topics that are done but have a question due for recall today: their panel says so.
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
    return { ...base, title: n.title, n: n.n, shape, unwritten, state: n.state, short: !!n.short };
  }
  if (n.type === 'project') return { ...base, title: n.title, shape: shapeOf(n), state: n.state };
  if (n.type === 'test') return { ...base, title: 'Unit test', shape: shapeOf(n), state: n.state };
  return { ...base, title: n.title, kind: n.kind, shape: shapeOf(n), state: n.state, anchor: n.at?.at === 'topic' ? n.at.id : null };
}

// Every step of the course by its key, each with its unit: { …, unitTitle, unitN }.
export function stepsOf(path, { formatOf = () => null, review = new Set() } = {}) {
  const out = {};
  path.levels.flatMap((l) => l.units).forEach((u, i) => { for (const x of u.nodes) { const s = viewNode(x, u, { formatOf, review }); out[x.type === 'test' ? `test:${u.id}` : s.key] = { ...s, unitTitle: u.title, unitN: i + 1 }; } });
  return out;
}

// Where a node opens: a written lesson, a task, or a unit test that is ready (`testHref`). Null when there is nothing
// to open yet (an unwritten lesson offers Generate instead).
export function openHref(node, courseId, testHref = null) {
  if (node.type === 'lesson') return node.unwritten ? null : `#/c/${courseId}/t/${node.id}`;
  if (node.type === 'test') return testHref;
  if (node.type === 'project') return hrefOf(node, courseId);
  return hrefOf(node, courseId);
}

// The drawer's main button, in plain words.
export function openLabel(node) {
  if (node.type === 'lesson') return node.state === 'done' ? 'Open lesson again' : node.state === 'current' ? 'Continue lesson' : 'Open lesson';
  if (node.type === 'test') return 'Start test';
  if (node.type === 'project') return node.state === 'done' ? 'Open your project' : 'Start the project';
  return node.state === 'done' ? 'Open task again' : 'Open task';
}

// The state in words (the drawer, screen readers). `ev` is the topic's learning state from the evidence log.
const DONE_WORDS = { practiced: 'Done · checked by practice', partial: 'Done · passed a test', proven: 'Done · passed a test', retained: 'Done · still remembered a week later', kept: 'Done · you knew it already' };
export function stateWords(node, ev = null) {
  if (node.type === 'lesson') {
    if (node.unwritten) return 'Not written yet';
    if (node.shape === 'review') return 'Due for recall · one quick question brings it back';
    if (node.state === 'done') return DONE_WORDS[ev] || 'Done';
    if (node.state === 'current') return 'You are here';
    return ev === 'learning' ? 'Started · not finished yet' : 'Not started';
  }
  if (node.type === 'project') return node.state === 'done' ? 'Finished' : node.state === 'later' ? 'Kept for later · open it any time' : 'Ready when you are';
  if (node.type === 'test') return { passed: 'Passed', taken: 'Taken · some lessons come back', todo: 'Opens after the last topic of this unit' }[node.state] || 'Not started';
  return { done: 'Done', skipped: 'Skipped · open it any time', waiting: 'Opens after its lesson', todo: 'Ready when you are' }[node.state] || 'Not started';
}

// The lesson's one-line answer, as a teaser: the first sentence of its "answer first" paragraph, without markdown.
export function stripMd(md) {
  return unmark(String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'))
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

