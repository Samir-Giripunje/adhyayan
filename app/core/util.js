export const DAY_MS = 86400000;

export function hashStr(s) {
  let h1 = 2166136261;
  for (let i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i); h1 = Math.imul(h1, 16777619); }
  return h1 >>> 0;
}

export function rng(seed) {
  let a = typeof seed === 'string' ? hashStr(seed) : seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// The ids of a right order, shuffled until the order is really mixed: at least three out of their places (two, of two),
// and of four or more never within one move of right. The same rand gives the same order.
export function mixed(ids, rand) {
  const n = ids.length;
  if (n < 2) return ids.slice();
  const at = new Map(ids.map((id, i) => [id, i]));
  // the longest run already in order: all but that many have to be moved
  const kept = (a) => { const ends = []; for (const id of a) { const i = at.get(id); const k = ends.findIndex((e) => e > i); if (k < 0) ends.push(i); else ends[k] = i; } return ends.length; };
  let a = ids;
  for (let tries = 0; tries < 60; tries++) {
    a = shuffle(ids, rand);
    if (a.filter((id, i) => id !== ids[i]).length >= Math.min(n, 3) && (n < 4 || kept(a) <= n - 2)) return a;
  }
  return [...ids.slice(1), ids[0]];
}

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const fmt = (x, d = 2) => (Number.isFinite(x) ? Number(x).toFixed(d) : '—');
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
export const roundHalfUp = (x) => Math.floor(x + 0.5);
// A unit's number is its position in the course (1-based, stages in order), as the course outline shows it: never the
// "-u0" in its id, so sd-u0a-… and sd-u0b-… are Units 1 and 2 (app batch 7, item 5).
export const unitNumbers = (course) => Object.fromEntries((course?.stages || []).flatMap((s) => s.units || []).map((u, i) => [u, i + 1]));

// Markdown as plain words, for a place that cannot draw it: a title in a list, a name for a screen reader. Only marks
// go. What stands in code keeps every sign (`10 - 2 * 3`, `a > b`), and so does a sum among the words (10 - 2 * 3).
const pairs = (x) => {
  const next = x.replace(/(\*{1,3})(?=[^\s*])([^*]*?[^\s*])\1/g, '$2').replace(/(?<![\w_])(_{1,2})(?=[^\s_])(.*?[^\s_])\1(?![\w_])/g, '$2').replace(/\$(?=\S)([^$\n]*?\S)\$(?!\d)/g, '$1');
  return next === x ? x : pairs(next);
};
export function unmark(md) {
  const code = [];
  const out = String(Array.isArray(md) ? md.join(' ') : md ?? '').replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, t, x) => `\u0002${code.push(t.length > 1 ? x.trim() : x) - 1}\u0002`);
  return pairs(out).replace(/^(?:#{1,6}|>)\s+/gm, '').replace(/\u0002(\d+)\u0002/g, (_, i) => code[i]);
}

export function plain(src) {
  if (Array.isArray(src)) src = src.join(' ');
  return String(src || '').replace(/\$\$?([^$]+)\$\$?/g, '$1').replace(/[*_`#>\[\]]/g, '').replace(/\s+/g, ' ').trim();
}

export function signalHit(text, signal) {
  const t = text.toLowerCase();
  if (signal.startsWith('re:')) {
    try { const m = new RegExp(signal.slice(3), 'i').exec(text); return m ? m.index : -1; } catch { return -1; }
  }
  const esc = signal.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(^|[^a-z0-9])${esc}`).exec(t);
  return m ? m.index + m[1].length : -1;
}

export function sentenceAround(text, idx) {
  if (idx < 0) return '';
  const start = Math.max(text.lastIndexOf('.', idx - 1), text.lastIndexOf('\n', idx - 1), text.lastIndexOf('?', idx - 1)) + 1;
  let end = text.slice(idx).search(/[.?!\n]/);
  end = end < 0 ? text.length : idx + end + 1;
  const s = text.slice(start, end).trim();
  return s.length > 160 ? s.slice(0, 157) + '…' : s;
}

export function gradeRubric(text, rubric) {
  let got = 0, total = 0;
  const results = rubric.map((r) => {
    total += r.weight || 1;
    let hit = -1;
    for (const sig of r.signals) { hit = signalHit(text, sig); if (hit >= 0) break; }
    if (hit >= 0) got += r.weight || 1;
    return { ...r, covered: hit >= 0, quote: hit >= 0 ? sentenceAround(text, hit) : '' };
  });
  return { results, coverage: total ? got / total : 0 };
}

export function relTime(t, now) {
  const d = Math.round((now - t) / 60000);
  if (d < 1) return 'just now';
  if (d < 60) return `${d} min ago`;
  const hrs = Math.round(d / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

// A numbered list that goes on after an indented note or a code block: "4. …" straight under a paragraph would be run into
// it (markdown lets only "1." break into a paragraph). When the number before it opened a line earlier, give it its own
// line. Code blocks are left alone.
export function keepNumbered(src) {
  const seen = new Set();
  const out = [];
  let fence = false;
  for (const line of String(src).split('\n')) {
    if (/^\s*```/.test(line)) fence = !fence;
    const m = !fence && /^(\d{1,2})\.[ \t]+\S/.exec(line);
    if (m) {
      const n = Number(m[1]);
      const prev = out.length ? out[out.length - 1] : '';
      if (n > 1 && seen.has(n - 1) && prev.trim() && !/^(\d{1,2}\.|[-*+])[ \t]/.test(prev)) out.push('');
      seen.add(n);
    }
    out.push(line);
  }
  return out.join('\n');
}

// A short signature of a piece of content, kept beside what the learner saved against it.
export function hashOf(x) {
  const str = JSON.stringify(x ?? null);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
