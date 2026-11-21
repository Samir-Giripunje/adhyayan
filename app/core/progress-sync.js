// Progress saved on this computer: the pure rules shared by the page (app/disk.js) and the local server (bridge/me.mjs).
// Events are never dropped: logs merge by event id. The other fields (settings, notes, drafts, cards) are small
// key-value maps; a tab writes them with the revision it last saw, and a stale write is merged key by key.
export const ME_FORMAT = 'adhy.me/1';
export const PROGRESS_FORMAT = 'adhy.progress/1';
export const FIELDS = ['cards', 'notes', 'drafts', 'settings'];

const count = (o) => (o && typeof o === 'object' ? Object.keys(o).length : 0);
const tsOf = (e) => (typeof e.ts === 'number' ? e.ts : typeof e.t === 'number' ? e.t : 0);

// Something worth keeping: an event, a note, a draft or a card. Settings alone (a theme) are not progress.
export function hasProgress(s) {
  return !!s && ((s.events?.length || 0) > 0 || count(s.notes) > 0 || count(s.drafts) > 0 || count(s.cards) > 0);
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

// Merges event logs by id. Each log keeps its own order; where logs differ, events interleave by time (ties go to the
// earlier log). When one log already holds every event of the others (the usual case), it comes back as it is.
export function mergeEvents(...lists) {
  lists = lists.filter((l) => Array.isArray(l) && l.length);
  if (!lists.length) return [];
  const sets = lists.map((l) => new Set(l.map((e) => e.id)));
  const all = lists.findIndex((_, k) => lists.every((l, j) => j === k || l.every((e) => sets[k].has(e.id))));
  if (all >= 0) return dedupe(lists[all]);
  const at = lists.map(() => 0);
  const seen = new Set();
  const out = [];
  for (;;) {
    let best = -1;
    for (let k = 0; k < lists.length; k++) {
      while (at[k] < lists[k].length && seen.has(lists[k][at[k]].id)) at[k]++;
      if (at[k] < lists[k].length && (best < 0 || tsOf(lists[k][at[k]]) < tsOf(lists[best][at[best]]))) best = k;
    }
    if (best < 0) return out;
    const e = lists[best][at[best]++];
    seen.add(e.id);
    out.push(e);
  }
}

export function pickFields(s) {
  const out = {};
  for (const f of FIELDS) out[f] = s?.[f] && typeof s[f] === 'object' ? s[f] : {};
  return out;
}

// Notes from both sides; where both have the same note, the later one.
function mergeNotes(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) if (!out[k] || (n?.t || 0) >= (out[k]?.t || 0)) out[k] = n;
  return out;
}

const earliest = (...xs) => { const v = xs.filter((x) => typeof x === 'number' && x > 0); return v.length ? Math.min(...v) : undefined; };
const ownSeq = (events, device) => events.reduce((m, e) => (e.dev === device && e.seq > m ? e.seq : m), 0);

// The other side's fields, with the keys this tab changed since its last save laid back on top (a deleted key stays
// deleted). `touched` is { settings: [keys], notes: [keys], … }.
export function overlayTouched(base, local, touched = {}) {
  const out = pickFields(base);
  for (const f of FIELDS) {
    const keys = touched[f] || [];
    if (!keys.length) continue;
    out[f] = { ...out[f] };
    for (const k of keys) {
      if (local?.[f] && Object.prototype.hasOwnProperty.call(local[f], k)) out[f][k] = local[f][k];
      else delete out[f][k];
    }
  }
  return out;
}

// What the page should do when it first hears from the server.
//   local:  the browser's state (adhy.progress/1)
//   remote: the server's snapshot ({ empty, epoch, srev, events, settings, notes, drafts, cards, updated, created })
//   mark:   what this browser remembers of its last save to disk ({ epoch, device, seq, touched }), or null
// Returns { action, state, push, note }: action is 'migrate' (upload the browser's copy once), 'adopt' (take the
// file's copy), 'merge' (both had data) or 'none'; `push` says the server lacks something the merged state has.
export function reconcile({ local, remote, mark = null }) {
  const here = hasProgress(local);
  const there = remote && !remote.empty;
  if (!there && here) return { action: 'migrate', state: local, push: true, note: 'saved' };
  if (!there) return { action: 'none', state: local, push: false, note: null };
  const remoteIds = new Set(remote.events.map((e) => e.id));
  const asLocal = (events, fields) => ({ ...local, ...fields, events, seq: Math.max(local.seq || 0, ownSeq(events, local.device)), created: earliest(local.created, remote.created) ?? local.created, updated: Math.max(local.updated || 0, remote.updated || 0) });
  if (!here) return { action: 'adopt', state: asLocal(remote.events, { ...pickFields(remote), settings: { ...local.settings, ...(remote.settings || {}) } }), push: false, note: mark ? null : 'loaded' };
  // Events this browser wrote that never reached the files.
  const sinceMark = mark && mark.device === local.device ? mark.seq || 0 : 0;
  const unsaved = local.events.filter((e) => !remoteIds.has(e.id) && e.dev === local.device && (e.seq || 0) > sinceMark);
  if (mark?.epoch && remote.epoch && mark.epoch !== remote.epoch) {
    // The files were replaced (a restore or a fresh start) after this browser last saved: they win, plus what this
    // browser wrote since.
    const fields = overlayTouched(remote, local, mark.touched);
    return { action: 'adopt', state: asLocal(mergeEvents(remote.events, unsaved), fields), push: unsaved.length > 0, note: null };
  }
  const events = mergeEvents(local.events, remote.events);
  let fields;
  if (mark) fields = overlayTouched(remote, local, mark.touched);
  else {
    // First meeting with data on both sides (another port, another browser): the newer side's settings and drafts,
    // every note.
    const [newer, older] = (remote.updated || 0) >= (local.updated || 0) ? [remote, local] : [local, remote];
    fields = {
      cards: { ...(older.cards || {}), ...(newer.cards || {}) },
      notes: mergeNotes(older.notes, newer.notes),
      drafts: { ...(older.drafts || {}), ...(newer.drafts || {}) },
      settings: { ...(older.settings || {}), ...(newer.settings || {}) },
    };
  }
  const missing = events.some((e) => !remoteIds.has(e.id));
  const differs = FIELDS.some((f) => JSON.stringify(fields[f]) !== JSON.stringify(remote[f] || {}));
  return { action: 'merge', state: asLocal(events, fields), push: missing || differs, note: mark ? null : 'merged' };
}

// A snapshot as an adhy.progress/1 file, the format "Restore from a file" reads (daily backups use it).
export function toProgress(snap, { device = null, exported = null } = {}) {
  const events = snap.events || [];
  const dev = device || events.at(-1)?.dev || 'disk';
  return { format: PROGRESS_FORMAT, device: dev, seq: ownSeq(events, dev), created: snap.created || events[0]?.ts || 0, ...(snap.updated ? { updated: snap.updated } : {}), events, ...pickFields(snap), ...(exported ? { exported } : {}) };
}
