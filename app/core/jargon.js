export const HIDDEN = [
  { id: 'guard', re: /\bguard\b/i },
  { id: 'kc', re: /\bKCs?\b|knowledge components?/i },
  { id: 'ceiling', re: /\bceiling\b/i },
  { id: 'forecast', re: /\bforecasts?\b/i },
  { id: 'binds', re: /\bbinds?\b/i },
  { id: 'p90', re: /\bp90\b/i },
  { id: 'median', re: /\bmedian\b/i },
  { id: 'seeded', re: /\bseeded\b|\bseeds?\b/i },
  { id: 'engine-letter', re: /(^|[\s(·,])(K|R|D) ?[=≤]? ?\d|\bs ?[=≤]? ?0\.\d|\b[DRST]_day\b/ },
  { id: 'why-code', re: /\bWHY\b/ },
  { id: 'rung', re: /\brungs?\b|\bL[1-6]\b/ },
  { id: 'session-set', re: /session sets?/i },
  { id: 'forge', re: /\bforge\b/i },
  { id: 'abhyas', re: /abhyas|अभ्यास/i },
  { id: 'exit-ticket', re: /exit[ -]tickets?/i },
  { id: 'tier', re: /(?<!-)\btiers?\b|\b\d+\s+(must|recommended|optional)\b|\b(must|recommended|optional)\s+topics?\b/i },
  { id: 'critic', re: /\bcritic\b|proposed edits/i },
  { id: 'draft-state', re: /\b(stubs?|drafted|stocked|stocking|provisional)\b/i },
  { id: 'receipts', re: /\breceipts?\b/i },
  { id: 'budget', re: /\bbudgets?\b/i },
  { id: 'sealed', re: /\bsealed\b|\bexposure\b|\breferee\b/i },
  { id: 'evidence', re: /\bevidence\b/i },
  { id: 'manifest', re: /\bmanifests?\b/i },
  { id: 'mock', re: /\bMOCK\b/ },
  { id: 'agent', re: /\/adhy-|\bno agent\b|\barchitect\b|\bswarm\b/i },
  { id: 'spec', re: /§|\bappendix\b|\brenderers?\b|format axis/i },
  { id: 'day-plan', re: /close the day|\bdebrief\b|weekly slot|hands-on floor|day plan/i },
  { id: 'ladder', re: /\bladder\b/i },
  { id: 'placement-audit', re: /\baudits?\b/i },
  { id: 'internal', re: /quiz mode|micro topic|lock in prediction|\bhalfway\b|\bcontract\b/i },
  { id: 'symbols', re: /[≤≥]/ },
  { id: 'sourcing', re: /generated[- ]only|sourcing[ _-]gaps?|\bunsourced\b/i },
  // Lamplight review (ux-review/v3): internal ids, the Lab's authoring stage names, and the tutor's plumbing.
  // Concept ids (kc-…). Bare slugs are not matched: lesson ids echoed in a change preview and real words look the same.
  { id: 'concept-id', re: /\bkc-[a-z0-9-]+/ },
  { id: 'stage-name', re: /\b(WORKED|FADED|SCRATCH)\b|\b[Ff]aded\b/ },
  { id: 'bridge', re: /\bbridges?\b/i },
  { id: 'spaced-review', re: /spaced[- ]review/i },
  { id: 'tutor-plumbing', re: /\bMOCKED\b|\bmocked\b|\(mock\)|schema-valid|topic-schema|\$defs|\bblock_bridge\b/ },
  { id: 'npm', re: /\bnpm\b/ },
];

export function jargonHits(text) {
  const out = [];
  for (const h of HIDDEN) {
    const m = h.re.exec(text);
    if (m) out.push({ id: h.id, match: m[0].trim(), at: text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ') });
  }
  return out;
}
