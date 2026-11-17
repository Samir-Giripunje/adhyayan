import { slug } from './util.js';

export const PATTERNS = {
  hashing: 'Hash map / set', 'prefix-sums': 'Prefix and suffix passes', 'two-pointers': 'Two pointers', 'sliding-window': 'Sliding window', stack: 'Stack', 'monotonic-stack': 'Monotonic stack',
  'binary-search': 'Binary search', 'binary-search-answer': 'Binary search on the answer', 'linked-list': 'Linked-list rewiring', 'fast-slow': 'Fast and slow pointers', 'tree-dfs': 'Tree DFS', 'tree-bfs': 'Tree BFS',
  'heap-top-k': 'Heap / top-k', backtracking: 'Backtracking', 'graph-traversal': 'Graph traversal', 'topo-sort': 'Topological sort', 'dp-1d': '1-D dynamic programming', 'dp-2d': '2-D dynamic programming',
  greedy: 'Greedy', intervals: 'Intervals (sort and sweep)', matrix: 'Matrix in place', bits: 'Bit manipulation',
};
export const COMPLEXITIES = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'O(n²)', 'O(2ⁿ)', 'O(n · m)', 'O(n · k)'];
const STATEMENT_FIELDS = ['statement', 'description', 'examples', 'constraints', 'editorial', 'solution', 'content'];
const DIFFICULTY = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const RUNG = { Easy: 2, Medium: 3, Hard: 4 };
const EST = { Easy: 15, Medium: 25, Hard: 40 };

export function canonicalKey(urlOrTitle) {
  const m = /leetcode\.(?:com|cn)\/problems\/([a-z0-9-]+)/i.exec(urlOrTitle || '');
  return m ? `lc:${m[1].toLowerCase()}` : `lc:${slug(urlOrTitle)}`;
}

function splitCsv(line) {
  const out = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export const PENDING = { gist: 'Gist pending: queued for the curator.', hints: ['Hint 1 pending (curator).', 'Hint 2 pending (curator).', 'Hint 3 pending (curator).'] };

export function parsePastedList(text, { list, version = '1', title = list, source = 'pasted', known = [] } = {}) {
  const byKey = Object.fromEntries(known.map((r) => [r.key, r]));
  const rows = [];
  let section = 'General';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const head = /^#+\s*(.+)$/.exec(line);
    if (head) { section = head[1].trim(); continue; }
    if (/^title\s*,/i.test(line)) continue;
    const cells = splitCsv(line);
    const url = cells.find((c) => /^https?:\/\//.test(c)) || '';
    const diff = cells.find((c) => DIFFICULTY[c.toLowerCase()]);
    const name = cells.find((c) => c && c !== url && c !== diff && !/^\d+$/.test(c)) || url;
    const sec = cells[3] && cells[3] !== diff && cells[3] !== url ? cells[3] : section;
    const key = canonicalKey(url || name);
    const label = diff ? DIFFICULTY[diff.toLowerCase()] : 'Medium';
    const k = byKey[key];
    rows.push({ key, title: k?.title || name, url: url || `https://leetcode.com/problems/${key.slice(3)}/`, platform: 'leetcode', ...(k?.number ? { number: k.number } : {}), difficulty_label: label, lists: [{ id: list, version, section: sec, pos: rows.length + 1 }], patterns: k ? [...k.patterns] : [], topics: k ? [...k.topics] : [], rung: RUNG[label], est_min: EST[label], gist: k?.gist || PENDING.gist, hints: k ? [...k.hints] : [...PENDING.hints], text_policy: 'link-only' });
  }
  return { id: list, title, source_url: source, version, fetched: new Date().toISOString().slice(0, 10), categories: [...new Set(rows.map((r) => r.lists[0].section))], problems: rows };
}

export function linkOnlyViolations(sheet) {
  const out = [];
  for (const p of sheet.problems) {
    for (const f of STATEMENT_FIELDS) if (p[f] != null) out.push(`${p.key}: stores "${f}" (statements, examples and editorials stay on the platform)`);
    if (p.text_policy !== 'link-only') out.push(`${p.key}: text_policy must be link-only`);
    if (p.gist && p.gist.split(/\s+/).length > 12) out.push(`${p.key}: gist longer than 12 words`);
  }
  return out;
}

export function mergeSheets(sheets) {
  const records = new Map();
  for (const s of sheets) for (const p of s.problems) {
    const r = records.get(p.key);
    if (!r) { records.set(p.key, { ...p, lists: [...p.lists], patterns: [...p.patterns], topics: [...p.topics], hints: [...p.hints] }); continue; }
    for (const m of p.lists) if (!r.lists.some((x) => x.id === m.id && x.version === m.version)) r.lists.push(m);
    for (const x of p.patterns) if (!r.patterns.includes(x)) r.patterns.push(x);
    for (const x of p.topics) if (!r.topics.includes(x)) r.topics.push(x);
    r.number ??= p.number;
    if ((!r.gist || r.gist === PENDING.gist) && p.gist && p.gist !== PENDING.gist) r.gist = p.gist;
    if (r.hints[0] === PENDING.hints[0] && p.hints[0] !== PENDING.hints[0]) r.hints = [...p.hints];
  }
  return [...records.values()];
}
