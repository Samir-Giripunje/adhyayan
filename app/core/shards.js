// Things in boxes under named rules, for the shard-boxes widget (app/shard-boxes.js) and its gate (app/core/vstate.js):
// accounts on shards, slots on machines, words in buckets. A rule says which box holds which chip; a question names
// some chips and either asks the boxes that hold them or, when the program cannot work out where they are ("every"),
// all the boxes. Nothing here states which rule is good: that is for the lesson and the learner.

const KEYS = ['boxes', 'chips', 'rules', 'questions', 'box_word', 'chip_word', 'unit', 'limit', 'count_moves'];
const RULE_KEYS = ['id', 'label', 'how', 'holds', 'without', 'opens'];
const Q_KEYS = ['id', 'label', 'chips', 'every', 'opens'];
export const BOX_MAX = 8, CHIP_MAX = 24;

const text = (v) => (typeof v === 'string' || Number.isFinite(v) ? String(v).trim() : '');
const list = (v) => (Array.isArray(v) ? v : []);
export const listSay = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const short = (v, what, max) => {
  const s = text(v);
  if (!s || s.length > max) throw new Error(`${what} must be 1 to ${max} characters`);
  return s;
};
const opening = (v, what) => {
  if (v != null && v !== 'answered') throw new Error(`${what}: opens can only be "answered"`);
  return v;
};
const only = (o, keys, what) => {
  const extra = Object.keys(o).find((k) => !keys.includes(k));
  if (extra) throw new Error(`“${extra}” is not a setting of ${what} (it takes ${keys.join(', ')})`);
};
const unique = (ids, what) => {
  const twice = ids.find((n, i) => ids.indexOf(n) !== i);
  if (twice !== undefined) throw new Error(`${what} ${twice} is listed twice`);
};

export function shardParams(params = {}) {
  only(params, KEYS, 'shard-boxes');
  const boxWord = params.box_word == null ? 'shard' : short(params.box_word, 'box_word', 12);
  const chipWord = params.chip_word == null ? 'account' : short(params.chip_word, 'chip_word', 12);
  if (list(params.boxes).length < 2 || params.boxes.length > BOX_MAX) throw new Error(`boxes must be a list of 2 to ${BOX_MAX} names, such as ["1", "2", "3"]`);
  const boxes = params.boxes.map((b) => {
    const id = short(b?.id ?? b, 'a box name', 14);
    return { id, label: b?.label == null ? `${boxWord} ${id}` : short(b.label, 'a box label', 14), named: b?.label != null };
  });
  unique(boxes.map((b) => b.id), 'box');
  if (!list(params.chips).length || params.chips.length > CHIP_MAX) throw new Error(`chips must be a list of 1 to ${CHIP_MAX}, such as ["101", {"id": "105", "note": "Harbour"}]`);
  const chips = params.chips.map((c) => {
    const id = short(c?.id ?? c, 'a chip name', 10);
    if (c?.size != null && !(Number.isFinite(c.size) && c.size > 0)) throw new Error(`chip ${id}: size must be a number above 0`);
    return { id, label: c?.label == null ? id : short(c.label, `chip ${id}: label`, 10), note: c?.note == null ? '' : short(c.note, `chip ${id}: note`, 10), size: c?.size ?? null };
  });
  unique(chips.map((c) => c.id), 'chip');
  const sized = chips.some((c) => c.size != null);
  if (sized && chips.some((c) => c.size == null)) throw new Error('give a size to every chip or to none');
  const limit = params.limit ?? null;
  if (limit != null && !(Number.isFinite(limit) && limit > 0)) throw new Error('limit must be a number above 0');
  const boxIds = boxes.map((b) => b.id), chipIds = chips.map((c) => c.id);

  if (list(params.rules).length < 2 || params.rules.length > 6) throw new Error('rules must be a list of 2 to 6, each { label, holds: { box: [chips] } }');
  const rules = params.rules.map((r) => {
    only(r || {}, RULE_KEYS, 'a rule');
    const label = short(r?.label, 'a rule label', 28);
    const id = r.id == null ? label : short(r.id, 'a rule id', 28);
    const without = list(r.without).map(text);
    const unknown = without.find((b) => !boxIds.includes(b));
    if (unknown !== undefined) throw new Error(`rule ${label}: without names ${unknown}, which is not a box`);
    if (!r.holds || typeof r.holds !== 'object' || Array.isArray(r.holds)) throw new Error(`rule ${label}: holds must say which box holds which chips, such as {"${boxIds[0]}": ["${chipIds[0]}"]}`);
    const at = {};
    for (const [box, held] of Object.entries(r.holds)) {
      if (!boxIds.includes(box)) throw new Error(`rule ${label}: ${box} is not a box (${boxIds.join(', ')})`);
      if (!Array.isArray(held)) throw new Error(`rule ${label}: what ${box} holds must be a list`);
      for (const c of held.map(text)) {
        if (!chipIds.includes(c)) throw new Error(`rule ${label}: ${c} is not one of the chips`);
        if (at[c] !== undefined) throw new Error(`rule ${label}: ${c} stands in two places`);
        if (without.includes(box)) throw new Error(`rule ${label}: ${box} is left out by “without” and holds ${c}`);
        at[c] = box;
      }
    }
    const homeless = chipIds.find((c) => at[c] === undefined);
    if (homeless !== undefined) throw new Error(`rule ${label}: ${homeless} is in no box`);
    return { id, label, how: r.how == null ? '' : short(r.how, `rule ${label}: how`, 90), without, at, opens: opening(r.opens, `rule ${label}`) };
  });
  unique(rules.map((r) => r.id), 'rule');

  if (params.questions != null && (!Array.isArray(params.questions) || params.questions.length > 6)) throw new Error('questions must be a list of at most 6');
  const questions = list(params.questions).map((q) => {
    only(q || {}, Q_KEYS, 'a question');
    const id = short(q?.id, 'a question id', 20);
    const want = list(q.chips).map(text);
    const unknown = want.find((c) => !chipIds.includes(c));
    if (unknown !== undefined) throw new Error(`question ${id}: ${unknown} is not one of the chips`);
    unique(want, `question ${id}: chip`);
    if (!want.length && !q.every) throw new Error(`question ${id}: name its chips, or say "every": true`);
    return { id, label: short(q.label, `question ${id}: label`, 40), chips: chipIds.filter((c) => want.includes(c)), every: !!q.every, opens: opening(q.opens, `question ${id}`) };
  });
  unique(questions.map((q) => q.id), 'question');

  return {
    boxes, chips, rules, questions, boxWord, chipWord, sized, limit,
    unit: params.unit == null ? '' : short(params.unit, 'unit', 24), countMoves: !!params.count_moves,
  };
}

// ask: null, { q: question id } or { c: chip id }.
export const askKey = (ask) => (ask ? (ask.q ? `q:${ask.q}` : `c:${ask.c}`) : '');
export const ruleOf = (P, id) => P.rules.find((r) => r.id === id) || P.rules[0];

export function shardState(P, ruleId, ask) {
  const rule = ruleOf(P, ruleId);
  const there = P.boxes.filter((b) => !rule.without.includes(b.id));
  const holds = Object.fromEntries(P.boxes.map((b) => [b.id, P.chips.filter((c) => rule.at[c.id] === b.id)]));
  const load = Object.fromEntries(P.boxes.map((b) => [b.id, holds[b.id].reduce((n, c) => n + (c.size ?? 1), 0)]));
  const q = ask?.q ? P.questions.find((x) => x.id === ask.q) : null;
  const lit = q ? q.chips : ask?.c ? [ask.c] : [];
  const asked = q?.every ? there.map((b) => b.id) : there.map((b) => b.id).filter((b) => holds[b].some((c) => lit.includes(c.id)));
  const moved = P.chips.filter((c) => rule.at[c.id] !== P.rules[0].at[c.id]).map((c) => c.id);
  return { rule, there, holds, load, lit, asked, moved, question: q };
}

export function shardVars(P, ruleId, ask, tried = ask ? 1 : 0, seen = 1) {
  const s = shardState(P, ruleId, ask);
  const alone = s.lit.length > 0 && s.asked.every((b) => s.holds[b].every((c) => s.lit.includes(c.id)));
  return {
    rule: s.rule.id, question: ask?.q || '', chip: ask?.c || '', asked: s.asked.length, boxes: s.there.length,
    asked_all: s.asked.length === s.there.length ? 1 : 0, alone: alone ? 1 : 0, tried, seen, moved: s.moved.length,
    most: Math.max(...Object.values(s.load)), over: P.limit ? Object.values(s.load).filter((n) => n > P.limit).length : 0,
  };
}

// Every set of values the tasks can meet. tried: rules under which the present question has been shown; seen: rules shown.
export function shardReach(P) {
  const R = P.rules.length, out = [];
  const asks = [null, ...P.questions.map((q) => ({ q: q.id })), ...P.chips.map((c) => ({ c: c.id }))];
  P.rules.forEach((r, i) => {
    for (const ask of asks) {
      const base = shardVars(P, r.id, ask);
      for (let tried = ask ? 1 : 0; tried <= (ask ? R : 0); tried++) {
        for (let seen = Math.max(tried, i ? 2 : 1); seen <= R; seen++) out.push({ ...base, tried, seen });
      }
    }
  });
  return out;
}

const plural = (word, n) => (n === 1 ? word : /(s|x|ch|sh)$/.test(word) ? `${word}es` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`);
export const counted = (n, word) => `${n.toLocaleString('en-US')} ${plural(word, n)}`;
export const boxWords = plural;

// The box as it is said in a sentence: "shard 3", or the author's own label.
export const boxName = (P, id) => P.boxes.find((b) => b.id === id)?.label || id;
const chipName = (c) => (c.note ? `${c.label} (${c.note})` : c.label);

// What stands where under a rule, for a reader who cannot see the picture.
export function placedWords(P, ruleId) {
  const s = shardState(P, ruleId, null);
  return s.there.map((b) => {
    const held = s.holds[b.id];
    const load = P.sized ? `, ${s.load[b.id].toLocaleString('en-US')}${P.unit ? ` ${P.unit}` : ''}${P.limit && s.load[b.id] > P.limit ? ', over the limit' : ''}` : '';
    return `${b.label}: ${held.length ? held.map(chipName).join(', ') : 'nothing'}${load}.`;
  }).join(' ');
}

// What the question costs, in one sentence.
export function askedWords(P, ruleId, ask) {
  const s = shardState(P, ruleId, ask);
  if (!ask) return '';
  const names = s.asked.map((b) => boxName(P, b));
  if (ask.c) return `${P.chipWord[0].toUpperCase()}${P.chipWord.slice(1)} ${chipName(P.chips.find((c) => c.id === ask.c))} is on ${names[0]}: 1 of ${counted(s.there.length, P.boxWord)} is asked.`;
  const n = s.asked.length, all = s.there.length;
  const who = n === all && n > 1 ? `all ${counted(all, P.boxWord)}` : `${n} of ${counted(all, P.boxWord)}`;
  return `${s.question.label}: asks ${who}${n < all || n === 1 ? ` (${listSay(names)})` : ''}.`;
}

// The tool as words, for a reader without it (the tutor, a reviewer): every rule's placement and every question.
export function shardWords(params) {
  let P;
  try { P = shardParams(params); } catch { return ''; }
  const rules = P.rules.map((r) => `Under “${r.label}”: ${placedWords(P, r.id)}`).join(' ');
  const qs = P.questions.map((q) => `“${q.label}” (${q.every ? `every ${P.boxWord} is asked` : `the ${P.boxWord}s that hold ${q.chips.join(', ')} are asked`})`).join('; ');
  return `${counted(P.chips.length, P.chipWord)} in ${P.boxWord}s. The learner switches between the rules and the ${P.chipWord}s slide to their places; it starts with “${P.rules[0].label}”. ${rules}${qs ? ` Questions the learner can choose: ${qs}.` : ''}`;
}

// ── where everything is drawn ── one width of W units, a column for each box, the chips in rows inside it.
export const W = 640;
const GAP = 10, CGAP = 6, TOP = 80, HEAD = 32, FOOT = 28;
// narrow: for a place a few hundred px wide, drawn at its own size: the boxes go in rows of three (four boxes: two).
export function shardLayout(P, narrow = false) {
  const n = P.boxes.length;
  const per = !narrow || n <= 3 ? n : n === 4 ? 2 : n > 6 ? 4 : 3;
  const wide = narrow ? 400 : W;
  const bw = (wide - (per - 1) * GAP) / per;
  const two = P.chips.some((c) => c.note || c.size != null);
  const ch = two ? (narrow ? 40 : 46) : narrow ? 32 : 38;
  const want = Math.max(46, ...P.chips.map((c) => Math.max(c.label.length * 10, c.note.length * (narrow ? 6.5 : 7)) + (narrow ? 8 : 14)));
  const inner = bw - 10;
  const most = Math.max(...P.rules.map((r) => Math.max(...P.boxes.map((b) => P.chips.filter((c) => r.at[c.id] === b.id).length))));
  const cols = Math.max(1, Math.min(most, Math.floor((inner + CGAP) / (want + CGAP))));
  const cw = Math.min(100, (inner - (cols - 1) * CGAP) / cols);
  const rows = Math.max(narrow ? 1 : 2, ...P.rules.map((r) => Math.max(...P.boxes.map((b) => Math.ceil(P.chips.filter((c) => r.at[c.id] === b.id).length / cols)))));
  const bh = HEAD + rows * (ch + CGAP) + 4;
  const top = narrow ? 2 : TOP; // (no program over the boxes there, and no wires: the boxes asked are marked)
  const boxes = P.boxes.map((b, i) => { const x = (i % per) * (bw + GAP); return { ...b, x, y: top + Math.floor(i / per) * (bh + FOOT), w: bw, h: bh, mid: x + bw / 2 }; });
  // chips: chip id -> where its top left corner stands under this rule
  const at = (ruleId) => {
    const s = shardState(P, ruleId, null);
    const out = {};
    for (const b of boxes) {
      const held = s.holds[b.id];
      held.forEach((c, i) => {
        const row = Math.floor(i / cols), inRow = Math.min(cols, held.length - row * cols);
        const span = inRow * cw + (inRow - 1) * CGAP;
        out[c.id] = { x: b.mid - span / 2 + (i % cols) * (cw + CGAP), y: b.y + HEAD + row * (ch + CGAP) };
      });
    }
    return out;
  };
  return { W: wide, H: top + Math.ceil(n / per) * (bh + FOOT), TOP, bw, cw, ch, cols, rows, boxes, at };
}
