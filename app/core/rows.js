// Records in their order, for the rows widget (app/rows.js) and its gate (app/core/vstate.js): a list, a table in key order,
// an index, the partitions of a log, the places of a filter. A lesson names the buttons (acts); this file says what each
// does: a read that lights and counts what it touches, a walk one row at a time, a row put in or taken out, a mark moved,
// places filled. What the learner pressed is a plain list of act ids, and the whole state is made again from it. It states
// no rule: what a count means is the lesson's to say.

const KEYS = ['lists', 'marks', 'acts', 'columns', 'sorted_by', 'places', 'lie', 'first', 'row_word'];
const LIST_KEYS = ['id', 'label', 'columns', 'sorted_by', 'places', 'rows'];
const ROW_KEYS = ['id', 'cells', 'count', 'more', 'tone', 'full', 'opens'];
const NEW_KEYS = [...ROW_KEYS, 'list', 'say'];
const MARK_KEYS = ['id', 'list', 'after', 'label', 'holds'];
const ACT_KEYS = ['id', 'label', 'do', 'say', 'done', 'needs', 'pick', 'opens', 'list', 'skip', 'take', 'after', 'find', 'rows', 'tag', 'keep', 'to', 'at', 'one_by_one', 'row', 'mark', 'mark_label'];
const DOES = ['read', 'walk', 'insert', 'remove', 'move', 'fill'];
const TONES = ['watch', 'compared', 'grey', 'wrong'];
export const LIST_MAX = 4, ROW_MAX = 24, ACT_MAX = 8;

const text = (v) => (typeof v === 'string' || Number.isFinite(v) ? String(v) : '');
const short = (v, what, max, { empty = false } = {}) => {
  const s = text(v).trim();
  if ((!s && !empty) || s.length > max) throw new Error(`${what} must be ${empty ? 'at most' : '1 to'} ${max} characters`);
  return s;
};
const only = (o, keys, what) => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`${what} must be an object`);
  const extra = Object.keys(o).find((k) => !keys.includes(k));
  if (extra) throw new Error(`“${extra}” is not a setting of ${what} (it takes ${keys.join(', ')})`);
};
const whole = (v, what, min = 0) => { if (!Number.isInteger(v) || v < min) throw new Error(`${what} must be a whole number of ${min} or more`); return v; };
const unique = (ids, what) => { const twice = ids.find((n, i) => ids.indexOf(n) !== i); if (twice !== undefined) throw new Error(`${what} ${twice} is listed twice`); };
const opens = (o, what) => { if (o.opens != null && o.opens !== 'answered') throw new Error(`${what}: opens can only be "answered"`); return o.opens; };
export const plural = (n, word) => `${n.toLocaleString('en-US')} ${n === 1 ? word : `${word}s`}`;
const verb = (n, word) => (n === 1 ? `${word}es` : word);

function rowOf(r, keys = ROW_KEYS) {
  only(r, keys, 'a row');
  const id = short(r.id, 'a row id', 30);
  if (!Array.isArray(r.cells) || !r.cells.length || r.cells.length > 4) throw new Error(`row ${id}: cells must be a list of 1 to 4 words, such as ["event 18"]`);
  if (r.tone != null && !TONES.includes(r.tone)) throw new Error(`row ${id}: tone is one of ${TONES.join(', ')}`);
  return { id, cells: r.cells.map((c) => short(c, `row ${id}: a cell`, 40, { empty: true })), count: r.count == null ? null : whole(r.count, `row ${id}: count`, 1), more: !!r.more, tone: r.tone || '', full: !!r.full, opens: opens(r, `row ${id}`) };
}
// how many records a row stands for: "more" rows that give no count are not counted
export const records = (row) => row.count ?? (row.more ? 0 : 1);

export function rowsParams(params = {}) {
  only(params, KEYS, 'rows');
  if (!Array.isArray(params.lists) || !params.lists.length || params.lists.length > LIST_MAX) throw new Error(`lists must be 1 to ${LIST_MAX}, each { rows: [{ id, cells }] }`);
  const lie = !!params.lie;
  const P = { lie, word: params.row_word == null ? (lie ? 'place' : 'row') : short(params.row_word, 'row_word', 14) };
  // places side by side are numbered from 0 (a filter's bits); `first: 1` for places one counts (ten places on a server)
  if (params.first != null && (!lie || ![0, 1].includes(params.first))) throw new Error('first is 0 or 1, the number of the first place, and goes with lie');
  P.first = params.first ?? 0;
  P.lists = params.lists.map((l, i) => {
    only(l, LIST_KEYS, 'a list');
    const id = l.id == null ? `list${i + 1}` : short(l.id, 'a list id', 20);
    if (!Array.isArray(l.rows)) throw new Error(`list ${id}: rows must be a list (it may be empty)`);
    const columns = l.columns ?? params.columns;
    if (columns != null && (!Array.isArray(columns) || !columns.length || columns.length > 4)) throw new Error('columns must be a list of 1 to 4 names');
    const sorted = l.sorted_by ?? params.sorted_by;
    const bad = (Array.isArray(sorted) ? sorted : sorted ? [sorted] : []).find((c) => !(columns || []).includes(c));
    if (bad) throw new Error(`sorted_by names ${bad}, which is not one of the columns`);
    return { id, label: l.label == null ? '' : short(l.label, `list ${id}: label`, 24), columns: columns || null, sorted: sorted ? [sorted].flat() : [], places: !!(l.places ?? params.places), rows: l.rows.map((r) => rowOf(r)) };
  });
  unique(P.lists.map((l) => l.id), 'list');
  const listOf = (id, what) => {
    if (id == null) return P.lists[0];
    const l = P.lists.find((x) => x.id === id);
    if (!l) throw new Error(`${what}: ${id} is not one of the lists`);
    return l;
  };
  const all = P.lists.flatMap((l) => l.rows);

  P.marks = (params.marks || []).map((m) => {
    only(m, MARK_KEYS, 'a mark');
    const id = short(m.id, 'a mark id', 20);
    const l = listOf(m.list, `mark ${id}`);
    if (m.after != null && !l.rows.some((r) => r.id === m.after)) throw new Error(`mark ${id}: after names ${m.after}, which is not a row of its list`);
    if (!['place', 'row'].includes(m.holds)) throw new Error(`mark ${id}: holds is "place" (it stays after so many records) or "row" (it stays after that row)`);
    const at = m.after == null ? 0 : l.rows.slice(0, l.rows.findIndex((r) => r.id === m.after) + 1).reduce((n, r) => n + records(r), 0);
    return { id, list: l.id, after: m.after ?? null, place: at, label: short(m.label, `mark ${id}: label`, 40), holds: m.holds };
  });
  unique(P.marks.map((m) => m.id), 'mark');

  if (params.acts != null && (!Array.isArray(params.acts) || params.acts.length > ACT_MAX)) throw new Error(`acts must be a list of at most ${ACT_MAX} buttons`);
  const extraRows = [];
  P.acts = (params.acts || []).map((a) => {
    only(a, ACT_KEYS, 'an act');
    const id = short(a.id, 'an act id', 20);
    const what = `act ${id}`;
    if (!DOES.includes(a.do)) throw new Error(`${what}: do is one of ${DOES.join(', ')}`);
    const out = { id, do: a.do, done: !!a.done, needs: a.needs ?? null, pick: a.pick == null ? null : short(a.pick, `${what}: pick`, 20), say: a.say == null ? '' : short(a.say, `${what}: say`, 200), opens: opens(a, what), tag: a.tag == null ? '' : short(a.tag, `${what}: tag`, 12), label: a.label == null ? '' : short(a.label, `${what}: label`, 36) };
    if (!out.done && !out.label) throw new Error(`${what}: give it a label, the words on its button`);
    if (['read', 'walk', 'insert'].includes(a.do)) out.list = listOf(a.list, what).id;
    const list = P.lists.find((l) => l.id === out.list);
    if (a.do === 'read') {
      const given = ['skip', 'find', 'rows'].filter((k) => a[k] != null);
      if (a.take != null) out.take = whole(a.take, `${what}: take`, 1);
      if (a.skip != null) out.skip = whole(a.skip, `${what}: skip`);
      if (a.after != null) {
        if (!P.marks.some((m) => m.id === a.after && m.list === out.list) && !list.rows.some((r) => r.id === a.after)) throw new Error(`${what}: after names ${a.after}, which is not a mark or a row of its list`);
        out.after = a.after;
      }
      if (a.find != null) {
        if (!list.columns) throw new Error(`${what}: find needs columns`);
        const bad = Object.keys(a.find).find((c) => !list.columns.includes(c));
        if (bad) throw new Error(`${what}: find names ${bad}, which is not one of the columns`);
        out.find = Object.fromEntries(Object.entries(a.find).map(([k, v]) => [k, [v].flat().map(String)]));
      }
      if (a.rows != null) {
        const bad = [a.rows].flat().find((r) => !list.rows.some((x) => x.id === r));
        if (bad !== undefined) throw new Error(`${what}: ${bad} is not a row of its list`);
        out.rows = [a.rows].flat();
      }
      if (given.length > 1 || (!given.length && out.take == null)) throw new Error(`${what}: say what is read: skip and take, after and take, find, or rows`);
      if ((out.skip != null || out.after != null) && out.take == null && !out.find) throw new Error(`${what}: give take, the number read`);
    }
    if (a.do === 'walk') {
      if (a.to != null && !list.rows.some((r) => r.id === a.to)) throw new Error(`${what}: to names ${a.to}, which is not a row of its list`);
      out.to = a.to ?? null;
    }
    if (a.keep != null) {
      only(a.keep, ['n', 'largest', 'smallest', 'if', 'label'], `${what}: keep`);
      const col = a.keep.largest ?? a.keep.smallest;
      const test = a.keep.if || {};
      const bad = [col, ...Object.keys(test)].find((c) => !(list?.columns || []).includes(c));
      if (bad) throw new Error(`${what}: keep names ${bad}, which is not one of the columns`);
      out.keep = { n: whole(a.keep.n, `${what}: keep.n`, 1), col, down: a.keep.largest != null, test: Object.fromEntries(Object.entries(test).map(([k, v]) => [k, String(v)])), label: short(a.keep.label, `${what}: keep.label`, 40) };
    }
    if (a.do === 'insert') {
      out.at = a.at ?? 'end';
      if (!['top', 'end'].includes(out.at) && !list.rows.some((r) => r.id === out.at)) throw new Error(`${what}: at is "top", "end" or a row id`);
      if (!Array.isArray(a.rows) || !a.rows.length) throw new Error(`${what}: rows must be the records it puts in`);
      out.one = !!a.one_by_one;
      out.rows = a.rows.map((r) => {
        const row = rowOf(r, NEW_KEYS);
        row.list = listOf(r.list ?? out.list, what).id;
        row.say = r.say == null ? '' : short(r.say, `row ${row.id}: say`, 200);
        return row;
      });
      extraRows.push(...out.rows);
    }
    if (a.do === 'remove') {
      if (!all.some((r) => r.id === a.row)) throw new Error(`${what}: row must name a row`);
      out.row = a.row;
    }
    if (a.do === 'move') {
      const m = P.marks.find((x) => x.id === a.mark);
      if (!m) throw new Error(`${what}: mark must name a mark`);
      if (a.after != null && !P.lists.find((l) => l.id === m.list).rows.some((r) => r.id === a.after)) throw new Error(`${what}: after must be a row of the mark’s list`);
      out.mark = a.mark;
      out.to = a.after ?? null;
      out.markLabel = a.mark_label == null ? '' : short(a.mark_label, `${what}: mark_label`, 40); // what the line says once it stands there
    }
    if (a.do === 'fill') {
      const bad = [a.rows || []].flat().find((r) => !all.some((x) => x.id === r));
      if (!a.rows || bad !== undefined) throw new Error(`${what}: rows must name the places it fills`);
      out.rows = [a.rows].flat();
    }
    return out;
  });
  unique(P.acts.map((a) => a.id), 'act');
  const unknown = P.acts.find((a) => a.needs != null && !P.acts.some((x) => x.id === a.needs || x.pick === a.needs));
  if (unknown) throw new Error(`act ${unknown.id}: needs names ${unknown.needs}, which is neither an act nor a pick`);
  unique([...all, ...extraRows].map((r) => r.id), 'row');
  if (all.length + extraRows.length > ROW_MAX) throw new Error(`at most ${ROW_MAX} rows in all, counting those that are put in (one line may stand for many records: give it a count)`);
  return P;
}

// ── what has been done ─────────────────────────────────────────────────────────────────────────────────────────────
// log: the ids of the buttons pressed, in order. The lesson's "done" acts come before them.
// a record that waits for the answer stands as "?": nothing reads it yet, and it still counts among the records
const hide = (r, hidden) => (hidden.has(r.id) ? { ...r, cells: r.cells.map(() => '?'), count: records(r), more: true, full: false, hidden: true } : r);
const start = (P, hidden) => ({
  hidden,
  lists: P.lists.map((l) => ({ ...l, rows: l.rows.map((r) => hide({ ...r }, hidden)) })),
  marks: P.marks.map((m) => ({ ...m })),
  tags: {},      // row id → [tags of reads that name one]
  seen: {},      // row id → 'found' | 'looked at' | 'asked' | 'read' | 'here' (the latest read without a name)
  lit: {},       // row id → 1: touched by the latest read
  fresh: {},     // row id → 1: just put in
  walked: {},    // act id → rows walked
  poured: {},    // act id → rows put in
  did: {}, kept: null, says: null, counts: { looked: 0, found: 0, empty: 0 }, last: '',
});

const all = (s) => s.lists.flatMap((l) => l.rows);
const listIn = (s, id) => s.lists.find((l) => l.id === id);
// the records before a row and through it: where it stands, for one line that may hold many
export function places(list) {
  let n = 0;
  return Object.fromEntries(list.rows.map((r) => { const from = n + 1; n += records(r); return [r.id, [from, n]]; }));
}
// the row a mark stands under now (null: above the first)
export function markAt(s, m) {
  const rows = listIn(s, m.list).rows;
  if (m.holds === 'row') return rows.some((r) => r.id === m.after) ? m.after : null;
  let n = 0, last = null;
  for (const r of rows) { if (n >= m.place) break; n += records(r); last = r.id; }
  return last;
}
const readable = (rows) => rows.filter((r) => !r.more);

// which rows a read touches, and which of them answer it
function reach(s, P, a) {
  const list = listIn(s, a.list);
  let rows = list.rows;
  if (a.after != null) {
    const m = s.marks.find((x) => x.id === a.after);
    const id = m ? markAt(s, m) : a.after;
    rows = rows.slice(id == null ? 0 : rows.findIndex((r) => r.id === id) + 1);
  }
  if (a.rows) return { list, hit: list.rows.filter((r) => a.rows.includes(r.id)), match: null, n: null };
  if (a.find) {
    const test = (r, col) => a.find[col].includes(r.cells[list.columns.indexOf(col)]);
    const match = (r) => Object.keys(a.find).every((c) => test(r, c));
    const usable = readable(rows);
    // the columns it is sorted by, as far as the question names them: the read can jump to where they begin
    const lead = [];
    for (const c of list.sorted) { if (!a.find[c]) break; lead.push(c); }
    if (!lead.length) return { list, hit: usable, match: usable.filter(match), n: null };
    const inBlock = (r) => lead.every((c) => test(r, c));
    const from = usable.findIndex(inBlock);
    if (from < 0) return { list, hit: usable.slice(0, 1), match: [], n: null };
    let to = from;
    while (to < usable.length && inBlock(usable[to])) to += 1;
    const hit = usable.slice(from, to + 1); // one more: the line that says the block is over
    return { list, hit, match: hit.filter(match), n: null };
  }
  // by place: skip so many records, then take so many
  const skip = a.skip ?? 0;
  let at = 0, left = a.take, from = null, to = null;
  const hit = [];
  const counted = [];
  for (const r of rows) {
    const n = records(r);
    const first = at + 1, end = at + n;
    at = end;
    if (r.more || end <= skip || left <= 0) continue;
    const k = Math.min(n, left, end - skip);
    left -= k;
    hit.push(r);
    counted.push(k);
    from ??= Math.max(first, skip + 1);
    to = Math.max(first, skip + 1) + k - 1;
  }
  return { list, hit, match: null, n: counted.reduce((x, y) => x + y, 0), from, to };
}

// the newest few (largest, smallest) among the rows read so far
function keepOf(P, list, a, rows) {
  if (!a.keep) return null;
  const col = (r, c) => r.cells[list.columns.indexOf(c)];
  const ok = rows.filter((r) => Object.entries(a.keep.test).every(([c, v]) => col(r, c) === v));
  const cmp = (x, y) => col(x, a.keep.col).localeCompare(col(y, a.keep.col), 'en', { numeric: true }) * (a.keep.down ? -1 : 1);
  return { label: a.keep.label, ids: [...ok].sort(cmp).slice(0, a.keep.n).map((r) => r.cells[0]) };
}

function walkable(s, a) {
  const list = listIn(s, a.list);
  const rows = readable(list.rows);
  const end = a.to == null ? rows.length : rows.findIndex((r) => r.id === a.to) + 1;
  return rows.slice(0, end);
}

// Can this act be pressed now? (Not whether it waits for an answer: the screen knows that.)
export function canDo(P, s, a) {
  if (a.needs && !P.acts.some((x) => (x.id === a.needs || x.pick === a.needs) && s.did[x.id])) return false;
  if (a.pick && P.acts.some((x) => x !== a && x.pick === a.pick && s.did[x.id])) return false; // one of them only, until Start again
  if (a.do === 'insert') return (s.poured[a.id] || 0) < (a.one ? a.rows.length : 1);
  if (a.do === 'remove') return all(s).some((r) => r.id === a.row);
  if (a.do === 'move') return !s.did[a.id];
  if (a.do === 'fill') return all(s).some((r) => a.rows.includes(r.id) && !r.full);
  if (a.do === 'walk') return (s.walked[a.id] || 0) < walkable(s, a).length;
  return true;
}

function doAct(P, s, a) {
  s.did[a.id] = true;
  s.last = a.id;
  s.fresh = {};
  s.lit = {};
  if (a.do === 'read') {
    const { list, hit, match, n, from, to } = reach(s, P, a);
    s.seen = {};
    if (a.tag) for (const id of Object.keys(s.tags)) s.tags[id] = s.tags[id].filter((t) => t !== a.tag); // asked again, not a third time
    for (const r of hit) {
      s.lit[r.id] = 1;
      if (a.tag) s.tags[r.id] = [...(s.tags[r.id] || []), a.tag];
      else s.seen[r.id] = match ? (match.includes(r) ? 'found' : 'looked at') : P.lie ? 'asked' : 'read';
    }
    const total = list.rows.reduce((t, r) => t + records(r), 0);
    const looked = n ?? hit.reduce((t, r) => t + records(r), 0);
    s.counts = { looked, found: match ? match.length : looked, empty: P.lie ? hit.filter((r) => !r.full).length : 0 };
    s.kept = keepOf(P, list, a, hit) || s.kept;
    if (match) s.says = { head: `${plural(looked, P.word)} looked at, of ${total}. ${match.length} ${verb(match.length, 'match')}.`, say: a.say };
    else if (a.rows) s.says = { head: P.lie ? `${plural(looked, P.word)} looked at: ${looked - s.counts.empty} marked, ${s.counts.empty} empty.` : `${plural(looked, P.word)} looked at.`, say: a.say };
    else s.says = { head: `${plural(looked, P.word)} returned${list.places && from != null ? `: places ${from} to ${to}` : ''}.`, say: a.say };
  }
  if (a.do === 'walk') {
    const rows = walkable(s, a);
    const n = (s.walked[a.id] || 0) + 1;
    s.walked[a.id] = n;
    s.seen = {};
    rows.slice(0, n).forEach((r, i) => { s.seen[r.id] = i === n - 1 ? 'here' : 'read'; });
    s.lit = { [rows[n - 1].id]: 1 };
    const list = listIn(s, a.list);
    const looked = rows.slice(0, n).reduce((t, r) => t + records(r), 0);
    s.counts = { looked, found: looked, empty: 0 };
    s.kept = keepOf(P, list, a, rows.slice(0, n)) || s.kept;
    s.says = { head: `${plural(looked, P.word)} looked at, of ${list.rows.reduce((t, r) => t + records(r), 0)}.`, say: a.say };
  }
  if (a.do === 'insert') {
    const done = s.poured[a.id] || 0;
    const put = a.one ? a.rows.slice(done, done + 1) : a.rows;
    s.poured[a.id] = done + put.length;
    const atTop = {}; // how many of these already stand at the top of a list, so that they keep their order
    for (const row of put) {
      const list = listIn(s, row.list);
      const r = hide({ ...row }, s.hidden);
      let i = list.rows.findIndex((x) => x.id === a.at); // before that row
      if (a.at === 'top') { i = atTop[list.id] ?? 0; atTop[list.id] = i + 1; }
      else if (i < 0) i = list.rows.length - (list.rows.at(-1)?.more ? 1 : 0); // the end of what is there, before "later"
      list.rows.splice(i, 0, r);
      s.fresh[r.id] = 1;
    }
    const n = put.reduce((t, r) => t + records(r), 0);
    s.says = { head: `${plural(n, P.word)} put in.`, say: (a.one && put[0].say) || a.say };
  }
  if (a.do === 'remove') {
    const list = s.lists.find((l) => l.rows.some((r) => r.id === a.row));
    const gone = list.rows.find((r) => r.id === a.row);
    list.rows = list.rows.filter((r) => r !== gone);
    s.says = { head: `${plural(records(gone), P.word)} taken out.`, say: a.say };
  }
  if (a.do === 'move') {
    const m = s.marks.find((x) => x.id === a.mark);
    m.after = a.to;
    const rows = listIn(s, m.list).rows;
    m.place = a.to == null ? 0 : rows.slice(0, rows.findIndex((r) => r.id === a.to) + 1).reduce((t, r) => t + records(r), 0);
    m.label = a.markLabel || m.label;
    s.says = { head: `${m.label}.`, say: a.say }; // the line's own words, where it now stands
  }
  if (a.do === 'fill') {
    for (const r of all(s)) if (a.rows.includes(r.id)) { r.full = true; s.lit[r.id] = 1; }
    s.seen = {};
    s.says = { head: `${plural(a.rows.length, P.word)} marked.`, say: a.say };
  }
}

// Once two named reads have happened, a record returned by both says so, and one passed over (it lies before something
// that was returned, and none returned it) says so too.
function faults(s) {
  const names = new Set(Object.values(s.tags).flat());
  const out = { twice: new Set(), missed: new Set() };
  if (names.size < 2) return out;
  for (const list of s.lists) {
    let last = -1;
    list.rows.forEach((r, i) => { if (s.tags[r.id]?.length) last = i; });
    list.rows.forEach((r, i) => {
      const n = s.tags[r.id]?.length || 0;
      if (n > 1) out.twice.add(r.id);
      else if (!n && !r.more && i < last) out.missed.add(r.id);
    });
  }
  return out;
}

// hidden: the ids of the records that still wait for the screen's question
export function rowsState(P, log = [], hidden = new Set()) {
  const s = start(P, hidden);
  for (const a of P.acts) if (a.done) doAct(P, s, a);
  for (const id of log) {
    const a = P.acts.find((x) => x.id === id);
    if (a && !a.done && canDo(P, s, a)) doAct(P, s, a);
  }
  const f = faults(s);
  s.twice = f.twice;
  s.missed = f.missed;
  return s;
}

export function rowsVars(P, s) {
  const count = (set) => all(s).filter((r) => set.has(r.id)).reduce((t, r) => t + records(r), 0);
  return {
    last: s.last, ...s.counts, twice: count(s.twice), missed: count(s.missed), rows: all(s).reduce((t, r) => t + records(r), 0),
    ...Object.fromEntries(P.acts.filter((a) => !a.done).map((a) => [`did_${a.id}`, s.did[a.id] ? 1 : 0])),
  };
}

// Every state the buttons allow, for the gate: can each task be done?
export function rowsReach(P, max = 2000) {
  const seen = new Map();
  const queue = [[]];
  while (queue.length && seen.size < max) {
    const log = queue.shift();
    const s = rowsState(P, log);
    const vars = rowsVars(P, s);
    const key = JSON.stringify([vars, s.walked, s.poured, s.lists.map((l) => l.rows.map((r) => `${r.id}${r.full ? '*' : ''}`)), s.marks.map((m) => m.after)]);
    if (seen.has(key)) continue;
    seen.set(key, vars);
    for (const a of P.acts) if (!a.done && canDo(P, s, a)) queue.push([...log, a.id]);
  }
  return [...seen.values()];
}

// ── in words ───────────────────────────────────────────────────────────────────────────────────────────────────────
const nameOf = (P, r, list) => {
  const body = P.lie ? `${r.full ? 'marked' : 'empty'}` : (list.columns ? r.cells.map((c, i) => `${list.columns[i] || ''} ${c}`.trim()).join(', ') : r.cells.join(', '));
  return body || 'empty';
};
export function rowsSaid(P, s) {
  const out = [];
  for (const list of s.lists) {
    const at = places(list);
    const marks = s.marks.filter((m) => m.list === list.id).map((m) => ({ m, after: markAt(s, m) }));
    const line = (r, i) => {
      if (r.hidden) return 'one not shown yet';
      const tags = [...(s.tags[r.id] || []), s.seen[r.id], s.twice.has(r.id) && 'returned twice', s.missed.has(r.id) && 'not seen'].filter(Boolean);
      const where = P.lie ? `${P.word} ${i + P.first}: ` : list.places && !r.more ? `${at[r.id][0] === at[r.id][1] ? at[r.id][0] : `${at[r.id][0]} to ${at[r.id][1]}`}: ` : '';
      return `${where}${nameOf(P, r, list)}${tags.length ? ` (${tags.join(', ')})` : ''}`;
    };
    const bits = marks.filter((x) => x.after == null).map((x) => x.m.label);
    list.rows.forEach((r, i) => { bits.push(line(r, i)); marks.filter((x) => x.after === r.id).forEach((x) => bits.push(x.m.label)); });
    out.push(`${list.label ? `${list.label}: ` : ''}${bits.length ? bits.join('; ') : 'nothing yet'}.`);
  }
  if (s.kept) out.push(`${s.kept.label}: ${s.kept.ids.join(', ') || 'none'}.`);
  return out;
}

// How many lines the tool can come to hold at its fullest, so that its size is chosen once and never jumps: the lines
// of its longest list, with every row that can be put in, its marks, and a line each for its name and its column names.
export function rowsLines(P) {
  const put = P.acts.filter((a) => a.do === 'insert').flatMap((a) => a.rows);
  return Math.max(...P.lists.map((l) => l.rows.length + put.filter((r) => r.list === l.id).length + P.marks.filter((m) => m.list === l.id).length + (l.label ? 1 : 0) + (l.columns ? 1 : 0)));
}
// how many differently named reads there are: a row can carry that many chips, and "twice" once there are two
export const rowsTags = (P) => new Set(P.acts.map((a) => a.tag).filter(Boolean)).size;

// What the tool holds, for Diya and the writer's checks.
export function rowsWords(params) {
  let P;
  try { P = rowsParams(params); } catch { return ''; }
  const s = rowsState(P, [], new Set(P.lists.flatMap((l) => l.rows).filter((r) => r.opens).map((r) => r.id)));
  const labels = P.acts.filter((a) => !a.done).map((a) => `“${a.label}”`);
  return `${rowsSaid(P, s).join(' ')}${labels.length ? ` Buttons: ${labels.join(', ')}.` : ''}`;
}
