// What "show all" hides, as notes a review render puts in place (tools/render-lesson.mjs --review, app batch 7 item 8).
//
// The learner panel reads a lesson rendered with every screen open. That view leaves out what only appears after the
// learner acts: an open turn's model answer, checklist and follow-up question; what each fault of a fault picture
// reveals; a picture's pause questions (as pauses); a screen's skip offer and its quick check; and each turn's answer
// and feedback. reviewNotes(topic) lists them, each with where it goes in the page and a label that says when the
// learner sees it, so a reader never reports as missing what the lesson does show.
//
// A note: { kind, label, when, screen (1-based, or null before the screens), anchors: [{ sel, place }], parts:
// [{ label?, md }], fallback?: [{ label?, md }] }. The page puts it at the first anchor it finds ('after', 'before' or
// 'end' of that element); with none it goes at the end of its screen, then of the lesson. `fallback` parts are added
// only when the note could not be put at its own anchor (the question it labels is not on the page).
// Pure data: no DOM, no file access (the caller reads topic.json).

export const REVIEW_KINDS = ['model-answer', 'checklist', 'follow-up', 'follow-up-answer', 'faults', 'pause', 'pause-note', 'skip', 'answer', 'task-feedback', 'cell-help'];

const LETTERS = 'ABCDEFGHIJ';
const q = (s) => JSON.stringify(String(s));
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const md = (x) => (Array.isArray(x) ? x.join('\n\n') : String(x ?? ''));
const has = (x) => (Array.isArray(x) ? x.length > 0 : x != null && String(x).trim() !== '');
const turnSel = (id) => `[data-turn=${q(id)}]`;
const listMd = (lines) => lines.map((l) => `- ${l}`).join('\n');

// The question as the learner reads it: its prompt and its choices (for a note whose question is not on the page).
export function questionParts(turn) {
  const s = turn.spec || {};
  const parts = [{ label: 'Question', md: md(turn.prompt_md) }];
  if (turn.form === 'pick' && Array.isArray(s.options)) parts.push({ label: 'Choices', md: listMd(s.options.map((o, i) => `${s.layout === 'chips' ? '' : `${LETTERS[i]}. `}${md(o.md)}`)) });
  if (turn.form === 'fill' && has(s.text)) parts.push({ label: 'To fill', md: `\`\`\`\n${s.text}\n\`\`\`` });
  if (turn.form === 'sort') parts.push({ label: 'To sort', md: listMd((s.items || []).map((x) => md(x.md))) + `\n\ninto: ${(s.buckets || []).map((b) => (isObj(b) ? b.label || b.md || b.id : b)).join(' / ')}` });
  if (turn.form === 'output' && has(s.code)) parts.push({ label: 'Code', md: `\`\`\`${s.lang || 'python'}\n${s.code}\n\`\`\`` });
  return parts;
}

// What the learner sees once a marked (or guessed) turn is answered: the right answer and the feedback on each choice.
export function answerParts(turn) {
  const s = turn.spec || {};
  const out = [];
  switch (turn.form) {
    case 'pick': {
      const opts = s.options || [];
      const name = (o, i) => `${s.layout === 'chips' ? '' : `${LETTERS[i]}. `}${md(o.md)}`;
      const right = opts.map((o, i) => [o, i]).filter(([o]) => o.correct);
      if (right.length) out.push({ label: right.length > 1 ? 'Right answers' : 'Right answer', md: right.map(([o, i]) => name(o, i)).join('; ') });
      const why = opts.map((o, i) => [o, i]).filter(([o]) => has(o.why_md));
      if (why.length) out.push({ label: 'Feedback on each choice (shown for the one picked)', md: listMd(why.map(([o, i]) => `**${name(o, i)}**: ${md(o.why_md)}`)) });
      break;
    }
    case 'number': {
      if (s.answer != null) out.push({ label: 'Right answer', md: `${s.answer}${s.unit ? ` ${s.unit}` : ''}${s.tolerance ? ` (± ${s.tolerance})` : ''}` });
      if ((s.common_wrong || []).length) out.push({ label: 'Feedback on a common wrong answer (shown when the learner gives it)', md: listMd(s.common_wrong.map((w) => `**${w.value}${s.unit ? ` ${s.unit}` : ''}**: ${md(w.why_md)}`)) });
      break;
    }
    case 'fill':
      out.push({ label: (s.blanks || []).length > 1 ? 'Right answers' : 'Right answer', md: listMd((s.blanks || []).map((b) => `Blank ${b.id}: **${b.answer}**${(b.accept || []).length ? ` (also accepted: ${b.accept.join(', ')})` : ''}`)) });
      break;
    case 'sort': {
      const buckets = (s.buckets || []).map((b, i) => (isObj(b) ? { id: b.id ?? i, label: b.label || b.md || String(b.id) } : { id: b, label: String(b) }));
      out.push({ label: 'Right sorting', md: buckets.map((b) => `**${b.label}**: ${(s.items || []).filter((x) => String(x.bucket) === String(b.id)).map((x) => md(x.md)).join('; ') || 'none'}`).join('\n\n') });
      const why = (s.items || []).filter((x) => has(x.why_md));
      if (why.length) out.push({ label: 'Feedback on each item (shown after checking)', md: listMd(why.map((x) => `**${md(x.md)}**: ${md(x.why_md)}`)) });
      break;
    }
    case 'order':
      out.push({ label: 'Right order', md: (s.items || []).map((x, i) => `${i + 1}. ${md(isObj(x) ? x.md : x)}`).join('\n') });
      break;
    case 'output':
      if (s.answer != null) out.push({ label: 'What it prints', md: `\`\`\`\n${s.answer}\n\`\`\`` });
      break;
    default:
      if (s.answer != null) out.push({ label: 'Right answer', md: md(s.answer) });
  }
  if (has(turn.explain_md)) out.push({ label: 'Then it says', md: md(turn.explain_md) });
  return out;
}

// The notes for an open turn ("write it, then check it yourself"): its checklist and model answer, then a follow-up
// question (pushback) asked only after the learner submits, with the follow-up's own model answer.
function openNotes(turn, screen, { carriedFrom = null } = {}) {
  const s = turn.spec || {};
  const at = [{ sel: turnSel(turn.id), place: 'after' }];
  const out = [];
  if ((s.rubric || []).length) out.push({ kind: 'checklist', label: 'CHECKLIST', when: 'shown after the learner submits; they tick what their answer covers', screen, anchors: at, parts: [{ md: listMd(s.rubric.map((r) => md(r.md))) }] });
  if (has(s.model_md)) out.push({ kind: 'model-answer', label: 'MODEL ANSWER', when: 'shown after the learner submits', screen, anchors: at, parts: [{ md: md(s.model_md) }] });
  const pb = s.pushback;
  if (isObj(pb) && has(pb.md)) {
    out.push({ kind: 'follow-up', label: 'FOLLOW-UP QUESTION', when: 'asked only after the learner submits: the interviewer pushes back', screen, anchors: at, parts: [{ md: md(pb.md) }] });
    if (has(pb.model_md)) out.push({ kind: 'follow-up-answer', label: 'FOLLOW-UP MODEL ANSWER', when: 'shown after the learner answers the follow-up', screen, anchors: at, parts: [{ md: md(pb.model_md) }] });
  }
  if (has(turn.explain_md)) out.push({ kind: 'answer', label: 'AFTER SUBMITTING', when: 'shown after the learner submits', screen, anchors: at, parts: [{ md: md(turn.explain_md) }] });
  return out;
}

function answerNote(turn, screen, guess, where) {
  if (turn.form === 'open') return openNotes(turn, screen);
  const parts = answerParts(turn);
  if (!parts.length) return [];
  const when = guess ? `shown after the learner locks in a guess or skips${where ? `, ${where}` : ''}; no marks` : `shown after the learner checks${where ? `, ${where}` : ''}`;
  return [{ kind: 'answer', label: 'ANSWER AND FEEDBACK', when, screen, anchors: [{ sel: turnSel(turn.id), place: 'after' }], parts }];
}

// A stepped picture's pauses: a label before each pause question (and its answer after it), or a pause note.
function pauseNotes(b, screen) {
  const out = [];
  for (const p of b.pauses || []) {
    const step = `before step ${p.before}`;
    if (isObj(p.turn)) {
      out.push({ kind: 'pause', label: 'PAUSE QUESTION', when: `the picture stops ${step} and asks this when the learner presses Next${p.guess ? '; a guess, no marks' : ''}`, screen,
        anchors: [{ sel: turnSel(p.turn.id), place: 'before' }, { sel: `#${cssId(b.id)}`, place: 'after' }], parts: [], fallback: questionParts(p.turn) });
      out.push(...answerNote(p.turn, screen, !!p.guess, `at the pause ${step}`).map((n) => ({ ...n, anchors: [...n.anchors, { sel: `#${cssId(b.id)}`, place: 'after' }] })));
    } else if (has(p.note_md)) {
      out.push({ kind: 'pause-note', label: 'PAUSE NOTE', when: `the picture stops ${step} and shows this when the learner presses Next`, screen, anchors: [{ sel: `#${cssId(b.id)}`, place: 'after' }], parts: [{ md: md(p.note_md) }] });
    }
  }
  return out;
}

// A fault picture (a sequence's spec.faults): what each fault shows once the learner picks it and plays the exchange.
function faultNotes(b, screen) {
  const f = b.spec?.faults;
  if (!isObj(f) || !(f.points || []).length) return [];
  const who = Object.fromEntries((b.spec.participants || []).map((p) => [p.id, p.label || p.id]));
  const msgs = b.spec.messages || [];
  const where = (pt) => {
    const after = pt.after ? `after message ${pt.after}${msgs[pt.after - 1]?.label ? `, “${msgs[pt.after - 1].label}”` : ''}` : 'before the first message';
    if (pt.kind === 'cut') return `cut between ${(pt.between || []).map((x) => who[x] || x).join(' and ')}, ${after}`;
    return `${pt.kind} at ${who[pt.at] || pt.at}, ${after}`;
  };
  const parts = f.points.map((pt) => ({ label: `${pt.label} (${where(pt)})`, md: `${pt.outcome ? `**Outcome: ${pt.outcome}.** ` : ''}${md(pt.md)}${(pt.skip || []).length ? ` *(${pt.skip.length > 1 ? `Messages ${pt.skip.join(', ')} never happen` : `Message ${pt.skip[0]} never happens`}: drawn faded.)*` : ''}` }));
  if (has(f.ok)) parts.push({ label: 'No fault', md: `**Outcome: ${f.ok}.**` });
  return [{ kind: 'faults', label: 'WHAT EACH FAULT REVEALS', when: `each shows only after the learner picks that fault${f.predict ? ', predicts the outcome' : ''} and plays the exchange`, screen,
    anchors: [{ sel: `#${cssId(b.id)}`, place: 'after' }], parts }];
}

function visualNotes(b, screen) {
  const tasks = (b.tasks || []).filter((t) => has(t.aha_md));
  if (!tasks.length) return [];
  return [{ kind: 'task-feedback', label: 'TASK FEEDBACK', when: 'each shows when the learner completes that task', screen, anchors: [{ sel: `#${cssId(b.id)}`, place: 'after' }],
    parts: tasks.map((t) => ({ label: md(t.prompt), md: md(t.aha_md) })) }];
}

function cellNotes(b, screen) {
  const parts = [];
  (b.hints || []).forEach((h, i) => parts.push({ label: `Hint ${i + 1} (after ${i + 1} failed run${i ? 's' : ''})`, md: md(h) }));
  if (has(b.solution)) parts.push({ label: 'Solution (after the check passes, or after the last hint and one more failed run)', md: `\`\`\`python\n${b.solution}\n\`\`\`` });
  if (has(b.success_md)) parts.push({ label: 'When it passes', md: md(b.success_md) });
  if (!parts.length) return [];
  return [{ kind: 'cell-help', label: 'CODE CELL HELP', when: 'shown as the learner runs the code', screen, anchors: [{ sel: `[data-cell=${q(b.id)}]`, place: 'after' }], parts }];
}

// The skip offer: a button on its screen (hidden in "show all"), a quick check, and the jump passing it offers.
function skipNote(sc, screens, screen) {
  const sk = sc.skip;
  if (!isObj(sk)) return [];
  const to = screens.findIndex((x) => x.id === sk.to);
  const parts = [{ label: 'The button', md: `“${sk.label || 'Know this already? Check and skip ahead'}”` }];
  if (isObj(sk.turn)) parts.push(...questionParts(sk.turn).map((p) => ({ ...p, label: `Quick check · ${p.label.toLowerCase()}` })), ...answerParts(sk.turn).map((p) => ({ ...p, label: `Quick check · ${p.label.charAt(0).toLowerCase()}${p.label.slice(1)}` })));
  parts.push({ label: 'Passing it offers', md: to >= 0 ? `Skip to screen ${to + 1}, “${screens[to].title}”${to > screen ? `; ${to === screen + 1 ? `screen ${to} folds` : `screens ${screen + 1}–${to} fold`}, and the learner can still open ${to === screen + 1 ? 'it' : 'them'}` : ''}.` : `A jump to ${sk.to}.` });
  const sec = `[data-screen=${q(sc.id)}]`;
  return [{ kind: 'skip', label: 'SKIP OFFER', when: 'a button on this screen, opened by the learner; not shown in show all', screen,
    anchors: [{ sel: `${sec} [data-testid="skip-offer"]`, place: 'after' }, { sel: `${sec} .sc-blocks`, place: 'before' }, ...(sc.turn?.id ? [{ sel: `${sec} ${turnSel(sc.turn.id)}`, place: 'before' }] : [])], parts }];
}

// An element id as a CSS selector (ids here are plain, but a digit first or a dot would break #id).
function cssId(id) { return String(id).replace(/[^A-Za-z0-9_-]/g, (c) => `\\${c}`).replace(/^(\d)/, '\\3$1 '); }

function blockNotes(b, screen) {
  if (!isObj(b)) return [];
  const out = [];
  if (b.type === 'diagram') {
    out.push(...pauseNotes(b, screen), ...faultNotes(b, screen));
    if (isObj(b.spec?.ask?.turn)) out.push(...answerNote(b.spec.ask.turn, screen, false));
  }
  if (b.type === 'visual') out.push(...visualNotes(b, screen));
  if (b.type === 'code_cell') out.push(...cellNotes(b, screen));
  return out;
}

export function reviewNotes(topic) {
  const out = [];
  for (const t of topic.recall || []) if (isObj(t) && t.type === 'turn') out.push(...answerNote(t, null, true, 'in the quick recall'));
  const screens = topic.screens || [];
  screens.forEach((sc, i) => {
    const n = i + 1;
    out.push(...skipNote(sc, screens, n));
    for (const b of sc.blocks || []) out.push(...blockNotes(isObj(b) && b.block ? b.block : b, n));
    if (isObj(sc.turn)) out.push(...answerNote(sc.turn, n, !!sc.guess));
    if (isObj(sc.then?.turn)) out.push(...answerNote(sc.then.turn, n, !!sc.then.guess));
  });
  // A flow lesson (hook, flow steps): the guess, each step's block and turn.
  if (!screens.length && Array.isArray(topic.flow)) {
    if (isObj(topic.hook?.guess)) out.push(...answerNote(topic.hook.guess, null, true));
    topic.flow.forEach((st, i) => {
      out.push(...blockNotes(st.block, i + 1));
      if (isObj(st.turn)) out.push(...answerNote(st.turn, i + 1, false));
    });
  }
  return out;
}
