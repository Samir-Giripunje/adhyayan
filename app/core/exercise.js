// An exercise (a unit's hands-on exercises, a "Try it" in code) as a task of the desk: the same program, cases, hints and
// tries as every practice task has (app/views/desk/task.js). What it is worth is kept as it always was, in the events
// exercise_submit and exercise_reveal, so what a learner passed before still counts. Pure; tests/core/exercise.test.js.

// The authors' word for the kind of exercise stands before many titles ("Scratch: …"). It says nothing to a learner.
const KIND_WORD = /^(worked|faded|scratch|debug|build)\s*:\s*/i;
export const exerciseTitle = (ex) => { const t = String(ex.title || '').replace(KIND_WORD, ''); return t && t[0].toUpperCase() + t.slice(1); };

export const EXERCISE_FILE = 'exercise.py';

// kept: what he had written on the page there was before
export function exerciseItem(ex, topic, kept = null) {
  const told = ex.solution_walkthrough_md ? `\n\n${ex.solution_walkthrough_md}` : '';
  return {
    id: ex.id, version: 1, family: ex.id, kind: ex.stage === 'debug' ? 'debug' : 'code', class: 'code', level: ex.difficulty || 3, topic, kcs: ex.kcs || [],
    title: exerciseTitle(ex), file: EXERCISE_FILE, prompt_md: ex.brief_md, code: ex.starter, hints: ex.hints || [],
    solution_md: `\`\`\`python\n${String(ex.solution).trimEnd()}\n\`\`\`${told}`,
    tests: { visible: ex.tests.filter((t) => !t.hidden), held: ex.tests.filter((t) => t.hidden) },
    ...(kept && kept.trim() !== String(ex.starter).trim() ? { kept } : {}), exercise: ex,
  };
}

// What is written down when it is answered. seen: whether he had been shown the solution before this
export function exerciseEvents(ex, topic, { correct, code = null }, { hints = 0, revealed = false } = {}, before = {}) {
  const rows = ex.tests.map((t) => ({ id: t.id, name: t.name, passed: !!correct, misconception: t.misconception }));
  return [
    ...(hints > (before.hints || 0) ? [['exercise_hint', { ex: ex.id, level: hints, topic }]] : []),
    ...(revealed && !before.revealed ? [['exercise_reveal', { ex: ex.id, topic }]] : []),
    ['exercise_submit', { ex: ex.id, passed: !!correct, results: correct ? rows : [], est: ex.est_minutes, kcs: ex.kcs, topic, clean: !hints && !revealed && !(before.revealed && !before.passT), ...(code != null ? { code } : {}) }],
  ];
}
