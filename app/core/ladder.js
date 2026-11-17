export const RUNGS = [1, 2, 3, 4, 5];
export const RUNG_NAME = { 1: 'Recognise', 2: 'Apply', 3: 'Analyse', 4: 'Transfer', 5: 'Design' };
export const START_RUNG = 2;
const CODE_KINDS = new Set(['code', 'debug']);

export function kindAllowed(kind, rung, { profiles, archetype, scaffold } = {}) {
  const p = profiles?.kinds[kind];
  if (!p || !Number.isInteger(rung) || rung < 1 || rung > 5) return false;
  const fadedFromL1 = (archetype === 'pattern-track' || archetype === 'tool') && scaffold !== 'independent';
  if (CODE_KINDS.has(kind) && fadedFromL1) return true;
  return rung >= p.min_rung;
}

export const freshLadder = () => ({ rung: START_RUNG, hits: [], misses: 0, history: [] });

export function ladderStep(state, a) {
  const s = { ...state, hits: state.hits.slice(), history: state.history };
  if (a.level !== s.rung || !a.first) return { state: s, move: null };
  if (a.correct && !a.assisted && !a.revealed && a.confidence !== 'guess') {
    s.misses = 0;
    if (!s.hits.includes(a.family)) s.hits.push(a.family);
    if (s.hits.length >= 2 && s.rung < 5) return move(s, s.rung + 1, 'promote: 2 unaided first-attempt successes on different families');
    return { state: s, move: null };
  }
  if (a.correct && a.confidence === 'guess' && !a.revealed) return { state: s, move: null };
  if (a.correct && a.assisted && !a.revealed) return { state: s, move: null };
  s.misses += 1;
  if (s.misses >= 2 && s.rung > 1) return move(s, s.rung - 1, 'demote: 2 consecutive first-attempt misses', true);
  return { state: s, move: null };
}

function move(s, to, why, repair = false) {
  const from = s.rung;
  return { state: { ...s, rung: to, hits: [], misses: 0, history: [...s.history, { from, to, why }] }, move: { from, to, why, repair } };
}

export function override(state, op) {
  if (op === 'harder') return move(state, Math.min(5, state.rung + 1), 'learner: harder');
  if (op === 'same') {
    const last = state.history[state.history.length - 1];
    return last && last.to > last.from ? move(state, last.from, 'learner: same level') : { state, move: null };
  }
  return { state, move: null };
}

export function earlyExit(attempts, estSeconds) {
  const first5 = attempts.slice(0, 5);
  return first5.length === 5 && first5.every((a) => a.correct && a.first && !a.assisted && !a.revealed && a.seconds != null && a.seconds <= 0.8 * (estSeconds[a.item] || Infinity));
}

export function enoughForToday(rungs, setsToday) {
  const all = Object.values(rungs);
  return (all.length > 0 && all.every((r) => r >= 3)) || Object.values(setsToday).some((n) => n >= 3);
}
