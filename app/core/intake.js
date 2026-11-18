import { slug } from './util.js';

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DEFAULT_CHIPS = { level: 'some', target: 'curious', depth: 'working', daily_min: 60, days: ['mon', 'tue', 'thu', 'sat'] };

const RULES = [
  ['target', 'interview', /\binterview(s|-focused|ing)?\b/i],
  ['target', 'job', /\b(for (my|a|the) job|at work|job[- ]ready)\b/i],
  ['target', 'exam', /\b(exam|gate|jee|neet|certification|certified)\b/i],
  ['target', 'project', /\b(project|build (a|an|my))\b/i],
  ['level', 'new', /\b(beginner|from scratch|new to|never (used|learned))\b/i],
  ['level', 'rusty', /\b(rusty|refresh|brush up|revis(e|ion))\b/i],
  ['level', 'strong', /\b(advanced|expert|test me)\b/i],
  ['depth', 'survey', /\b(overview|survey|basics only|crash course)\b/i],
  ['depth', 'deep', /\b(deep dive|in depth|in-depth|thorough)\b/i],
];

export function parseChips(text) {
  const chips = {};
  const parsed_from = [];
  for (const [chip, value, re] of RULES) {
    if (chips[chip]) continue;
    const m = re.exec(text);
    if (m) { chips[chip] = value; parsed_from.push({ chip, phrase: m[0] }); }
  }
  const mins = /\b(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)\b(?:\s*(?:a|per)\s*day)?/i.exec(text);
  if (mins) {
    const n = parseFloat(mins[1]);
    const daily = Math.round(/^h/i.test(mins[2]) ? n * 60 : n);
    if (daily >= 30 && daily <= 300) { chips.daily_min = daily; parsed_from.push({ chip: 'daily_min', phrase: mins[0] }); }
  }
  return { chips, parsed_from };
}

export function goalCore(text) {
  return text.replace(/\(.*?\)/g, ' ').replace(/\b(for|in|with)\s+(an?\s+)?interviews?\b/gi, ' ').replace(/\binterview[- ]focused\b/gi, ' ').replace(/\s+/g, ' ').trim();
}

export function intentFor(goalText, overrides = {}) {
  const { chips, parsed_from } = parseChips(goalText);
  const merged = { ...DEFAULT_CHIPS, ...chips, ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v != null)) };
  merged.days = WEEK.filter((d) => merged.days.includes(d));
  return { goal_text: goalText, pasted: [], chips: merged, parsed_from };
}

export function courseIdFor(goalText) {
  return slug(goalCore(goalText));
}

export const LEVELS = ['new', 'some', 'rusty', 'strong'];
export const TARGETS = ['interview', 'job', 'exam', 'project', 'curious'];
export const DEPTHS = ['survey', 'working', 'deep'];
export const BUDGETS = [30, 60, 90, 120, 180];
export const WEEKDAYS = WEEK;

export function matchCatalogue(text, entries) {
  const t = ` ${text.toLowerCase()} `;
  const hits = entries.map((e) => ({ e, score: e.match.reduce((a, m) => a + (new RegExp(m, 'i').test(t) ? 1 : 0), 0) })).filter((x) => x.score > 0);
  hits.sort((a, b) => b.score - a.score || (a.e.id < b.e.id ? -1 : 1));
  return hits[0]?.e || null;
}

const quote = (s) => `"${String(s).replace(/(["\\$`])/g, '\\$1')}"`;

export function architectArgs(intent, { id, forkLabel } = {}) {
  const goal = forkLabel ? `${intent.goal_text} (${forkLabel})` : intent.goal_text;
  const c = intent.chips;
  return ['architect', '--goal', goal, ...(id ? ['--id', id] : []), '--level', c.level, '--target', c.target, '--depth', c.depth, '--daily', String(c.daily_min), '--days', c.days.join(',')];
}

export function architectCommand(intent, opts = {}) {
  const [cmd, , goal, ...rest] = architectArgs(intent, opts);
  const pairs = rest.filter((_, i) => i % 2 === 0).map((flag, i) => `${flag} ${rest[2 * i + 1]}`);
  return ['node tools/adhy.mjs', cmd, `--goal ${quote(goal)}`, ...pairs].join(' ');
}
