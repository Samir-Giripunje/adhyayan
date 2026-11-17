import { roundHalfUp } from './util.js';

export const PAPER_FACTOR = 0.85;
export const ANALYSIS_SHARE = 0.25;
export const MINUTES = { mcq: 1.0, predict: 1.25, pattern_id: 0.75, code: 15 };

export function contractItems(mode, nKc) {
  return mode === 'quiz' ? { mcq: 2 * nKc, predict: 0 } : { mcq: 0, predict: nKc + 1 };
}

export function itemMinutes({ mcq = 0, predict = 0, pattern_id = 0, code = 0 }) {
  return mcq * MINUTES.mcq + predict * MINUTES.predict + pattern_id * MINUTES.pattern_id + code * MINUTES.code;
}

export const paperMinutes = (minutes) => Math.ceil(minutes / PAPER_FACTOR - 1e-9);
export const analysisMinutes = (paper) => roundHalfUp(ANALYSIS_SHARE * paper);

export function addCounts(...xs) {
  const out = { mcq: 0, predict: 0, pattern_id: 0, code: 0 };
  for (const x of xs) for (const k of Object.keys(out)) out[k] += x[k] || 0;
  return out;
}

export function unitPapers(topics, archetype, { recognition = true } = {}) {
  const contracts = addCounts(...topics.map((t) => contractItems(t.mode, t.kcs)));
  if (archetype !== 'pattern-track') return [{ part: 'unit', counts: contracts, minutes: paperMinutes(itemMinutes(contracts)) }];
  const partA = addCounts(contracts, { pattern_id: recognition ? topics.length + 1 : 0 });
  const partB = { code: topics.filter((t) => t.mode === 'code').length };
  return [
    { part: 'A', counts: partA, minutes: paperMinutes(itemMinutes(partA)) },
    { part: 'B', counts: partB, minutes: paperMinutes(itemMinutes(partB)) },
  ];
}
